/**
 * 사전 엑셀 일괄 6단계(신청) · 들어온 길 배너(이어서 작업 · 반영본 확인 · 예시) — 화면 밖 규칙.
 * 목업 docs/ux/mockups/excel-import.html 466 ~ 531줄(배너 · 조회 전용 이유) · 934 ~ 1031줄(바구니 · plan · drawSubmit · 신청).
 * 요약표의 분류는 공용 rules dictBatchPlan(서버 신청 계획과 같은 함수), 결재 항목 · 막는 이유 · token은 서버 GET …/plan.
 */
import { dictBatchOverlapToast, dictBatchStateLabel, type DictBatchKind, type DictBatchStateLabel } from '@neodb/domain';
import { dictBatchPlan, type DictPlanRow } from '@neodb/rules';
import { STEP_NAME } from '../approvals/apprRules';
import { fmtAt } from '../audit/rows';
import type { BasketRow } from '../dictionary/request/basket';
import { RO_REASON } from './excelRules';
import { rowName, rowNo } from './review';
import type { DictBatch, DictBatchItem, DictBatchRow, DictBatchVerifyResult } from './types';

/* ---------- 6단계 요약(목업 drawSubmit 951줄) ---------- */

export const WHY_NEED = '사유를 입력해야 합니다';
export const STALE_BLOCK = '검증 뒤 기준이 바뀌었습니다 — [다시 검증] 후 신청하세요';
const NAMES_MAX = 30;

export interface SumRow {
  k: 'sub' | 'unuse' | 'hold' | 'err' | 'pick' | 'same';
  head: string;
  /** 머리 옆 굵게 쓸 말(신청 대상 · ‘(등록·변경)’) */
  tail: string;
  note: string;
  n: number;
  names: string;
  /** 30개를 넘을 때 끝까지 적은 목록(목업 drawSubmit nm — [모두 보기], F-1072). 넘지 않으면 '' */
  all: string;
}
export interface Summary {
  rows: SumRow[];
  /** 신청 대상 행 · 사용 중지 행 · 코드 그룹 수(코드값) */
  sub: number;
  unuse: number;
  groups: number;
  warn: DictBatchRow[];
  unuseNoWhy: number;
}

type PlanRow = DictPlanRow & { src: DictBatchRow };
const planRow = (r: DictBatchRow): PlanRow => ({
  n: r.n,
  r: r.r,
  st: r.st,
  itemId: r.itemId,
  itemVer: r.itemVer,
  curVer: null,
  values: r.values,
  choice: r.choice ?? null,
  pick: r.pick ?? null,
  unuseWhy: r.unuseWhy ?? null,
  src: r,
});

const listOf = (kind: DictBatchKind, rows: readonly DictBatchRow[]): string => rows.map((r) => `${rowNo(r)}행 ${rowName(kind, r)}`).join(', ');
/** ‘{행}행 {이름}’ 목록 — 30개까지, 넘으면 ‘외 n행’. 없으면 ‘—’ */
export function namesOf(kind: DictBatchKind, rows: readonly DictBatchRow[]): string {
  if (!rows.length) return '—';
  const head = listOf(kind, rows.slice(0, NAMES_MAX));
  return rows.length > NAMES_MAX ? `${head} 외 ${rows.length - NAMES_MAX}행` : head;
}

/** 신청 요약 — 공용 dictBatchPlan으로 나눈 행(목업 plan 944줄) */
export function summary(kind: DictBatchKind, all: readonly DictBatchRow[]): Summary {
  const p = dictBatchPlan(all.map(planRow));
  const src = (xs: readonly PlanRow[]) => xs.map((x) => x.src);
  const sub = src(p.sub);
  const unuse = src(p.unuse);
  const ex = src(p.ex);
  const errR = ex.filter((r) => r.st === 'err');
  const pickR = ex.filter((r) => r.st === 'pick');
  const sameR = ex.filter((r) => r.st !== 'err' && r.st !== 'pick');
  const groups = new Set(sub.map((r) => r.values.grp ?? '')).size;
  const nm = (xs: readonly DictBatchRow[]) => ({ n: xs.length, names: namesOf(kind, xs), all: xs.length > NAMES_MAX ? listOf(kind, xs) : '' });
  const rows: SumRow[] = [
    { k: 'sub', head: '신청 대상', tail: '(등록·변경)', note: kind === 'code' ? `결재 항목 ${groups}건 — 코드 그룹 하나가 결재 항목 하나` : '', ...nm(sub) },
    { k: 'unuse', head: '사용 중지 신청', tail: '', note: '', ...nm(unuse) },
    { k: 'hold', head: '보류', tail: '', note: '다른 신청이 끝난 뒤 업로드 이력에서 다시 검증', ...nm(src(p.hold)) },
    { k: 'err', head: '오류로 제외', tail: '', note: '결과 검토에서 고치면 신청에 들어감', ...nm(errR) },
    ...(pickR.length ? [{ k: 'pick' as const, head: '후보 미선택으로 제외', tail: '', note: '', ...nm(pickR) }] : []),
    { k: 'same', head: '변경 없음', tail: '', note: '동일 · 같은 내용 결재 중 · 현재 값 유지 · 빠짐 무시', ...nm(sameR) },
  ];
  return { rows, sub: sub.length, unuse: unuse.length, groups, warn: sub.filter((r) => !!r.warn), unuseNoWhy: p.unuseNoWhy };
}

