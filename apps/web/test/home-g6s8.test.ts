// @vitest-environment jsdom
// T-P4-G6S8 — 홈(SC-55) 미구현 섹션: 머리 판 링크(home.html 72줄) · 역할 요청 할 일(112줄) · 상태 없는 칸 ‘—’(135줄) ·
// 업무 영역(136 ~ 145줄) · 현황(147 ~ 164줄) · 내 후보(168 ~ 169 · 180줄) · 사전 변경 6주(199 ~ 203줄).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { defaultPolicyBody, type PolicyBody } from '@neodb/domain';
import { offRules } from '@neodb/rules';
import type { Area, ApprovalStats, Candidate, DictChange, Me, System, UserItem } from '@neodb/api-client';
import type { AdminRequest } from '../src/pages/settings/org/orgApi';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam } from './iamServer';
import { HOME_SUMMARY_PATH, homeSummary } from './home-summary-fixture';
import { CHANGE_PAGES, compMatches } from '../src/pages/home/useHome';
import { PARTIAL_CHANGES } from '../src/pages/home/HomePage';
import { areaRow, lastChangeDays, ledgerRows, monthCount, myCands, totalRate, weekBars, weeksFrom } from '../src/pages/home/sections';
import { homeLayout } from '../src/pages/home/layout';
import { todoRows } from '../src/pages/home/todo';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);

const sys = (o: Partial<System> & { code: string }): System =>
  ({ dbms: 'Oracle', dbmsVersion: '19c', description: '', editorCount: 1, finalModel: true, name: `시스템 ${o.code}`, naming: {}, namingRef: null, rev: 1, schema: 'S', ...o }) as unknown as System;
const area = (o: Partial<Area> & { id: string; systemCode: string }, state: 'edit' | 'review' | 'confirmed' = 'edit'): Area =>
  ({ description: '', name: `영역 ${o.id}`, off: false, owner: null, ownerName: null, rev: 1, reviewStep: null, submittedAt: null, tables: 3, version: { baseVer: null, rev: 1, state, ver: 1, work: null }, ...o }) as unknown as Area;
const stats = (o: Partial<ApprovalStats> = {}): ApprovalStats =>
  ({ approvePct: null, avgMs: null, done: 0, ended: 0, from: null, itemRejected: 0, items: 0, late: 0, live: 0, oldest: [], period: 'all', reasons: [], rejected: 0, requesters: [], slaDays: 3, total: 0, totalAll: 0, type: '', waiting: [], withdrawn: 0, ...o }) as ApprovalStats;
const ar = (o: Partial<AdminRequest> & { id: string }): AdminRequest =>
  ({ after: {}, before: {}, canConfirm: false, createdAt: '2026-12-02T01:00:00.000Z', decidedAt: null, decidedBy: null, decidedByName: null, deny: null, impact: '', kind: 'role_change', no: `AR-${o.id}`, rejectWhy: null, requester: 'u1', requesterName: '요청자', rev: 1, status: 'wait', target: null, targetName: null, title: '역할 변경', until: '2026-12-09T01:00:00.000Z', why: '', ...o }) as AdminRequest;
const cand = (o: Partial<Candidate> & { id: string }): Candidate =>
  ({ abbr: 'X', createdAt: '2026-12-01T01:00:00.000Z', createdBy: { id: 'tmod', name: '모델러' }, doc: null, kind: 'word', name: `후보 ${o.id}`, placeCount: 1, rev: 1, similar: null, state: 'open', ...o }) as Candidate;
const chg = (item: string, at: string): DictChange =>
  ({ act: 'add', at, by: null, byName: null, docId: 'D', fields: [], item, itemId: item, kind: 'word', origin: 'approved', pub: null, req: 'u', reqName: null, ver: 1 }) as DictChange;

interface World {
  systems?: Array<{ s: System; areas: Area[] }>;
  comp?: Record<string, { tot: number; bad: number }>;
  compFail?: boolean;
  /** 영역 · 쿼리마다 준수 응답(없으면 comp) — basis 확인 · 행 하나만 실패 */
  compAt?: (areaId: string, q: URLSearchParams) => { status: number; body: unknown } | undefined;
  /** 검수 기준 본문(없으면 빈 객체) */
  ruleBody?: unknown;
  /** 후보 상세 — 발생 위치를 더한 사람 id */
  placesBy?: Record<string, string[]>;
  /** 후보 상세가 500인 후보 id */
  candFail?: string[];
  goal?: number;
  adminReqs?: AdminRequest[];
  cands?: Candidate[];
  changes?: DictChange[];
  /** 사전 변경 총건수(없으면 changes 길이) — 쪽마다 같은 changes를 준다(F-1526 상한) */
  changesTotal?: number;
  stats?: ApprovalStats;
  dictTotal?: number;
  candOpen?: number;
}

