/**
 * 사전 검사 문맥(CheckCtx) — 화면 포트 rulesCheckPort(ctx)에 넣는다(D-036 · 202b).
 * 먼저 GET /dictionary/check-context(T-P2-G6F14 — 단어 · 도메인 · 용어 전부 + 이음동의어 · 금칙어 · 형식단어 · 분류 · 결재 중 항목 · 정책 · 타입 · 그룹)를 한 번 읽는다(T-P2-G6F34).
 * 그 API가 답하지 못하면(권한 · 오류) 예전 방식 — /dictionary/search 쪽 넘김으로 단어 · 도메인만 모은 부분 문맥(금칙어 · 승인 전 · 분류 판정은 담기 · 신청 때 서버 검사가 막는다).
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';
import type { DictCheckContext, DictLinePreview, DictSearchItem, DictSearchPage } from '@neodb/api-client';
import { DEFAULT_LOGICAL_TYPES, type CheckDictEntry } from '@neodb/domain';
import { useApi } from '../../../context';
import { identityEpochNow, useIdentityEpoch } from '../../../session/sessionIdentity';
import type { CheckCtx } from './check';
import { DEFAULT_CLASSES, DEFAULT_GROUPS } from './forms';

/**
 * 부분 문맥의 타입 · 그룹 · 분류 — 계약에 읽는 API가 없어 기본 목록(논리 타입 = domain 기본, 그룹 · 분류 = 도메인 폼 선택지와 같은 목록).
 * 이것이 없으면 rules가 도메인 이름을 풀지 못해 새 도메인이 모두 막힌다. check-context(G6F14)가 오면 서버 값으로 바뀐다.
 */
export const BASE_CTX: Pick<CheckCtx, 'types' | 'groups' | 'classes'> = {
  types: DEFAULT_LOGICAL_TYPES.map((t) => ({ ab: t.ab, n: t.name, arg: t.arg, active: t.status === '사용', scope: t.scope })),
  groups: DEFAULT_GROUPS.map((g) => ({ id: g.id, name: g.name, active: true })),
  classes: DEFAULT_CLASSES.map((c) => ({ name: c.name, group: c.group, fw: c.fw, active: true })),
};

/** 한 쪽 크기(목록 API 최대) · 종류마다 최대 쪽(무한 반복 방지 — 200 × 100 = 2만 건) */
const PAGE = 200;
const MAX_PAGES = 100;

/** 검사 사전 항목 + 출처(공통 · 기관 — 화면 문구 ‘비슷한 표준 … (공통)’에만 쓴다) */
export type DictEntry = CheckDictEntry & { src: 'common' | 'org' };
/** 목록 행 → 검사 사전 항목 */
export function toDictEntry(x: DictSearchItem): DictEntry {
  return { id: x.id, kind: x.kind, name: x.name, abbr: x.abbr, ver: x.ver, status: x.status === 'retired' ? 'retired' : 'active', src: x.src };
}
/** 출처 이름(목업 src) */
export const srcName = (e: CheckDictEntry): string => ((e as Partial<DictEntry>).src === 'org' ? '기관' : '공통');

/** 항목 ID → 출처 — 서버 ID 규칙: 공통 시드 W-C0001 · D-C001 · T-C00001 · C-S001, 기관 W-O0001 · D-O001 · T-O00001 · E-O00001(apps/api approvals/apply.sql.ts 13줄) */
export const srcOfId = (id: string): 'common' | 'org' => (/^[A-Z]-O/.test(id) ? 'org' : 'common');

/** 화면 문맥 — 검사 문맥 + 결재선 미리보기(check-context linePreview — 쪽 넘김 문맥에는 없다) */
export type ReqCtx = CheckCtx & { linePreview?: DictLinePreview };

/** 검사 문맥 응답 → 화면 포트 문맥(항목마다 출처를 붙인다 — ‘비슷한 표준 … (공통)’ 문구) */
export function fromCheckContext(c: DictCheckContext): ReqCtx {
  return { ...c, dict: c.dict.map((e) => ({ ...e, src: srcOfId(e.id) })) } as unknown as ReqCtx;
}

/**
 * 결재선 칸 글(목업 dictionary.html 186 ~ 187 · 481줄) — DA ‘DA 역할 n명 중 먼저 처리’, 최종 승인 ‘기관 담당자 역할 n명’(기관 설정에서 끄면 null — 단계를 숨긴다).
 * 미리보기가 없으면 null(신청 뒤 결재함에서 확인 안내)
 */
export function lineView(lp: DictLinePreview | undefined): { da: string; final: string | null } | null {
  if (!lp) return null;
  return { da: `DA 역할 ${lp.da}명 중 먼저 처리`, final: lp.final ? `기관 담당자 역할 ${lp.finalN}명` : null };
}

/**
 * 비슷한 표준(목업 wd-sim — 단어명 · 약어 입력 중): 약어 3자 이상이고 앞 4자가 겹치는 다른 단어 약어. 없으면 null
 */
