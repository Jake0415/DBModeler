/**
 * 신청 항목 검사 포트(D-036) — 검사 결과 탭 · 요약 줄 ‘검사 실패 n건’ · 항목 거르기 ‘검사 실패’가 부르는 곳을 여기 하나로 모은다.
 * 판정은 서버 미리 검사(dictionaryCheckItems — POST /dictionary/check, T-P2-202b)가 한다: 서버가 DB에서 사전 문맥을 채워 @neodb/rules checkItems로 돌린다(승인 때 재검사와 같은 판정 · 문구).
 * 화면은 규칙을 다시 만들지 않는다 — 결과 읽기 · 막음/경고 가르기는 사전 신청 화면의 포트(dictionary/request/check)를 그대로 쓴다.
 * - 요청: 문서 ID(docId — 이 문서 자신의 결재 중 항목은 겹침 판정에서 빠진다) + 반려되지 않은 항목(반려 · 반려 표시는 뺀다, 목업 withMarks)
 * - 결과가 없으면(받는 중 · 실패 · 권한 없음) null — 요약 줄 검사 칸을 그리지 않고 표는 ‘검사 제외’ + 이유
 */
import { useEffect } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApprovalDetail, ApprovalItem, ApprovalRecheckDict, DictCheckRequest, DictCheckResult } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { blocking, problemsByKey, readCheckResult, warnings } from '../dictionary/request/check';
import { DETAIL_LIMIT, makeLimit } from '../dictionary/limit';
import { isLive, type Marks } from './apprRules';

export interface ItemCheck {
  /** 막는 문제(있으면 실패) */
  problems: string[];
  /** 경고(노랑, BH-approvals-082) */
  warns: string[];
  /** 검사를 요청했는데 응답에 이 항목이 없다 — 통과가 아니다(TPG6F05-06) */
  missing: boolean;
}
type CheckIn = DictCheckRequest['items'][number];

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);

/**
 * 문서 항목 → 검사 입력. 변경은 바뀐 뒤 값(after)으로 — 서버 toCheckItem(dict-check.ctx.ts)이 신청 after를 읽는 방식 그대로.
 * curDom = 변경 항목의 지금 도메인(after.dom이 없을 때 — 바뀌지 않은 칸은 원본 값으로 본다, TPG6F34-R1-02).
 * 상세 재검사는 원본 + 바뀐 칸을 합쳐 판정한다 — POST /dictionary/check는 바뀐 칸 표시(chg)를 받지 않으므로,
 * 사전 신청 화면(dictionary/request/check toCheckItem · change opRow)처럼 지금 약어 · 도메인을 실어 보낸다.
 */
export function toCheckItem(it: ApprovalItem, curDom?: string): CheckIn {
  const a = it.after ?? {};
  const o: CheckIn = { key: it.key, kind: it.kind as CheckIn['kind'], op: it.op, name: str(a.name)?.trim() || it.name };
  if (it.itemId) o.id = it.itemId;
  o.abbr = str(a.abbr)?.trim() || it.abbr;
  const dom = str(a.dom) || (it.op === 'change' ? curDom : undefined);
  if (dom) o.dom = dom;
  const eng = str(a.eng);
  if (eng !== undefined) o.eng = eng;
  const desc = str(a.description);
  if (desc !== undefined) o.desc = desc;
  const syn = strs(a.synonyms);
  if (syn) o.syn = syn;
  const forbid = strs(a.forbidden);
  if (forbid) o.forbid = forbid;
  if (typeof a.isFormat === 'boolean') o.isFormat = a.isFormat;
  if (it.kind === 'code') {
    // 코드: 적용 범위 · 대상 시스템 · 코드값(저장과 같은 정규화 — 앞뒤 공백 정리). 빠지면 ‘코드값이 없음’ 같은 틀린 막음이 나온다(TPG6F05-05)
    const scope = str(a.scope)?.trim();
    if (scope === 'common' || scope === 'system') o.codeScope = scope;
    const sys = str(a.targetSystem)?.trim();
    if (sys) o.sys = sys;
    if (Array.isArray(a.values)) {
      o.vals = a.values
        .filter((v): v is { value: string; meaning?: unknown } => !!v && typeof v === 'object' && typeof (v as { value?: unknown }).value === 'string')
        .map((v) => ({ v: v.value.trim(), nm: typeof v.meaning === 'string' ? v.meaning.trim() : '' }));
    }
  }
  return o;
}

/** 반려되지 않은 항목(rejected = 반려 · 반려 표시 key)만 검사한다. curDom = 항목 key → 지금 도메인(변경 항목, needCurDom) */
export function checkBody(d: Pick<ApprovalDetail, 'id' | 'items'>, rejected: ReadonlySet<string>, curDom: Readonly<Record<string, string>> = {}): DictCheckRequest {
  return { docId: d.id, items: d.items.filter((it) => it.status !== 'rejected' && !rejected.has(it.key)).map((it) => toCheckItem(it, curDom[it.key])) };
}