function open(me: Me, users: UserItem[], w: World = {}) {
  const iam = fakeIam(me, users);
  const sent: string[] = [];
  renderApp('/', (url, init) => {
    const u = new URL(url, 'http://x');
    const p = u.pathname;
    sent.push(`${init.method ?? 'GET'} ${p}${u.search}`);
    const ok = (body: unknown) => ({ status: 200, body });
    if (p === '/api/v1/approvals') return ok({ items: [], nextCursor: null });
    if (p === '/api/v1/admin-requests') return ok({ items: w.adminReqs ?? [], nextCursor: null, waitMine: 0 });
    if (p === '/api/v1/me/admin-requests') return ok({ items: [] });
    if (p === '/api/v1/approval-stats') return ok(w.stats ?? stats());
    if (p === HOME_SUMMARY_PATH) return ok(homeSummary());
    if (p === '/api/v1/approval-policy') return ok({ finalDict: true, selfAppr: false, ver: 2, goalPct: w.goal ?? 90, slaDays: 3, updatedAt: null, updatedBy: null });
    if (p === '/api/v1/rule-policy') return ok({ at: null, body: w.ruleBody ?? offFree(), by: null, ver: 7 });
    if (p === '/api/v1/dictionary/common-editions') return ok({ items: [{ round: 8, ver: '2025.11', current: true }] });
    if (p === '/api/v1/publication-state') return ok({ at: '2026-11-30T03:00:00.000Z', by: null, pending: {}, round: 4, why: null });
    if (p === '/api/v1/dictionary/changes') return ok({ base: 0, items: w.changes ?? [], since: null, total: w.changesTotal ?? (w.changes ?? []).length });
    if (p === '/api/v1/systems') return ok({ items: (w.systems ?? []).map((x) => x.s), nextCursor: null });
    const m = /^\/api\/v1\/systems\/([^/]+)\/areas$/.exec(p);
    if (m) return ok({ items: (w.systems ?? []).find((x) => x.s.code === m[1])?.areas ?? [], nextCursor: null });
    const c = /^\/api\/v1\/areas\/([^/]+)\/compliance$/.exec(p);
    if (c && w.compAt?.(c[1]!, u.searchParams)) return w.compAt(c[1]!, u.searchParams)!;
    if (c) return w.compFail ? { status: 500, body: { code: 'SERVER_ERROR', message: 'x' } } : ok({ bad: 0, tot: 0, ...(w.comp?.[c[1]!] ?? {}) });
    if (p === '/api/v1/candidates') {
      const st = u.searchParams.get('state');
      return ok({ items: st === 'open' ? Array.from({ length: w.candOpen ?? 0 }, (_, i) => cand({ id: `o${i}` })) : (w.cands ?? []), nextCursor: null });
    }
    const cd = /^\/api\/v1\/candidates\/([^/]+)$/.exec(p);
    if (cd) {
      const x = (w.cands ?? []).find((y) => y.id === cd[1]);
      if (!x) return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
      if (w.candFail?.includes(x.id)) return { status: 500, body: { code: 'SERVER_ERROR', message: 'x' } };
      const by = [x.createdBy.id, ...(w.placesBy?.[x.id] ?? [])];
      return ok({ ...x, places: by.map((id, i) => ({ areaId: null, areaName: null, at: x.createdAt, attrId: null, attrName: null, by: { id, name: id }, entId: null, entName: `E${i}`, systemName: null, ver: null })), requesters: [x.createdBy], openRequest: null });
    }
    if (p === '/api/v1/dictionary/search') return ok({ items: [], mode: 'all', nextCursor: null, total: w.dictTotal ?? 0, totalCapped: false });
    return iam.responder(url, init);
  });
  return { sent };
}
const heading = () => screen.findByRole('heading', { level: 1, name: '홈' });
/** 꺼 둔 규칙이 하나도 없는 검수 기준(기본값의 off를 warn으로) */
const offFree = (): PolicyBody => JSON.parse(JSON.stringify(defaultPolicyBody()).replace(/"off"/g, '"warn"')) as PolicyBody;
const waitLedger = async (): Promise<Element> => {
  await waitFor(() => expect(document.querySelector('table.ledger tbody tr')).not.toBeNull());
  return document.querySelector('table.ledger')!;
};
const rowsOf = (el: Element) => [...el.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent));

describe('머리 판 링크 — BH-home-002 · 003', () => {
  it('[BH-home-002][BH-home-003] ‘공통표준 8차(2025.11)’ → /std-common(툴팁) · ‘기관 사전 제정 4차’ → /dict-history', async () => {
    open(meOf('tmod'), []);
    await heading();
    const dv = await screen.findByText(/공통표준 8차/, { selector: '#dictver a' }).then((a) => a.closest('#dictver')!);
    expect(dv.textContent).toBe('공통표준 8차(2025.11) · 기관 사전 제정 4차');
    const a = within(dv as HTMLElement).getByRole('link', { name: '공통표준 8차(2025.11)' });
    expect(a.getAttribute('href')).toBe('/std-common');
    expect(a.getAttribute('title')).toBe('공통표준 · 행정표준코드 화면 열기');
    expect(within(dv as HTMLElement).getByRole('link', { name: '기관 사전 제정 4차' }).getAttribute('href')).toBe('/dict-history');
  });
});

