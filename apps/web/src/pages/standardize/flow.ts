/**
 * 적용 순서(목업 standardize.html 432 ~ 465줄을 서버 경로로 — D-055 ①, 설계 §13.1 316줄 동료 편집 보호):
 * ⓪ 용어 신청 행의 필수값 검사(이름 · 약어, 속성 용어는 도메인 — TP2504-02) — 비면 아무것도 보내지 않는다
 * ① 신청 행이 있으면 먼저 최신 미리보기 → 첫 미리보기 was와 비교: 바뀐 대상이 있으면 신청하지 않고 멈춤(재검토), 사라진 · 확인 안 한 행은 신청에서 뺀다(TP2504-03)
 * ② 남은 신청 행만 approvalsCreate 한 번(종류 · 이름 · 약어가 같으면 한 번 · U-13) — 행 ↔ 문서 id 대응을 이 창 동안 기억해 다시 신청하지 않는다
 * ③ 신청 행을 wait_term(+ 그 행의 docId)으로 바꿔 다시 미리보기 → 다시 비교
 * ④ stdAlignApply(basis · was = 최신 미리보기). 결과 불명(네트워크 · 5xx · 처리 중 멱등 충돌)이면 보낸 본문 + 키를 보관했다가 다음 시도에서 그대로 다시 보낸다(TP2504-04)
 * ⑤ 409 ALIGN_BASIS_CHANGED → 화면이 다시 미리보기하고 rebase로 바뀐 필드만 다시 확인받는다(TP2504-05) · 적용 0건 + 서버 재검토 → 재검토 표시.
 * 역할 · 잠금 재확인은 서버가 한다(미리보기 · 적용이 403 · 409로 답함) — 화면은 실패를 받아 알림 + 조회 전용으로 바꾼다.
 *
 * 불변식(수정 3 — 상태를 고치는 곳을 한 곳으로):
 * - ‘흐름 행 고정’(T-P2-504r — pin.ts): input.picks는 흐름 시작 때 잡은 행 전체의 깊은 사본에서 만든 것이고 보내는 본문은 언제나 여기서 만든다.
 *   미리보기 · 신청 · 적용을 보내기 직전마다 deps.check(사본 ↔ 최신 목록 · 지금 입력 깊은 비교)를 지난다 — 바뀌면 stale, 판정 생성 중이면 hold.
 *   (예외: 결과 불명 재시도는 TP2504-04대로 보관한 본문 · 키 그대로)
 * - ‘빠진 행은 사유가 보인다’(TP2504-03): 모든 미리보기는 seedReview(사라짐 → 재검토 gone, 건너뜀 → skips)를 지나고, 완료(done)에는 excludedOf(빠진 행 + 사유)를 싣는다.
 * - ‘확인은 칸 단위’(TP2504-05): 재검토 칸은 putChanged 하나로만 올리고, 확인은 (행, 칸) → 그 칸 서명. 칸 값이 또 바뀌면 그 칸만 미확인. 적용은 isConfirmed(모든 칸 확인) 행만.
 * - 목록에서 사라진 행(TP2504-R2-01)은 markGone으로 재검토(gone)에 올리고 미리보기 · 적용에 보내지 않는다.
 */
import type { ApprovalCreate } from '@neodb/api-client';
import type { StdAlignItemKind, StdAlignValues } from '@neodb/domain';
import { rowKey, type PortResult, type StdAlignApplyPick, type StdAlignPick, type StdAlignPreview, type StdAlignResult, type StdAlignRow, type JudgeBasis } from './port';
import { isRequest, listWasDiff, termRequestItems, wasDiff } from './rules';
import { identityEpochNow } from '../../session/sessionIdentity';

export interface FlowDeps {
  preview(picks: StdAlignPick[]): Promise<PortResult<StdAlignPreview>>;
  apply(basis: JudgeBasis, picks: StdAlignApplyPick[], key: string): Promise<PortResult<StdAlignResult>>;
  request(body: ApprovalCreate, key: string): Promise<PortResult<{ id: string }>>;
  /** 사전 도메인 id → 이름(신청 항목 dom — F-659). 없거나 못 읽으면 null */
  domName(id: string): Promise<string | null>;
  /** 보내기 직전마다 — 흐름 행 고정 규칙의 문(pin.ts pinGate: 사라진 행은 재검토 gone으로 올림). 통과면 null. 없으면 늘 통과 */
  check?(): FlowGate;
}

