// @vitest-environment jsdom
// T-P4-107 홈 P4 — 오늘 할 일(확인 대기 · 결재 공백 · 만료 예정 계정 · 이름 · 부서 수정 요청) · 내 계정 사용 기한 D-n(N-04) ·
// 할 일 없는 역할(조회만 · 감리) 안내 · 긴급 배너 · 내 결재 · 내 신청 · 결재 흐름 · 막힘 사유 · 오래 머무는 결재 + F-1364 상단 바 기관명.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalStats, ApprovalSummary, Area, HomeSummary, Me, System, UserItem } from '@neodb/api-client';
import { HOME_SUMMARY_PATH, homeSummary } from './home-summary-fixture';
import type { AdminRequest } from '../src/pages/settings/org/orgApi';
import { INFO_KEY } from '../src/pages/settings/org/OrgTab';
import { ORG_INFO_KEY } from '../src/shell/TopBar';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam } from './iamServer';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);

const sum = (o: Partial<ApprovalSummary> & { id: string }): ApprovalSummary => ({
  area: null,
  createdAt: '2026-12-02T01:00:00.000Z',
  doneAt: null,
  line: { policyVer: 1, steps: ['da', 'final'], systemCode: null },
  myTurn: false,
  req: 'tmod',
  rev: 1,
  step: 'da',
  title: `제목 ${o.id}`,
  type: 'dict',
  ...o,
});
const ar = (o: Partial<AdminRequest> & { id: string }): AdminRequest => ({
  after: {},
  before: {},
  canConfirm: false,
  createdAt: '2026-12-02T01:00:00.000Z',
  decidedAt: null,
  decidedBy: null,
  decidedByName: null,
  deny: null,
  impact: '',
  kind: 'role_grant',
  no: `AR-${o.id}`,
  rejectWhy: null,
  requester: 'tadm',
  requesterName: '시험 Admin',
  rev: 1,
  status: 'wait',
  target: null,
  targetName: null,
  title: '역할 부여',
  until: '2026-12-09T01:00:00.000Z',
  why: '',
  ...o,
});
const sys = (o: Partial<System> & { code: string }): System =>
  ({ dbms: 'oracle', dbmsVersion: '19c', description: '', editorCount: 1, finalModel: true, name: `시스템 ${o.code}`, naming: {}, namingRef: null, rev: 1, schema: 'S', ...o }) as unknown as System;
const area = (o: Partial<Area> & { id: string; systemCode: string }): Area =>
  ({ description: '', name: `영역 ${o.id}`, off: false, owner: null, ownerName: null, rev: 1, reviewStep: null, submittedAt: null, tables: 3, version: { baseVer: null, rev: 1, state: 'edit', ver: 1, work: null }, ...o }) as unknown as Area;
const stats = (o: Partial<ApprovalStats> = {}): ApprovalStats => ({
  approvePct: null,
  avgMs: null,
  done: 0,
  ended: 0,
  from: null,
  itemRejected: 0,
  items: 0,
  late: 0,
  live: 0,
  oldest: [],
  period: 'all',
  reasons: [],
  rejected: 0,
  requesters: [],
  slaDays: 3,
  total: 0,
  totalAll: 0,
  type: '',
  waiting: [],
  withdrawn: 0,
  ...o,
});

interface World {
  boxes?: Partial<Record<'queue' | 'mine' | 'all', ApprovalSummary[]>>;
  adminReqs?: AdminRequest[];
  myAdminReqs?: AdminRequest[];
  stats?: ApprovalStats;
  statsFail?: boolean;
  systems?: Array<{ s: System; areas: Area[] }>;
  cand?: number;
  dictTotal?: number;
  orgName?: string;
  /** 결재 머문 일 · 기한 계산의 오늘(KST) — 공용 오늘과 다를 때만(TP4107-R05) */
  apprToday?: string;
  /** 홈 집계(homeGetSummary) — 막힘 사유 · 재검사 실패 · 연결 신청(T-P5-006) */
  summary?: Partial<HomeSummary>;
  /** 홈 집계 요청 실패(500) */
  summaryFail?: boolean;
}