// BH-home-026은 연결 신청 분기(‘{번호} 완료 후 확정’)가 미구현이라 E2E가 fixme — 부분 시험에는 태그를 달지 않는다(D-094 §6)
describe('업무 영역 — BH-home-023 · 024 · 025 · 027 · 028 · 052', () => {
  const world: World = {
    systems: [
      { s: sys({ code: 'ERP', name: '통합ERP' }), areas: [area({ id: 'e1', systemCode: 'ERP', name: '인사' }), area({ id: 'e2', systemCode: 'ERP', name: '빈', tables: 0 }), area({ id: 'e3', systemCode: 'ERP', name: '확정' }, 'confirmed')] },
      { s: sys({ code: 'HR', name: '인사시스템', dbms: 'PostgreSQL' as System['dbms'] }), areas: [area({ id: 'h1', systemCode: 'HR', name: '급여' }, 'review'), area({ id: 'h2', systemCode: 'HR', name: '지움', off: true })] },
    ],
    comp: { e1: { tot: 10, bad: 2 }, e3: { tot: 4, bad: 0 }, h1: { tot: 5, bad: 0 } },
  };

  it('[BH-home-023][BH-home-024][BH-home-027][BH-home-028] Admin — 전체 영역 표 · 미산정 · 다음 행동 · 목표선 · 목표 미만 색 · 아래 안내', async () => {
    const h1 = { ...world.systems![1]!.areas[0]!, reviewDocId: 'MDL-2026-0009', reviewStep: 'da', submittedAt: '2026-11-28T01:00:00.000Z' } as Area;
    open(meOf('tadm'), [], { ...world, systems: [world.systems![0]!, { ...world.systems![1]!, areas: [h1, world.systems![1]!.areas[1]!] }], goal: 85 });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '인사' });
    expect([...sec.querySelectorAll('thead th')].map((x) => x.textContent)).toEqual(['영역', '시스템', '단계', '준수율', '미준수', '다음 행동']);
    expect(rowsOf(sec)).toEqual([
      ['인사', '통합ERP Oracle', '표준 맞추기', '80%', '2', '표준 맞추기'],
      ['빈', '통합ERP Oracle', '작업', '미산정', '—', '모델 없음'],
      ['확정', '통합ERP Oracle', '확정', '100%', '—', '다음 버전 시작'],
      ['급여', '인사시스템 PostgreSQL', '검토', '100%', '—', 'MDL-2026-0009 5일'],
    ]);
    // 목표 85% — 80%는 목표 미만(빨강), 목표선 left 85%
    const bars = sec.querySelectorAll<HTMLElement>('.mbar');
    expect(bars[0]!.className).toBe('mbar bad');
    expect(bars[1]!.className).toBe('mbar');
    expect(bars[0]!.querySelector<HTMLElement>('b')!.style.left).toBe('85%');
    expect(bars[0]!.querySelector<HTMLElement>('i')!.style.width).toBe('80%');
    expect(sec.querySelector('.badge.b-warning')!.getAttribute('title')).toBe('엔터티 · 속성이 없어 준수율을 계산하지 않았습니다');
    expect(within(sec).getByRole('link', { name: 'MDL-2026-0009' }).getAttribute('href')).toBe('/approvals?doc=MDL-2026-0009');
    expect(within(sec).getAllByRole('link', { name: '표준 맞추기' })[0]!.getAttribute('href')).toBe('/standardize?area=e1&f=todo');
    expect(within(sec).getByRole('link', { name: '다음 버전 시작' }).getAttribute('href')).toBe('/model?area=e3');
    expect(sec.querySelector('.ok-line')!.textContent).toBe('막대의 세로 눈금은 목표 준수율 85%입니다. 준수율은 검수 기준 v7로 계산합니다.');
  });

  it('[BH-home-024][BH-home-052] 모델러 — 담당 시스템(ERP) 영역만 · 빈 영역은 [모델 엑셀 가져오기] · [모델 시작] · 미준수 없는 작업 영역은 [확정 신청]', async () => {
    open(meOf('tmod'), [], { ...world, comp: { ...world.comp, e1: { tot: 10, bad: 0 } } });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '인사' });
    expect(rowsOf(sec).map((r) => r[0])).toEqual(['인사', '빈', '확정']);
    expect(within(sec).getByRole('link', { name: '모델 엑셀 가져오기' }).getAttribute('href')).toBe('/import-excel?area=e2');
    expect(within(sec).getByRole('link', { name: '모델 시작' }).getAttribute('href')).toBe('/model?area=e2');
    expect(within(sec).getByRole('link', { name: '확정 신청' }).getAttribute('href')).toBe('/model?area=e1');
    // 목표는 settings 권한에만 — 모델러는 목표선 · 목표 문구 없이(거짓 기본값을 쓰지 않는다)
    expect(sec.querySelector('.mbar b')).toBeNull();
    expect(sec.querySelector('.ok-line')!.textContent).toBe('준수율은 검수 기준 v7로 계산합니다.');
  });

  it('[BH-home-025] 보여 줄 영역이 없으면 ‘담당 업무 영역이 없습니다.’ · 준수를 읽지 못하면 실패 한 줄', async () => {
    open(meOf('tmod'), [], { systems: [] });
    await heading();
    expect(await within($('#areas')!).findByText('담당 업무 영역이 없습니다.')).toBeTruthy();
    cleanup();
    open(meOf('tmod'), [], { ...world, compFail: true });
    await heading();
    expect(await within($('#areas')!).findByText('불러오지 못했습니다. 화면을 새로 고치세요')).toBeTruthy();
  });
});

