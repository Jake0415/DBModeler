/**
 * 홈 ‘오늘 할 일’ · 긴급 배너 · 내 결재 · 내 신청 · 결재 흐름 계산(SC-55) — 목업 home.html 89 ~ 129 · 160 ~ 166 · 180 ~ 188 · 210 ~ 222줄.
 * 화면과 떨어진 순수 함수: 값을 받아 행을 만든다. 값을 읽지 못한(또는 부르지 않은) 항목은 undefined — 행을 만들지 않는다(거짓 0건 금지, 조정자 판정 ⑤).
 * 권한 판정은 하지 않는다 — 어떤 값을 부를지는 화면이 canNow로 정하고, 여기서는 받은 값만 쓴다(역할 이름 비교는 목업의 배치 조건 lead · has('da')만).
 */
import type { ApprovalStep, ApprovalSummary, HomeFlow, HomeOrgLate, HomeQueue, HomeSummary } from '@neodb/api-client';
import { docAge, isLive, SLA_DAYS, STEP_NAME } from '../approvals/apprRules';

export type Tone = 'warn' | 'err';
/** 할 일 한 줄 — w = 급한 순서(목업 w), old = 가장 오래(일, 없으면 null), go = 바로 가기 [글자, 주소] */
export interface TodoRow {
  w: number;
  t: string;
  n: number;
  old: number | null;
  st?: { tone: Tone; text: string };
  go: [string, string];
}

/** 사람 하나의 남은 기한(7일 안 만료 계정 · 이름 · 부서 수정 요청) */
export interface NamedId {
  id: string;
  name: string;
}

export interface TodoInput {
  /** 공용 오늘 — 사용 기한(D-n) 판정 */
  today: string;
  /** 결재 날짜(KST) — 머문 일 · 기한 넘김 계산. 없으면 today(TP4107-R05) */
  apprToday?: string;
  roles: readonly string[];
  /** 내 사용 기한(YYYY-MM-DD) — 없으면 null */
  until: string | null;
  /** 결재 대기 · 내 차례(box=queue) */
  queue?: readonly ApprovalSummary[];
  /** 내 신청(box=mine) */
  mine?: readonly ApprovalSummary[];
  /** 감리 — 볼 수 있는 끝난 결재 문서 수 */
  auditDone?: number;
  /** 내가 확인할 관리 변경 요청 수(admin.confirm — canConfirm인 대기) */
  confirmWait?: number;
  /** 다른 사용자의 이름 · 부서 수정 요청(대기) */
  profileReqs?: readonly NamedId[];
  /** 역할 요청(대기 · role_change) — 요청한 사람(목업 home.html 112줄) */
  roleReqs?: readonly NamedId[];
  /** 7일 안 만료 계정 — 이름 · 남은 일 */
  expiring?: ReadonlyArray<{ name: string; d: number }>;
  /** 내가 낸 관리 변경 중 확인 대기 수 */
  myAdminWait?: number;
  /** 결재할 사람이 없는 시스템 이름 */
  gaps?: readonly string[];
  /** 기관 전체 기한 넘긴 결재 — 수 · 가장 오래(일) · 기한(일) */
  orgLate?: { n: number; old: number | null; sla: number };
  /** 기관 결재 기한(일) — 결재 통계 slaDays. 없으면 홈 집계 slaDays, 그것도 없으면 목업 기본 3일(app.js 2711줄 docLate, TP5006-01) */
  sla?: number;
  /** 후보 큐 · 판단 대기 수 */
  candWait?: number;
  /** 조회만 — 표준 사전 항목 수 */
  dictCount?: number;
  /** 모델러 — 내 업무 영역 미준수 수 · 첫 미준수 영역 */
  modelerBad?: { n: number; area: string | null };
  /** DA — 재검사 실패 이력이 있는 진행 중 문서 수 · 볼 수 있는 첫 번호(homeGetSummary recheckFail, BH-home-012) */
  recheckFail?: { n: number; first: string | null } | null;
  /** 모델러 — 작업 중 영역의 끝나지 않은 연결 신청 수 · 볼 수 있는 첫 번호(homeGetSummary linkPending, BH-home-021) */
  linkPending?: { n: number; first: string | null } | null;
  /**
   * 홈 집계(homeGetSummary)를 읽었으면 그 값 — 서버가 부른 사람의 열람 범위 · 역할로 센다(T-P5-006 TP5006-01).
   * 없으면(undefined = 모름 — 읽는 중 · 실패) 목록 값으로 센다. 있으면 필드의 null = ‘이 사람에게 그 줄 없음’, 객체 = 0건이어도 줄을 만든다
   * (예: 위임받은 대리인 — queue가 null이 아니면 0건이어도 ‘결재 대기 · 내 차례’, BH-home-010).
   */
  sum?: Pick<HomeSummary, 'slaDays' | 'queue' | 'orgLate' | 'myFix' | 'account' | 'viewOnly'>;
}

