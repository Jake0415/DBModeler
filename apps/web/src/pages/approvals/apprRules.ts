/**
 * 결재함(SC-20) · 문서 상세(PN-21) 순수 함수 — 목업 docs/ux/mockups/approvals.html.
 * - 상자: BOX 186 ~ 190줄 · hasQueue 204줄(appr.da · appr.biz · appr.final — 위임받은 대리인 포함, 아래 hasQueue 주석) · 기본 상자 205 · 965줄(DEF_BOX) · drawBoxes 246줄
 * - 주소: syncUrl 966줄(box · q · type · step · sel — doc= 는 sel의 옛 이름, new · dup은 처음 열 때만)
 * - 결재선: line() 342 ~ 366줄, 바닥: panel() 702 ~ 712줄, 실행 실패: act() 867 ~ 880줄
 * 문서별 버튼은 서버 상세의 actions(202가 apprTransition으로 계산)를 그대로 따른다 — 화면에서 전이 판정을 다시 하지 않는다.
 * 역할 판정(대기함 · ‘내 역할로는 조회만 가능’)은 canUser(@neodb/rules) 하나로(session/access canNow).
 */
import type { ApiError, ApprovalCommon, ApprovalDetail, ApprovalHistoryEntry, ApprovalLineStep, ApprovalStep, ApprovalSummary, Me } from '@neodb/api-client';
import { APPR_REASON_MAX, APPR_REASON_MIN, ROLE_NAME, formatMessage } from '@neodb/domain';
import { canNow } from '../../session/access';
import { isPwChangeOnly } from '../../session/authError';
import { actorRefused } from '../../session/actor';
import { failureSentence } from '../../session/failure';
import { BASIS_LABEL, SEC_LABEL, secBeforeText, secShowText, secSides } from '../dictionary/request/change';

/* ---------- 엑셀 일괄 문서(T-P3-101 · 107) ---------- */
/** 계약 ApprovalBatchRef(approvals.openapi.json) — 엑셀 일괄 문서의 묶음 · 행 숫자. 바구니 문서는 null(칸 없음).
 * 생성된 타입(types.gen)에는 T-P3-103 API가 main에 들어간 뒤 실린다 — 그때까지 응답에서 같은 칸을 읽는다 */
export interface ApprBatchRef {
  id: string;
  no: string;
  part: number;
  kind: 'word' | 'domain' | 'term' | 'code';
  /** 원본 파일 이름 — 올린 사람 · DA가 아니면 null */
  fileName: string | null;
  /** 기준본 번호 — 없이 올렸으면 null */
  baselineId?: string | null;
  sub: { new: number; chg: number; pick: number; conflict: number; unuse: number; hold: number; ex: number };
}
export const batchOf = (d: object | null | undefined): ApprBatchRef | null => (d ? ((d as { batch?: ApprBatchRef | null }).batch ?? null) : null);
/** 업로드 묶음(원본 · 반영본)을 볼 수 있나 — 올린 사람(= 신청자) 또는 excel.viewall(DA). 서버 dict-batch.sql과 같은 조건(BH-approvals-049) */
export const canSeeBatch = (d: Pick<ApprovalDetail, 'req'>, me: Me, today: string): boolean => d.req === me.id || canNow(me, 'excel.viewall', today);
/* ---------- 공통표준 신청 문서(T-P3-604) ---------- */
/** 공통표준 신청 문서의 판 · 반영 상태(계약 ApprovalCommon). 다른 문서는 null */
export const commonOf = (d: object | null | undefined): ApprovalCommon | null => (d as Pick<ApprovalSummary, 'common'> | null | undefined)?.common ?? null;
/** 승인한 공통표준을 반영하는 중 — 그동안 서버는 이 문서의 처리를 모두 막는다 */
export const commonBusy = (d: object | null | undefined): boolean => ['queued', 'running'].includes(commonOf(d)?.apply.state ?? '');

/** 보완해서 다시 신청 — 엑셀 일괄 문서는 그 묶음 [이어서 작업](목업 715 · 949줄), 공통표준 문서는 새 판 반영, 바구니 문서는 사전 redo */
export const dictRedoHref = (d: Pick<ApprovalDetail, 'id'> & object): string => {
  if (commonOf(d)) return '/std-common?tab=new';
  const b = batchOf(d);
  return b ? `/excel-import?resume=${encodeURIComponent(b.id)}` : `/dictionary?redo=${encodeURIComponent(d.id)}`;
};
/** 항목 탭 머리 두 줄(목업 512 ~ 513줄) — 결과 화면 · 업로드 이력과 같은 숫자(신청 때 얼린 sub) */
export function batchLines(b: ApprBatchRef): { top: Array<[number, string]>; bottom: Array<[number, string]> } {
  const s = b.sub;
  return {
    top: [
      [s.new, '신규'],
      [s.chg + s.conflict, '변경'],
      [s.pick, '후보 확정'],
      [s.unuse, '사용 중지'],
    ],
    bottom: [
      [s.hold, '보류'],
      [s.ex, '제외'],
    ],
  };
}

/* ---------- 이름 ---------- */
export type Box = 'queue' | 'mine' | 'cc' | 'all';
/** 주소의 box= — 상자 목록 또는 집계(목업 drawBoxes 248줄) */
export type BoxView = Box | 'stats' | 'confirm';
export const BOX_LABEL: Readonly<Record<Box, string>> = { queue: '대기함', mine: '내 신청', cc: '참조함', all: '전체' };
/** box=all — 상자 버튼이 없어 무엇이 보이는지 말한다(목업 252 · 253줄) */
export const BOX_HINT_ALL = '볼 수 있는 전체 문서 — 대기함 · 내 신청 · 참조함에 없는 문서도 함께 보입니다';
/** app.js 209줄 STEP_NAME */
export const STEP_NAME: Readonly<Record<ApprovalStep, string>> = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인', done: '완료', withdrawn: '회수됨', rejected: '반려됨' };
/** app.js 49줄 STEP_ROLE — 단계 → 처리 역할 이름 */
export const STEP_ROLE: Readonly<Record<ApprovalLineStep, string>> = { da: 'DA', biz: '업무 담당자', final: '기관 담당자' };
const STEP_PERM = { da: 'appr.da', biz: 'appr.biz', final: 'appr.final' } as const;
export const TYPE_NAME = { dict: '사전 신청', model: '모델 확정' } as const;
export const LIVE_STEPS: readonly ApprovalStep[] = ['da', 'biz', 'final'];
export const isLive = (s: ApprovalStep): s is ApprovalLineStep => (LIVE_STEPS as readonly string[]).includes(s);
/** 결재 기한(일) — 목업 docLate 기본 3일. 기관 운영 목표(설정 › 기관)는 P4라 계약에 없어 기본값으로 */
export const SLA_DAYS = 3;
/** 자기 승인 + 신청자 아닌 최종 승인자 없음(BH-approvals-108 · approval-flow selfApprovalHasFinal) */
export const SELF_NO_FINAL = '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요';
export const KBD_HINT = { move: '이동', approve: '승인', reject: '반려' } as const;