const dayNo = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 864e5;
/**
 * 가짜 서버의 홈 집계 — 시험 세계(부른 사람 · 목록 · 결재 통계)에서 서버처럼 센다(T-P5-006 수정 1: null = 그 줄 없음).
 * 사용 기한(14일 이하) · 보완 필요 · 기관 전체 기한 넘김(Admin) · 조회만 · 내 차례(DA · 기관 담당자 · 내 차례 문서가 있는 사람). w.summary가 덮어쓴다
 */
function serverSummary(me: Me, w: World): Partial<HomeSummary> {
  const roles = me.roles;
  const mine = w.boxes?.mine ?? [];
  const queue = w.boxes?.queue ?? [];
  const fix = mine.filter((d) => d.step === 'rejected' || d.step === 'withdrawn');
  const until = me.until ? me.until.slice(0, 10) : null;
  const left = until ? dayNo(until) - dayNo('2026-12-03') : null;
  const st = w.stats ?? stats();
  return {
    account: until && left !== null && left >= 0 && left <= 14 ? { until, daysLeft: left, openRequests: mine.filter((d) => d.step === 'da' || d.step === 'biz' || d.step === 'final').length } : null,
    myFix: { n: fix.length, first: fix[0]?.id ?? null },
    orgLate: roles.includes('admin') ? { n: st.late, top: st.oldest.map((o) => ({ id: o.id, title: o.title, type: 'dict', step: 'da', days: o.days, late: o.late })) } : null,
    viewOnly: !roles.length ? { dictItems: w.dictTotal ?? 0, auditor: false } : roles.length === 1 && roles[0] === 'auditor' ? { dictItems: w.dictTotal ?? 0, auditor: true } : null,
    queue: roles.includes('da') || roles.includes('owner') || queue.length ? { n: queue.length, late: 0, oldestDays: null, top: [], more: 0 } : null,
  } as Partial<HomeSummary>;
}

function open(me: Me, users: UserItem[], w: World = {}) {
  const iam = fakeIam(me, users);
  const sent: string[] = [];
  const view = renderApp('/', (url, init) => {
    const u = new URL(url, 'http://x');
    const p = u.pathname;
    sent.push(`${init.method ?? 'GET'} ${p}`);
    const ok = (body: unknown) => ({ status: 200, body });
    if (p === '/api/v1/approvals') return ok({ items: w.boxes?.[u.searchParams.get('box') as 'queue'] ?? [], nextCursor: null });
    if (p === '/api/v1/admin-requests') return ok({ items: w.adminReqs ?? [], nextCursor: null, waitMine: (w.adminReqs ?? []).filter((x) => x.canConfirm).length });
    if (p === '/api/v1/me/admin-requests') return ok({ items: w.myAdminReqs ?? [] });
    if (p === HOME_SUMMARY_PATH) return w.summaryFail ? { status: 500, body: { code: 'SERVER_ERROR', message: 'x' } } : ok(homeSummary({ ...serverSummary(me, w), ...w.summary }));
    if (p === '/api/v1/approval-stats') return w.statsFail ? { status: 500, body: { code: 'SERVER_ERROR', message: 'x' } } : ok(w.stats ?? stats());
    if (p === '/api/v1/systems') return ok({ items: (w.systems ?? []).map((x) => x.s), nextCursor: null });
    const m = /^\/api\/v1\/systems\/([^/]+)\/areas$/.exec(p);
    if (m) return ok({ items: (w.systems ?? []).find((x) => x.s.code === m[1])?.areas ?? [], nextCursor: null });
    if (p === '/api/v1/candidates') return ok({ items: Array.from({ length: w.cand ?? 0 }, (_, i) => ({ id: `c${i}` })), nextCursor: null });
    if (p === '/api/v1/dictionary/search') return ok({ items: [], mode: 'all', nextCursor: null, total: w.dictTotal ?? 0, totalCapped: false });
    if (p === '/api/v1/org/info') return w.orgName ? ok({ name: w.orgName, dictName: '사전', rev: 1, updatedAt: null, updatedBy: null }) : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
    return iam.responder(url, init);
  }, '2026-12-03', undefined, w.apprToday ? { apprToday: w.apprToday } : {});
  return { sent, view };
}