describe('현황 · 사전 변경 — BH-home-030 · 031 · 032 · 044', () => {
  it('[BH-home-030][BH-home-031][BH-home-032][BH-home-044] Admin — 현황 7줄 · 링크 · 좁은 칸 기준(.lb) · 6주 막대 · 공표 주', async () => {
    open(meOf('tadm'), [], {
      systems: [{ s: sys({ code: 'ERP', name: '통합ERP' }), areas: [area({ id: 'e1', systemCode: 'ERP' }), area({ id: 'e3', systemCode: 'ERP' }, 'confirmed')] }],
      comp: { e1: { tot: 10, bad: 3 }, e3: { tot: 10, bad: 0 } },
      goal: 90,
      stats: stats({ late: 2, live: 5, avgMs: 4.5 * 864e5 }),
      dictTotal: 321,
      candOpen: 3,
      changes: [chg('a', '2026-12-02T02:00:00.000Z'), chg('a', '2026-12-01T02:00:00.000Z'), chg('b', '2026-12-01T02:00:00.000Z'), chg('c', '2026-11-25T02:00:00.000Z'), chg('d', '2026-10-01T02:00:00.000Z')],
    });
    await heading();
    const sec = await screen.findByRole('heading', { name: '현황' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: '표준 준수율' });
    expect([...sec.querySelectorAll('thead th')].map((x) => x.textContent)).toEqual(['항목', '값', '기준', '판정']);
    expect(rowsOf(sec)).toEqual([
      ['표준 준수율', '85%목표 90%', '목표 90%', '5%p 부족'],
      ['기한 넘긴 결재 · 기관 전체', '20건', '0건', '2건 넘김'],
      ['평균 처리 기간', '4.5일3일 이내', '3일 이내', '1.5일 초과'],
      ['진행 중 결재', '5', '—', '—'],
      ['확정된 업무 영역', '1/2', '—', '검토 중 0'],
      ['표준 사전 항목', '321', '—', '이번 달 2건 변경'],
      ['후보 큐 대기', '3', '—', '—'],
    ]);
    const href = (n: string) => within(sec).getByRole('link', { name: n }).getAttribute('href');
    expect([href('표준 준수율'), href('기한 넘긴 결재 · 기관 전체'), href('진행 중 결재'), href('확정된 업무 영역'), href('표준 사전 항목'), href('후보 큐 대기')]).toEqual([
      '#areas',
      '#stale',
      '/approvals?box=mine',
      '#areas',
      '/dictionary',
      '/candidates',
    ]);
    expect(within(sec).queryByRole('link', { name: '평균 처리 기간' })).toBeNull();
    expect(sec.querySelectorAll('td.gap.bad')).toHaveLength(3);
    expect(sec.querySelectorAll('th.bc')).toHaveLength(1);
    expect(sec.querySelectorAll('.lb')).toHaveLength(3);
    // 사전 변경 6주 — 오늘 12/3(목): 주 끝 10/29 · 11/5 · 11/12 · 11/19 · 11/26 · 12/3, 공표 11/30이 든 주 강조
    const w = await screen.findByRole('heading', { name: '사전 변경 · 최근 6주' }).then((h) => h.closest('section')!);
    const cs = [...w.querySelectorAll('.cols6 .c')];
    expect(cs.map((c) => c.querySelector('span')!.textContent)).toEqual(['10/29', '11/5', '11/12', '11/19', '11/26', '12/3 공표']);
    expect(cs.map((c) => c.querySelector('b')!.textContent)).toEqual(['', '', '', '', '1', '2']);
    expect(cs.map((c) => c.className)).toEqual(['c', 'c', 'c', 'c', 'c', 'c pub']);
    expect((cs[5]!.querySelector('i') as HTMLElement).style.height).toBe('64px');
    expect((cs[4]!.querySelector('i') as HTMLElement).style.height).toBe('32px');
  });
});

describe('역할 요청 · 상태 칸 — BH-home-013 · 007', () => {
  it('[BH-home-013][BH-home-007] Admin — ‘역할 요청’ N건 · 첫 요청자 이름(settings?user=…) · 상태 없는 칸은 ‘—’', async () => {
    open(meOf('tadm'), [], { adminReqs: [ar({ id: 'r1', requester: 'u7', requesterName: '홍길동' }), ar({ id: 'r2', requester: 'u8', requesterName: '김철수' }), ar({ id: 'p1', kind: 'profile', requester: 'u9', requesterName: '이름' })] });
    const row = await screen.findByRole('row', { name: /^역할 요청/ });
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toEqual(['역할 요청', '2', '—', '—', '홍길동']);
    expect(within(row).getByRole('link').getAttribute('href')).toBe('/settings?user=u7');
    expect(row.querySelectorAll('td')[3]!.querySelector('.faint')).toBeTruthy();
  });

  it('[BH-home-013] 역할 요청이 없으면 ‘문제 없음’(모두 0건이라 접힌 줄의 툴팁)에 ‘역할 요청 0건’', async () => {
    open(meOf('tadm'), [userItem({ id: 'tadm', roles: ['admin'] })]);
    const end = await screen.findByText('처리할 일이 없습니다');
    expect(end.getAttribute('title')).toContain('역할 요청 0건');
  });
});