const has = (i: TodoInput, r: string) => i.roles.includes(r);
const ymdDay = (ymd: string): number => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
/** 남은 일(목업 daysLeft) — 기한이 없으면 null */
export const daysTo = (until: string | null, today: string): number | null => (until ? Math.round((ymdDay(until) - ymdDay(today)) / 864e5) : null);
/** 목록을 읽을 때 쓰는 기관 결재 기한(일) — 결재 통계 › 홈 집계 › 기본 3일(목업 getOrg().sla || 3) */
export const slaOf = (i: Pick<TodoInput, 'sla' | 'sum'>): number => i.sla ?? i.sum?.slaDays ?? SLA_DAYS;
/** 기한 넘김 — 대기 단계에서 머문 일이 기관 기한 이상(목업 docLate, 대기 단계가 아니면 docAge = null). 목록 날짜 기준 판정은 모두 이것으로 */
const lateBy = (d: ApprovalSummary, today: string, sla: number): boolean => (docAge(d, today) ?? -1) >= sla;
const oldest = (L: readonly ApprovalSummary[], today: string): number | null => {
  const a = L.map((d) => docAge(d, today)).filter((x): x is number => x !== null);
  return a.length ? Math.max(...a) : null;
};
/** 내 차례 수 · 가장 오래 · 기한 넘김 — 목록이 있으면 결재 날짜로(브라우저 결재 날짜 기준, TP4107-R05), 없으면 집계 queue. 둘 다 없으면 undefined */
const queueVals = (i: TodoInput): { n: number; old: number | null; late: number } | undefined => {
  if (i.queue) {
    const ad = i.apprToday ?? i.today;
    return { n: i.queue.length, old: oldest(i.queue, ad), late: i.queue.filter((d) => lateBy(d, ad, slaOf(i))).length };
  }
  const q = i.sum?.queue;
  return q ? { n: q.n, old: q.oldestDays, late: q.late } : undefined;
};
/** 기관 전체 기한 넘김 — 집계가 있으면 orgLate(가장 오래 = 기한 넘김 먼저 · 오래된 순 첫 문서), 없으면 결재 집계 값 */
const orgLateOf = (i: TodoInput): TodoInput['orgLate'] => {
  if (!i.sum) return i.orgLate;
  const o = i.sum.orgLate;
  return o ? { n: o.n, old: o.n ? (o.top[0]?.days ?? null) : null, sla: i.sum.slaDays } : undefined;
};
/** 반려 · 회수(목업 docGroup 'fix') */
export const isFix = (s: ApprovalStep): boolean => s === 'rejected' || s === 'withdrawn';
const docHref = (id: string) => `/approvals?doc=${encodeURIComponent(id)}`;

