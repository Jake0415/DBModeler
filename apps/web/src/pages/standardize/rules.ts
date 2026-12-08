/**
 * 표준 맞추기(SC-34) 순수 규칙 — 주소 풀기 · 칩 · 할 일 · 기본 선택 · 처리 흐리게 · 일괄 줄 숫자 · 용어 신청 묶기 · was 비교 · 결과 · 실패 문구.
 * 판정(st · code · actions · proposal)은 서버 것만 쓴다 — 여기서는 고른 행의 수를 세고 값을 비교할 뿐 판정을 다시 하지 않는다(D-048 · 지시서).
 * 문구는 목업 standardize.html 그대로(줄 번호는 각 함수 주석).
 */
import { STD_JUDGE_LABEL, STD_JUDGE_TODO, type StdAlignAction, type StdAlignValues, type StdJudgeCounts, type StdJudgeState } from '@neodb/domain';
import type { DictRequestItem } from '@neodb/api-client';
import type { StdAlignRow } from './port';

export type ChipKey = '' | 'todo' | StdJudgeState;

export interface StdSearch {
  area: string | null;
  ver: number | null;
  f: ChipKey;
  /** 맥락 엔터티 id(목업 39 ~ 41 · 104줄) */
  e: string;
  /** 맥락 속성 — 안정 id 또는 이름 */
  a: string;
  from: string | null;
  imp: string | null;
  redo: string | null;
  back: string | null;
}

/** 칩(목업 292줄) — [키, 이름]. 주소 f의 목업 값 apply = 사전에 있음 */
export const CHIPS: ReadonlyArray<readonly [ChipKey, string]> = [
  ['', '전체'],
  ['todo', '할 일(미준수)'],
  ...(['ok', 'okapply', 'comb', 'req', 'unreg', 'rule', 'ex', 'na'] as const).map((k) => [k, STD_JUDGE_LABEL[k]] as const),
];
const CHIP_KEYS: readonly string[] = CHIPS.map(([k]) => k);

/** 주소 f ↔ 칩 — 목업은 사전에 있음을 apply로 쓴다 */
export const urlF = (k: ChipKey): string => (k === 'okapply' ? 'apply' : k);
const chipOfUrl = (v: string | null): ChipKey => {
  const k = v === 'apply' ? 'okapply' : (v ?? '');
  return CHIP_KEYS.includes(k) ? (k as ChipKey) : '';
};

/** 돌아갈 주소 — 같은 출처 경로만(‘/’로 시작, ‘//’ · 역슬래시 · 스킴 없음) */
export function safeBack(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  return raw;
}

export function parseStdSearch(search: string): StdSearch {
  const q = new URLSearchParams(search);
  const verRaw = q.get('ver');
  const ver = verRaw !== null && /^\d+$/.test(verRaw) && Number(verRaw) > 0 ? Number(verRaw) : null;
  return {
    area: q.get('area') || null,
    ver,
    f: chipOfUrl(q.get('f')),
    e: q.get('e') ?? '',
    a: q.get('a') ?? '',
    from: q.get('from'),
    imp: q.get('imp'),
    redo: q.get('redo'),
    back: safeBack(q.get('back')),
  };
}

/** 칩 수 — 서버 head.counts(전체 = total, 할 일 = todo) */
export function chipCount(c: StdJudgeCounts, k: ChipKey): number {
  if (k === '') return c.total;
  if (k === 'todo') return c.todo;
  return c[k];
}

export const isTodo = (r: Pick<StdAlignRow, 'st'>): boolean => STD_JUDGE_TODO.includes(r.st);

export function rowMatches(r: Pick<StdAlignRow, 'st'>, k: ChipKey): boolean {
  if (k === '') return true;
  if (k === 'todo') return isTodo(r);
  return r.st === k;
}

/** 상태 모양(목업 247줄 ST) — 배지 색 · 행 색 */
export const ST_LOOK: Readonly<Record<StdJudgeState, { badge: string; row: string }>> = {
  ok: { badge: 'b-success', row: 'row-success' },
  okapply: { badge: 'b-success', row: 'row-success' },
  comb: { badge: 'b-info', row: 'row-info' },
  req: { badge: 'b-info', row: 'row-info' },
  unreg: { badge: 'b-warning', row: 'row-warning' },
  ex: { badge: 'b-ex', row: '' },
  na: { badge: '', row: 'row-mute' },
  rule: { badge: 'b-danger', row: 'row-warning' },
};

/** 기본 체크(목업 288줄) — 사전에 있음 · 맞출 수 있는 신청 중 */
export const defaultChecked = (r: StdAlignRow): boolean => r.actions.length > 0 && (r.st === 'okapply' || (r.st === 'req' && r.actions.includes('wait_term')));

export const DIM_CAND = '후보 등록은 준비 중입니다';
export const DIM_REQUEST = '용어 신청 권한이 없습니다';