/* ---------- 상자 ---------- */
/** 결재 차례를 받을 수 있는 사람 — 목업 hasQueue 204줄. ‘지금’ 기준(임시 비밀번호 · 기한 만료는 차례가 오지 않는다, BH-approvals-034)
 * 목업의 delegFor(위임받은 대리인, R-08 · BH-approvals-001 · 033)는 따로 보지 않는다: 대리인은 같은 결재 역할이 있고 임시 비밀번호가 아니어야 하므로
 * (rules agentOk · delegation sharesRole) 대리 자격이 있으면 위 역할 판정이 이미 참이다. 대리 문서 목록은 서버 box=queue(canUserAct — 위임 포함)가 준다.
 */
export function hasQueue(me: Me, today: string): boolean {
  return canNow(me, 'appr.da', today) || canNow(me, 'appr.biz', today) || canNow(me, 'appr.final', today);
}
export const defaultBox = (hq: boolean): Box => (hq ? 'queue' : 'mine');
/** 상자 버튼 — all은 버튼이 없다(목업 247줄). 집계 버튼은 화면이 따로, 확인 요청은 P4 */
export const boxesFor = (hq: boolean): Box[] => (hq ? ['queue', 'mine', 'cc'] : ['mine', 'cc']);
/** 주소의 box= → 상자(목업 205 ~ 209줄): 대기함 권한 없음 · 집계 권한 없음 · 확인 요청 박스 없음(confirmRules canArBox) → 내 신청, 모르는 값 → 기본 상자 */
export function resolveBox(param: string | null, hq: boolean, stats = false, confirm = false): BoxView {
  if (param === 'queue') return hq ? 'queue' : 'mine';
  if (param === 'stats') return stats ? 'stats' : 'mine';
  if (param === 'confirm') return confirm ? 'confirm' : 'mine';
  if (param === 'mine' || param === 'cc' || param === 'all') return param;
  return defaultBox(hq);
}

/* ---------- 주소 ↔ 상태 ---------- */
export type DocTypeFilter = '' | 'dict' | 'model';
export type StepFilter = '' | ApprovalStep;
export interface ApprUrl {
  box: BoxView;
  q: string;
  type: DocTypeFilter;
  step: StepFilter;
  sel: string | null;
  /** 확인 요청 탭에서 고른 요청(ar= — 목업 220줄) */
  ar: string | null;
  isNew: boolean;
  dup: boolean;
}
const TYPES: readonly string[] = ['dict', 'model'];
const STEPS: readonly string[] = ['da', 'biz', 'final', 'done', 'rejected', 'withdrawn'];
export function readUrl(search: string, hq: boolean, stats = false, confirm = false): ApprUrl {
  const p = new URLSearchParams(search);
  const t = p.get('type') ?? '';
  const s = p.get('step') ?? '';
  return {
    box: resolveBox(p.get('box'), hq, stats, confirm),
    q: p.get('q') ?? '',
    type: (TYPES.includes(t) ? t : '') as DocTypeFilter,
    step: (STEPS.includes(s) ? s : '') as StepFilter,
    sel: p.get('sel') || p.get('doc') || null,
    ar: p.get('ar') || null,
    isNew: !!p.get('new'),
    dup: !!p.get('dup'),
  };
}
/** 이 화면 키만 바꾼다(다른 키는 남김) — 기본 상자 · 빈 값은 쓰지 않는다. doc · new · dup은 지운다(목업 966줄) */
export function writeUrl(search: string, s: ApprUrl, hq: boolean): string {
  const p = new URLSearchParams(search);
  for (const k of ['box', 'q', 'type', 'step', 'sel', 'ar', 'doc', 'new', 'dup']) p.delete(k);
  if (s.box !== defaultBox(hq)) p.set('box', s.box);
  if (s.q.trim()) p.set('q', s.q.trim());
  if (s.type) p.set('type', s.type);
  if (s.step) p.set('step', s.step);
  if (s.sel) p.set('sel', s.sel);
  if (s.box === 'confirm' && s.ar) p.set('ar', s.ar);
  const out = p.toString();
  return out ? `?${out}` : '';
}

/* ---------- 목록 ---------- */
/** 시각이 든 날의 0시(UTC 자정 수) — 한국 시간(KST) 날짜로 센다. 결재 집계(rules appr-stats dayNo)와 같은 경계(F-1400) */
const dayOf = (iso: string): number => Math.floor((new Date(iso).getTime() + 9 * 36e5) / 864e5) * 864e5;
const ymdDay = (ymd: string): number => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
/**
 * 머문 일 — 진행 중 문서만(끝나면 null). 지금 단계에 들어온 시각(stepAt — 서버가 rules stepEnteredAt으로 계산, 결재 집계와 같은 기준)부터 센다.
 * 목업 app.js docAge(2705줄): DA는 신청부터, 다음 단계는 앞 단계 승인부터(TP4107-01). stepAt이 없는 응답(옛 서버)만 신청일부터
 */
export function docAge(d: Pick<ApprovalSummary, 'step' | 'createdAt' | 'stepAt'>, today: string): number | null {
  if (!isLive(d.step)) return null;
  return Math.max(0, Math.round((ymdDay(today) - dayOf(d.stepAt ?? d.createdAt)) / 864e5));
}
export const docLate = (d: Pick<ApprovalSummary, 'step' | 'createdAt' | 'stepAt'>, today: string): boolean => (docAge(d, today) ?? -1) >= SLA_DAYS;
export const nameOfReq = (d: Pick<ApprovalSummary, 'req' | 'reqName'>): string => d.reqName || d.req;