/** 보내기 직전 문의 답 — stale = 사본과 달라진 행(보내지 않음 · 다시 고르기), hold = 판정 생성 중(보류 — 삭제로 기록하지 않음), null = 통과 */
export type FlowGate = { kind: 'stale'; ids: string[] } | { kind: 'hold' } | null;

export type ReviewFields = Partial<Record<keyof StdAlignValues, { before: unknown; after: unknown }>>;
export interface ReviewEntry {
  itemId: string;
  kind: StdAlignItemKind;
  /** F-1212 — 대상 엔터티(속성 id는 엔터티 안에서만 고유). 상태 맵 열쇠는 rowKey(종류, 엔터티, 항목) */
  entityId: string;
  why: 'changed' | 'gone';
  fields?: ReviewFields;
  sig: string;
}

/** 한 적용 창 동안 이어지는 상태 — 행 맵의 열쇠는 모두 rowKey(종류, 엔터티, 항목 — F-1212 · TP6G7A2-01) */
export interface FlowState {
  /** 신청한 행 → 접수 문서 id */
  docs: Map<string, string>;
  /** 접수한 용어 신청 항목 수 */
  requested: number;
  /** ‘지금 값으로 확인’한 칸 — 행 → (칸 → 확인할 때의 그 칸 서명). 직접 고치지 말고 confirmField · confirmRow · isConfirmed로만(TP2504-05) */
  confirmed: Map<string, Map<string, string>>;
  review: Map<string, ReviewEntry>;
  /** 미리보기가 건너뛴(skip — gone 밖) 까닭 — 행 → 코드. seedReview가 미리보기마다 맞춘다(TP2504-03) */
  skips: Map<string, string>;
  /** 시도 서명 → Idempotency-Key */
  keys: Map<string, string>;
  /** 결과를 모르는 적용 — 다음 시도에서 이 본문 · 키 그대로 다시 보낸다 */
  pending: { basis: JudgeBasis; picks: StdAlignApplyPick[]; key: string; preview?: StdAlignPreview | null } | null;
  /** 키 · 결과 모름 본문을 만든 계정 정체 epoch(D-056) — 바뀌면 dropStaleKeys가 버린다(TP3003-03) */
  epoch: number;
}

export const newFlowState = (): FlowState => ({ docs: new Map(), requested: 0, confirmed: new Map(), review: new Map(), skips: new Map(), keys: new Map(), pending: null, epoch: identityEpochNow() });

/** 계정 정체가 바뀌었으면 앞 계정의 멱등 키 · 결과 모름 본문을 버린다 — 새 계정이 같은 키로 다시 보내지 않게(TP3003-03). 보내기 전에 부른다 */
export function dropStaleKeys(st: FlowState): void {
  const now = identityEpochNow();
  if (st.epoch === now) return;
  st.keys.clear();
  st.pending = null;
  st.epoch = now;
}

/** 완료에서 빠진 행과 까닭(gone = 삭제됨 · changed = 그사이 바뀜(확인 안 함) · 그 밖 = 서버 skip 코드) — TP2504-03 */
export interface Excluded {
  itemId: string;
  kind: StdAlignItemKind;
  entityId?: string;
  why: string;
}

/** 접수 문서 id(여럿이면 쉼표) — 알림용 */
export const docIdsOf = (st: FlowState): string | null => (st.docs.size ? [...new Set(st.docs.values())].join(', ') : null);

