/**
 * 사전 검사 문맥(CheckCtx) — 화면 포트 rulesCheckPort(ctx)에 넣는다(D-036 · 202b).
 * 지금(G6F03 — 조정자 판정 B): 계약에 문맥 API가 없어 /dictionary/search 쪽 넘김으로 단어 · 도메인만 모은 부분 문맥.
 *   syn · forbid · isFormat · cls · 결재 중 항목(open) · 분류 · 그룹 · 타입이 없다 — 금칙어 · 승인 전 · 분류 판정은 담기 · 신청 때 서버 검사(POST /dictionary/check)가 막는다.
 * 다음(T-P2-G6F14 GET /dictionary/check-context 병합 뒤): loadDictCtx 안쪽을 그 한 번 호출로 바꾼다 — 훅 · 포트 연결은 그대로.
 */
import { useEffect, useState } from 'react';
import type { DictSearchItem, DictSearchPage } from '@neodb/api-client';
import { DEFAULT_LOGICAL_TYPES, type CheckDictEntry } from '@neodb/domain';
import { useApi } from '../../../context';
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
export async function loadDictCtx(fetchPage: Fetch): Promise<CheckCtx | null> {
  // 종류마다 따로(동시에) 넘긴다
  const one = async (kind: 'word' | 'domain'): Promise<DictEntry[] | null> => {
    const out: DictEntry[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = await fetchPage({ kind, limit: PAGE, ...(cursor ? { cursor } : {}) });
      if (!p) return null;
      out.push(...p.items.filter((x) => x.kind === kind).map(toDictEntry));
      if (!p.nextCursor) break;
      cursor = p.nextCursor;
    }
    return out;
  };
  const [w, d] = await Promise.all([one('word'), one('domain')]);
  return w && d ? { ...BASE_CTX, dict: [...w, ...d] } : null;
}

/** 같은 세션 안에서는 한 번만 읽는다(패널을 다시 열 때마다 읽지 않음). 신청 · 반영으로 사전이 바뀌면 invalidateDictCtx */
let cache: Promise<CheckCtx | null> | null = null;
export function invalidateDictCtx(): void {
  cache = null;
}

type Api = ReturnType<typeof useApi>;
/** 사전 문맥을 읽는다(읽는 중이면 그 읽기를 함께 기다린다) — 담기처럼 판정 직전에 문맥이 꼭 있어야 할 때 */
export function ensureDictCtx(api: Api): Promise<CheckCtx | null> {
  if (!cache) {
    const p = loadDictCtx(async (query) => {
      const r = await api.call('dictionarySearchItems', { query: { ...query, src: 'all' } });
      return r.ok ? r.data : null;
    });
    cache = p;
    // 실패는 기억하지 않는다 — 다음에 다시 읽는다
    void p.then((c) => {
      if (!c && cache === p) cache = null;
    });
  }
  return cache;
}

/** 사전 문맥 — 읽는 동안 · 못 읽으면 null(포트는 정책 칸 규칙만) */
export function useDictCtx(): CheckCtx | null {
  const api = useApi();
  const [ctx, setCtx] = useState<CheckCtx | null>(null);
  useEffect(() => {
    let live = true;
    void ensureDictCtx(api).then((c) => {
      if (live) setCtx(c);
    });
    return () => {
      live = false;
    };
  }, [api]);
  return ctx;
}