/** 처리 흐리게 이유 — 후보 큐 API는 P3(D-055 ③), 용어 신청은 dict.request */
export function actionDim(a: StdAlignAction, canRequest: boolean): string | null {
  if (a === 'cand_register' || a === 'wait_prior') return DIM_CAND;
  if ((a === 'request_term' || a === 'decompose_request') && !canRequest) return DIM_REQUEST;
  return null;
}

/** 처리 기본값 — 서버 actions 중 흐리지 않은 첫 것(없으면 null — 고를 수 없음) */
export function firstAction(r: StdAlignRow, canRequest: boolean): StdAlignAction | null {
  return r.actions.find((a) => !actionDim(a, canRequest)) ?? null;
}

export interface Sel {
  action: StdAlignAction;
  why?: string;
}

const MODEL_ACTS: readonly StdAlignAction[] = ['apply_term', 'relink', 'wait_term', 'keep_ex', 'mark_na', 'request_term', 'decompose_request'];
export const isRequest = (a: StdAlignAction): boolean => a === 'request_term' || a === 'decompose_request';

/** 일괄 줄 미리보기(목업 334 ~ 353줄) — 고른 행의 수만 센다(판정 없음). left = 할 일 행 중 해결하지 않는 것 */
export function barSummary(rows: readonly StdAlignRow[], picks: ReadonlyMap<string, Sel>) {
  let mod = 0;
  let req = 0;
  let cand = 0;
  let phys = 0;
  let resolved = 0;
  for (const r of rows) {
    const p = picks.get(r.itemId);
    if (!p) continue;
    if (MODEL_ACTS.includes(p.action)) {
      mod++;
      if (isTodo(r)) resolved++;
    }
    if (isRequest(p.action)) req++;
    if (p.action === 'cand_register') cand++;
    const nx = r.proposal?.phys;
    if (['apply_term', 'relink', 'wait_term', 'request_term', 'decompose_request'].includes(p.action) && nx && r.phys && nx !== r.phys) phys++;
  }
  return { n: picks.size, mod, req, cand, left: rows.filter(isTodo).length - resolved, phys };
}

const blank = (v: string | null | undefined) => !v || !v.trim() || v.trim() === '—';

/** 용어 신청 항목 — 같은 이름 + 약어는 한 번(U-13 · 목업 448줄). blank = 이름 · 약어가 빈 신청(올리지 않음 — F4-05) */
export function termRequestItems(list: ReadonlyArray<{ kind: 'entity' | 'attr'; name: string; phys: string; domainId: string | null }>): { items: DictRequestItem[]; blank: number; noDom: string[] } {
  const seen = new Set<string>();
  const items: DictRequestItem[] = [];
  const noDom: string[] = [];
  let nBlank = 0;
  for (const p of list) {
    if (blank(p.name) || blank(p.phys)) {
      nBlank++;
      continue;
    }
    // TP2504-02: 테이블명 = 엔터티 용어(entity-term), 속성 = 용어(term — 도메인 필수, 승인 뒤 반영 단계가 요구)
    const kind = p.kind === 'entity' ? 'entity-term' : 'term';
    if (kind === 'term' && blank(p.domainId)) {
      if (!noDom.includes(p.name)) noDom.push(p.name);
      continue;
    }
    const k = `${kind}|${p.name}|${p.phys}`;
    if (seen.has(k)) continue;
    seen.add(k);
    items.push({ key: `t${items.length + 1}`, kind, op: 'add', name: p.name, abbr: p.phys, ...(kind === 'term' && p.domainId ? { dom: p.domainId } : {}) });
  }
  return { items, blank: nBlank, noDom };
}

/** 비교 필드 차이 — 두 was가 같이 가진 필드만(미리보기 처리마다 비교 필드가 다르다). 같으면 null */
export function wasDiff(was: StdAlignValues, now: StdAlignValues): Partial<Record<keyof StdAlignValues, { before: unknown; after: unknown }>> | null {
  const out: Record<string, { before: unknown; after: unknown }> = {};
  for (const k of Object.keys(was) as Array<keyof StdAlignValues>) {
    if (!(k in now)) continue;
    const a = was[k] ?? null;
    const b = now[k] ?? null;
    if (a !== b) out[k] = { before: a, after: b };
  }
  return Object.keys(out).length ? out : null;
}

/** 빠진 행의 까닭(결과 알림용 짧은 말 — TP2504-03). 키 = flow Excluded.why */
export const EXCLUDED_WHY: Record<string, string> = {
  gone: '삭제됨',
  changed: '그사이 바뀜 — 확인 안 함',
  not_allowed: '고를 수 없는 처리',
  no_term: '연결할 용어 없음',
  no_doc: '신청 문서 없음',
  no_why: '사유 없음',
};