type Fail = Extract<PortResult<unknown>, { ok: false }>;
export type FlowOutcome =
  | { kind: 'done'; result: StdAlignResult; kept: number; confirmed: number; requested: number; docId: string | null; excluded: Excluded[] }
  /** 보내기 직전 입력이 보낼 본문과 달라 보내지 않음 — 그 행은 다시 고르기(TP2504-01) */
  | { kind: 'stale'; ids: string[] }
  /** 목록이 판정 생성 중(building)이라 보내지 않음 — 행을 삭제로 기록하지 않는다(R5-04) */
  | { kind: 'hold' }
  | { kind: 'review'; fresh: number; preview: StdAlignPreview }
  /** 신청 전 최신 미리보기에서 새로 건너뛴(skip) 신청 행 — 신청하지 않고 멈춤(적용 창이 사유를 보인다 — TP2504-03) */
  | { kind: 'skip'; n: number; preview: StdAlignPreview }
  | { kind: 'nothing'; kept: number }
  | { kind: 'basis' }
  | { kind: 'invalid'; blank: number; noDom: string[] }
  | { kind: 'fail'; stage: 'request' | 'preview' | 'apply'; status: number; error: Fail['error']; retry: boolean };

/** 키 순서와 무관한 값 서명(깊은 비교용) */
export const sigOf = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x));

/** 사라진 대상을 재검토(gone)에 올린다 — 확인할 수 없고 보내지도 않는다(TP2504-R2-01 목록에서 사라진 행도 여기로) */
export function markGone(st: FlowState, items: ReadonlyArray<{ itemId: string; kind: StdAlignItemKind; entityId?: string }>): void {
  for (const x of items) {
    const id = rowKey(x);
    st.review.set(id, { itemId: x.itemId, kind: x.kind, entityId: entityOf(x), why: 'gone', sig: 'gone' });
    st.confirmed.delete(id);
    st.skips.delete(id);
  }
}
const entityOf = (x: { itemId: string; kind: StdAlignItemKind; entityId?: string }): string => (x.kind === 'entity' ? x.itemId : (x.entityId ?? ''));

/** 모든 미리보기가 지나는 곳 — 사라진 대상(review · skip gone)은 재검토(gone)로, 그 밖의 건너뜀은 까닭(skips)으로 맞춘다(TP2504-03) */
export function seedReview(st: FlowState, p: StdAlignPreview): void {
  markGone(st, p.review.filter((r) => r.why === 'gone'));
  markGone(st, p.changes.filter((c) => c.skip === 'gone'));
  for (const c of p.changes) {
    if (c.skip === 'gone') continue;
    if (c.skip) st.skips.set(rowKey(c), c.skip);
    else st.skips.delete(rowKey(c));
  }
}

const fieldsOf = (e: ReviewEntry): Array<[string, unknown]> => {
  const xs = Object.entries(e.fields ?? {});
  return xs.length ? xs : [['*', null]];
};

/** 이 칸을 지금 값으로 확인했는가 — 확인할 때의 칸 서명과 지금 칸 서명이 같을 때만(TP2504-05) */
export function fieldConfirmed(st: FlowState, id: string, k: string): boolean {
  const e = st.review.get(id);
  if (e?.why !== 'changed') return false;
  const f = fieldsOf(e).find(([x]) => x === k);
  return !!f && st.confirmed.get(id)?.get(k) === sigOf(f[1]);
}

/** 행의 바뀐 칸이 모두 확인됐는가 — 적용에 넣는 유일한 조건(사라진 대상은 늘 false) */
export function isConfirmed(st: FlowState, id: string): boolean {
  const e = st.review.get(id);
  return e?.why === 'changed' && fieldsOf(e).every(([k]) => fieldConfirmed(st, id, k));
}

export function confirmField(st: FlowState, id: string, k: string, on: boolean): void {
  const e = st.review.get(id);
  const f = e?.why === 'changed' ? fieldsOf(e).find(([x]) => x === k) : undefined;
  if (!f) return;
  const m = new Map(st.confirmed.get(id) ?? []);
  if (on) m.set(k, sigOf(f[1]));
  else m.delete(k);
  st.confirmed.set(id, m);
}

/** 행 체크(목업 drawRev 한 줄 한 체크) — 지금 보이는 바뀐 칸을 모두 확인 / 모두 해제 */
export function confirmRow(st: FlowState, id: string, on: boolean): void {
  const e = st.review.get(id);
  if (e?.why === 'changed') for (const [k] of fieldsOf(e)) confirmField(st, id, k, on);
}