/** [신청] 단추 글(목업 render 984줄) — 코드값은 ‘n행(결재 항목 m) 신청’ */
export const submitLabel = (kind: DictBatchKind, s: Pick<Summary, 'sub' | 'unuse' | 'groups'>): string =>
  kind === 'code' ? `${s.sub}행(결재 항목 ${s.groups + s.unuse}) 신청` : `${s.sub + s.unuse}건 신청`;

/** 신청을 막는 이유 하나(목업 blk 996줄 → 서버 plan.blocks → 사유 칸). 없으면 '' */
export function submitBlock(c: { stale: boolean; unuseNoWhy: number; n: number; warnN: number; acked: boolean; server: readonly string[]; why: string }): string {
  if (c.stale) return STALE_BLOCK;
  if (c.unuseNoWhy) return '사용 중지 신청 행의 사유를 입력하세요(결과 검토 단계)';
  if (c.n === 0) return '신청할 행이 없습니다';
  if (c.warnN && !c.acked) return '경고 행을 확인했다고 표시하세요';
  if (c.server[0]) return c.server[0];
  if (!c.why.trim()) return WHY_NEED;
  return '';
}

/** 경고 확인 체크박스 글(목업 968줄) */
export const ackText = (kind: DictBatchKind, warn: readonly DictBatchRow[]): string =>
  `경고 ${warn.length}건을 확인했습니다 — ${warn.map((r) => `${rowNo(r)}행 ${rowName(kind, r)}: ${r.warn ?? ''}`).join(' · ')}`;

/** 자기 승인 안내(목업 964줄) — 결재 정책을 못 읽으면(null) 기본값(허용 — 계약 approvalsGetPolicy ver 0) */
export function selfNote(selfAppr: boolean | null): string {
  return selfAppr === false
    ? 'DA 역할이 있지만 <b>자기 승인이 비허용</b>으로 설정돼 있어, 이 문서는 다른 DA가 승인합니다.'
    : 'DA 역할도 있어 이 문서를 직접 승인하면 <b>자기 승인</b>입니다(사유 필수 · 감사 로그에 남음). 건수가 많으면 기관 담당자 최종 승인을 권장합니다.';
}

/** 결재선 마지막 단계(목업 499줄 — 기관 설정 사전 최종 승인). null = 아직 모름(목업 기본 그대로) */
export function finalStep(final: boolean | null): { name: string; cap: string; skip: boolean } {
  return final === false ? { name: '최종 승인 없음', cap: 'DA 승인으로 완료(기관 설정)', skip: true } : { name: '최종 승인', cap: '기관 담당자 · 기관 설정 사용 중', skip: false };
}

/* ---------- 바구니로 보내기(목업 934줄 · DX-16) ---------- */

export const BASKET_EMPTY = '바구니에 담을 정상 행이 없습니다';
export const basketToast = (a: number, s: number): string => `바구니에 ${a}건 담음(중복 ${s}건 제외)`;

/** 바구니 변경 칸 이름(사전 신청 values.ts fieldAfter가 읽는 이름) */
const CHG_LABEL: Readonly<Record<DictBatchKind, Readonly<Record<string, string>>>> = {
  term: { name: '용어명', abbr: '영문약어명', dom: '도메인', desc: '설명' },
  word: { name: '단어명', abbr: '영문약어명', eng: '영문명', desc: '설명' },
  domain: { name: '도메인명', desc: '설명' },
  code: {},
};