/** 오늘 할 일 표의 행(현황 표에도 같은 이름의 줄이 있다 — G6S8) */
const todoTr = async (name: RegExp) => {
  let tr: HTMLElement | undefined;
  await waitFor(() => {
    tr = screen.getAllByRole('row', { name }).find((x) => x.closest('table.todo'));
    expect(tr).toBeTruthy();
  });
  return tr!;
};
const todoRow = async (name: RegExp) => within(await todoTr(name)).getAllByRole('cell').map((c) => c.textContent);
const todoCalm = async () => (await screen.findByText(/^문제 없음: /, { selector: '.ok-line' })).textContent;
const heading = () => screen.findByRole('heading', { level: 1, name: '홈' });

describe('Admin 오늘 할 일 — BH-home-014 · 015 · 016 · 017 · 053 · 006', () => {
  const world: World = {
    adminReqs: [
      ar({ id: 'p1', kind: 'profile', requester: 'u9', requesterName: '<b>요청자</b>' }),
      ar({ id: 'p2', kind: 'profile', requester: 'tadm', requesterName: '시험 Admin' }),
      ar({ id: 'g1', kind: 'role_grant', requester: 'tadm' }),
    ],
    myAdminReqs: [ar({ id: 'g1', requester: 'tadm' }), ar({ id: 'g2', requester: 'tadm', status: 'ok' }), ar({ id: 'g3', requester: 'u9', target: 'tadm' })],
    stats: stats({ late: 2, live: 4, oldest: [{ id: 'REQ-2026-0001', title: '오래된 신청', days: 6, late: true }] }),
    systems: [
      { s: sys({ code: 'ERP', name: '통합ERP' }), areas: [area({ id: 'e1', systemCode: 'ERP' })] },
      { s: sys({ code: 'EMPTY', name: '빈 시스템' }), areas: [] },
    ],
  };
  const users = [userItem({ id: 'tadm', roles: ['admin'], systems: ['전체'] }), userItem({ id: 'x1', name: '가', until: '2026-12-05' })];

  it('[BH-home-016][BH-home-053][BH-home-015][BH-home-017][BH-home-014] 급한 순서 — 결재 공백 · 7일 안 만료 · 이름 · 부서 수정 요청 · 내 신청 확인 대기 · 기관 전체 기한 넘김', async () => {
    const { sent } = open(meOf('tadm'), users, world);
    expect(await todoRow(/결재 공백/)).toEqual(['결재 공백 — 처리할 사람이 없는 시스템', '1', '—', '통합ERP', '사용자 · 역할']);
    const names = [...document.querySelectorAll('#home table.todo tbody tr td:first-child')].map((x) => x.textContent);
    expect(names).toEqual(['결재 공백 — 처리할 사람이 없는 시스템', '7일 안 만료 계정', '이름 · 부서 수정 요청', '기관 담당자 확인 대기 · 내 신청', '기한 넘긴 결재 · 기관 전체']);
    expect(await todoRow(/이름 · 부서 수정 요청/)).toEqual(['이름 · 부서 수정 요청', '1', '—', '—','<b>요청자</b>']);
    const pr = screen.getByRole('row', { name: /이름 · 부서 수정 요청/ });
    expect(within(pr).getByRole('link').getAttribute('href')).toBe('/settings?user=u9');
    expect(pr.querySelector('b')).toBeNull();
    expect(await todoRow(/확인 대기 · 내 신청/)).toEqual(['기관 담당자 확인 대기 · 내 신청', '1', '—', '—','확인 요청']);
    expect(await todoRow(/^기한 넘긴 결재 · 기관 전체/)).toEqual(['기한 넘긴 결재 · 기관 전체', '2', '6일', '3일 넘김', '오래 머무는 결재']);
    expect(within(await todoTr(/^기한 넘긴 결재 · 기관 전체/)).getByRole('link').getAttribute('href')).toBe('#stale');
    // BH-home-006 긴급 배너 — 기관 전체 기한 넘김
    const ban = $('#home > .urgent')!;
    expect(ban.textContent).toContain('기관 전체 기한 넘긴 결재 2건');
    expect(within(ban).getByRole('link', { name: '오래 머무는 결재 보기' }).getAttribute('href')).toBe('#stale');
    expect(sent).toContain('GET /api/v1/approval-stats');
  });

  it('[BH-home-016] 결재할 DA가 있으면 결재 공백 없음 · 기관 전체 기한 넘김 0건은 ‘문제 없음’ 줄에', async () => {
    open(meOf('tadm'), [...users, userItem({ id: 'd1', roles: ['da'], systems: ['ERP'] }), userItem({ id: 'o1', roles: ['owner'], systems: ['ERP'] })], { ...world, stats: stats() });
    await screen.findByRole('row', { name: /7일 안 만료 계정/ });
    expect(screen.queryByRole('row', { name: /결재 공백/ })).toBeNull();
    expect((await todoCalm())).toContain('기한 넘긴 결재 · 기관 전체 0건');
    expect($('#home > .urgent')).toBeNull();
  });

  it('[TP4107-02][BH-home-043][BH-home-045][BH-home-046] 볼 수 있는 기한 초과 6건 + 내 차례 0건 → 머리 ‘기한 넘김 6’ · 5줄 · 나머지 1건 · 오래 머무는 결재 5줄', async () => {
    const oldest = Array.from({ length: 5 }, (_, i) => ({ id: `REQ-2026-020${i}`, title: `늦은 ${i}`, days: 10 - i, late: true }));
    open(meOf('tadm'), users, { ...world, stats: stats({ late: 6, live: 6, oldest }) });
    const sec = await screen.findByRole('heading', { name: '내 결재 · 기한 넘김' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: 'REQ-2026-0200' });
    expect(sec.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(sec.querySelector('.sec-h')!.textContent).toContain('기한 넘김 6');
    expect(within(sec).getByRole('link', { name: '나머지 1건 결재함에서 보기' }).getAttribute('href')).toBe('/approvals?box=all');
    const stale = $('#stale')!;
    expect([...stale.querySelectorAll('tbody tr a.mono')].map((a) => a.textContent)).toEqual(oldest.map((o) => o.id));
  });

  it('[TP4107-06][BH-home-015] 기관 담당자 확인 대기 · 내 신청 — 끝까지 읽는 대기 목록에서 내 신청을 센다(최근 50건 밖이어도)', async () => {
    open(meOf('tadm'), users, { ...world, adminReqs: [...world.adminReqs!, ar({ id: 'g7', kind: 'role_grant', requester: 'tadm' }), ar({ id: 'g8', kind: 'role_grant', requester: 'u9' })], myAdminReqs: [] });
    expect(await todoRow(/확인 대기 · 내 신청/)).toEqual(['기관 담당자 확인 대기 · 내 신청', '2', '—', '—','확인 요청']);
  });

  it('[TP4107-07] 집계를 읽지 못하면 내 결재 섹션은 ‘없습니다’ 대신 기한 넘긴 결재를 읽지 못했다는 안내 — 읽은 내 차례는 그대로', async () => {
    // 결재 통계와 홈 집계를 모두 못 읽은 경우(홈 집계만 있으면 그 orgLate로 그린다 — TP5006-01)
    open(meOf('tadm'), users, { ...world, statsFail: true, summaryFail: true });
    const sec = await screen.findByRole('heading', { name: '내 결재 · 기한 넘김' }).then((h) => h.closest('section')!);
    expect(await within(sec).findByText('기관 전체 기한 넘긴 결재를 불러오지 못했습니다. 화면을 새로 고치세요')).toBeTruthy();
    expect(within(sec).queryByText('내 차례 결재와 기한 넘긴 결재가 없습니다.')).toBeNull();
    cleanup();
    open(meOf('tadm'), users, { ...world, statsFail: true, summaryFail: true, boxes: { queue: [sum({ id: 'REQ-2026-0300', myTurn: true })] } });
    const sec2 = await screen.findByRole('heading', { name: '내 결재 · 기한 넘김' }).then((h) => h.closest('section')!);
    await within(sec2).findByRole('link', { name: 'REQ-2026-0300' });
    expect(within(sec2).getByText('기관 전체 기한 넘긴 결재를 불러오지 못했습니다. 화면을 새로 고치세요')).toBeTruthy();
  });
});

describe('기관 담당자 — BH-home-009 · 010 · 004 · 045 · 046', () => {
  const late = sum({ id: 'REQ-2026-0010', createdAt: '2026-11-28T01:00:00.000Z', myTurn: true, step: 'final', title: '아주 긴 제목의 신청' });
  const fresh = sum({ id: 'REQ-2026-0011', createdAt: '2026-12-02T01:00:00.000Z', myTurn: true, step: 'final' });
  it('[BH-home-009][BH-home-010][BH-home-004] 확인 요청 N건 · 7일 안 확인 · 결재 대기(가장 오래 · 기한 넘김) · 긴급 배너', async () => {
    open(meOf('town'), [], { adminReqs: [ar({ id: 'a1', canConfirm: true }), ar({ id: 'a2', canConfirm: true }), ar({ id: 'a3', canConfirm: false })], boxes: { queue: [fresh, late] } });
    expect(await todoRow(/관리 변경 확인 요청/)).toEqual(['관리 변경 확인 요청', '2', '—', '7일 안 확인', '확인 요청']);
    expect(within(screen.getByRole('row', { name: /관리 변경 확인 요청/ })).getByRole('link').getAttribute('href')).toBe('/approvals?box=confirm');
    expect(await todoRow(/결재 대기 · 내 차례/)).toEqual(['결재 대기 · 내 차례', '2', '5일', '기한 넘김 1', '결재함']);
    const ban = $('#home > .urgent')!;
    expect(ban.textContent).toContain('기한 넘긴 결재 1건');
    expect(within(ban).getByRole('link', { name: '결재함 열기' }).getAttribute('href')).toBe('/approvals?box=queue');
  });

  it('[BH-home-045] 내 결재 · 기한 넘김 — 기한 넘김 먼저, 머리에 ‘기한 넘김 N’, 제목 툴팁', async () => {
    open(meOf('town'), [], { boxes: { queue: [fresh, late] } });
    const sec = await screen.findByRole('heading', { name: '내 결재 · 기한 넘김' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: 'REQ-2026-0010' });
    const rows = [...sec.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent));
    expect(rows).toEqual([
      ['REQ-2026-0010', '아주 긴 제목의 신청', '내 차례', '기한 넘김 5일'],
      ['REQ-2026-0011', '제목 REQ-2026-0011', '내 차례', '1일'],
    ]);
    expect(sec.querySelector('td.rt')!.getAttribute('title')).toBe('아주 긴 제목의 신청');
    expect(sec.querySelector('.sec-h')!.textContent).toContain('기한 넘김 1');
  });

  it('[TP4107-R05] 머문 일 · 기한은 결재 날짜(KST), 사용 기한은 공용 오늘 — KST로 하루 넘어가도 오늘 만료 계정은 그대로 쓴다', async () => {
    // 공용 오늘 12-03(브라우저 · 서버) · KST 12-04 — 사용 기한 12-03인 기관 담당자
    open({ ...meOf('town'), until: '2026-12-03' }, [], { boxes: { queue: [fresh, late] }, apprToday: '2026-12-04' });
    const sec = await screen.findByRole('heading', { name: '내 결재 · 기한 넘김' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: 'REQ-2026-0010' });
    expect([...sec.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['REQ-2026-0010', '아주 긴 제목의 신청', '내 차례', '기한 넘김 6일'],
      ['REQ-2026-0011', '제목 REQ-2026-0011', '내 차례', '2일'],
    ]);
    expect(await todoRow(/결재 대기 · 내 차례/)).toEqual(['결재 대기 · 내 차례', '2', '6일', '기한 넘김 1', '결재함']);
    expect(document.body.textContent).toContain('내 계정 사용 기한 D-0');
  });

  it('[BH-home-046] 5건을 넘으면 ‘나머지 N건 결재함에서 보기’ / 없으면 빈 문구', async () => {
    const many = Array.from({ length: 7 }, (_, i) => sum({ id: `REQ-2026-01${i}`, myTurn: true }));
    open(meOf('town'), [], { boxes: { queue: many } });
    expect((await screen.findByRole('link', { name: '나머지 2건 결재함에서 보기' })).getAttribute('href')).toBe('/approvals?box=queue');
    cleanup();
    open(meOf('town'), [], {});
    expect(await screen.findByText('내 차례 결재와 기한 넘긴 결재가 없습니다.')).toBeTruthy();
  });
});