/**
 * 재검토 칸을 올리는 유일한 곳 — 이미 올린 칸은 덮지 않고 합친다(같은 칸이면 처음 전 값 → 지금 값). 칸마다 서명이 그대로면 그 칸 확인은 남고,
 * 달라진 칸만 미확인이 된다(확인은 칸 서명에 묶여 있으므로). 새로 바뀐 칸이 있으면 true
 */
function putChanged(st: FlowState, x: { itemId: string; kind: StdAlignItemKind; entityId?: string }, d: ReviewFields): boolean {
  const id = rowKey(x);
  const head = { itemId: x.itemId, kind: x.kind, entityId: entityOf(x) };
  const e = st.review.get(id);
  if (e?.why === 'gone') return false;
  // 어느 칸이 바뀌었는지 모르면(서버가 칸 없이 ‘바뀜’만 줌) 그 행의 칸을 모두 다시 확인받는다 — 칸 단위로 가를 근거가 없으므로
  if (!Object.keys(d).length) {
    st.confirmed.delete(id);
    if (e?.why !== 'changed') st.review.set(id, { ...head, why: 'changed', sig: sigOf({}) });
    return true;
  }
  const prev: ReviewFields = e?.why === 'changed' ? (e.fields ?? {}) : {};
  const merged: ReviewFields = { ...prev };
  for (const [k, v] of Object.entries(d) as Array<[keyof ReviewFields, { before: unknown; after: unknown }]>) merged[k] = prev[k] ? { before: prev[k]!.before, after: v.after } : v;
  const sig = sigOf(merged);
  if (e?.why === 'changed' && e.sig === sig) return false;
  st.review.set(id, { ...head, why: 'changed', fields: merged, sig });
  return true;
}

/** base(첫 미리보기) 대비 next에서 바뀐 대상을 재검토에 올린다 — 같은 차이(같은 서명)면 확인 상태를 그대로 둔다. 새로 올린 수 */
function compare(st: FlowState, base: StdAlignPreview, next: StdAlignPreview): number {
  seedReview(st, next);
  const by = new Map(base.changes.map((c) => [rowKey(c), c]));
  let fresh = 0;
  for (const c of next.changes) {
    if (c.skip === 'gone') continue;
    const f = by.get(rowKey(c));
    const d = f ? wasDiff(f.was, c.was) : null;
    if (d && putChanged(st, c, d)) fresh++;
  }
  return fresh;
}

/**
 * 목록 당시 값(rows — 흐름을 연 때의 목록 행 사본) 대비 첫 미리보기 was에서 바뀐 대상을 재검토에 올린다(TP3018-01 · 목업 standardize.html 476 ~ 490).
 * 서버 첫 미리보기는 gone만 재검토로 주므로 승인 용어 [반영]은 여기서 ‘목록을 본 뒤 바뀐 대상’을 찾는다 — 올린 행은 확인 전 적용에서 빠진다. 올린 수.
 * base = 목록을 받은 때 받아 둔 그 행의 원본 값(같은 처리의 미리보기 was — 목록에 없는 s · doc · cand를 알려고 · TP3018-R1-01).
 * ① 목록에 보이는 칸(이름 · 물리명 · 타입 · 길이 · 소수)은 늘 목록 행 값과 견준다 — 보관 값과 견주지 않는다(TP3018-R2-01: 목록 뒤 · 보관 전 변경은 보관 값도 새 값이라 놓친다).
 * ② 보관 값은 그 목록 칸이 목록 행 값과 같을 때만 목록과 같은 시점의 원본으로 인정하고, 그때만 나머지 칸(s · doc · cand 포함 — 목업 wcF ‘용어 적용’)을 견준다.
 * ③ 닫힌 쪽: 보관이 없거나(실패 · 못 받음) 그 행이 빠졌거나 ②로 무효면, 원본을 모르니 자동 반영하지 않고 칸 모를 ‘바뀜’으로 재검토에 올린다(① 차이가 있으면 그 칸으로)
 */