export interface Filters {
  q: string;
  type: DocTypeFilter;
  step: StepFilter;
}
/** L-2 ‘문서 · 코드’ — 신청번호 · 제목 · 요청자 이름(id)을 필드별로, 대소문자 없이(목업 list() 256줄) */
export function filterDocs<T extends ApprovalSummary>(list: readonly T[], f: Filters): T[] {
  const q = f.q.trim().toLowerCase();
  return list.filter((d) => (!f.type || d.type === f.type) && (!f.step || d.step === f.step) && (!q || [d.id, d.title, nameOfReq(d), d.req].some((v) => v.toLowerCase().includes(q))));
}
/** 내 차례 먼저 → 진행 중 문서의 머문 일이 많은 순 → 받은 순(목업 256줄) */
export function sortDocs<T extends ApprovalSummary>(list: readonly T[], today: string): T[] {
  return list
    .map((d, i) => [d, i] as const)
    .sort(([a, i], [b, j]) => Number(b.myTurn) - Number(a.myTurn) || (docAge(b, today) ?? -1) - (docAge(a, today) ?? -1) || i - j)
    .map(([d]) => d);
}
/** 건수 줄(L-5). 거른 결과가 거르지 않은 전체 조회보다 먼저 오거나 전체 조회가 실패하면 전체 건수 자리에 일치 건수를 쓰지 않는다(TP2205-R1-02) */
export const countLine = (tot: number | 'loading' | 'fail', shown: number, active: boolean): string =>
  !active ? `${shown}건` : tot === 'loading' ? `${shown}건 · 전체 건수 불러오는 중` : tot === 'fail' ? `${shown}건 · 전체 건수를 불러오지 못했습니다` : `${tot}건 중 ${shown}건`;

/** mine = [내 신청 보기] 링크를 붙인다(목업 273줄) */
export type EmptyView = { kind: 'none' | 'done'; head: string; rest: string; clear: boolean; mine?: true };
/** 빈 결과(목업 drawRows 273줄) — 대기함이 비었고 처리 이력이 있으면(목록 응답 handledAny) ‘처리할 결재를 모두 마쳤습니다’ + 내 신청 보기(BH-approvals-027) */
/** queueTotal = 거르지 않은 대기함 건수, 아직 모르면(받는 중 · 실패) null. ‘처리할 결재가 없습니다’(done)는 필터 없는 기본 상태가 비었을 때만(L-6) */
export function emptyView(box: Box, queueTotal: number | null, filtered: boolean, handledAny = false): EmptyView {
  if (box === 'queue' && filtered && queueTotal !== null && queueTotal > 0) return { kind: 'none', head: '필터에 맞는 대기 문서가 없습니다', rest: `대기 ${queueTotal}건이 필터에 가려져 있습니다.`, clear: true };
  if (box === 'queue' && filtered) return { kind: 'none', head: '필터에 맞는 대기 문서가 없습니다', rest: '', clear: true };
  if (box === 'queue' && handledAny) return { kind: 'done', head: '처리할 결재를 모두 마쳤습니다', rest: '', clear: false, mine: true };
  if (box === 'queue') return { kind: 'done', head: '지금 처리할 결재가 없습니다', rest: '새 신청이 들어오면 알림으로 알려 드립니다.', clear: false };
  return { kind: 'none', head: '필터에 맞는 문서가 없습니다', rest: '', clear: filtered };
}

/** 상태 배지(app.js docTag) — 진행 중 = 테두리(내 차례면 파랑), 반려 = 빨강, 완료 = 초록, 회수 = 흐림 */
export function stepTag(d: Pick<ApprovalSummary, 'step' | 'myTurn'>): { cls: string; label: string } {
  if (d.step === 'rejected') return { cls: 'b-danger', label: STEP_NAME.rejected };
  if (d.step === 'withdrawn') return { cls: 'b-end', label: STEP_NAME.withdrawn };
  if (d.step === 'done') return { cls: 'b-success', label: '완료' };
  if (commonBusy(d)) return { cls: 'b-info', label: '반영 중' };
  if (commonOf(d)?.apply.state === 'failed') return { cls: 'b-danger', label: '반영 실패' };
  return d.myTurn ? { cls: 'b-info', label: `${STEP_NAME[d.step]} · 내 차례` } : { cls: '', label: STEP_NAME[d.step] };
}

/* ---------- 시각 ---------- */
const p2 = (n: number) => String(n).padStart(2, '0');
/** 이력 시각 — MM/DD HH:mm(이 기기 시간대) */
export function fmtAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
const whoOf = (h: Pick<ApprovalHistoryEntry, 'who' | 'whoName'>) => h.whoName || h.who;

/* ---------- 결재선(PN-21) ---------- */
export type StepCls = 'done' | 'cur' | 'rej' | 'skip' | '';
export interface LineStepView {
  key: 'req' | ApprovalLineStep;
  label: string;
  cls: StepCls;
  sub: string;
  self: boolean;
  rej: boolean;
  mine: boolean;
}
export const STEP_STATE: Readonly<Record<StepCls, string>> = { done: '완료', cur: '진행 중', rej: '반려', skip: '진행 안 함', '': '대기' };
/** 결재선 그림 + 각주(목업 line() 342 ~ 366줄). ‘최종 승인 생략’ 이력은 계약에 없다 — 최종 승인이 없는 결재선은 모두 ‘최종 승인 없음’ */
export function lineView(d: ApprovalDetail): { steps: LineStepView[]; note: string } {
  const h = d.history;
  const ok = (s: ApprovalLineStep) => [...h].reverse().find((x) => x.step === s && x.act === 'approve');
  const rj = [...h].reverse().find((x) => x.act === 'reject');
  const wd = d.step === 'withdrawn';
  const wdH = [...h].reverse().find((x) => x.act === 'withdraw');
  const ended = d.step === 'rejected' || wd;
  const order = d.line.steps;
  const passed = (s: ApprovalLineStep) => d.step === 'done' || (isLive(d.step) && order.indexOf(s) < order.indexOf(d.step));
  const cls = (s: ApprovalLineStep): StepCls => (d.step === 'rejected' && rj?.step === s ? 'rej' : d.step === s ? 'cur' : ok(s) || passed(s) ? 'done' : ended ? 'skip' : '');
  const at = (s: ApprovalLineStep) => ok(s) ?? (rj && rj.step === s ? rj : undefined);
  const who = (s: ApprovalLineStep, c: StepCls): string => {
    const x = at(s);
    if (x) return `${x === rj ? '반려 · ' : ''}${whoOf(x)} · ${fmtAt(x.at)}`;
    if (c === 'skip') return `진행 안 함 · ${wd ? '회수' : '반려로 종료'}`;
    if (d.step === s) return d.myTurn ? '내 차례' : `${STEP_ROLE[s]} 처리 대기`;
    return '';
  };
  const view = (key: ApprovalLineStep, label: string, fallback: string): LineStepView => {
    const c = cls(key);
    const x = at(key);
    return { key, label, cls: c, sub: who(key, c) || fallback, self: !!x && x.act === 'approve' && x.self, rej: !!x && x === rj, mine: d.step === key && d.myTurn && !x };
  };
  const hasBiz = order.includes('biz');
  const hasF = order.includes('final');
  const steps: LineStepView[] = [
    { key: 'req', label: '신청', cls: 'done', sub: `${nameOfReq(d)} · ${fmtAt(d.createdAt)}${wd && wdH ? ` · 회수 ${fmtAt(wdH.at)}` : ''}`, self: false, rej: false, mine: false },
    view('da', 'DA 승인', 'DA'),
  ];
  if (hasBiz) steps.push(view('biz', '업무 검토', '업무 담당자(할당 영역)'));
  if (hasF) steps.push(view('final', '최종 승인', '기관 담당자'));
  else steps.push({ key: 'final', label: '최종 승인 없음', cls: 'skip', sub: hasBiz ? '업무 검토로 완료' : 'DA 승인으로 완료', self: false, rej: false, mine: false });
  const note = !hasF
    ? `결재선은 신청 당시 설정 기준 — 최종 승인 없음, ${hasBiz ? '업무 검토' : 'DA 승인'}으로 완료`
    : `결재선은 신청 당시 설정 기준 — ${d.type === 'model' ? '시스템 설정: 모델 확정 최종 승인 사용' : '기관 설정: 사전 신청 최종 승인 사용'}`;
  return { steps, note };
}