/**
 * 결재 항목(서버 plan.items) → 바구니 행. 출처 ‘엑셀 {파일} · {ID} {행}행’.
 * 변경은 그 행의 현재 사전 값(old) → 파일 값을 바뀐 칸으로(목업 rowItem). byRow = 파일 행 번호(r) → 행
 */
export function basketRows(kind: DictBatchKind, items: readonly DictBatchItem[], byRow: ReadonlyMap<number, DictBatchRow>, file: string, no: string): BasketRow[] {
  return items.map((it) => {
    const from = `엑셀 ${file} · ${no} ${it.rows.join(',')}행`;
    const base: BasketRow = { key: `x-${no}-${it.key}`, kind, op: it.op, name: it.name, from };
    if (it.id) base.id = it.id;
    if (it.ver != null) base.ver = it.ver;
    if (it.op === 'retire') return { ...base, ...(it.why ? { why: it.why } : {}) };
    // 코드값 · 순번은 사전 바구니가 신청 본문으로 보내는 모양(BasketRow.codeVals → values.ts afterOf의 values)으로(TP3106-04)
    const codeVals = it.vals?.length ? it.vals.map((v) => ({ value: v.v, meaning: v.nm, sort: v.ord })) : null;
    const valsText = it.vals?.map((v) => `${v.v} ${v.nm}`).join(', ') ?? '';
    if (it.op === 'add') {
      const vals: Record<string, string> = {};
      if (it.eng) vals.eng = it.eng;
      if (it.desc) vals.desc = it.desc;
      if (valsText) vals.vals = valsText;
      return { ...base, ...(it.abbr ? { abbr: it.abbr } : {}), ...(it.dom ? { dom: it.dom } : {}), ...(it.parts ? { parts: [...it.parts] } : {}), ...(Object.keys(vals).length ? { vals } : {}), ...(codeVals ? { codeVals } : {}) };
    }
    // 기존 코드 그룹의 변경 = 코드값 목록(바구니에는 ‘코드값’ 칸 하나로 보이고, 신청 값은 codeVals)
    if (codeVals) return { ...base, chg: { 코드값: ['', valsText] as const }, codeVals };
    const row = byRow.get(it.rows[0] ?? -1);
    const chg: Record<string, readonly [string, string]> = {};
    const now = (row?.values ?? {}) as Record<string, string | undefined>;
    const old = (row?.old ?? {}) as Record<string, string | undefined>;
    for (const [f, label] of Object.entries(CHG_LABEL[kind])) {
      const after = (it as unknown as Record<string, string | undefined>)[f] ?? now[f];
      if (after != null && old[f] != null && after !== old[f]) chg[label] = [old[f] ?? '', after];
    }
    return { ...base, chg };
  });
}

/* ---------- 신청 실패(목업 next 1010 ~ 1026줄 · 계약 409) ---------- */

const RETRY = ' 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요';
/** 409 DICT_BATCH_CHANGED(policy · dict) — 화면을 연 사이 기준이 바뀜(BH-122) */
export const changedToast = (d: { what: string; from?: number; to?: number }): string =>
  d.what === 'policy' ? `검증한 뒤 검수 기준이 v${d.from ?? '?'} → v${d.to ?? '?'}로${RETRY}` : `검증한 뒤 사전이${RETRY}`;
/**
 * 409 DICT_BATCH_CHANGED + detail.overlap(검증 뒤 진행 중인 다른 신청과 겹침 — 계약 DictBatchOverlap, BH-excel-import-124 · F-1600):
 * 토스트 글(domain dictBatchOverlapToast — 목업 1027줄)과 결과 검토에서 열 행(겹친 행 중 번호가 가장 앞). overlap이 없으면 null
 */