export function seedListDiff(st: FlowState, rows: ReadonlyMap<string, StdAlignRow>, p: StdAlignPreview, base?: ReadonlyMap<string, StdAlignValues> | null): number {
  let n = 0;
  for (const c of p.changes) {
    if (c.skip === 'gone') continue;
    const r = rows.get(rowKey(c));
    const b = base?.get(rowKey(c));
    const dl = r ? listWasDiff(r, c.was) : null;
    const same = !!r && !!b && !listWasDiff(r, b);
    const db = same ? wasDiff(b!, c.was) : null;
    const d = dl || db ? { ...db, ...dl } : same ? null : {};
    if (d && putChanged(st, c, d)) n++;
  }
  return n;
}

/** 고른 행 중 적용되지 않은 행과 까닭 — 재검토(gone · 확인 안 한 변경) · 미리보기 건너뜀(skips)에서 읽는다(TP2504-03) */
export function excludedOf(st: FlowState, picks: readonly StdAlignPick[], applied: ReadonlySet<string>): Excluded[] {
  return picks
    .filter((p) => !applied.has(rowKey(p)))
    .map((p) => {
      const e = st.review.get(rowKey(p));
      const why = e?.why === 'gone' ? 'gone' : (st.skips.get(rowKey(p)) ?? 'changed');
      return { itemId: p.itemId, kind: p.kind, ...(p.entityId !== undefined ? { entityId: p.entityId } : {}), why };
    });
}

/**
 * 기준이 바뀐 뒤(409 ALIGN_BASIS_CHANGED) 새 미리보기 — 직전 기준(first) 대비 바뀐 필드만 다시 확인받는다.
 * 이미 확인한 대상은 차이가 그대로면 확인을 유지, 보관한 결과 불명 시도는 버린다(기준이 달라졌으므로). 새로 올린 수
 */
export function rebase(st: FlowState, first: StdAlignPreview, next: StdAlignPreview): number {
  st.pending = null;
  return compare(st, first, next);
}

const included = (st: FlowState, id: string): boolean => !st.review.has(id) || isConfirmed(st, id);
const isGone = (st: FlowState, id: string): boolean => st.review.get(id)?.why === 'gone';
/** 사라진 대상(재검토 gone)을 뺀 picks — 보내는 모든 경로(창 열기 미리보기 · 적용 순서 · 기준 바뀜 자동 재미리보기)가 이 함수를 지난다(TP2504-R2-01) */
export const livePicks = <T extends { itemId: string; kind: StdAlignItemKind; entityId?: string }>(st: FlowState, picks: readonly T[]): T[] => picks.filter((p) => !isGone(st, rowKey(p)));

const failOf = (stage: 'request' | 'preview' | 'apply', r: Fail): FlowOutcome => ({ kind: 'fail', stage, status: r.status, error: r.error, retry: r.status === 0 || r.status >= 500 });
const reqRow = (p: StdAlignPick) => ({ kind: p.kind, name: p.proposal?.name ?? '', phys: p.proposal?.phys ?? '', domainId: p.proposal?.domainId ?? null });
const inProgress = (r: Fail) => r.status === 409 && r.error.code === 'CONFLICT_DUPLICATE' && (r.error.detail as { reason?: unknown } | undefined)?.reason === 'idempotency_in_progress';

async function sendApply(deps: FlowDeps, st: FlowState, basis: JudgeBasis, picks: StdAlignApplyPick[], key: string, preview: StdAlignPreview | null): Promise<PortResult<StdAlignResult>> {
  st.pending = { basis, picks, key, preview };
  const r = await deps.apply(basis, picks, key);
  if (r.ok || !(r.status === 0 || r.status >= 500 || inProgress(r))) st.pending = null;
  return r;
}