export function similarWord(ctx: CheckCtx | null, abbr: string): CheckDictEntry | null {
  const a = abbr.trim().toUpperCase();
  if (!ctx || a.length < 3) return null;
  return ctx.dict.find((x) => x.kind === 'word' && x.ver > 0 && x.abbr !== a && (x.abbr.startsWith(a.slice(0, 4)) || a.startsWith(x.abbr.slice(0, 4)))) ?? null;
}
/** 다른 단어가 쓰는 약어(목업 add — ‘영문약어명 X는 다른 단어(Y)가 씁니다’) */
export function abbrOwner(ctx: CheckCtx | null, name: string, abbr: string): CheckDictEntry | null {
  if (!ctx) return null;
  return ctx.dict.find((x) => x.kind === 'word' && x.ver > 0 && x.abbr === abbr && x.name !== name) ?? null;
}

type Fetch = (query: { kind: 'word' | 'domain'; limit: number; cursor?: string }) => Promise<DictSearchPage | null>;

/** 단어 · 도메인 전부를 쪽 넘김으로 모은다 — 한 쪽이라도 못 읽으면 null(부분 사전으로 틀린 판정을 내지 않는다) */
export async function loadDictCtx(fetchPage: Fetch, maxPages = MAX_PAGES): Promise<CheckCtx | null> {
  // 종류마다 따로(동시에) 넘긴다
  const one = async (kind: 'word' | 'domain'): Promise<DictEntry[] | null> => {
    const out: DictEntry[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < maxPages; i++) {
      const p = await fetchPage({ kind, limit: PAGE, ...(cursor ? { cursor } : {}) });
      if (!p) return null;
      out.push(...p.items.filter((x) => x.kind === kind).map(toDictEntry));
      if (!p.nextCursor) return out;
      cursor = p.nextCursor;
    }
    // 쪽 한도까지 읽었는데 다음 쪽이 남았다 — 다 읽지 못한 사전은 ‘성공’이 아니다(TPG6F03-03)
    return null;
  };
  const [w, d] = await Promise.all([one('word'), one('domain')]);
  return w && d ? { ...BASE_CTX, dict: [...w, ...d] } : null;
}

type Api = ReturnType<typeof useApi>;
/**
 * 문맥 조회 키 — 계정 정체 epoch(D-056)를 넣는다: 계정이 바뀌면 다른 키라 이전 계정의 문맥 · 진행 중 응답을 쓰지 않는다
 * (정체가 바뀔 때 SessionGate가 me 밖 조회를 모두 처음으로 되돌리는 것과 함께 — 두 겹).
 */
const CTX_KEY = ['dict', 'check-ctx'] as const;
export const dictCtxKey = (epoch: number) => [...CTX_KEY, epoch] as const;

const ctxQuery = (api: Api, epoch: number) => ({
  queryKey: dictCtxKey(epoch),
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<ReqCtx> => {
    const cx = await api.call('dictionaryGetCheckContext', { signal });
    if (cx.ok) return fromCheckContext(cx.data);
    const c = await loadDictCtx(async (query) => {
      const r = await api.call('dictionarySearchItems', { query: { ...query, src: 'all' }, signal });
      return r.ok ? r.data : null;
    });
    // 실패는 기억하지 않는다(오류 상태 — 다음에 다시 읽는다)
    if (!c) throw new Error('dict-ctx');
    return c;
  },
  // 같은 세션 안에서는 한 번만 읽는다(패널을 다시 열 때마다 읽지 않음) — 신청 · 충돌 때 invalidateDictCtx가 비운다
  staleTime: Infinity,
  gcTime: Infinity,
  retry: false as const,
  refetchOnWindowFocus: false as const,
});

/** 문맥을 비운다 — 열려 있는 패널의 문맥도 함께 비워져(읽는 동안 null) 새로 읽는다. 진행 중이던 이전 읽기는 취소된다 */
export function invalidateDictCtx(qc: QueryClient): void {
  void qc.resetQueries({ queryKey: CTX_KEY });
}

/** 사전 문맥을 읽는다(읽는 중이면 그 읽기를 함께 기다린다) — 담기처럼 판정 직전에 문맥이 꼭 있어야 할 때. 못 읽으면 null */
export async function ensureDictCtx(qc: QueryClient, api: Api): Promise<ReqCtx | null> {
  const epoch = identityEpochNow();
  try {
    const c = await qc.fetchQuery(ctxQuery(api, epoch));
    // 기다리는 사이 계정이 바뀌었으면 이전 계정의 답이다 — 버린다
    return epoch === identityEpochNow() ? c : null;
  } catch {
    return null;
  }
}

/** 사전 문맥 — 읽는 동안 · 못 읽으면 null(포트는 정책 칸 규칙만). off = 읽지 않는다(조회 전용) */
export function useDictCtx(off = false): ReqCtx | null {
  const api = useApi();
  const epoch = useIdentityEpoch();
  const q = useQuery({ ...ctxQuery(api, epoch), enabled: !off });
  return q.data ?? null;
}