/** 오늘 할 일 행(급한 순서) — 목업 home.html 93 ~ 121줄 */
export function todoRows(i: TodoInput): TodoRow[] {
  const T: TodoRow[] = [];
  if (i.confirmWait) T.push({ w: 110, t: '관리 변경 확인 요청', n: i.confirmWait, old: null, st: { tone: 'warn', text: '7일 안 확인' }, go: ['확인 요청', '/approvals?box=confirm'] });
  const s = i.sum;
  // 줄을 둘지는 집계 queue가 정한다 — null이면 줄 없음(내 차례 결재가 없는 사람), 객체면 0건이어도 줄(DA · 기관 담당자 · 지금 위임받은 사람, BH-home-010).
  // 집계를 못 받았으면(모름) 예전 조건. 수 · 가장 오래 · 기한 넘김은 내 차례 목록을 결재 날짜(apprToday)로 센다 — 목록이 없을 때만 집계 값
  const qOn = s ? !!s.queue : !!i.queue && (has(i, 'da') || has(i, 'owner') || i.queue.length > 0);
  const qv = queueVals(i);
  if (qOn && qv) {
    const row: TodoRow = { w: 100 + qv.late, t: '결재 대기 · 내 차례', n: qv.n, old: qv.old, go: ['결재함', '/approvals?box=queue'] };
    if (qv.late) row.st = { tone: 'err', text: `기한 넘김 ${qv.late}` };
    T.push(row);
  }
  if (has(i, 'da') && i.candWait !== undefined) T.push({ w: 90, t: '후보 큐 · 판단 대기', n: i.candWait, old: null, go: ['후보 큐', '/candidates'] });
  // 목업 home.html 102줄 — 0건이면 줄 없음. 가장 오래는 집계에 없어 ‘—’
  const rf = i.recheckFail;
  if (has(i, 'da') && rf?.n) T.push({ w: 95, t: '재검사 실패 · 신청자 보완', n: rf.n, old: null, st: { tone: 'err', text: '실패' }, go: rf.first ? [rf.first, docHref(rf.first)] : ['결재함', '/approvals?box=all'] });
  if (has(i, 'admin')) {
    const pq = i.profileReqs ?? [];
    if (pq.length) T.push({ w: 92, t: '이름 · 부서 수정 요청', n: pq.length, old: null, go: [pq[0]!.name, `/settings?user=${encodeURIComponent(pq[0]!.id)}`] });
    if (i.roleReqs) {
      const rq = i.roleReqs;
      T.push({ w: 92, t: '역할 요청', n: rq.length, old: null, go: rq.length ? [rq[0]!.name, `/settings?user=${encodeURIComponent(rq[0]!.id)}`] : ['사용자·역할', '/settings'] });
    }
    if (i.expiring) {
      const row: TodoRow = { w: 93, t: '7일 안 만료 계정', n: i.expiring.length, old: null, go: ['사용자 · 역할', '/settings?tab=users'] };
      if (i.expiring.length) row.st = { tone: 'warn', text: i.expiring.map((u) => `${u.name} D-${u.d}`).join(' · ') };
      T.push(row);
    }
    if (i.myAdminWait) T.push({ w: 91, t: '기관 담당자 확인 대기 · 내 신청', n: i.myAdminWait, old: null, go: ['확인 요청', '/approvals?box=confirm'] });
    if (i.gaps?.length) T.push({ w: 96, t: '결재 공백 — 처리할 사람이 없는 시스템', n: i.gaps.length, old: null, st: { tone: 'err', text: i.gaps.join(' · ') }, go: ['사용자 · 역할', '/settings?tab=users'] });
    const ol = orgLateOf(i);
    if (ol) {
      const row: TodoRow = { w: 80 + ol.n, t: '기한 넘긴 결재 · 기관 전체', n: ol.n, old: ol.old, go: ['오래 머무는 결재', '#stale'] };
      if (ol.n) row.st = { tone: 'err', text: `${ol.sla}일 넘김` };
      T.push(row);
    }
  }
  // N-04: 사용 기한이 14일 이하로 남은 계정 — 남은 일 = 진행 중인 내 신청(집계 account가 있으면 그 값, BH-home-018)
  const acc = s ? s.account : undefined;
  if (acc) T.push({ w: 120, t: `내 계정 사용 기한 D-${acc.daysLeft} (${acc.until})`, n: acc.openRequests, old: null, st: { tone: 'warn', text: '남은 일: 진행 중 신청' }, go: ['내 신청', '/approvals?box=mine'] });
  const left = daysTo(i.until, i.today);
  if (!s && left !== null && left <= 14 && i.mine) {
    const n = i.mine.filter((d) => isLive(d.step)).length;
    T.push({ w: 120, t: `내 계정 사용 기한 D-${left} (${i.until})`, n, old: null, st: { tone: 'warn', text: '남은 일: 진행 중 신청' }, go: ['내 신청', '/approvals?box=mine'] });
  }
  // 할 일 없는 역할 안내 — 역할이 없거나(조회만) 감리만. 사전 항목 수는 집계 viewOnly가 있으면 그 값(BH-home-019)
  const dictN = s?.viewOnly ? s.viewOnly.dictItems : i.dictCount;
  if (!i.roles.length && dictN !== undefined) T.push({ w: 50, t: '조회 — 표준 사전', n: dictN, old: null, go: ['표준 사전', '/dictionary'] });
  if (i.roles.length === 1 && has(i, 'auditor') && i.auditDone !== undefined) {
    T.push({ w: 50, t: '감리 — 끝난 결재 문서', n: i.auditDone, old: null, go: ['결재함 전체', '/approvals?box=all'] });
    // 목업 117줄 n: null — 건수 없는 안내 줄이라 표가 아니라 ‘문제 없음’ 줄에 이름이 실린다(목업 그대로)
    T.push({ w: 49, t: '감리 — 감사 로그 · 산출물', n: 0, old: null, go: ['감사 로그', '/audit'] });
  }
  if (has(i, 'modeler') && i.modelerBad) {
    const a = i.modelerBad.area;
    T.push({ w: 60 + i.modelerBad.n, t: '미준수 · 내 업무 영역', n: i.modelerBad.n, old: null, go: a ? ['표준 맞추기', `/standardize?area=${encodeURIComponent(a)}&f=todo`] : ['업무 영역', '#areas'] });
  }
  // 목업 119줄 — 0건이면 줄 없음
  const lp = i.linkPending;
  if (has(i, 'modeler') && lp?.n) T.push({ w: 70, t: '확정 전 완료할 연결 신청', n: lp.n, old: null, go: lp.first ? [lp.first, docHref(lp.first)] : ['업무 영역', '#areas'] });
  // 보완 필요(BH-home-022) — 집계 myFix가 있으면 그 값(수 · 볼 수 있는 첫 문서)
  if (s) {
    const f = s.myFix;
    const row: TodoRow = { w: 85, t: '보완 필요 · 내 신청', n: f.n, old: null, go: f.n && f.first ? [f.first, docHref(f.first)] : ['내 신청', '/approvals?box=mine'] };
    if (f.n) row.st = { tone: 'err', text: '반려·회수' };
    T.push(row);
  } else if (i.mine) {
    const fix = i.mine.filter((d) => isFix(d.step));
    const row: TodoRow = { w: 85, t: '보완 필요 · 내 신청', n: fix.length, old: null, go: fix.length ? [fix[0]!.id, docHref(fix[0]!.id)] : ['내 신청', '/approvals?box=mine'] };
    if (fix.length) row.st = { tone: 'err', text: '반려·회수' };
    T.push(row);
  }
  return T.sort((a, b) => b.w - a.w);
}

