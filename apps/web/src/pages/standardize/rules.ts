/**
 * 표준 맞추기(SC-34) 순수 규칙 — 주소 풀기 · 칩 · 할 일 · 기본 선택 · 처리 흐리게 · 일괄 줄 숫자 · 용어 신청 묶기 · was 비교 · 결과 · 실패 문구.
 * 판정(st · code · actions · proposal)은 서버 것만 쓴다 — 여기서는 고른 행의 수를 세고 값을 비교할 뿐 판정을 다시 하지 않는다(D-048 · 지시서).
 * 문구는 목업 standardize.html 그대로(줄 번호는 각 함수 주석).
 */
import { STD_JUDGE_LABEL, STD_JUDGE_TODO, type StdAlignAction, type StdAlignValues, type StdJudgeCounts, type StdJudgeState } from '@neodb/domain';
import type { DictRequestItem } from '@neodb/api-client';
import { rowKey, type StdAlignRow } from './port';
import { actorRefused } from '../../session/actor';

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

export const DIM_CAND = '후보 등록 권한이 없습니다';
export const DIM_REQUEST = '용어 신청 권한이 없습니다';

/** 처리 흐리게 이유 — 후보 등록 · 용어 신청은 dict.request */
export function actionDim(a: StdAlignAction, canRequest: boolean): string | null {
  if (a === 'cand_register' && !canRequest) return DIM_CAND;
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
    const p = picks.get(rowKey(r));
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

/**
 * 용어 신청 항목 — 같은 이름 + 약어는 한 번(U-13 · 목업 448줄). blank = 이름 · 약어가 빈 신청(올리지 않음 — F4-05).
 * dom = 사전 도메인 **이름**(F-659 — 신청 검사 rules dict-check가 사전 domain 항목 name과 비교한다). domNames = 도메인 id → 이름:
 * 주면 이름을 모르는 속성 용어는 noDom으로 빼고, 안 주면(건수만 셀 때) dom을 싣지 않는다 — id를 dom에 넣지 않는다.
 */
export function termRequestItems(
  list: ReadonlyArray<{ kind: 'entity' | 'attr'; name: string; phys: string; domainId: string | null }>,
  domNames?: ReadonlyMap<string, string>,
): { items: DictRequestItem[]; blank: number; noDom: string[] } {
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
    const dom = kind === 'term' && p.domainId ? domNames?.get(p.domainId) : undefined;
    if (kind === 'term' && (blank(p.domainId) || (domNames && blank(dom)))) {
      if (!noDom.includes(p.name)) noDom.push(p.name);
      continue;
    }
    const k = `${kind}|${p.name}|${p.phys}`;
    if (seen.has(k)) continue;
    seen.add(k);
    items.push({ key: `t${items.length + 1}`, kind, op: 'add', name: p.name, abbr: p.phys, ...(dom ? { dom } : {}) });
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

/**
 * 목록 당시 값 ↔ 첫 미리보기 was 차이(TP3018-01 · 목업 standardize.html 476 ~ 490 wcDiffAll — 승인 용어 [반영]).
 * 서버 첫 미리보기는 사라진 대상(gone)만 재검토로 주므로, 목록을 본 뒤 바뀐 대상은 여기서 찾는다.
 * 목록 행 칸이 모델 값과 같은 뜻인 필드만 견준다(이름 · 물리명 · 타입 · 길이 · 소수) — 목록의 s · termId · domainId · cand · doc은 판정 결과이거나
 * (진행 중 문서만 싣는 doc 등) 모델 값과 뜻이 달라 견주지 않는다. was에 없는 필드도 견주지 않는다. 빈 값 · null · 없음 · false는 같은 값(서버 norm과 같음)
 */
export function listWasDiff(row: Pick<StdAlignRow, 'name' | 'phys' | 't' | 'len' | 'scale'>, was: StdAlignValues): Partial<Record<keyof StdAlignValues, { before: unknown; after: unknown }>> | null {
  const norm = (v: unknown): unknown => (v === undefined || v === '' || v === false ? null : v);
  const out: Record<string, { before: unknown; after: unknown }> = {};
  for (const k of ['name', 'phys', 't', 'len', 'scale'] as const) {
    if (!Object.hasOwn(was, k)) continue;
    const a = norm(row[k]);
    const b = norm(was[k]);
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

/** 목록이 판정 생성 중(building)이라 요청을 보류했을 때의 알림 — 행을 삭제로 기록하지 않고 창은 그대로(R5-04) */
export const HOLD_TEXT = '판정을 만드는 중이라 보내지 않았습니다 — 판정이 끝나면 다시 누르세요';

/** 결과 flash(목업 463줄) — 빠진 행이 있으면 이름과 까닭을 3건까지(TP2504-03: 완료로 넘어가도 사유가 보이게) */
export function applyFlash(o: { applied: number; kept: number; confirmed: number; requested: number; docId: string | null; /** 후보로 등록한 발생 위치 수 */ cand?: number; excluded?: ReadonlyArray<{ label: string; why: string }> }): string {
  const ex = o.excluded ?? [];
  return (
    `표준 맞추기 — 적용 ${o.applied}건 · 재검토로 남김 ${o.kept}건${o.confirmed ? `(바뀐 대상 중 확인해 적용 ${o.confirmed}건)` : ''}` +
    (o.applied ? ' · 적용 직전 시점을 작업본 기록에 남겼습니다' : '') +
    (o.requested ? ` · 용어 신청 ${o.requested}건은 접수됨${o.docId ? `(${o.docId})` : ''}` : '') +
    (o.cand ? ` · 후보 발생 위치 ${o.cand}건 등록` : '') +
    (ex.length ? ` · 빠진 행: ${ex.slice(0, 3).map(excludedText).join(', ')}${ex.length > 3 ? ` 외 ${ex.length - 3}건` : ''}` : '')
  );
}

/** 칩 줄 오른쪽 분석 문구(목업 standardize.html 110줄) — 판(제정 차수)을 못 읽으면 차수 없이 */
export const analyzedText = (at: string, round: number | null): string => `분석 ${at} · 사전 기준 현재(${round !== null ? `제정 ${round}차 + ` : ''}승인 반영분)`;

/** ‘vN은/는’ — 숫자를 읽은 소리의 받침으로 고른다(일 · 삼 · 육 · 칠 · 팔 · 십 · 영 = 은, 이 · 사 · 오 · 구 = 는). BH-standardize-062 기대 ‘v1은’ */
export function verTopic(ver: number): string {
  const d = ver % 10;
  const has = d === 0 || [1, 3, 6, 7, 8].includes(d);
  return `v${ver}${has ? '은' : '는'}`;
}

/**
 * 화면에서 기록한 예외 · 비대상을 반영한 칩 수(BH-standardize-053 · 목업 287줄 ‘chip counts from the same rows’) — 서버 head.counts에서
 * 기록한 행의 원래 상태를 빼고 새 상태를 더한다(할 일 수도). 판정은 서버 것 그대로 — 기록은 아직 저장 전이라 화면에서만 센다
 */
export function chipCountsWith(c: StdJudgeCounts, rows: readonly Pick<StdAlignRow, 'itemId' | 'kind' | 'entityId' | 'st'>[], rec: ReadonlyMap<string, { st: 'ex' | 'na' }>): StdJudgeCounts {
  if (!rec.size) return c;
  const out = { ...c };
  for (const r of rows) {
    const x = rec.get(rowKey(r));
    if (!x || x.st === r.st) continue;
    out[r.st] -= 1;
    out[x.st] += 1;
    if (isTodo(r)) out.todo -= 1;
    if (isTodo({ st: x.st })) out.todo += 1;
  }
  return out;
}

/** 검토 모드(&audit=1&as=)를 같은 출처 링크에 이어 붙인다(목업 standardize.html 101 ~ 102줄 go) — 이미 as가 있거나 지금 주소에 없으면 그대로 */
export function keepAudit(href: string, search: string): string {
  const q = new URLSearchParams(search);
  const as = q.has('audit') ? q.get('as') : null;
  if (!as || /[?&]as=/.test(href)) return href;
  return `${href}${href.includes('?') ? '&' : '?'}audit=1&as=${encodeURIComponent(as)}`;
}

/** 결재 단계 이름(목업 app.js 209줄 STEP_NAME) */
export const STEP_NAME: Readonly<Record<string, string>> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인', done: '완료', withdrawn: '회수됨', rejected: '반려됨' };

/**
 * 적용 순간 잠김 문구(목업 437줄) — ‘지금은 적용할 수 없습니다 — <문서> <단계>. 선택은 그대로 두었습니다’, 작업 버전이 바뀌었으면 ‘작업 버전이 vN로 바뀜’.
 * now = 다시 읽은 지금 버전(문서 · 단계). 문서를 모르면 null(기본 문구를 쓴다)
 */
export function lockText(now: { docId: string | null; step: string | null; state: 'edit' | 'review' | 'confirmed'; ver: number } | null, ver: number): string | null {
  if (!now) return null;
  const tail = '. 선택은 그대로 두었습니다';
  if (now.state !== 'edit' && now.docId) return `지금은 적용할 수 없습니다 — ${now.docId} ${STEP_NAME[now.state === 'confirmed' ? 'done' : (now.step ?? '')] ?? '결재 중'}${tail}`;
  // 결재선 밖 사용자는 문서 번호를 볼 수 없다(null) — 그래도 버전 상태로 잠김(TPG6F06-06)
  if (now.state === 'review') return `지금은 적용할 수 없습니다 — 결재 중입니다${tail}`;
  if (now.state === 'confirmed') return `지금은 적용할 수 없습니다 — 확정본이라 고칠 수 없습니다${tail}`;
  if (now.state === 'edit' && now.ver !== ver) return `지금은 적용할 수 없습니다 — 작업 버전이 v${now.ver}로 바뀜${tail}`;
  return null;
}

/** 상태 · 권한 실패(목업 437줄 잠금 재확인 · liveRoleChanged) — 알림 + 조회 전용. 그 밖은 null */
export function stateFailure(status: number, e: { code: string; message: string }): { text: string; readOnly: true; quiet?: true } | null {
  // 행위자 거절은 잠김 · 확정본(409)이 아니다 — 셸이 안내(TP3003-02)
  if (actorRefused({ status, error: e })) return { text: '', readOnly: true, quiet: true };
  if (status === 409 && e.code === 'LOCK_HELD') return { text: '지금은 적용할 수 없습니다 — 결재 중입니다. 선택은 그대로 두었습니다', readOnly: true };
  if (status === 409 && e.code === 'CONFLICT_STATE') return { text: '지금은 적용할 수 없습니다 — 확정본이라 고칠 수 없습니다. 선택은 그대로 두었습니다', readOnly: true };
  if (status === 409 && e.code === 'CONFLICT_FROZEN') return { text: '지금은 적용할 수 없습니다 — 확정 신청이 처리 중입니다. 선택은 그대로 두었습니다', readOnly: true };
  if (status === 403 && e.code === 'FORBIDDEN_STALE_PERMISSION') return { text: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요', readOnly: true };
  if (status === 403 && (e.code === 'FORBIDDEN' || e.code === 'FORBIDDEN_SCOPE')) return { text: `지금은 적용할 수 없습니다 — ${e.message}`, readOnly: true };
  return null;
}