describe('내 후보 — BH-home-037', () => {
  it('[BH-home-037] 모델러가 등록한 후보만 — 이름(candidates?c=…) · 종류 · 상태 + [후보 큐]', async () => {
    open(meOf('tmod'), [], { cands: [cand({ id: 'c1', name: '고객번호' }), cand({ id: 'c2', name: '주문', kind: 'term', state: 'done' }), cand({ id: 'c3', name: '전환', state: 'converting' }), cand({ id: 'x', createdBy: { id: 'other', name: '남' } })] });
    const sec = await screen.findByRole('heading', { name: '내 후보' }).then((h) => h.closest('section')!);
    expect(rowsOf(sec)).toEqual([
      ['고객번호 단어', '판단 대기'],
      ['주문 용어', '등록 완료'],
      ['전환 단어', '신청 전환'],
    ]);
    expect(within(sec).getByRole('link', { name: '고객번호' }).getAttribute('href')).toBe('/candidates?c=c1');
    expect(within(sec).getByRole('link', { name: '후보 큐' }).getAttribute('href')).toBe('/candidates');
    expect(sec.querySelector('.badge.b-success')!.textContent).toBe('등록 완료');
  });
});

describe('수정 1 — 준수 기준 판 · 행 하나만 실패 · 미적용 규칙 · 공동 등록 후보(TP4G6S8-01 ~ 04)', () => {
  const two = (h1: Area): World['systems'] => [
    { s: sys({ code: 'ERP', name: '통합ERP' }), areas: [area({ id: 'e1', systemCode: 'ERP', name: '인사', bad: 2 }), area({ id: 'e3', systemCode: 'ERP', name: '확정' }, 'confirmed')] },
    { s: sys({ code: 'HR', name: '인사시스템' }), areas: [h1] },
  ];
  const e3v = (s: World['systems']) => {
    s![0]!.areas[1] = { ...s![0]!.areas[1]!, version: { ...s![0]!.areas[1]!.version, ver: 3 } } as Area;
    return s;
  };

  it('[BH-home-027] 준수율은 areasList와 같은 판 — 작업본 basis=work · 확정본 basis=confirmed&ver · 결재 중 basis=review(TP4G6S8-01)', async () => {
    const systems = e3v(two(area({ id: 'h1', systemCode: 'HR', name: '급여' }, 'review')));
    // 최신 확정본(기본값)과 작업본의 미준수가 다르다 — 화면은 작업본 값을 써야 한다
    const compAt = (id: string, q: URLSearchParams) => {
      const b = q.get('basis');
      if (id === 'e1') return { status: 200, body: b === 'work' ? { tot: 10, bad: 2 } : { tot: 10, bad: 0 } };
      if (id === 'e3') return { status: 200, body: b === 'confirmed' && q.get('ver') === '3' ? { tot: 4, bad: 1 } : { tot: 4, bad: 0 } };
      if (id === 'h1') return { status: 200, body: b === 'review' ? { tot: 5, bad: 5 } : { tot: 5, bad: 0 } };
      return undefined;
    };
    const { sent } = open(meOf('tadm'), [], { systems, compAt, goal: 85 });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '인사' });
    expect(sent.filter((x) => x.includes('/compliance')).sort()).toEqual([
      'GET /api/v1/areas/e1/compliance?basis=work',
      'GET /api/v1/areas/e3/compliance?basis=confirmed&ver=3',
      'GET /api/v1/areas/h1/compliance?basis=review',
    ]);
    expect(rowsOf(sec).map((r) => r.slice(0, 5))).toEqual([
      ['인사', '통합ERP Oracle', '표준 맞추기', '80%', '2'],
      ['확정', '통합ERP Oracle', '확정', '75%', '1'],
      ['급여', '인사시스템 Oracle', '검토', '0%', '5'],
    ]);
  });

  it('[BH-home-027] 결재 중 영역의 제출 사본을 볼 수 없으면(403) 기본값(마지막 확정본)으로 다시 읽는다', async () => {
    const compAt = (id: string, q: URLSearchParams) =>
      id === 'h1' ? (q.get('basis') === 'review' ? { status: 403, body: { code: 'FORBIDDEN', message: 'x' } } : { status: 200, body: { tot: 5, bad: 1 } }) : { status: 200, body: { tot: 4, bad: 0 } };
    const { sent } = open(meOf('tadm'), [], { systems: two(area({ id: 'h1', systemCode: 'HR', name: '급여' }, 'review')), compAt, goal: 85 });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '급여' });
    expect(sent).toContain('GET /api/v1/areas/h1/compliance');
    expect(rowsOf(sec)[2]!.slice(0, 5)).toEqual(['급여', '인사시스템 Oracle', '검토', '80%', '1']);
  });

  // F-1533 — 관리자 시험이라 모델러 담당 시스템 필터(BH-home-024) 태그를 떼었다
  it('[BH-home-023] 영역 하나의 준수 조회가 403이어도 표는 남는다 — 그 행만 흐린 ‘—’, 확인된 행 · 현황은 그대로(TP4G6S8-02)', async () => {
    const compAt = (id: string) => (id === 'h1' ? { status: 403, body: { code: 'FORBIDDEN_SCOPE', message: 'x' } } : { status: 200, body: id === 'e1' ? { tot: 10, bad: 2 } : { tot: 4, bad: 0 } });
    open(meOf('tadm'), [], { systems: two(area({ id: 'h1', systemCode: 'HR', name: '급여', bad: 3 })), compAt, goal: 85 });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '급여' });
    expect(rowsOf(sec)).toEqual([
      ['인사', '통합ERP Oracle', '표준 맞추기', '80%', '2', '표준 맞추기'],
      ['확정', '통합ERP Oracle', '확정', '100%', '—', '다음 버전 시작'],
      ['급여', '인사시스템 Oracle', '표준 맞추기', '—', '—', '표준 맞추기'],
    ]);
    const tr = sec.querySelectorAll('tbody tr')[2]!;
    expect(tr.querySelector('td.r .faint')!.getAttribute('title')).toBe('준수율을 불러오지 못했습니다');
    expect(tr.querySelector('.mbar')).toBeNull();
    // 실패 안내 한 줄은 표 아래에 — 표는 그대로
    expect(within(sec).getByText('불러오지 못했습니다. 화면을 새로 고치세요')).toBeTruthy();
    // 현황 — 확정된 업무 영역은 그대로, 일부만 읽은 표준 준수율은 거짓 값이 되므로 줄을 만들지 않는다
    const led = await waitLedger();
    expect(rowsOf(led).map((r) => r[0])).toContain('확정된 업무 영역');
    expect(rowsOf(led).map((r) => r[0])).not.toContain('표준 준수율');
  });

  it('[BH-home-028] 꺼 둔 규칙이 있으면 안내 끝에 ‘미적용 규칙 N개’ → /rules?f=off(툴팁 = 규칙 이름) · 없으면 안내 없음(TP4G6S8-04)', async () => {
    const body = defaultPolicyBody();
    body.fields.word.desc.lvl = 'off';
    body.naming.splitSuspectLvl = 'off';
    const names = offRules(body);
    expect(names.length).toBeGreaterThanOrEqual(2);
    open(meOf('tadm'), [], { systems: two(area({ id: 'h1', systemCode: 'HR' })), goal: 85, ruleBody: body });
    await heading();
    const sec = $('#areas')!;
    const a = await within(sec).findByRole('link', { name: `미적용 규칙 ${names.length}개` });
    expect(a.getAttribute('href')).toBe('/rules?f=off');
    expect(a.getAttribute('title')).toBe(names.join(' · '));
    expect(a.className).toBe('caption muted');
    expect(sec.querySelector('.ok-line')!.textContent).toBe(`막대의 세로 눈금은 목표 준수율 85%입니다. 준수율은 검수 기준 v7로 계산합니다 · 미적용 규칙 ${names.length}개.`);
    cleanup();
    open(meOf('tadm'), [], { systems: two(area({ id: 'h1', systemCode: 'HR' })), goal: 85, ruleBody: offFree() });
    await heading();
    await within($('#areas')!).findByRole('link', { name: '인사' });
    expect($('#areas .ok-line')!.textContent).toBe('막대의 세로 눈금은 목표 준수율 85%입니다. 준수율은 검수 기준 v7로 계산합니다.');
  });

  it('[BH-home-037] 다른 사람이 등록한 후보에 내가 발생 위치를 더했으면 내 후보(목록 mine — F-1531) · 아니면 없음(TP4G6S8-03)', async () => {
    const other = { id: 'other', name: '남' };
    open(meOf('tmod'), [], {
      cands: [cand({ id: 'c1', name: '고객번호', mine: true }), cand({ id: 'j1', name: '공동', createdBy: other, mine: true }), cand({ id: 'x', name: '남의것', createdBy: other, mine: false })],
    });
    const sec = await screen.findByRole('heading', { name: '내 후보' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: '공동' });
    expect(rowsOf(sec).map((r) => r[0])).toEqual(['고객번호 단어', '공동 단어']);
    cleanup();
    // 발생 위치를 더한 후보도 없으면 섹션 없음
    open(meOf('tmod'), [], { cands: [cand({ id: 'x', createdBy: other, mine: false })] });
    await heading();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('heading', { name: '내 후보' })).toBeNull();
  });
});

