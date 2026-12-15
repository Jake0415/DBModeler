// 홈 집계(homeGetSummary) 시험 응답 — 빈 기관(할 일 없음 · 막힘 없음). 필요한 값만 덮어쓴다(T-P5-006)
import type { HomeSummary } from '@neodb/api-client';

export const homeSummary = (o: Partial<HomeSummary> = {}): HomeSummary => ({
  asOf: '2026-12-03T00:00:00.000Z',
  slaDays: 3,
  queue: { n: 0, late: 0, oldestDays: null, top: [], more: 0 },
  orgLate: { n: 0, top: [] },
  myFix: { n: 0, first: null },
  myLive: [],
  recheckFail: null,
  linkPending: null,
  account: { until: '', daysLeft: 0, openRequests: 0 },
  viewOnly: { dictItems: 0, auditor: false },
  flow: { stages: [], done: 0, ended: 0, bottleneck: null },
  stale: null,
  blocks: [],
  areas: [],
  ...o,
}) as HomeSummary;

export const HOME_SUMMARY_PATH = '/api/v1/home/summary';