export function overlapOf(code: string, detail: unknown): { row: number; toast: string } | null {
  if (code !== 'DICT_BATCH_CHANGED' || !detail || typeof detail !== 'object') return null;
  const ov = (detail as { overlap?: unknown }).overlap;
  if (!Array.isArray(ov)) return null;
  const list = ov.filter((x): x is { n: number; name: string } => !!x && typeof x.n === 'number' && typeof x.name === 'string').sort((a, b) => a.n - b.n);
  if (!list.length) return null;
  return { row: list[0]!.n, toast: dictBatchOverlapToast(list.map((x) => x.name)) };
}
/** 다른 탭에서 이 묶음이 바뀜(BH-125) */
export const tabChangedToast = (no: string, state: DictBatchStateLabel): string => `${no}가 다른 탭에서 바뀌었습니다(${dictBatchStateLabel(state)}) — 이 탭의 내용은 저장하지 않았습니다. 새로고침하세요`;
/** 다른 탭에서 사용자가 바뀜(BH-126) */
export const actorChangedToast = (name: string): string => `다른 탭에서 사용자가 바뀌었습니다(지금 ${name}) — 새로고침한 뒤 다시 처리하세요`;
/** 일괄 보정의 앞 요청은 저장되고 뒤 요청이 다른 탭 변경(409)으로 막힘 — 저장된 행 안내(head) + 충돌 안내(BH-125 · TP3106-R1-03) */
export const tabChangedPartToast = (head: string, no: string, state: DictBatchStateLabel): string => `${head}. ${no}가 다른 탭에서 바뀌었습니다(${dictBatchStateLabel(state)}) — 새로고침하세요`;
/** 일부만 저장된 뒤 충돌 — 하단 저장 표시 */
export const savedPart = (n: number, why: '다른 탭 변경' | '사용자 바뀜' | '검수 기준 바뀜'): string => `일부 저장(${n}행) · ${why}`;
/** 사용자 바뀜 뒤 처리 막힘(조회 전용 사유 — 목업 liveCan: 새로고침할 때까지) */
export const ACTOR_GONE = '다른 탭에서 사용자가 바뀌었습니다 — 새로고침한 뒤 다시 처리하세요';
export const SAVED_TAB = '저장 안 함 · 다른 탭 변경';
export const SAVED_ACTOR = '저장 안 함 · 사용자 바뀜';
export const SAVED_POLICY = '저장 안 함 · 검수 기준 바뀜';
/**
 * 신청 409 CONFLICT_STATE(detail.reason = recheck_blocked — BH-excel-import-123 · 조각 DictBatchRecheckBlocked): 결재 재검사에서 막힐 항목의 행을 서버가 오류로 저장했다.
 * 화면은 5단계 오류 필터로 열고 domain dictBatchRecheckToast(detail — 건수 count · 행 수 rowCount)를 띄운다
 */
export const isRecheckBlocked = (code: string, detail: unknown): boolean =>
  code === 'CONFLICT_STATE' && !!detail && typeof detail === 'object' && (detail as { reason?: unknown }).reason === 'recheck_blocked';
/** 한 행 고치기 409 CONFLICT_STATE(detail.reason = policy) — 몇 행만 새 기준으로 판정하지 않는다. 묶음 전체를 다시 검증 */
export const policyMovedToast = (d: { from?: number; to?: number }): string => `검증한 뒤 검수 기준이 v${d.from ?? '?'} → v${d.to ?? '?'}로 바뀌었습니다 — [다시 검증]한 뒤 고치세요`;
/** 보류가 풀리며 서버가 묶음을 스스로 다시 읽는 중(detail.status = reading) */
export const REREADING = '기준이 바뀌어 이 묶음을 다시 검증하고 있습니다 — 끝나면 새 결과를 보여 줍니다';
export const REVALIDATED = '현재 기준으로 다시 검증했습니다 — 고친 값은 유지';

/** 다시 검증 배너(목업 530줄) — 검수 기준 판은 서버 stale 문장에서(vX → vY) */
export function staleBanner(s: { what: 'policy' | 'dict'; msg: string }): string {
  const m = /v(\d+) → v(\d+)/.exec(s.msg);
  const what = s.what === 'dict' ? '사전이' : m ? `검수 기준이 v${m[1]} → v${m[2]}로` : '검수 기준이';
  return `<b>다시 검증하세요</b> — 이 묶음을 검증한 뒤 ${what} 바뀌었습니다. 화면에서 고친 값은 그대로 두고 현재 기준으로 다시 검증합니다.`;
}

/* ---------- 들어온 길(목업 466 ~ 529줄) ---------- */