/* ---------- 항목 반려 표시 ---------- */
/** 항목 key → 반려 사유(승인 전까지 이 화면 · 같은 탭에만 — 목업 MARKS 383줄) */
export type Marks = Readonly<Record<string, string>>;
/** ‘그대로 둠’을 고른 의존 — ‘기준 key>의존 key’ */
export type Keeps = Readonly<Record<string, true>>;
const isRej = (it: ApprovalDetail['items'][number], m: Marks) => it.status === 'rejected' || m[it.key] != null;
export const rejTotal = (d: ApprovalDetail, m: Marks): number => d.items.filter((it) => isRej(it, m)).length;
export const newMarks = (d: ApprovalDetail, m: Marks): number => d.items.filter((it) => it.status !== 'rejected' && m[it.key] != null).length;
/** 문서의 전체 항목 수 — 공통표준 문서는 상세에 앞 1,000건만 실려 전체 수(n)가 더 클 수 있다(T-P3-604) */
export const itemTotal = (d: ApprovalDetail): number => (commonOf(d) ? Math.max(d.n ?? 0, d.items.length) : d.items.length);
/** 모든 항목이 반려(표시)됨 — 문서 반려로 처리(목업 417줄). 실리지 않은 항목이 있으면 전부 반려가 아니다 */
export const allRejected = (d: ApprovalDetail, m: Marks): boolean => d.type === 'dict' && d.items.length > 0 && rejTotal(d, m) === itemTotal(d);
/** 항목 key에 기대는 이 문서의 추가 항목(아직 표시 · 반려 · 그대로 둠이 아닌 것) — 계약의 dep(먼저 판정할 항목 이름)으로(목업 depsOf 395줄) */
export function depsOf(d: ApprovalDetail, key: string, m: Marks, keep: Keeps): ApprovalDetail['items'] {
  const base = d.items.find((x) => x.key === key);
  if (!base) return [];
  return d.items.filter((it) => it.key !== key && !isRej(it, m) && it.op === 'add' && it.dep.includes(base.name) && !keep[`${key}>${it.key}`]);
}
/** 의존 미처리 수(바닥 ‘의존 미처리 n’) */
export function openDepN(d: ApprovalDetail, m: Marks, keep: Keeps): number {
  const s = new Set<string>();
  for (const k of Object.keys(m)) for (const x of depsOf(d, k, m, keep)) s.add(x.key);
  return s.size;
}
/** 같은 사유끼리 묶는다 — approvalsRejectItems는 사유 하나에 항목 여럿 */
export function groupMarks(m: Marks): Array<{ why: string; items: string[] }> {
  const out: Array<{ why: string; items: string[] }> = [];
  for (const [k, why] of Object.entries(m)) {
    const g = out.find((x) => x.why === why);
    if (g) g.items.push(k);
    else out.push({ why, items: [k] });
  }
  return out;
}

/* ---------- 바닥(목업 702 ~ 712줄) ---------- */
/** 자기 승인 비허용 — 흐린 [자기 승인]의 이유(목업 708줄 · D-070 2 패턴) */
export const SELF_OFF_TIP = '자기 승인이 비허용으로 설정돼 있습니다 — 같은 단계의 다른 결재자가 승인합니다(설정 › 기관 › 자기 승인)';
/** 확정 단계인데 연결 용어 신청이 진행 중 — 흐린 [승인]의 이유(목업 704줄) */
export const LINK_TIP = '연결 용어 신청이 끝나야 확정할 수 있습니다';
export const LINK_ACK_NEED = '진행 중인 연결 용어 신청을 확인했다고 표시해야 승인할 수 있습니다';
/** 모델 문서의 진행 중(da · biz · final) 연결 용어 신청 — ids = 신청번호(볼 수 없으면 속성 이름), first = 열 수 있는 첫 신청 */
export function liveLinked(d: Pick<ApprovalDetail, 'type' | 'linkedReqs'>): { n: number; ids: string[]; first: string | null } {
  const L = d.type === 'model' ? (d.linkedReqs ?? []).filter((x) => x.step != null && isLive(x.step)) : [];
  return { n: L.length, ids: [...new Set(L.map((x) => x.docId ?? x.item))], first: L.find((x) => x.docId)?.docId ?? null };
}
/**
 * 이 승인이 모델을 확정하나 — 결재선의 다음이 완료일 때. 단, DA 단계의 자기 승인은 최종 단계가 자동으로 붙어(R-02 · rules approval-flow) 확정이 아니다.
 * 바닥 버튼 · 승인 창 확인 체크 · 실행 가드가 이 판정 하나를 쓴다(TPG6F05-04).
 */