/** 할 일 표 · 문제 없음 줄 — 0건 항목은 이름 + ‘0건’(A-08) */
export function splitTodo(T: readonly TodoRow[]): { act: TodoRow[]; calm: string } {
  return { act: T.filter((t) => t.n > 0), calm: T.filter((t) => !t.n).map((t) => `${t.t} 0건`).join(', ') };
}

export interface Urgent {
  icon: 'clock' | 'warn';
  /** 굵게 쓸 앞말 · 건수 */
  lead: string;
  n: number;
  action: string;
  href: string;
}

/** 긴급 배너 하나 — 내 차례 기한 넘김 > 보완 필요한 내 신청 > (Admin) 기관 전체 기한 넘김(목업 124 ~ 128줄) */
export function urgentOf(i: Pick<TodoInput, 'today' | 'apprToday' | 'roles' | 'queue' | 'mine' | 'orgLate' | 'sum' | 'sla'>): Urgent | null {
  // 집계가 있으면 그 값(BH-home-004 queue.late · 005 myFix · 006 orgLate) — 긴급 배너는 하나만
  const s = i.sum;
  if (s) {
    const ql = s.queue ? (queueVals(i as TodoInput)?.late ?? 0) : 0;
    if (ql) return { icon: 'clock', lead: '기한 넘긴 결재', n: ql, action: '결재함 열기', href: '/approvals?box=queue' };
    const f = s.myFix;
    if (f.n) return { icon: 'warn', lead: '보완 필요한 내 신청', n: f.n, action: f.n === 1 && f.first ? `${f.first} 열기` : '내 신청 열기', href: f.n === 1 && f.first ? docHref(f.first) : '/approvals?box=mine' };
    if (has(i as TodoInput, 'admin') && s.orgLate?.n) return { icon: 'clock', lead: '기관 전체 기한 넘긴 결재', n: s.orgLate.n, action: '오래 머무는 결재 보기', href: '#stale' };
    return null;
  }
  const myLate = (has(i as TodoInput, 'da') || has(i as TodoInput, 'owner')) && i.queue ? i.queue.filter((d) => lateBy(d, i.apprToday ?? i.today, slaOf(i))) : [];
  if (myLate.length) return { icon: 'clock', lead: '기한 넘긴 결재', n: myLate.length, action: '결재함 열기', href: '/approvals?box=queue' };
  const fix = i.mine ? i.mine.filter((d) => isFix(d.step)) : [];
  if (fix.length) return { icon: 'warn', lead: '보완 필요한 내 신청', n: fix.length, action: fix.length === 1 ? `${fix[0]!.id} 열기` : '내 신청 열기', href: fix.length === 1 ? docHref(fix[0]!.id) : '/approvals?box=mine' };
  if (has(i as TodoInput, 'admin') && i.orgLate?.n) return { icon: 'clock', lead: '기관 전체 기한 넘긴 결재', n: i.orgLate.n, action: '오래 머무는 결재 보기', href: '#stale' };
  return null;
}