describe('수정 2 — 열람 제한 결재 중 행 · 후보 상세 한 건 실패(TP4G6S8-R01 · R02)', () => {
  // F-1533 — 관리자 단일 영역 시험이라 모델러 담당 시스템 필터(BH-home-024) 태그를 떼었다
  it('[BH-home-023] 첫 확정 전 결재 중이고 결재 사본을 볼 수 없으면 그 행은 실패 ‘—’ + 다음 행동 ‘열람 제한’ — ‘모델 시작’ · ‘표준 맞추기’를 띄우지 않는다(TP4G6S8-R01)', async () => {
    const h1 = area({ id: 'h1', systemCode: 'HR', name: '급여', tables: 0, bad: 2 }, 'review');
    const compAt = (id: string, q: URLSearchParams) =>
      id === 'h1' ? (q.get('basis') === 'review' ? { status: 403, body: { code: 'FORBIDDEN', message: 'x' } } : { status: 404, body: { code: 'NOT_FOUND', message: 'x' } }) : { status: 200, body: { tot: 4, bad: 0 } };
    open(meOf('tadm'), [], { systems: [{ s: sys({ code: 'HR', name: '인사시스템' }), areas: [h1] }], compAt, goal: 85 });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '급여' });
    expect(rowsOf(sec)).toEqual([['급여', '인사시스템 Oracle', '검토', '—', '—', '열람 제한']]);
    const last = sec.querySelectorAll('tbody tr td')[5]!;
    expect(last.querySelector('a')).toBeNull();
    expect(last.querySelector('.muted')!.textContent).toBe('열람 제한');
  });

  it('[BH-home-037][F-1531] 내 후보는 목록 mine으로만 고른다 — 후보마다 상세(candidatesGet)를 부르지 않아 후보가 많아도 늦게 뜨지 않는다', async () => {
    const other = { id: 'other', name: '남' };
    const cands = [cand({ id: 'c1', name: '고객번호', mine: true }), cand({ id: 'j1', name: '공동', createdBy: other, mine: true })];
    for (let i = 0; i < 30; i++) cands.push(cand({ id: `n${i}`, name: `남${i}`, createdBy: other, mine: false }));
    const { sent } = open(meOf('tmod'), [], { cands, placesBy: { n3: ['tmod'] } });
    const sec = await screen.findByRole('heading', { name: '내 후보' }).then((h) => h.closest('section')!);
    await within(sec).findByRole('link', { name: '공동' });
    expect(rowsOf(sec).map((r) => r[0])).toEqual(['고객번호 단어', '공동 단어']);
    expect(sent.filter((x) => /^GET \/api\/v1\/candidates\/[^/?]+/.test(x))).toEqual([]);
  });
});