export function confirmsModel(d: Pick<ApprovalSummary, 'step' | 'line'>, mine: boolean): boolean {
  if (nextStepOf(d) !== 'done') return false;
  return !(mine && d.step === 'da' && !d.line.steps.includes('final'));
}
export const linkBlockText = (ids: readonly string[]) => `연결된 용어 신청이 아직 진행 중이라 확정할 수 없습니다. ${ids.join(', ')}. 먼저 처리하거나 신청자에게 보완을 요청하세요`;
export const linkAckText = (n: number, ids: readonly string[]) => `진행 중인 용어 신청 ${n}건(${ids.join(', ')})을 확인했습니다. 반려되면 확정본에서 다시 맞춰야 합니다`;

export type FootRight =
  | { kind: 'decide'; zone: string; approve: string | null; reject: string | null; self: boolean; depN: number }
  | { kind: 'selfoff'; zone: string; reject: string | null }
  | { kind: 'blocked'; text: string; reject: string | null; approve: string; tip: string }
  | { kind: 'rejall'; text: string; button: string; prefill: string }
  | { kind: 'text'; text: string };
export type FootLeft = { kind: 'withdraw' } | { kind: 'redo'; href: string } | null;
export interface FootView {
  left: FootLeft;
  right: FootRight;
  /** 단축키 안내(J K A R) — 결재할 수 있을 때만 */
  kbd: boolean;
}
export function footView(d: ApprovalDetail, me: Me, today: string, m: Marks, keep: Keeps = {}): FootView {
  const a = d.actions;
  const mine = d.req === me.id;
  const live = isLive(d.step);
  // 자기 승인은 허용인데 신청자가 아닌 최종 승인자가 없다 — 단추는 그대로, 창에서 승인하면 서버가 거부 문구를 준다(목업 approvals.html 904 · BH-approvals-108)
  const noFinal = d.step === 'da' && mine && !a.approve && d.approveBlock === 'no_final';
  const canApr = a.approve || noFinal;
  const decide = canApr || a.reject;
  const nm = newMarks(d, m);
  const okN = itemTotal(d) - rejTotal(d, m);
  let right: FootRight;
  const lv = liveLinked(d);
  if (commonBusy(d)) {
    right = { kind: 'text', text: '승인한 공통표준을 반영 중입니다 — 끝날 때까지 처리할 수 없습니다' };
  } else if (decide && a.approve && lv.n && confirmsModel(d, mine)) {
    // 모델을 확정하는 단계(최종, 최종 없으면 그 앞 단계) — 연결 용어 신청이 모두 끝나야 한다(BH-approvals-095)
    right = { kind: 'blocked', text: `${lv.ids.join(', ')} 완료 전에는 확정할 수 없습니다`, reject: a.reject ? '반려' : null, approve: mine ? '자기 승인' : '승인', tip: LINK_TIP };
  } else if (decide && allRejected(d, m) && a.reject) {
    const w = d.items.map((it) => `${it.name}: ${m[it.key] ?? it.rejectWhy ?? ''}`).join(' · ');
    right = { kind: 'rejall', text: '모든 항목을 반려해 문서 반려로 처리합니다', button: `문서 반려 (항목 ${d.items.length}건)`, prefill: `항목 전체 반려 — ${w}` };
  } else if (decide && isLive(d.step)) {
    const approve = canApr ? (nm ? (mine ? `자기 승인 ${okN}건 · ${nm}건 반려` : `${okN}건 승인 · ${nm}건 반려`) : mine ? '자기 승인' : '승인') : null;
    right = { kind: 'decide', zone: `${STEP_ROLE[d.step]}로서`, approve, reject: a.reject ? (nm ? '문서 전체 반려' : '반려') : null, self: mine, depN: a.rejectItems ? openDepN(d, m, keep) : 0 };
  } else if (d.step === 'da' && mine && !a.approve && d.approveBlock === 'no_final') {
    // 자기 승인은 허용인데 신청자가 아닌 최종 승인자가 없다 — 버튼은 그대로, 창에서 승인하면 서버가 거부 문구를 준다(목업 approvals.html 904 · BH-approvals-108)
    right = { kind: 'decide', zone: `${STEP_ROLE.da}로서`, approve: '자기 승인', reject: a.reject ? '반려' : null, self: true, depN: 0 };
  } else if (d.step === 'da' && mine && !a.approve && canNow(me, 'appr.da', today)) {
    // 신청자가 그 단계 결재자인데 승인 버튼이 없다 = 자기 승인 비허용 — 숨기지 않고 흐리게 + 이유(BH-approvals-094, D-070 2)
    right = { kind: 'selfoff', zone: `${STEP_ROLE.da}로서`, reject: a.reject ? '반려' : null };
  } else if (d.step === 'done') {
    const last = d.history[d.history.length - 1];
    right = { kind: 'text', text: `완료${last ? ` · ${fmtAt(last.at)} ${whoOf(last)}` : ''}` };
  } else if (isLive(d.step)) {
    const why = d.step === 'final' && canNow(me, 'appr.final', today) ? finalBlock(d, me.id) : null;
    right = why
      ? { kind: 'text', text: `조회 전용 · ${why}` }
      : { kind: 'text', text: `지금은 ${STEP_ROLE[d.step]} 차례입니다${canNow(me, STEP_PERM[d.step], today) ? '' : ' · 내 역할로는 조회만 가능'}` };
  } else right = { kind: 'text', text: `${STEP_NAME[d.step]}. 더 처리할 일이 없습니다` };
  const left: FootLeft = mine && live && a.withdraw ? { kind: 'withdraw' } : mine && (d.step === 'rejected' || d.step === 'withdrawn') ? { kind: 'redo', href: d.type === 'model' ? `/model?area=${encodeURIComponent(d.area ?? '')}` : dictRedoHref(d) } : null;
  return { left, right, kbd: decide && !left };
}

/**
 * 최종 승인 독립성(15-rbac 107줄 · PERMS appr.final 주석) — 최종 승인 권한이 있어도 신청자 · 1단계 승인자는 최종 승인할 수 없다.
 * 서버 actions가 버튼을 감추고, 화면은 그 이유만 조회 전용 문구로 보인다(TP2205-07). 해당 없으면 null
 */
export function finalBlock(d: Pick<ApprovalDetail, 'req' | 'line' | 'history'>, meId: string): string | null {
  if (d.req === meId) return '신청자는 최종 승인할 수 없습니다(최종 승인 독립성)';
  const first = d.line.steps[0];
  if (first && first !== 'final' && d.history.some((h) => h.act === 'approve' && h.step === first && h.who === meId)) return '1단계 승인자는 최종 승인할 수 없습니다(최종 승인 독립성)';
  // FB-7 · BH-approvals-171 — 업무 검토 승인자도 최종 승인할 수 없다(06-fb7-contract §3 독립성)
  if (d.history.some((h) => h.act === 'approve' && h.step === 'biz' && h.who === meId)) return '업무 검토 승인자는 최종 승인할 수 없습니다(최종 승인 독립성)';
  return null;
}