describe('모델러 — N-04 · BH-home-018 · 022 · 005 · 020 · 033 · 034 · 035', () => {
  const me = { ...meOf('tmod'), until: '2026-12-10' };
  const mine = [
    sum({ id: 'REQ-2026-0020', step: 'da', createdAt: '2026-12-01T01:00:00.000Z', req: 'tmod' }),
    sum({ id: 'REQ-2026-0021', step: 'rejected', req: 'tmod', title: '반려된 신청' }),
    sum({ id: 'REQ-2026-0022', step: 'done', req: 'tmod', doneAt: '2026-12-02T01:00:00.000Z' }),
  ];
  const world: World = { boxes: { mine }, systems: [{ s: sys({ code: 'ERP' }), areas: [area({ id: 'e1', systemCode: 'ERP', bad: 3 } as Partial<Area> & { id: string; systemCode: string }), area({ id: 'e2', systemCode: 'ERP', bad: 2, version: { baseVer: null, rev: 1, state: 'review', ver: 1, work: null } } as unknown as Partial<Area> & { id: string; systemCode: string })] }] };

  it('[N-04][BH-home-018] 사용 기한 14일 이하 — ‘내 계정 사용 기한 D-n (날짜)’ · 진행 중 내 신청 수 · 남은 일', async () => {
    open(me, [], world);
    expect(await todoRow(/내 계정 사용 기한/)).toEqual(['내 계정 사용 기한 D-7 (2026-12-10)', '1', '—', '남은 일: 진행 중 신청', '내 신청']);
    expect(within(screen.getByRole('row', { name: /내 계정 사용 기한/ })).getByRole('link').getAttribute('href')).toBe('/approvals?box=mine');
  });

  it('[N-04] 기한이 15일 넘게 남았거나 없으면 그 줄이 없다', async () => {
    open(meOf('tmod'), [], world);
    await screen.findByRole('row', { name: /보완 필요 · 내 신청/ });
    expect(document.body.textContent).not.toContain('내 계정 사용 기한');
  });

  it('[BH-home-022][BH-home-005][BH-home-020] 보완 필요 · 내 신청 → 첫 문서, 긴급 배너 1건이면 ‘{번호} 열기’, 미준수(작업 중 영역만)', async () => {
    open(me, [], world);
    expect(await todoRow(/보완 필요 · 내 신청/)).toEqual(['보완 필요 · 내 신청', '1', '—', '반려·회수', 'REQ-2026-0021']);
    const ban = $('#home > .urgent')!;
    expect(ban.textContent).toContain('보완 필요한 내 신청 1건');
    expect(within(ban).getByRole('link', { name: 'REQ-2026-0021 열기' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0021');
    expect(await todoRow(/미준수 · 내 업무 영역/)).toEqual(['미준수 · 내 업무 영역', '3', '—', '—','표준 맞추기']);
    expect(within(screen.getByRole('row', { name: /미준수 · 내 업무 영역/ })).getByRole('link').getAttribute('href')).toBe('/standardize?area=e1&f=todo');
  });

  it('[BH-home-033][BH-home-035] 내 신청 — 보완 필요 먼저 · 진행 중만 머문 일 · 완료 N건 끝 4자리', async () => {
    open(me, [], world);
    await heading();
    const sec = await screen.findByRole('heading', { name: '내 신청' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: 'REQ-2026-0021' });
    expect([...sec.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['REQ-2026-0021', '반려됨', ''],
      ['REQ-2026-0020', 'DA 승인', '2일'],
    ]);
    expect(within(sec).getByRole('link', { name: 'REQ-2026-0021' }).getAttribute('title')).toBe('반려된 신청');
    expect(sec.querySelector('.ok-line')!.textContent).toBe('완료 1건: 0022');
    expect(within(sec).getByRole('link', { name: '0022' }).getAttribute('href')).toBe('/approvals?doc=REQ-2026-0022');
  });

  it('[BH-home-034] 진행 중인 신청이 없으면 ‘진행 중인 신청이 없습니다.’', async () => {
    open(meOf('tmod'), [], {});
    const sec = await screen.findByRole('heading', { name: '내 신청' }).then((h) => h.closest('section')!);
    expect(await within(sec).findByText('진행 중인 신청이 없습니다.')).toBeTruthy();
  });
});

describe('할 일 없는 역할 안내 — BH-home-019 · 008', () => {
  it('[BH-home-019] 조회만 — ‘조회 — 표준 사전’ 사전 항목 수 · [표준 사전], 관리 · 집계 값은 부르지 않는다', async () => {
    const { sent } = open(meOf('tview'), [], { dictTotal: 120 });
    expect(await todoRow(/조회 — 표준 사전/)).toEqual(['조회 — 표준 사전', '120', '—', '—','표준 사전']);
    expect(within(screen.getByRole('row', { name: /조회 — 표준 사전/ })).getByRole('link').getAttribute('href')).toBe('/dictionary');
    expect(sent.filter((s) => /admin-requests|approval-stats|\/users$/.test(s))).toEqual([]);
  });

  it('[BH-home-019] 감리 — ‘감리 — 끝난 결재 문서’ 수 · [결재함 전체], 감사 로그 안내는 문제 없음 줄에', async () => {
    open(meOf('taud'), [], { boxes: { all: [sum({ id: 'D1', step: 'done' }), sum({ id: 'D2', step: 'done' }), sum({ id: 'L1', step: 'da' })] } });
    expect(await todoRow(/감리 — 끝난 결재 문서/)).toEqual(['감리 — 끝난 결재 문서', '2', '—', '—','결재함 전체']);
    expect((await todoCalm())).toContain('감리 — 감사 로그 · 산출물 0건');
  });

  it('[BH-home-008] 처리할 일이 모두 0건이면 한 줄로 접히고 툴팁에 ‘문제 없음: …’', async () => {
    open(meOf('tda'), [], { cand: 0 });
    const end = await screen.findByText('처리할 일이 없습니다');
    expect(end.closest('section')!.className).toContain('calm');
    expect(end.getAttribute('title')).toBe('문제 없음: 결재 대기 · 내 차례 0건, 후보 큐 · 판단 대기 0건, 보완 필요 · 내 신청 0건');
  });

  it('[BH-home-011] DA — 후보 큐 · 판단 대기 N건 · [후보 큐]', async () => {
    open(meOf('tda'), [], { cand: 4 });
    expect(await todoRow(/후보 큐 · 판단 대기/)).toEqual(['후보 큐 · 판단 대기', '4', '—', '—','후보 큐']);
  });
});

describe('결재 흐름 · 막힘 사유 · 오래 머무는 결재 — BH-home-038 · 039 · 040 · 041 · 043', () => {
  it('[BH-home-038][BH-home-039][BH-home-043][BH-home-040] DA — 단계별 막대 · 병목 · 상위 5건 · 사유', async () => {
    const all = [
      sum({ id: 'A1', step: 'da', createdAt: '2026-11-27T01:00:00.000Z' }),
      sum({ id: 'A2', step: 'da', createdAt: '2026-11-29T01:00:00.000Z' }),
      sum({ id: 'A3', step: 'final', createdAt: '2026-12-02T01:00:00.000Z' }),
      sum({ id: 'A4', step: 'done' }),
      sum({ id: 'A5', step: 'withdrawn' }),
    ];
    open(meOf('tda'), [], {
      boxes: { all },
      summary: {
        blocks: [
          { kind: '반려 사유', n: 1, texts: [{ text: '중복 용어', docs: ['A3'], more: 0 }] },
          {
            kind: '사전 신청 검사 문제',
            n: 3,
            texts: [
              { text: '금칙어 용어 ‘가’', docs: ['A1'], more: 0 },
              { text: '금칙어 용어 ‘나’', docs: ['A2', 'A4', 'A5'], more: 1 },
            ],
          },
        ],
      },
      stats: stats({ reasons: [{ text: '도메인 ‘금액’이 사전에 없습니다', n: 3, kinds: ['item'] }, { text: '중복 용어', n: 1, kinds: ['doc'] }], oldest: [{ id: 'A1', title: '오래된 것', days: 6, late: true }, { id: 'A3', title: '새 것', days: 1, late: false }] }),
    });
    const flow = await screen.findByRole('heading', { name: '결재 흐름' }).then((h) => h.closest('section')!);
    await within(flow).findByText('DA 승인 대기');
    expect([...flow.querySelectorAll('.hbar')].map((b) => [b.children[0]!.textContent, b.children[2]!.textContent])).toEqual([
      ['DA 승인 대기', '2 · 5.0일'],
      ['최종 승인 대기', '1 · 1.0일'],
      ['완료', '1'],
      ['반려·회수', '1'],
    ]);
    expect(flow.querySelector('.sec-h')!.textContent).toContain('병목 DA 승인 5.0일');
    expect(flow.querySelector('.hbar i.hi')).toBeTruthy();
    // 막힘 사유는 홈 집계 blocks(실제 문구 · 문서 번호 — 목업 home.html 188 ~ 196줄, T-P5-006)
    const block = screen.getByRole('heading', { name: '막힘 사유' }).closest('section')!;
    await waitFor(() => expect(block.querySelectorAll('ol.reasons > li').length).toBe(2));
    expect([...block.querySelectorAll('ol.reasons > li')].map((l) => l.textContent)).toEqual([
      '사전 신청 검사 문제 3건금칙어 용어 ‘가’ A1금칙어 용어 ‘나’ A2금칙어 용어 ‘나’ A4외 2건 — 결재함에서 보기',
      '중복 용어 1건 A3',
    ]);
    expect(block.querySelector('ol.reasons > li:nth-child(2) a.mono')!.getAttribute('href')).toBe('/approvals?doc=A3');
    expect(block.querySelector('ul.rx li:last-child a')!.getAttribute('href')).toBe('/approvals?box=all');
    const stale = $('#stale')!;
    expect([...stale.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['A1', 'DA 승인', '6일'],
      ['A3', '최종 승인', '1일'],
    ]);
    expect(stale.querySelector('tbody tr .badge.b-danger')!.textContent).toBe('6일');
  });

  it('[BH-home-041][BH-home-043] 사유 · 진행 중 결재가 없으면 빈 문구', async () => {
    open(meOf('tda'), [], {});
    expect(await screen.findByText('막힌 신청이 없습니다.')).toBeTruthy();
    expect(await screen.findByText('진행 중인 결재가 없습니다')).toBeTruthy();
  });
});

describe('F-1364 상단 바 기관명', () => {
  it('[F-1364] 기관 정보(orgGetInfo)의 기관명을 쓴다', async () => {
    open(meOf('tmod'), [], { orgName: '시험기관' });
    await heading();
    await screen.findByText('시험기관');
    expect($('.topbar .org')!.textContent).toBe('시험기관');
  });

  it('[F-1364] 설정 › 기관 저장(setQueryData INFO_KEY)이 상단 바와 같은 쿼리 키 — 저장 직후 반영', () => {
    expect(ORG_INFO_KEY).toEqual(INFO_KEY);
  });

  it('[F-1364] 기관 정보를 읽지 못하면 빌드 설정값', async () => {
    open(meOf('tmod'), [], {});
    await heading();
    expect($('.topbar .org')!.textContent).toBe('한국데이터진흥원');
  });
});