const excludedText = (x: { label: string; why: string }) => `${x.label}(${EXCLUDED_WHY[x.why] ?? x.why})`;

/** 빠진 행 전부와 까닭 — 결과 알림의 [외 n건 보기]가 여는 글(TP2504-03) */
export function excludedAll(ex: ReadonlyArray<{ label: string; why: string }>): string {
  return `표준 맞추기 — 빠진 행 ${ex.length}건: ${ex.map(excludedText).join(', ')}`;
}

/** 남은 행이 0건이라 미리보기를 보내지 않았을 때의 알림 — 빠진 행 이름 · 까닭(TP2504-R4-01) */
export function emptyText(ex: ReadonlyArray<{ label: string; why: string }>): string {
  return `보낼 행이 없어 미리보기를 보내지 않았습니다 — 빠진 행 ${ex.length}건: ${ex.map(excludedText).join(', ')}`;
}

/** 요청 한 행의 사용자 입력 — 처리 방법 · 고른 용어 · 사유 · 신청 문서(TP2504-01) */
export interface PickInput {
  itemId: string;
  action: StdAlignAction;
  termId?: string;
  why?: string;
  docId?: string;
}

/**
 * 불변식 ‘요청은 보낼 때의 입력으로’의 대조(TP2504-01) — was(보낼 · 고른 때의 입력) 행마다 now(지금 입력)와 처리 방법 · 고른 용어 · 사유 · 신청 문서를
 * 비교해 다른 행 id. exact면 고른 행 모임도 같아야 한다(새로 고른 행 · 뺀 행). 적용 순서가 신청 행을 wait_term(+ 접수 문서)으로 바꾼 것은 같은 입력으로 본다.
 */
export function staleInputs(was: readonly PickInput[], now: readonly PickInput[], exact: boolean): string[] {
  const cur = new Map(now.map((p) => [p.itemId, p]));
  const bad = new Set<string>();
  for (const p of was) {
    const c = cur.get(p.itemId);
    if (!c) {
      bad.add(p.itemId);
      continue;
    }
    if (p.action === 'wait_term' && isRequest(c.action)) continue;
    if (p.action !== c.action || (p.termId ?? null) !== (c.termId ?? null) || (p.why ?? '') !== (c.why ?? '') || (p.docId ?? null) !== (c.docId ?? null)) bad.add(p.itemId);
  }
  if (exact) {
    const w = new Set(was.map((p) => p.itemId));
    for (const c of now) if (!w.has(c.itemId)) bad.add(c.itemId);
  }
  return [...bad];
}

/** 결과 flash(목업 463줄) — 빠진 행이 있으면 이름과 까닭을 3건까지(TP2504-03: 완료로 넘어가도 사유가 보이게) */
export function applyFlash(o: { applied: number; kept: number; confirmed: number; requested: number; docId: string | null; excluded?: ReadonlyArray<{ label: string; why: string }> }): string {
  const ex = o.excluded ?? [];
  return (
    `표준 맞추기 — 적용 ${o.applied}건 · 재검토로 남김 ${o.kept}건${o.confirmed ? `(바뀐 대상 중 확인해 적용 ${o.confirmed}건)` : ''}` +
    (o.applied ? ' · 적용 직전 시점을 작업본 기록에 남겼습니다' : '') +
    (o.requested ? ` · 용어 신청 ${o.requested}건은 접수됨${o.docId ? `(${o.docId})` : ''}` : '') +
    (ex.length ? ` · 빠진 행: ${ex.slice(0, 3).map(excludedText).join(', ')}${ex.length > 3 ? ` 외 ${ex.length - 3}건` : ''}` : '')
  );
}

/** 상태 · 권한 실패(목업 437줄 잠금 재확인 · liveRoleChanged) — 알림 + 조회 전용. 그 밖은 null */
export function stateFailure(status: number, e: { code: string; message: string }): { text: string; readOnly: true } | null {
  if (status === 409 && e.code === 'LOCK_HELD') return { text: '지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다', readOnly: true };
  if (status === 409 && e.code === 'CONFLICT_STATE') return { text: '지금은 적용할 수 없습니다 — 확정본이라 고칠 수 없습니다. 선택은 그대로 두었습니다', readOnly: true };
  if (status === 409 && e.code === 'CONFLICT_FROZEN') return { text: '지금은 적용할 수 없습니다 — 확정 신청이 처리 중입니다. 선택은 그대로 두었습니다', readOnly: true };
  if (status === 403 && e.code === 'FORBIDDEN_STALE_PERMISSION') return { text: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', readOnly: true };
  if (status === 403 && (e.code === 'FORBIDDEN' || e.code === 'FORBIDDEN_SCOPE')) return { text: `지금은 적용할 수 없습니다 — ${e.message}`, readOnly: true };
  return null;
}