/** all = 화면이 고른 행 전부, sent = 이번에 보낸 적용 picks */
function afterApply(st: FlowState, r: PortResult<StdAlignResult>, preview: StdAlignPreview | null, all: readonly StdAlignPick[], sent: readonly StdAlignApplyPick[], confirmed: number): FlowOutcome {
  if (!r.ok) {
    if (r.status === 409 && r.error.code === 'ALIGN_BASIS_CHANGED') return { kind: 'basis' };
    return { ...failOf('apply', r), ...(inProgress(r) ? { retry: true } : {}) } as FlowOutcome;
  }
  const res = r.data;
  // 서버 재검토도 같은 곳(markGone · putChanged)으로 — 재미리보기 · 409 rebase와 같이 바뀐 칸만 미확인이 된다(TP2504-05, 행 전체 확인을 따로 지우지 않음)
  for (const x of res.review) {
    if (x.why === 'gone') markGone(st, [x]);
    else putChanged(st, x, x.fields ?? {});
  }
  if (!res.applied && res.review.length && preview) return { kind: 'review', fresh: res.review.length, preview };
  const back = new Set(res.review.map(rowKey));
  const applied = new Set(sent.map(rowKey).filter((id) => !back.has(id)));
  return { kind: 'done', result: res, kept: all.length - applied.size, confirmed, requested: st.requested, docId: docIdsOf(st), excluded: excludedOf(st, all, applied) };
}