/** new = 새 업로드 · demo = ?step= 예시 · missing = 없는 · 볼 수 없는 · 빈 ID · resume = ?resume= · verify = ?verify= */
export type Entry = { kind: 'new' } | { kind: 'demo' } | { kind: 'missing'; id: string } | { kind: 'resume'; b: DictBatch; mine: boolean } | { kind: 'verify'; b: DictBatch; v?: VerifyState };
/** 반영본 확인 상태 — 서버가 견준 결과(ok) · 견주는 중 · 비교할 행 없음(409 noRows — partial = 볼 수 없어 뺀 행뿐) · 반영 완료가 아님(409) · 실패. 없으면 확인을 요청하지 않음(올린 사람이 아님 · 신청 권한 없음) */
export type VerifyState = { st: 'wait' } | { st: 'ok'; r: DictBatchVerifyResult } | { st: 'none'; partial?: boolean } | { st: 'notDone' } | { st: 'fail'; text: string };
/** 배너에 적는 다른 행 수 */
const VERIFY_ROWS = 10;

const lastDoc = (b: DictBatch) => b.docs[b.docs.length - 1] ?? null;
const LIVE = ['da', 'biz', 'final', 'done'];
/** 신청된 묶음(결재 중 · 반영 완료) — 조회 전용 */
export const frozenOf = (b: DictBatch): boolean => LIVE.includes(lastDoc(b)?.step ?? '');

/** 조회 전용 이유(목업 roReason 512줄) — 쓸 수 있으면 '' */
export function roReasonOf(e: Entry, canReq: boolean): string {
  if (e.kind === 'missing') return '찾을 수 없는 업로드';
  if (e.kind === 'demo' || e.kind === 'verify') return '예시 화면이라 저장하지 않습니다';
  if (e.kind === 'resume' && frozenOf(e.b)) return '신청된 묶음은 조회 전용입니다';
  if (e.kind === 'resume' && !e.mine) return '다른 사람이 올린 묶음이라 열람만 할 수 있습니다';
  return canReq ? '' : RO_REASON;
}

export interface EntryBanner {
  tone: 'info' | 'warning' | 'danger' | 'success';
  html: string;
  /** 찾을 수 없음: [업로드 이력] · [새 업로드] */
  links: Array<'uploads' | 'new'>;
  /** 반영본 확인에서 다른 행(글 그대로) */
  rows?: string[];
  /** 다음 단계 안내(모델 엑셀 가져오기 — model.edit 있을 때만, BH-139) */
  model: string | null;
}