/** L-9 · 목업 approvals.html 985줄 — 한 글자 단축키 사용(기본 켬, 단축키 도움말에서 끄면 'dbm-single-keys' = '0') */
export function singleKeysOn(): boolean {
  try {
    return (localStorage.getItem('dbm-single-keys') ?? '1') === '1';
  } catch {
    return true;
  }
}

/* ---------- 창 ---------- */
/** 사유 검사 — 앞뒤 공백 제외 1 ~ 1,000자(APPR_REASON_MIN/MAX) */
export function reasonError(v: string, empty = '사유를 입력해야 합니다'): string | null {
  const t = v.trim();
  if (t.length < APPR_REASON_MIN) return empty;
  if (t.length > APPR_REASON_MAX) return `${APPR_REASON_MAX.toLocaleString('en-US')}자까지 입력할 수 있습니다`;
  return null;
}
/** 다음 단계(목업 nextStep) — 결재선에서 지금 다음 단계, 없으면 done */
export function nextStepOf(d: Pick<ApprovalSummary, 'step' | 'line'>): ApprovalStep {
  if (!isLive(d.step)) return d.step;
  const i = d.line.steps.indexOf(d.step);
  return d.line.steps[i + 1] ?? 'done';
}
/** 목록 미니 스테퍼 한 칸 — done 채움 · cur 진행 중 · wait 대기 · skip 진행 안 함 · none 칸 없음(최종 없는 결재선) */
export type MiniDot = 'done' | 'cur' | 'wait' | 'skip' | 'none';
/**
 * 목록 미니 스테퍼(목업 app.js docSteps 2660 ~ 2679줄 · BH-approvals-168) — 신청 · DA 승인 · (업무 검토) · 최종 승인. 화면 낭독 ‘n단계 중 k단계, ’.
 * 목록 요약(ApprovalSummary)에는 이력이 없어 반려 · 회수 문서는 멈춘 단계를 알 수 없다 — 결재선 칸은 모두 ‘진행 안 함’(상세 스테퍼는 이력으로 그린다).
 */
export function miniSteps(d: Pick<ApprovalSummary, 'step' | 'line'>): { dots: Array<{ label: string; st: MiniDot }>; sr: string } {
  const L = d.line.steps as readonly string[];
  const noFinal = !L.includes('final');
  const slots: Array<[string, string]> = [['신청', 'req'], ['DA 승인', 'da'], ...(L.includes('biz') ? ([['업무 검토', 'biz']] as Array<[string, string]>) : []), ['최종 승인', 'final']];
  const at = isLive(d.step) ? L.indexOf(d.step) : -1;
  const st = (s: string): MiniDot => {
    if (s === 'req') return 'done';
    if (s === 'final' && noFinal) return 'none';
    if (d.step === 'done') return 'done';
    if (!isLive(d.step)) return 'skip';
    const i = L.indexOf(s);
    return i < at ? 'done' : i === at ? 'cur' : 'wait';
  };
  const dots = slots.map(([label, s]) => ({ label, st: st(s) }));
  const total = dots.length - (noFinal ? 1 : 0);
  const cur = dots.findIndex((x) => x.st === 'cur');
  return { dots, sr: cur >= 0 ? `${total}단계 중 ${cur + 1}단계, ` : d.step === 'done' ? `${total}단계 모두 완료, ` : '' };
}

/** 승인 창(MO-24) 요약 둘째 줄(목업 755줄) */
export function approveSummary(d: ApprovalDetail, nm: number): string {
  const nx = nextStepOf(d);
  const head = isLive(nx) ? `승인하면 다음 단계 ‘${STEP_NAME[nx]}’(${STEP_ROLE[nx]})로 넘어갑니다.` : d.type === 'model' ? '승인하면 확정본이 되고, 모델 화면에서 다음 작업 버전을 시작할 수 있습니다.' : '승인하면 사전에 반영되고 각 항목의 버전이 올라갑니다.';
  return nm ? `${head} 항목 ${nm}건 반려 — 반영하지 않고 신청자(${nameOfReq(d)}) 바구니로 돌려보냅니다.` : head;
}

/* ---------- 새 신청 띠(목업 1009 ~ 1017줄) ---------- */
export type NewBanner = { tone: 'ok' | 'info' | 'danger'; text: string; box: Box | null } | null;
/** doc = 상세 응답(없거나 볼 수 없으면 null). 1단계 담당 수 = 상세 stepApprovers(목업 1011 approversFor) — 모르면(null) 인원 없이 */
export function newBanner(o: { id: string; dup: boolean; doc: ApprovalDetail | null; meId: string }): NewBanner {
  const d = o.doc;
  if (!d) return { tone: 'danger', text: `${o.id} 신청을 찾을 수 없거나 볼 수 없습니다. 신청이 만들어지지 않았을 수 있습니다. 내 신청에서 확인하세요.`, box: null };
  if (d.req !== o.meId || !isLive(d.step)) return { tone: 'info', text: `${d.id}는 지금 ${STEP_NAME[d.step]} 상태입니다. 새 신청 결과 화면이 아닙니다.`, box: null };
  const head = `${d.id} ${o.dup ? '이미 신청돼 있습니다' : '신청됨'}. ${d.title}.`;
  if (o.dup) return { tone: 'ok', text: `${head} 같은 내용의 진행 중 신청이 있어 새로 만들지 않았습니다.`, box: d.myTurn ? 'queue' : 'mine' };
  return d.myTurn
    ? { tone: 'ok', text: `${head} 1단계를 내가 처리할 수 있어 바로 대기함에 들어왔습니다. 직접 승인하면 ‘자기 승인’으로 남습니다.`, box: 'queue' }
    : { tone: 'ok', text: `${head} 1단계 담당${d.stepApprovers ? ` ${d.stepApprovers}명` : ''}에게 알렸습니다.`, box: 'mine' };
}