describe('순수 함수', () => {
  it('sections — areaRow 분기 · totalRate · ledgerRows(못 읽은 값은 줄 없음) · weeks · myCands', () => {
    const base = { sys: { name: 'S', dbms: 'Oracle 19c' }, canEdit: false };
    expect(areaRow({ ...base, area: area({ id: 'a', systemCode: 'S' }), comp: null }, null, '2026-12-03').next).toEqual({ k: 'confirm' });
    expect(areaRow({ ...base, area: area({ id: 'a', systemCode: 'S' }), comp: null }, null, '2026-12-03').dbms).toBe('Oracle');
    expect(areaRow({ ...base, area: area({ id: 'a', systemCode: 'S', bad: 2 }), comp: null }, 90, '2026-12-03').stage).toBe('표준 맞추기');
    const rv = areaRow({ ...base, area: { ...area({ id: 'a', systemCode: 'S' }, 'review'), reviewDocId: 'D1', reviewStep: 'final', submittedAt: '2026-12-02T01:00:00.000Z' } as Area, comp: { tot: 1, bad: 0, rate: 100 } }, 90, '2026-12-03');
    expect(rv.next).toEqual({ k: 'review', doc: 'D1', late: false, age: 1, step: '최종 승인' });
    // 결재 중인데 문서를 볼 수 없으면(reviewDocId 없음) 빈 영역 · 미준수 분기보다 먼저 ‘열람 제한’(TP4G6S8-R01)
    expect(areaRow({ ...base, canEdit: true, area: area({ id: 'a', systemCode: 'S', tables: 0 }, 'review'), comp: null, compFail: true }, 90, '2026-12-03').next).toEqual({ k: 'hidden' });
    expect(areaRow({ ...base, area: area({ id: 'a', systemCode: 'S', bad: 2 }, 'review'), comp: null }, 90, '2026-12-03').next).toEqual({ k: 'hidden' });
    expect(totalRate([null, { tot: 3, bad: 1, rate: 66 }])).toEqual({ tot: 3, rate: 66 });
    expect(totalRate([])).toEqual({ tot: 0, rate: 0 });
    const none = { goal: null, sla: 3, areas: null, late: null, avgDays: null, live: null, liveHref: '/approvals?box=all', dict: null, month: null, cand: null };
    expect(ledgerRows(none)).toEqual([]);
    const l = ledgerRows({ ...none, areas: { comps: [{ tot: 0, bad: 0, rate: null }], confirmed: 0, review: 1, total: 1 }, dict: 5, avgDays: 2 });
    expect(l.map((r) => [r.label, r.value, r.basis, r.gap?.text ?? null])).toEqual([
      ['표준 준수율', '미산정', null, null],
      ['평균 처리 기간', '2.0일', '3일 이내', '충족'],
      ['확정된 업무 영역', '0/1', null, '검토 중 1'],
      ['표준 사전 항목', '5', null, null],
    ]);
    expect(ledgerRows({ ...none, late: 0, areas: { comps: [{ tot: 10, bad: 0, rate: 100 }], confirmed: 1, review: 0, total: 1 }, goal: 90 }).map((r) => r.gap?.text)).toEqual(['충족', '충족', '검토 중 0']);
    expect(weeksFrom('2026-12-03')).toBe('2026-10-23');
    const days = lastChangeDays([chg('a', '2026-12-01T16:00:00.000Z'), chg('a', '2026-11-01T01:00:00.000Z')]);
    expect(days).toEqual(['2026-12-02']);
    expect(monthCount(days, '2026-12-03')).toBe(1);
    expect(weekBars([], '2026-12-03', null).every((w) => !w.pub && w.n === 0 && w.h === 0)).toBe(true);
    expect(myCands([cand({ id: 'g', state: 'guided' }), cand({ id: 'r', state: 'rejected', kind: 'term' })], 'tmod').map((c) => [c.kind, c.label])).toEqual([
      ['단어', '기존 표준어 안내'],
      ['용어', '반려'],
    ]);
  });

  it('layout — 모델러라도 등록한 후보가 없으면 내 후보 없음 · todo — 역할 요청 없으면 [사용자·역할](settings)', () => {
    const L = { lead: 'modeler' as const, canEditModel: true, isDa: false, isModeler: true, guideClosed: false };
    expect(homeLayout({ ...L, hasCands: false }).cols[1]).toEqual(['mine']);
    expect(homeLayout({ ...L, hasCands: true }).cols[1]).toEqual(['mine', 'cand']);
    const r = todoRows({ today: '2026-12-03', roles: ['admin'], until: null, roleReqs: [] }).find((x) => x.t === '역할 요청')!;
    expect([r.n, r.go]).toEqual([0, ['사용자·역할', '/settings']]);
  });
});