/** 들어온 길 배너(목업 516 ~ 528줄). 새 업로드면 null. modelEdit = 모델 편집 권한 */
export function entryBanner(e: Entry, modelEdit: boolean): EntryBanner | null {
  if (e.kind === 'new') return null;
  if (e.kind === 'missing')
    return { tone: 'danger', html: `<b>${e.id}</b> 업로드를 찾을 수 없거나 열람 권한이 없습니다. 새 업로드는 1단계부터 시작하세요 — 이 화면은 아무것도 저장하지 않습니다.`, links: ['uploads', 'new'], model: null };
  if (e.kind === 'demo') return { tone: 'info', html: '<b>예시 화면</b> — 주소로 바로 연 결과 화면이라 저장하지 않습니다. 실제 작업은 1단계부터 하세요.', links: [], model: null };
  const b = e.b;
  const d = lastDoc(b);
  const ready = '사전이 준비됐습니다 — 이제 모델을 가져오세요.';
  if (e.kind === 'verify') {
    const done = d?.step === 'done';
    const model = done && modelEdit ? ready : null;
    if (!done) return { tone: 'danger', html: `<b>${b.no}</b>는 아직 반영 완료된 묶음이 아닙니다(${d ? STEP_NAME[d.step] : '신청 없음'}) — 반영본 확인은 최종 승인 뒤에 할 수 있습니다.`, links: [], model };
    // 견준 결과는 서버 것(dictBatchVerify — T-P3-903)만 — 화면이 비교를 지어내지 않는다
    const v = e.v;
    // 묶음을 읽은 뒤 상태가 바뀌었다(서버 409) — 화면이 읽어 둔 단계를 적지 않는다
    if (v?.st === 'notDone') return { tone: 'danger', html: `<b>${b.no}</b>는 아직 반영 완료된 묶음이 아닙니다 — 반영본 확인은 최종 승인 뒤에 할 수 있습니다. 화면을 다시 열어 상태를 확인하세요.`, links: [], model: null };
    const head = (n: number) => `<b>반영본 재업로드 확인</b> — ${b.no}의 반영본(${d.id} 반영 ${n}행)을 현재 사전과 칸 단위로 비교했습니다.`;
    if (v?.st === 'ok') {
      const { total, diff, rows, partial } = v.r;
      // 모두 같아도 볼 수 없는 행을 빼고 견준 것이면 완료라고 하지 않는다 — 앞서 왕복 완료로 적힌 묶음도(F-1218)
      if (!diff && (partial || !v.r.batch.roundTripAt))
        return {
          tone: 'warning',
          // F-1241(TP3052-04): partial 없이 기록도 없으면 같은 키 재생(앞선 확인의 응답) — 볼 수 없는 행을 뺐다고 하지 않고 다시 확인하게 한다
          html: `${head(total)} 견준 ${total}행은 모두 같지만 <b>${v.r.batch.roundTripAt ? '나머지 행이 지금도 같은지는 알 수 없습니다' : '왕복 완료로 기록하지 않았습니다'}</b> — ${partial ? '볼 수 없는 행은 빼고 견줬습니다.' : '앞선 확인 결과를 다시 보였습니다 — 화면을 다시 열어 다시 확인하세요.'}`,
          links: [],
          model,
        };
      if (!diff) return { tone: 'success', html: `${head(total)} <b>${total}행 모두 동일 → 왕복 완료.</b>`, links: [], model };
      const lines = rows.slice(0, VERIFY_ROWS).map((x) => `${x.r ?? x.n}행 ${x.name} — ${x.why}`);
      return { tone: 'warning', html: `${head(total)} <b>${diff}행이 현재 사전과 다릅니다</b> — 반영 뒤 사전이 다시 바뀌었습니다. 왕복 완료로 기록하지 않습니다. 최신 편집용 엑셀을 다시 내려받으세요.${partial ? ' 볼 수 없는 행은 빼고 견줬습니다.' : ''}`, links: [], rows: diff > lines.length ? [...lines, `외 ${diff - lines.length}행`] : lines, model };
    }
    if (v?.st === 'wait') return { tone: 'info', html: `<b>${b.no}</b> — 반영본을 현재 사전과 견주는 중입니다.`, links: [], model };
    if (v?.st === 'fail') return { tone: 'danger', html: `<b>${b.no}</b> — ${v.text}`, links: [], model };
    // 확인을 요청하지 않은 사람 — 서버가 앞서 기록한 시각만. 지금도 같은지 · 몇 행인지는 모른다
    if (!v && b.roundTripAt) return { tone: 'info', html: `<b>${b.no}</b> — 지난 확인 ${fmtAt(b.roundTripAt)}에 왕복 완료로 기록했습니다. 지금 사전과 같은지는 이 묶음을 올린 사람이 다시 확인합니다.`, links: [], model };
    if (!v) return { tone: 'info', html: `<b>${b.no}</b> — 반영본 확인은 이 묶음을 올린 사람만 할 수 있습니다.`, links: [], model };
    if (v.partial) return { tone: 'warning', html: `<b>${b.no}</b> — 연결 신청 ${d.id}의 반영 행 중 지금 볼 수 있는 행이 없어 비교하지 않았습니다. 왕복 완료로 기록하지 않습니다.`, links: [], model };
    return { tone: 'danger', html: `<b>${b.no}</b> — 연결 신청 ${d.id}에 제출 행 상세가 없어 행 단위로 비교할 수 없습니다. 왕복 완료로 기록하지 않습니다.`, links: [], model };
  }
  if (frozenOf(b)) {
    const model = modelEdit ? (d!.step === 'done' ? ready : '사전이 준비되면(승인 뒤) 모델을 가져오세요.') : null;
    return { tone: 'info', html: `<b>${b.no} · ${b.fileName}</b> — ${d!.id} ${STEP_NAME[d!.step]}. <b>신청된 묶음은 조회 전용</b>입니다(결재 문서 내용을 바꾸지 않음). 보완하려면 반려·회수 뒤에 다시 여세요.`, links: [], model };
  }
  if (!e.mine) return { tone: 'info', html: `<b>${b.no}</b> — ${b.byName}이 올린 묶음이라 열람만 할 수 있습니다.`, links: [], model: null };
  return {
    tone: d ? 'warning' : 'info',
    html: `<b>${b.no} · ${b.fileName}</b> 이어서 작업${d ? ` — ${d.id} ${STEP_NAME[d.step]}: 보완해서 다시 신청하면 <b>새 신청번호</b>가 만들어집니다` : ''}`,
    links: [],
    model: null,
  };
}