/* ---------- 실행 실패(목업 act() 867 ~ 880줄) ---------- */
export type ActKind = 'approve' | 'reject' | 'rejectItems' | 'withdraw';
/** actor = 행위자 거절(409 SESSION_ACTOR_MISMATCH) — 셸이 계정을 다시 확인하고 안내한다. 화면은 아무것도 보이지 않는다(TP3003-02) */
export type ActFailure = { kind: 'session' } | { kind: 'actor' } | { kind: 'toast'; text: string; refetch: boolean };
const ACT_HEAD: Readonly<Record<ActKind, string>> = { approve: '승인하지 않았습니다', reject: '반려하지 않았습니다', rejectItems: '항목을 반려하지 않았습니다', withdraw: '회수하지 않았습니다' };
/** 승인 재검사에 쓴 검수 기준 — ‘(검수 기준 신청 시점 v3 · 현재 v5)’. 현재 판을 모르면 빈 글 */
function recheckVers(at: unknown, now: unknown): string {
  if (typeof now !== 'number') return '';
  if (at === now) return `(검수 기준 v${now})`;
  return `(검수 기준 ${typeof at === 'number' ? `신청 시점 v${at} · ` : ''}현재 v${now})`;
}
/** 실패 → 문구. nowStep = 실패 뒤 다시 받은 상세의 단계(없으면 null = 없거나 볼 수 없음) */
export function transitionFailure(r: { status: number; error: ApiError } | undefined, c: { kind: ActKind; self?: boolean; doc: ApprovalDetail; me: Me; nowStep: ApprovalStep | null }): ActFailure {
  if (!r) return { kind: 'toast', text: failureSentence(ACT_HEAD[c.kind]), refetch: false };
  const { status, error: e } = r;
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  // 업무 409(문서 상태가 바뀜 · 재검사 실패)보다 앞에서 — 행위자 거절은 상태 충돌이 아니다
  if (actorRefused(r)) return { kind: 'actor' };
  const stale = `${c.doc.id}의 상태가 바뀌어 처리하지 않았습니다(지금 ${c.nowStep ? STEP_NAME[c.nowStep] : '없음'}). 최신 상태를 다시 확인하세요`;
  if (status === 404) return { kind: 'toast', text: stale, refetch: true };
  if (status === 409) {
    const det = e.detail as { recheck?: unknown; rulesVerAtSubmit?: unknown; rulesVer?: unknown } | undefined;
    const re = det?.recheck;
    // 승인은 낸 때가 아니라 최신 검수 기준으로 다시 판정한다(31-inspection-policy-v2 §5) — 두 판을 함께 보인다
    const vers = recheckVers(det?.rulesVerAtSubmit, det?.rulesVer);
    if (c.kind === 'approve' && Array.isArray(re) && c.doc.type === 'model') {
      // 모델 확정 — 제출 사본 재검사 실패(목업 895줄). 논리 · 물리 미동기화는 미준수와 나눠 말한다
      const sync = re.filter((x) => (x as { grp?: unknown } | null)?.grp === 'sync').length;
      const why = [re.length - sync ? `미준수 ${re.length - sync}건` : '', sync ? `논리 · 물리 미동기화 ${sync}건` : ''].filter(Boolean).join(' · ');
      return { kind: 'toast', text: `재검사 실패${vers}. 제출된 모델에 ${why}이 있어 승인하지 않았습니다. 이력에 남겼습니다`, refetch: true };
    }
    if (c.kind === 'approve' && Array.isArray(re)) return { kind: 'toast', text: `재검사 실패 ${re.length}건${vers}. 사전에 반영하지 않았습니다. [검사 결과] 탭과 이력을 확인하고 반려하세요`, refetch: true };
    // 모델 확정 — 연결 용어 신청 진행 중 · 제출 사본 재검사 실패는 서버 문구 그대로(BH-approvals-113 · 114, T-P2-603)
    if (c.kind === 'approve' && c.doc.type === 'model' && e.code !== 'CONFLICT_STALE_REVISION' && e.message.split(/\.\s+/).length >= 3) return { kind: 'toast', text: e.message, refetch: true };
    return { kind: 'toast', text: stale, refetch: true };
  }
  if (e.code === 'FORBIDDEN_STALE_PERMISSION') return { kind: 'toast', text: formatMessage('error.permission.changed'), refetch: true };
  if (status === 403) {
    if (c.kind === 'withdraw') return { kind: 'toast', text: '신청자만 회수할 수 있습니다', refetch: true };
    if (c.self) return { kind: 'toast', text: e.message.includes('자기 승인') ? e.message : SELF_NO_FINAL, refetch: true };
    const roles = c.me.roles.map((x) => ROLE_NAME[x as keyof typeof ROLE_NAME] ?? x).join('·') || '조회만';
    const step = isLive(c.doc.step) ? STEP_ROLE[c.doc.step] : STEP_NAME[c.doc.step];
    return { kind: 'toast', text: `지금 역할(${roles})로는 ${c.doc.id}의 ${step} 단계를 처리할 수 없습니다`, refetch: true };
  }
  if (status === 400 && e.message.split(/\.\s+/).length >= 3) return { kind: 'toast', text: e.message, refetch: false };
  return { kind: 'toast', text: failureSentence(ACT_HEAD[c.kind], status >= 500 ? undefined : e), refetch: false };
}

/* ---------- 처리 [실행 취소](T-P3-006 · F-690 — 목업 approvals.html 827 ~ 837 · 948 ~ 958줄) ---------- */

/**
 * 결정 알림에 [실행 취소]를 붙이나 — 대기함에서 한 승인 · 자기 승인 · 반려만(목업 948줄 box === queue).
 * D-097: 최종 승인으로 반영된 결정(결과 단계 done)은 서버가 되돌리지 않으므로(UNDO_APPLIED) 단추를 넣지 않는다 — 목업과 다른 점.
 */
export function canOfferUndo(kind: 'approve' | 'self' | 'reject' | 'withdraw', box: Box, after: Pick<ApprovalDetail, 'step'>): boolean {
  if (box !== 'queue' || kind === 'withdraw') return false;
  return kind === 'reject' || after.step !== 'done';
}

/**
 * 처리 id(opId — 004 수정 2 · TP3004-R1-02) — 처리마다 새 UUID v4. 보안 문맥이 아니라 randomUUID가 없는 브라우저(http 사내망)는 getRandomValues로 같은 꼴을 만든다
 */