/** 도메인이 필요한 종류 — 속성 용어만. 엔터티 용어는 도메인이 없다(ST-R06), 단어 · 도메인 · 코드도 없다 */
const HAS_DOM = new Set(['term']);
/**
 * 검사에 지금 도메인이 필요한 항목 — 반려되지 않은 용어 변경 중 도메인을 바꾸지 않은 것(after.dom 없음).
 * 이 항목의 지금 도메인은 사전 상세(dictionaryGetItem — relations.domain)에서 읽는다(TPG6F34-R1-02 · R2-02).
 */
export function needCurDom(d: Pick<ApprovalDetail, 'items'>, rejected: ReadonlySet<string>): ApprovalItem[] {
  return d.items.filter((it) => it.status !== 'rejected' && !rejected.has(it.key) && it.op === 'change' && !!it.itemId && HAS_DOM.has(it.kind) && !str(it.after?.dom));
}

/** 조회할 사전 용어 ID — 같은 항목은 한 번만(TPG6F34-R2-02) */
export function curDomIds(need: readonly ApprovalItem[]): string[] {
  return [...new Set(need.map((it) => it.itemId!))];
}

/**
 * 조회 결과(ID 순서 그대로, 받기 전 · 실패 = undefined 또는 null · 확정 못 함 = null) → 항목 key → 지금 도메인.
 * 하나라도 받는 중이거나 확정하지 못했으면(실패 · 200인데 도메인 이름 없음) null — 그 재검사는 검사 제외(TPG6F34-R2-01)
 */
export function curDomMap(need: readonly ApprovalItem[], ids: readonly string[], got: ReadonlyArray<string | null | undefined>): Record<string, string> | null {
  const by = new Map<string, string>();
  for (let i = 0; i < ids.length; i++) {
    const nm = got[i];
    if (!nm) return null;
    by.set(ids[i]!, nm);
  }
  const out: Record<string, string> = {};
  for (const it of need) {
    const nm = by.get(it.itemId!);
    if (!nm) return null;
    out[it.key] = nm;
  }
  return out;
}

/** 지금 도메인 조회 동시 상한 — 사전 상세 읽기와 같은 6건. 반려 표시 한 번에 수백 건이 한꺼번에 나가지 않게 한다(TPG6F34-R2-02) */
const domLimit = makeLimit(DETAIL_LIMIT);

/** 문서 항목마다 검사 결과(항목 순서 그대로) — null = 검사 결과 없음 */
export function toItemChecks(d: Pick<ApprovalDetail, 'items'>, rejected: ReadonlySet<string>, res: DictCheckResult | null): ItemCheck[] | null {
  if (!res) return null;
  const by = problemsByKey(res);
  return d.items.map((it) => {
    const skip = it.status === 'rejected' || rejected.has(it.key);
    const ps = skip ? [] : (by[it.key] ?? []);
    return { problems: blocking(ps).map((p) => p.msg), warns: warnings(ps).map((p) => p.msg), missing: !skip && !(it.key in by) };
  });
}

export interface DictCheckView {
  /** 항목 순서 그대로 — null = 결과 없음 */
  R: ItemCheck[] | null;
  /** 판정에 쓴 검수 기준 판(현재) */
  policyVer: number | null;
  /** 받는 중 */
  loading: boolean;
}
const NONE: DictCheckView = { R: null, policyVer: null, loading: false };

