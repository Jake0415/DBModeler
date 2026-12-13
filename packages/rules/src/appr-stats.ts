import type { DocType, LineStep, Step } from '@neodb/domain';

/**
 * 결재함 집계(MD-37 · DX-21, T-P3-701) — 목업 approvals.html 275 ~ 336(drawStats) · app.js 2703 ~ 2705(docAge · docLate). 순수.
 * 부르는 쪽(BE)은 **호출자가 볼 수 있는 문서만** 넘긴다(설계 §13.2 — docVisibility를 WHERE로). hist는 apprLiveHist로 되돌린 결정을 뺀 것.
 * 기간은 신청일 기준, 날짜 경계는 기관 시각(KST, 서머타임 없음).
 */
export const APPR_STATS_PERIODS = ['week', 'month', 'all'] as const;
export type ApprStatsPeriod = (typeof APPR_STATS_PERIODS)[number];

export interface ApprStatDoc {
  id: string;
  title: string;
  type: DocType;
  step: Step;
  req: string;
  reqName: string;
  line: readonly LineStep[];
  /** ISO 시각 */
  createdAt: string;
  doneAt: string | null;
  /** act = DB 값(approve · reject …), 오래된 것부터 */
  hist: ReadonlyArray<{ step: Step; act: string; at: string; why: string }>;
  /** 문서 건수(목록 ApprovalSummary.n과 같은 값 — apps/api docCounts) — 사전 = 신청 항목 수, 모델 = 제출 사본의 엔터티 수(지운 것 제외) */
  n: number;
  /** 사전 문서의 항목 — 항목 반려 수 · 사유용(모델은 빈 배열) */
  items: ReadonlyArray<{ status: string; why: string | null }>;
}

export interface ApprStatCounts {
  live: number;
  late: number;
  done: number;
  rejected: number;
  withdrawn: number;
  items: number;
}

export interface ApprStats extends ApprStatCounts {
  period: ApprStatsPeriod;
  type: DocType | '';
  /** 기간 시작(ISO) — 전체면 null */
  from: string | null;
  total: number;
  /** 같은 유형의 전체 기간 문서 수 */
  totalAll: number;
  /** 승인율(%) = 완료 ÷ (완료 + 반려) — 결정된 문서가 없으면 null */
  approvePct: number | null;
  itemRejected: number;
  /** 평균 처리 시간(ms) — 끝난 문서의 신청 → 마지막 처리 */
  avgMs: number | null;
  /** 평균에 든 끝난 문서 수 */
  ended: number;
  slaDays: number;
  waiting: Array<{ step: LineStep; n: number; late: number }>;
  oldest: Array<{ id: string; title: string; days: number; late: boolean }>;
  reasons: Array<{ text: string; kinds: Array<'doc' | 'item'>; n: number }>;
  requesters: Array<{ id: string; name: string; n: number } & ApprStatCounts>;
}

const KST = 9 * 36e5;
const DAY = 864e5;
const dayNo = (ms: number) => Math.floor((ms + KST) / DAY);

/** 기간 시작 시각 — 이번 주 월요일 · 이번 달 1일 0시(KST) */
export function apprStatsFrom(period: ApprStatsPeriod, now: Date): Date | null {
  if (period === 'all') return null;
  const d = dayNo(now.getTime());
  if (period === 'week') return new Date((d - ((d + 3) % 7)) * DAY - KST); // 1970-01-01은 목요일
  const k = new Date(now.getTime() + KST);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1) - KST);
}

const isLive = (d: ApprStatDoc) => d.step === 'da' || d.step === 'biz' || d.step === 'final';

/**
 * 지금 단계에 들어온 시각(ISO) — 앞 단계의 마지막 승인, 앞 단계가 없으면(첫 단계) 신청 시각. 목업 app.js docAge(2705줄)와 같은 기준.
 * hist는 apprLiveHist로 되돌린 결정을 뺀 것. 결재 집계 · 목록 ApprovalSummary.stepAt(BE)이 이 함수 하나를 쓴다(TP4107-01, D-139).
 */