export function newOpId(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export type UndoFailure ={ kind: 'session' } | { kind: 'actor' } | { kind: 'toast'; text: string; type: 'info' | 'danger' };
/**
 * 실행 취소 실패 — 서버 문구(@neodb/domain APPR_UNDO_MSG)를 그대로 알린다. 목업: ‘이후에 다른 결재를 처리해…’ = info(832줄), ‘그사이 다른 화면에서…’ = danger(834줄).
 * 세션 · 행위자 거절은 결재 처리와 같은 길(로그인 흐름 · 셸 안내)
 */
export function undoFailure(r: { status: number; error: ApiError }): UndoFailure {
  const { status, error: e } = r;
  if (status === 401 || isPwChangeOnly(status, e)) return { kind: 'session' };
  if (actorRefused(r)) return { kind: 'actor' };
  const why = (e.detail as { undo?: unknown } | undefined)?.undo;
  if (status === 409 || status === 403 || status === 404) return { kind: 'toast', text: e.message, type: why === 'UNDO_LATER' ? 'info' : 'danger' };
  return { kind: 'toast', text: failureSentence('되돌리지 못했습니다', status >= 500 || status === 0 ? undefined : e), type: 'danger' };
}

/** 처리 직전 문서가 바뀜(창을 연 뒤 rev · 단계가 달라짐 — F-708 REF-02) */
export const docChangedText = (id: string) => `${id} 문서가 바뀌어 처리하지 않았습니다. 최신 내용을 확인한 뒤 다시 처리하세요`;

/* ---------- 바뀐 칸 한글 이름(F-820 — 목업 approvals.html 441줄 it.chg의 칸 이름) ---------- */

const NAME_LABEL: Readonly<Record<string, string>> = { word: '단어명', term: '용어명', 'entity-term': '엔터티명', domain: '도메인명', code: '코드명', class: '분류명' };
/** 신청 after 칸 → 목업 칸 이름(사전 신청 화면 EDIT_FIELDS — app.js 1100줄, dictionary/request values.ts fieldAfter의 역) */
const FIELD_LABEL: Readonly<Record<string, string>> = {
  abbr: '영문약어명',
  fw: '연결 형식단어',
  groupId: '도메인그룹',
  eng: '영문명',
  description: '설명',
  synonyms: '이음동의어',
  forbidden: '금칙어',
  isFormat: '형식단어',
  dom: '도메인',
  domain: '도메인',
  allowed: '허용 값',
  scope: '적용 범위',
  targetSystem: '대상 시스템',
  values: '코드값',
  why: '사유',
  privacyBasis: BASIS_LABEL,
};
const PHYS = ['dataType', 'length', 'scale'];
const SEC = ['personal', 'encrypted', 'encryptMethod', 'privacyKind'];
const fv = (v: unknown): string => {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map((x) => (x && typeof x === 'object' && 'value' in x ? `${String((x as { value: unknown }).value)}${(x as { meaning?: unknown }).meaning ? ` ${String((x as { meaning?: unknown }).meaning)}` : ''}` : String(x))).join(', ');
  if (typeof v === 'boolean') return v ? 'Y' : 'N';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};
const physText = (a: Record<string, unknown>) => (a.dataType == null && a.length == null ? '' : a.length == null ? fv(a.dataType) : `${fv(a.dataType)}(${fv(a.length)}${a.scale == null ? '' : `,${fv(a.scale)}`})`);
const secText = (a: Record<string, unknown>) => (!('personal' in a) ? '' : !a.personal ? '없음' : !a.encrypted ? '개인정보' : /단방향/.test(fv(a.encryptMethod)) ? '개인정보 · 암호화(단방향)' : '개인정보 · 암호화(양방향)');
/** 새 신청의 보안 속성 전후 글 — 신청한 쪽(구분 · 암호화)만 말한다(TP3803-03). 암호화만 바꾼 신청의 ‘없음’은 ‘암호화 없음’으로 */
function secTexts(b: Record<string, unknown>, a: Record<string, unknown>): readonly [string, string] {
  const name = (s: string) => (s === '없음' && !secSides(a).kind ? '암호화 없음' : s);
  return [name(secBeforeText(b, a)), name(secShowText(a))];
}

/** 변경 항목의 바뀐 칸(칸 이름 · 지금 값 · 바꿀 값) — 물리 타입 · 보안 속성은 한 칸으로 묶는다. 모르는 칸은 키 그대로. groupName = 도메인 그룹 id → 이름(없으면 id 그대로) */
export function changedFields(it: Pick<ApprovalDetail['items'][number], 'op' | 'kind' | 'before' | 'after'>, groupName?: (id: string) => string): Array<{ label: string; before: string; after: string }> {
  if (it.op !== 'change' || !it.before || !it.after) return [];
  const b = it.before as Record<string, unknown>;
  const a = it.after as Record<string, unknown>;
  const out: Array<{ label: string; before: string; after: string }> = [];
  const put = (label: string, x: string, y: string) => {
    if (x !== y) out.push({ label, before: x, after: y });
  };
  let phys = false;
  let sec = false;
  for (const k of Object.keys(a)) {
    if (PHYS.includes(k)) {
      if (!phys) put('물리 타입', physText(b), physText(a));
      phys = true;
    } else if (SEC.includes(k)) {
      // 새 신청(privacyKind — T-P3-803)은 구분 글로, 옛 신청은 예전 글 그대로
      if (!sec) put(SEC_LABEL, ...('privacyKind' in a || !('personal' in a) ? secTexts(b, a) : ([secText(b), secText(a)] as const)));
      sec = true;
    } else if (k === 'groupId' && groupName) put(FIELD_LABEL.groupId!, b[k] ? groupName(fv(b[k])) : '', a[k] ? groupName(fv(a[k])) : '');
    else put(k === 'name' ? (NAME_LABEL[it.kind] ?? '이름') : (FIELD_LABEL[k] ?? k), fv(b[k]), fv(a[k]));
  }
  return out;
}

/**
 * 반려 표시 확인 조회(verifyMark)의 응답 고르기 — rev가 낮은 늦은 응답(TPG6F05-R1-03)뿐 아니라, 같은 rev라도 나중에 보낸 조회가 이미 반영됐으면
 * 앞선 조회의 늦은 응답은 버린다(actions.rejectItems는 권한 · 정책으로 계산돼 rev가 같아도 다를 수 있다 — F-708 REF-01).
 * seq = 이 응답의 요청 순번, applied = 지금 캐시에 반영된 응답의 요청 순번. true = 받은 응답(got)을 쓴다
 */
export function takeVerified(have: Pick<ApprovalDetail, 'rev'> | null | undefined, got: Pick<ApprovalDetail, 'rev'>, seq: number, applied: number): boolean {
  if (!have) return true;
  if (have.rev !== got.rev) return got.rev > have.rev;
  return seq > applied;
}