/** 진행 중 사전 문서의 현재 사전 기준 검사 — 문서 rev · 반려 표시가 바뀌면 다시 받는다 */
export function useDictCheck(d: ApprovalDetail | null | undefined, marks: Marks): DictCheckView {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const on = !!d && d.type === 'dict' && isLive(d.step);
  const rejected = new Set(on ? d.items.filter((it) => it.status === 'rejected' || marks[it.key] != null).map((it) => it.key) : []);
  const today = useToday();
  // 검사 API(POST /dictionary/check)는 신청 권한(dict.request)만 부를 수 있다(D-072) — 없으면 부르지 않고 ‘검사 제외’(TPG6F34-06)
  const canCheck = canNow(me, 'dict.request', today);
  // 반려 표시(아직 서버에 반려되지 않은 항목) — 서버 조회 재검사는 그 항목을 묶음에 넣고 돌린 값이라, 표시가 있으면 쓸 수 없다.
  // 반려 표시를 반영한 묶음으로 다시 검사한다(목업 approvals.html 415 · 471 · 644 withMarks). 결과를 못 받으면 옛 통과 표시를 지운다(TPG6F34-02)
  const marked = on && d.items.some((it) => it.status !== 'rejected' && marks[it.key] != null);
  // 서버가 상세에 조회 재검사(recheck)를 실어 주면 그것이 기준이다 — 검사 API는 권한이 좁아(D-072)
  // 최종 승인자 등 열람자가 부르면 403이 난다(MS-approvals-4).
  const fromDoc = on && !marked && d.recheck && 'items' in d.recheck ? recheckResult(d.recheck) : null;
  // 서버 검사로 보낼 변경 항목의 지금 도메인(상세 재검사처럼 원본 + 바뀐 칸 — TPG6F34-R1-02). 못 읽으면 검사하지 않는다(틀린 ‘도메인이 비어 있음’ 대신 검사 제외)
  // 항목마다 따로 조회(같은 항목 한 번 · 받은 값은 문서 rev 안에서 다시 쓴다) — 동시 6건까지, 나머지는 차례를 기다린다.
  // 반려 표시를 바꿔 빠진 항목의 조회는 react-query가 취소한다(signal) — 차례를 기다리던 조회는 시작하지 않는다
  const need = on && canCheck && !fromDoc ? needCurDom(d, rejected) : [];
  const ids = curDomIds(need);
  const meId = me.id;
  const docId = d?.id ?? '';
  const docRev = d?.rev ?? 0;
  const dq = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['approvals', 'cur-dom', meId, docId, docRev, id],
      retry: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        domLimit(async (): Promise<string | null> => {
          const r = await api.call('dictionaryGetItem', { path: { kind: 'term', id }, signal });
          // 실패(4xx · 5xx · 네트워크)는 성공값으로 캐시하지 않는다 — 오류로 두고 다음 반려 표시 변경 때 다시 조회한다(TPG6F34-R3-01)
          if (!r.ok) throw new Error(`cur-dom ${id}`);
          // 200인데 도메인 이름이 없음은 서버가 확정한 값이다 — 다시 물어도 같은 답이라 null을 캐시한다(검사 제외, TPG6F34-R2-01).
          // 문서 rev가 바뀌면 키가 바뀌어 다시 조회한다.
          return r.data.relations.domain?.name || null;
        }, signal),
    })),
  });
  // 반려 표시가 바뀌면 실패했던 지금 도메인 조회만 다시 한다(확정한 이름은 그대로 다시 쓴다 — TPG6F34-R3-01).
  // 지금 필요한 조회(active)만 · 받는 중인 조회는 끊지 않는다(cancelRefetch: false)
  const rejSig = [...rejected].sort().join('\n');
  useEffect(() => {
    void qc.refetchQueries({ queryKey: ['approvals', 'cur-dom', meId, docId, docRev], type: 'active', predicate: (x) => x.state.status === 'error' }, { cancelRefetch: false });
  }, [qc, meId, docId, docRev, rejSig]);
  const curDom = curDomMap(
    need,
    ids,
    dq.map((x) => (x.isError ? null : x.data)),
  );
  const body = on && curDom ? checkBody(d, rejected, curDom) : null;
  const q = useQuery<DictCheckResult | null>({
    queryKey: ['approvals', 'check', me.id, d?.id ?? '', d?.rev ?? 0, body ? JSON.stringify(body.items) : ''],
    enabled: canCheck && !fromDoc && !!body && body.items.length > 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryCheckItems', { body: body!, signal });
      return r.ok ? readCheckResult(r.data) : null;
    },
  });
  if (!on || !d) return NONE;
  // 키가 바뀌어 받는 중이면 앞 묶음 결과(placeholder 없음 — useQuery는 키별)를 쓰지 않는다
  const res = fromDoc ?? (canCheck ? (q.data ?? null) : null);
  return { R: toItemChecks(d, rejected, res), policyVer: res ? res.policyVer : null, loading: !fromDoc && canCheck && (q.isFetching || dq.some((x) => x.isFetching)) && !res };
}

/** 사전 문서 조회 재검사(ApprovalDetail.recheck) → 검사 결과 꼴 — 판 = 그 재검사에 쓴 오늘의 검수 기준 판 */
export function recheckResult(r: ApprovalRecheckDict): DictCheckResult {
  return {
    policyVer: r.rulesVer,
    blocking: r.items.some((x) => x.problems.some((p) => p.lvl === 'block')),
    results: r.items.map((x) => ({ key: x.key, problems: x.problems as DictCheckResult['results'][number]['problems'] })),
  };
}

/** 모델 문서 조회 재검사의 막음 수(목업 sumLine 640줄 ‘검사 실패 n건’ / ‘검사 통과’). 재검사가 없으면 null — 요약 줄에 검사 칸을 그리지 않는다 */
export function modelRecheckFails(d: Pick<ApprovalDetail, 'type' | 'recheck'>): number | null {
  return d.type === 'model' && d.recheck && 'model' in d.recheck ? d.recheck.model.block : null;
}