export function stepEnteredAt(d: { line: readonly LineStep[]; step: Step; createdAt: string; hist: ReadonlyArray<{ step: Step; act: string; at: string }> }): string {
  const prev = d.line[d.line.indexOf(d.step as LineStep) - 1];
  return (prev ? d.hist.filter((h) => h.step === prev && h.act === 'approve').at(-1)?.at : undefined) ?? d.createdAt;
}

/** 지금 단계에서 기다린 날 — 앞 단계 승인(없으면 신청)부터 */
function ageDays(d: ApprStatDoc, now: Date): number {
  return Math.max(0, dayNo(now.getTime()) - dayNo(Date.parse(stepEnteredAt(d))));
}

export function apprStats(docs: readonly ApprStatDoc[], o: { period: ApprStatsPeriod; type: DocType | ''; now: Date; slaDays: number }): ApprStats {
  const from = apprStatsFrom(o.period, o.now);
  const all = docs.filter((d) => !o.type || d.type === o.type);
  const D = all.filter((d) => !from || Date.parse(d.createdAt) >= from.getTime());
  const live = D.filter(isLive).map((d) => {
    const days = ageDays(d, o.now);
    return { d, days, late: days >= o.slaDays };
  });
  const lateIds = new Set(live.filter((x) => x.late).map((x) => x.d.id));
  const count = (xs: readonly ApprStatDoc[]): ApprStatCounts => ({
    live: xs.filter(isLive).length,
    late: xs.filter((d) => lateIds.has(d.id)).length,
    done: xs.filter((d) => d.step === 'done').length,
    rejected: xs.filter((d) => d.step === 'rejected').length,
    withdrawn: xs.filter((d) => d.step === 'withdrawn').length,
    items: xs.reduce((n, d) => n + d.n, 0),
  });
  const c = count(D);
  const times = D.filter((d) => !isLive(d) && d.doneAt).map((d) => Date.parse(d.doneAt!) - Date.parse(d.createdAt)).filter((x) => x >= 0);

  const reasons = new Map<string, { kinds: Set<'doc' | 'item'>; n: number }>();
  const add = (why: string | null, kind: 'doc' | 'item') => {
    const k = (why ?? '').replace(/<[^>]*>/g, '').trim().slice(0, 60) || '(사유 없음)';
    const r = reasons.get(k) ?? { kinds: new Set(), n: 0 };
    r.n += 1;
    r.kinds.add(kind);
    reasons.set(k, r);
  };
  for (const d of D) {
    for (const h of d.hist) if (h.act === 'reject') add(h.why, 'doc');
    for (const i of d.items) if (i.status === 'rejected') add(i.why, 'item');
  }

  const byReq = new Map<string, ApprStatDoc[]>();
  for (const d of D) byReq.set(d.req, [...(byReq.get(d.req) ?? []), d]);

  const steps = (['da', 'biz', 'final'] as const).filter((s) => s !== 'biz' || live.some((x) => x.d.step === 'biz' || x.d.line.includes('biz')));
  return {
    period: o.period,
    type: o.type,
    from: from?.toISOString() ?? null,
    total: D.length,
    totalAll: all.length,
    ...c,
    approvePct: c.done + c.rejected ? Math.round((c.done * 100) / (c.done + c.rejected)) : null,
    itemRejected: D.reduce((n, d) => n + d.items.filter((i) => i.status === 'rejected').length, 0),
    avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    ended: times.length,
    slaDays: o.slaDays,
    waiting: steps.map((step) => { const xs = live.filter((x) => x.d.step === step); return { step, n: xs.length, late: xs.filter((x) => x.late).length }; }),
    oldest: [...live].sort((a, b) => b.days - a.days).slice(0, 5).map((x) => ({ id: x.d.id, title: x.d.title, days: x.days, late: x.late })),
    reasons: [...reasons].map(([text, r]) => ({ text, kinds: [...r.kinds].sort(), n: r.n })).sort((a, b) => b.n - a.n).slice(0, 5),
    requesters: [...byReq].map(([id, xs]) => ({ id, name: xs[0]!.reqName, n: xs.length, ...count(xs) })).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)),
  };
}