/** 내 결재 · 기한 넘김 한 줄 */
export interface ApprRow {
  id: string;
  title: string;
  who: string;
  age: number;
  late: boolean;
}

/** (Admin) 기관 전체 기한 넘긴 결재 하나 — 결재 집계 oldest(단계는 볼 수 있는 목록에 있을 때만) */
export interface OrgLateDoc {
  id: string;
  title: string;
  days: number;
  step?: ApprovalStep;
}

/**
 * 내 결재 · 기한 넘김(목업 211 ~ 222줄) — 내 차례 먼저, 기한 넘김 먼저 · 오래된 순, 최대 5줄.
 * org = 화면에 쓸 기관 전체 기한 넘김(집계 oldest 상위 5 가운데 넘긴 것), orgTotal = 볼 수 있는 기한 넘김 전체 수(집계 late — 내 차례 기한 넘김 포함).
 * 머리 건수 · 나머지는 전체 수로 센다(TP4107-02): 기관 전체만 = 전체 − 내 차례 기한 넘김(화면 org보다 작지 않게)
 */
export function apprRows(queue: readonly ApprovalSummary[], org: readonly OrgLateDoc[], today: string, orgTotal = 0, sla: number = SLA_DAYS): { rows: ApprRow[]; rest: number; late: number; restHref: string } {
  const qq = queue
    .map((d): ApprRow => ({ id: d.id, title: d.title, who: '내 차례', age: docAge(d, today) ?? 0, late: lateBy(d, today, sla) }))
    .sort((a, b) => Number(b.late) - Number(a.late) || b.age - a.age);
  const ids = new Set(queue.map((d) => d.id));
  const oo = org
    .filter((d) => !ids.has(d.id))
    .map((d): ApprRow => ({ id: d.id, title: d.title, who: d.step ? `${STEP_NAME[d.step]} · 기관 전체` : '기관 전체', age: d.days, late: true }))
    .sort((a, b) => b.age - a.age);
  const rows = qq.slice(0, 5).concat(oo.slice(0, Math.max(0, 5 - Math.min(5, qq.length))));
  const qLate = qq.filter((r) => r.late).length;
  const orgOnly = Math.max(oo.length, orgTotal - qLate);
  const shownQ = Math.min(5, qq.length);
  // 나머지에 기관 전체 문서가 있으면 내 차례만 보는 대기함으로는 못 찾는다 → 볼 수 있는 전체(box=all — 목업 home.html 196줄 ‘외 n건’과 같은 곳, TP4107-R01)
  const restHref = orgOnly > rows.length - shownQ ? '/approvals?box=all' : '/approvals?box=queue';
  return { rows, rest: qq.length + orgOnly - rows.length, late: qLate + orgOnly, restHref };
}

/** 내 신청(목업 180 ~ 186줄) — 끝나지 않은 것(보완 필요 먼저) · 완료 */
export function mineSplit(mine: readonly ApprovalSummary[]): { open: ApprovalSummary[]; done: ApprovalSummary[] } {
  const open = mine.filter((d) => d.step !== 'done');
  return { open: open.filter((d) => isFix(d.step)).concat(open.filter((d) => !isFix(d.step))), done: mine.filter((d) => d.step === 'done') };
}