export async function runApply(
  deps: FlowDeps,
  st: FlowState,
  input: { picks: StdAlignPick[]; first: StdAlignPreview; reqWhy: string; title: string; basket: string; area: string; newKey: () => string },
): Promise<FlowOutcome> {
  // ④' 결과 불명 시도 — 그대로 다시 보낸다(TP2504-04: 같은 본문 · 같은 키가 복구 조건이라 지금 입력으로 다시 만들지 않는다)
  if (st.pending) {
    const p = st.pending;
    const r = await sendApply(deps, st, p.basis, p.picks, p.key, p.preview ?? null);
    const confirmed = p.picks.filter((x) => st.review.get(rowKey(x))?.why === 'changed').length;
    // TP2504-R1-01: 재시도 응답이 적용 0건 + review여도 재검토로(보관한 미리보기로 창 유지)
    return afterApply(st, r, p.preview ?? input.first, input.picks, p.picks, confirmed);
  }
  /**
   * 보내기 직전마다 지나는 문(흐름 행 고정 규칙 — T-P2-504r): deps.check가 고정 사본과 최신 목록 · 지금 입력을 깊은 비교한다(사라진 행은 재검토 gone).
   * 바뀌었으면 stale, 판정 생성 중이면 hold. 보낼 picks는 언제나 input.picks(고정 사본에서 만든 것)에서 사라진 행만 뺀 것(livePicks), 0건이면 nothing(TP2504-R4-01).
   */
  const gate = (): StdAlignPick[] | FlowOutcome => {
    const g = deps.check?.() ?? null;
    if (g) return g;
    const live = livePicks(st, input.picks);
    return live.length ? live : { kind: 'nothing', kept: input.picks.length };
  };
  const out = (x: StdAlignPick[] | FlowOutcome): x is FlowOutcome => !Array.isArray(x);
  // 사라진 대상(미리보기 gone · 목록에서 사라짐)은 보내지 않는다 — 재검토로 남고 완료 결과에 사유로 보인다
  if (!livePicks(st, input.picks).length) return { kind: 'nothing', kept: input.picks.length };
  // ⓪ 신청 필수값
  const reqs = livePicks(st, input.picks).filter((p) => isRequest(p.action) && !st.docs.has(rowKey(p)));
  if (reqs.length) {
    // F-659: 신청 항목 dom은 사전 도메인 이름 — 제안 도메인 id를 한 번씩 이름으로 바꾼다(못 얻으면 그 행은 noDom)
    const domNames = new Map<string, string>();
    for (const id of new Set(reqs.map((p) => p.proposal?.domainId).filter((x): x is string => !!x))) {
      const nm = await deps.domName(id);
      if (nm) domNames.set(id, nm);
    }
    // TPFC1-02: 이름을 기다리는 사이 바뀐 행은 다시 고르기(stale) · 사라진 행은 뺀 뒤, 살아 있는 신청 행만 검증한다(T-P2-504r 행 고정 규칙)
    const cur = gate();
    if (out(cur)) return cur;
    const chk = termRequestItems(cur.filter((p) => isRequest(p.action) && !st.docs.has(rowKey(p))).map(reqRow), domNames);
    if (chk.blank || chk.noDom.length) return { kind: 'invalid', blank: chk.blank, noDom: chk.noDom };
    // ① 신청 전 최신 미리보기로 대상 확인
    const pre = await deps.preview(cur);
    if (!pre.ok) return failOf('preview', pre);
    const fresh = compare(st, input.first, pre.data);
    if (fresh) return { kind: 'review', fresh, preview: pre.data };
    // TP2504-03: 최신 미리보기에서 건너뛴(skip — gone · not_allowed 등) 행은 모두 신청에서 뺀다. 새로 건너뛴 신청 행이 있으면 사유를 보이려고 멈춘다
    const skipped = new Set(pre.data.changes.filter((c) => c.skip).map(rowKey));
    const firstSkip = new Map(input.first.changes.map((c) => [rowKey(c), c.skip] as const));
    const newSkip = reqs.filter((p) => { const c = pre.data.changes.find((x) => rowKey(x) === rowKey(p)); return !!c?.skip && c.skip !== 'gone' && firstSkip.get(rowKey(p)) !== c.skip; });
    if (newSkip.length) return { kind: 'skip', n: newSkip.length, preview: pre.data };
    // ② 남은 신청 행만 접수 — 접수 직전 문을 지난 사본 picks에서 고른다(R5-02: 미리보기 대기 중 제안이 바뀌었으면 문이 멈춤)
    const now = gate();
    if (out(now)) return now;
    const send = now.filter((p) => isRequest(p.action) && !st.docs.has(rowKey(p)) && included(st, rowKey(p)) && !skipped.has(rowKey(p)));
    if (send.length) {
      const { items } = termRequestItems(send.map(reqRow), domNames);
      const body: ApprovalCreate = { type: 'dict', basket: input.basket, area: input.area, title: input.title, why: input.reqWhy.trim(), items };
      const sig = `req:${sigOf(body)}`;
      const key = st.keys.get(sig) ?? input.newKey();
      st.keys.set(sig, key);
      const r = await deps.request(body, key);
      if (!r.ok) return failOf('request', r);
      for (const p of send) st.docs.set(rowKey(p), r.data.id);
      st.requested += items.length;
    }
  }
  // ③ 신청 행 → wait_term(접수한 행만 — 신청하지 않은 신청 행은 이번 적용에서 뺀다). 신청 전 미리보기에서 gone으로 확인된 행은 gate(livePicks)가 뺀다(TP2504-R2-01)
  const live = gate();
  if (out(live)) return live;
  const picks = live.flatMap((p): StdAlignPick[] => {
    if (!isRequest(p.action)) return [p];
    const doc = st.docs.get(rowKey(p));
    return doc ? [{ itemId: p.itemId, kind: p.kind, ...(p.entityId !== undefined ? { entityId: p.entityId } : {}), action: 'wait_term', docId: doc, ...(p.proposal ? { proposal: p.proposal } : {}) }] : [];
  });
  if (!picks.length) return { kind: 'nothing', kept: input.picks.length };
  const pr = await deps.preview(picks);
  if (!pr.ok) return failOf('preview', pr);
  const pv = pr.data;
  const fresh = compare(st, input.first, pv);
  if (fresh) return { kind: 'review', fresh, preview: pv };
  // ④ 적용 — 보내기 직전 마지막 문(R5-03: 재미리보기 대기 중 행이 바뀌었으면 멈춤). 본문은 ③에서 사본으로 만든 picks + 최신 미리보기 was
  const last = gate();
  if (out(last)) return last;
  const byId = new Map(picks.map((p) => [rowKey(p), p]));
  const go = pv.changes.filter((c) => !c.skip && byId.has(rowKey(c)) && included(st, rowKey(c)));
  const kept = input.picks.length - go.length;
  if (!go.length) return { kind: 'nothing', kept };
  const applyPicks: StdAlignApplyPick[] = go.map((c) => ({ ...byId.get(rowKey(c))!, was: c.was }));
  const sig = sigOf({ basis: pv.basis, picks: applyPicks });
  const key = st.keys.get(sig) ?? input.newKey();
  st.keys.set(sig, key);
  const r = await sendApply(deps, st, pv.basis, applyPicks, key, pv);
  const confirmed = go.filter((c) => st.review.get(rowKey(c))?.why === 'changed').length;
  return afterApply(st, r, pv, input.picks, applyPicks, confirmed);
}