describe('T-P5-006 — 준수율 조회 범위 · 판 검증 · 변경 상한(F-1525 · F-1532 · F-1526)', () => {
  const erpHr = (): World['systems'] => [
    { s: sys({ code: 'ERP', name: '통합ERP' }), areas: [area({ id: 'e1', systemCode: 'ERP', name: '인사' })] },
    { s: sys({ code: 'HR', name: '인사시스템' }), areas: [area({ id: 'h1', systemCode: 'HR', name: '급여' })] },
  ];

  it('[F-1525][BH-home-024] 모델러 — 보이는 영역(담당 시스템 ERP)의 준수율만 조회한다(HR 영역은 부르지 않음)', async () => {
    const { sent } = open(meOf('tmod'), [], { systems: erpHr(), comp: { e1: { tot: 4, bad: 0 } } });
    await heading();
    await within($('#areas')!).findByRole('link', { name: '인사' });
    await waitFor(() => expect(sent.some((x) => x.includes('/areas/e1/compliance'))).toBe(true));
    expect(sent.filter((x) => x.includes('/compliance'))).toEqual(['GET /api/v1/areas/e1/compliance?basis=work']);
    expect(screen.queryByRole('link', { name: '급여' })).toBeNull();
  });

  it('[F-1532] 결재 중 영역의 기본 조회가 확정본이 아닌 작업본을 돌려주면(목록 직후 회수) 그 행은 ‘—’이고 영역 목록을 다시 읽는다', async () => {
    const h1 = area({ id: 'h1', systemCode: 'HR', name: '급여' }, 'review');
    const basis = (kind: string) => ({ docId: null, kind, official: false, snapshotHash: null, ver: 1 });
    const compAt = (id: string, q: URLSearchParams) =>
      id === 'h1' ? (q.get('basis') === 'review' ? { status: 404, body: { code: 'NOT_FOUND', message: 'x' } } : { status: 200, body: { tot: 9, bad: 0, basis: basis('work') } }) : undefined;
    const { sent } = open(meOf('tadm'), [], { systems: [{ s: sys({ code: 'HR', name: '인사시스템' }), areas: [h1] }], compAt, goal: 85 });
    await heading();
    const sec = $('#areas')!;
    await within(sec).findByRole('link', { name: '급여' });
    await waitFor(() => expect(sent.filter((x) => x === 'GET /api/v1/systems/HR/areas?bad=true&limit=200').length).toBeGreaterThanOrEqual(2));
    expect(rowsOf(sec)[0]!.slice(2, 5)).toEqual(['검토', '—', '—']);
  });

  it('[F-1532] 응답 판이 물은 판과 같으면 그대로 쓴다 — 작업본 · 확정본(판 번호) · 제출 사본 · 기본값(확정본)', () => {
    expect(compMatches({ basis: 'work' }, { kind: 'work', ver: 2 })).toBe(true);
    expect(compMatches({ basis: 'confirmed', ver: 3 }, { kind: 'confirmed', ver: 3 })).toBe(true);
    expect(compMatches({ basis: 'confirmed', ver: 3 }, { kind: 'confirmed', ver: 2 })).toBe(false);
    expect(compMatches({ basis: 'review' }, { kind: 'review', ver: 2 })).toBe(true);
    expect(compMatches({ basis: 'review' }, { kind: 'work', ver: 2 })).toBe(false);
    expect(compMatches({}, { kind: 'confirmed', ver: 1 })).toBe(true);
    expect(compMatches({}, { kind: 'work', ver: 1 })).toBe(false);
  });

  it('[F-1526] 사전 변경이 1만 건 상한에 닿아도 기간 시작에 못 닿으면 ‘일부만 셈’ 안내 · 이번 달 ‘N건 이상’', async () => {
    const { sent } = open(meOf('tadm'), [], { changes: [chg('a', '2026-12-02T02:00:00.000Z')], changesTotal: 20_000, goal: 85, dictTotal: 5 });
    await heading();
    expect(await screen.findByText(PARTIAL_CHANGES)).toBeTruthy();
    const led = await waitLedger();
    // 같은 항목은 한 번(lastChangeDays) — 상한까지 읽은 쪽 수와 상관없이 1건 ‘이상’
    expect(led.textContent).toContain('이번 달 1건 이상 변경');
    expect(sent.filter((x) => x.startsWith('GET /api/v1/dictionary/changes')).length).toBe(CHANGE_PAGES);
  });

  it('[F-1526] 상한 전에 다 읽으면 안내 없음 · ‘N건 변경’', async () => {
    open(meOf('tadm'), [], { changes: [chg('a', '2026-12-02T02:00:00.000Z')], goal: 85, dictTotal: 5 });
    await heading();
    const led = await waitLedger();
    expect(led.textContent).toContain('이번 달 1건 변경');
    expect(screen.queryByText(PARTIAL_CHANGES)).toBeNull();
  });
});