/** 결재 흐름 막대 하나 — a = 대기 단계의 평균 머문 일(완료 · 반려·회수는 null) */
export interface FlowBar {
  l: string;
  n: number;
  a: number | null;
}

/** 결재 흐름(목업 191 ~ 193줄) — 업무 검토 단계는 그 단계 문서가 있을 때만. worst = 평균 머문 일이 기한 이상인 가장 느린 대기 단계 */
export function flowBars(docs: readonly ApprovalSummary[], today: string, sla: number): { bars: FlowBar[]; worst: FlowBar | null } {
  const steps: Array<[string, ApprovalStep]> = [
    ['DA 승인 대기', 'da'],
    ['업무 검토 대기', 'biz'],
    ['최종 승인 대기', 'final'],
  ];
  const bars: FlowBar[] = steps
    .filter(([, s]) => s !== 'biz' || docs.some((d) => d.step === 'biz'))
    .map(([l, s]) => {
      const x = docs.filter((d) => d.step === s);
      return { l, n: x.length, a: x.length ? x.reduce((n, d) => n + (docAge(d, today) ?? 0), 0) / x.length : 0 };
    });
  bars.push({ l: '완료', n: docs.filter((d) => d.step === 'done').length, a: null }, { l: '반려·회수', n: docs.filter((d) => isFix(d.step)).length, a: null });
  const w0 = bars.filter((f) => f.a !== null && f.n).sort((a, b) => b.a! - a.a!)[0];
  return { bars, worst: w0 && w0.a! >= sla ? w0 : null };
}

const FLOW_LABEL: Record<'da' | 'biz' | 'final', string> = { da: 'DA 승인 대기', biz: '업무 검토 대기', final: '최종 승인 대기' };

/** 결재 흐름 — 홈 집계 flow(서버가 단계 · 평균 머문 일 · 병목을 셈, BH-home-038 · 039). 병목 = flow.bottleneck 단계 막대 */
export function flowFromSummary(f: NonNullable<HomeFlow>): { bars: FlowBar[]; worst: FlowBar | null } {
  const stages = f.stages.map((s) => ({ step: s.step, bar: { l: FLOW_LABEL[s.step], n: s.n, a: s.avgDays ?? 0 } as FlowBar }));
  const bars: FlowBar[] = [...stages.map((x) => x.bar), { l: '완료', n: f.done, a: null }, { l: '반려·회수', n: f.ended, a: null }];
  const b = f.bottleneck;
  const hit = b ? stages.find((x) => x.step === b.step) : undefined;
  return { bars, worst: hit ? { ...hit.bar, a: b!.avgDays } : null };
}

/**
 * 내 결재 · 기한 넘김 — 홈 집계 queue(내 차례 상위 5 · 기한 넘김 먼저) · orgLate(Admin 기관 전체 기한 넘김 상위 5)로(BH-home-045 · 046).
 * 규칙은 apprRows와 같다: 내 차례 먼저, 남는 칸에 기관 전체만, 머리 건수 · 나머지는 전체 수로.
 */
export function apprRowsSum(queue: HomeQueue | null, org: HomeOrgLate | null): { rows: ApprRow[]; rest: number; late: number; restHref: string } {
  const qn = queue?.n ?? 0;
  const qLate = queue?.late ?? 0;
  const qq = (queue?.top ?? []).map((d): ApprRow => ({ id: d.id, title: d.title, who: '내 차례', age: d.days, late: d.late }));
  const ids = new Set(qq.map((d) => d.id));
  const oo = (org?.top ?? [])
    .filter((d) => !ids.has(d.id))
    .map((d): ApprRow => ({ id: d.id, title: d.title, who: d.step in STEP_NAME ? `${STEP_NAME[d.step as ApprovalStep]} · 기관 전체` : '기관 전체', age: d.days, late: true }));
  const rows = qq.slice(0, 5).concat(oo.slice(0, Math.max(0, 5 - Math.min(5, qq.length))));
  const orgOnly = org ? Math.max(oo.length, org.n - qLate) : 0;
  const shownQ = Math.min(5, qq.length);
  const restHref = orgOnly > rows.length - shownQ ? '/approvals?box=all' : '/approvals?box=queue';
  return { rows, rest: qn + orgOnly - rows.length, late: qLate + orgOnly, restHref };
}
