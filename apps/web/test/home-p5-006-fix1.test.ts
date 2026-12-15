/** T-P5-006 수정 1 — 홈 집계 null(모름 · 줄 없음) / 0건 구분 · 나머지 지정 행 집계 연결 · 집계 대기 중 ‘확정 신청’ 보류(TP5006-01 · 02) */
import { describe, expect, it } from 'vitest';
import type { Area, HomeSummary } from '@neodb/api-client';
import * as todo from '../src/pages/home/todo';
import { areaRow } from '../src/pages/home/sections';

const T = '2026-12-03';
type Sum = NonNullable<todo.TodoInput['sum']>;
const sum = (o: Partial<Sum> = {}): Sum => ({ slaDays: 3, queue: null, orgLate: null, myFix: { n: 0, first: null }, account: null, viewOnly: null, ...o });
const doc = (id: string, days: number, late: boolean, step: 'da' | 'biz' | 'final' = 'da') => ({ id, title: `제목 ${id}`, type: 'dict' as const, step, days, late });

describe('todoRows — 집계 queue(BH-home-010 · TP5006-01)', () => {
  it('[BH-home-010] 위임받은 대리인(역할 biz) — 집계 queue가 0건이어도 ‘결재 대기 · 내 차례’ 줄(목업 home.html 99줄 delegFor)', () => {
    const rows = todo.todoRows({ today: T, roles: ['biz'], until: null, queue: [], sum: sum({ queue: { n: 0, late: 0, oldestDays: null, top: [], more: 0 } }) });
    expect(rows.find((r) => r.t === '결재 대기 · 내 차례')).toEqual({ w: 100, t: '결재 대기 · 내 차례', n: 0, old: null, go: ['결재함', '/approvals?box=queue'] });
  });

  it('[BH-home-010] 집계 queue가 null(내 차례 결재가 없는 사람)이면 목록에 문서가 있어도 줄 없음 — 집계가 정답', () => {
    const rows = todo.todoRows({ today: T, roles: ['modeler'], until: null, sum: sum() });
    expect(rows.some((r) => r.t === '결재 대기 · 내 차례')).toBe(false);
  });

  it('[BH-home-010][BH-home-004] 집계 queue — N건 · 가장 오래 · 기한 넘김 N, 긴급 배너 ‘기한 넘긴 결재’', () => {
    const s = sum({ queue: { n: 4, late: 2, oldestDays: 9, top: [], more: 0 } });
    const rows = todo.todoRows({ today: T, roles: ['da'], until: null, sum: s });
    expect(rows.find((r) => r.t === '결재 대기 · 내 차례')).toEqual({ w: 102, t: '결재 대기 · 내 차례', n: 4, old: 9, st: { tone: 'err', text: '기한 넘김 2' }, go: ['결재함', '/approvals?box=queue'] });
    expect(todo.urgentOf({ today: T, roles: ['da'], sum: s })).toEqual({ icon: 'clock', lead: '기한 넘긴 결재', n: 2, action: '결재함 열기', href: '/approvals?box=queue' });
  });
});

describe('todoRows — 내 차례 수 · 일수는 목록(결재 날짜) 우선(TP4107-R05)', () => {
  it('[BH-home-010][BH-home-004] 집계 queue가 있어도 목록이 있으면 수 · 가장 오래 · 기한 넘김은 목록을 결재 날짜로 센다(브라우저 결재 날짜)', () => {
    const d = { id: 'REQ-2026-0001', title: 't', type: 'dict', step: 'da', createdAt: '2026-11-28T01:00:00Z', line: [] } as unknown as NonNullable<todo.TodoInput['queue']>[number];
    const s = sum({ queue: { n: 1, late: 0, oldestDays: 0, top: [], more: 0 } });
    const rows = todo.todoRows({ today: T, apprToday: T, roles: ['da'], until: null, queue: [d], sum: s });
    const row = rows.find((r) => r.t === '결재 대기 · 내 차례')!;
    expect(row.n).toBe(1);
    expect(row.old).toBeGreaterThanOrEqual(5);
    expect(row.st).toEqual({ tone: 'err', text: '기한 넘김 1' });
    expect(todo.urgentOf({ today: T, apprToday: T, roles: ['da'], queue: [d], sum: s })).toMatchObject({ lead: '기한 넘긴 결재', n: 1 });
  });
});

describe('todoRows · urgentOf — 집계 myFix · orgLate · account · viewOnly(TP5006-01)', () => {
  it('[BH-home-022][BH-home-005] 보완 필요 — 집계 myFix 수 · 첫 문서, 1건이면 배너 ‘{번호} 열기’, 여러 건이면 ‘내 신청 열기’', () => {
    const one = sum({ myFix: { n: 1, first: 'REQ-2026-0005' } });
    expect(todo.todoRows({ today: T, roles: ['modeler'], until: null, sum: one }).find((r) => r.t === '보완 필요 · 내 신청')).toEqual({ w: 85, t: '보완 필요 · 내 신청', n: 1, old: null, st: { tone: 'err', text: '반려·회수' }, go: ['REQ-2026-0005', '/approvals?doc=REQ-2026-0005'] });
    expect(todo.urgentOf({ today: T, roles: ['modeler'], sum: one })).toEqual({ icon: 'warn', lead: '보완 필요한 내 신청', n: 1, action: 'REQ-2026-0005 열기', href: '/approvals?doc=REQ-2026-0005' });
    expect(todo.urgentOf({ today: T, roles: ['modeler'], sum: sum({ myFix: { n: 3, first: 'REQ-2026-0005' } }) })).toMatchObject({ n: 3, action: '내 신청 열기', href: '/approvals?box=mine' });
    // 0건이면 줄은 있고(바로 가기 = 내 신청) 배너는 없다
    expect(todo.todoRows({ today: T, roles: ['modeler'], until: null, sum: sum() }).find((r) => r.t === '보완 필요 · 내 신청')).toEqual({ w: 85, t: '보완 필요 · 내 신청', n: 0, old: null, go: ['내 신청', '/approvals?box=mine'] });
    expect(todo.urgentOf({ today: T, roles: ['modeler'], sum: sum() })).toBeNull();
  });

  it('[BH-home-017][BH-home-006] Admin — 집계 orgLate N건 · 가장 오래(첫 문서 일수) · ‘{SLA}일 넘김’ · [오래 머무는 결재](#stale), 배너는 내 차례 · 보완 필요가 없을 때만', () => {
    const s = sum({ slaDays: 5, orgLate: { n: 2, top: [doc('REQ-2026-0001', 12, true), doc('REQ-2026-0002', 6, true)] } });
    expect(todo.todoRows({ today: T, roles: ['admin'], until: null, sum: s }).find((r) => r.t === '기한 넘긴 결재 · 기관 전체')).toEqual({ w: 82, t: '기한 넘긴 결재 · 기관 전체', n: 2, old: 12, st: { tone: 'err', text: '5일 넘김' }, go: ['오래 머무는 결재', '#stale'] });
    expect(todo.urgentOf({ today: T, roles: ['admin'], sum: s })).toEqual({ icon: 'clock', lead: '기관 전체 기한 넘긴 결재', n: 2, action: '오래 머무는 결재 보기', href: '#stale' });
    expect(todo.todoRows({ today: T, roles: ['admin'], until: null, sum: sum({ orgLate: { n: 0, top: [] } }) }).find((r) => r.t === '기한 넘긴 결재 · 기관 전체')).toEqual({ w: 80, t: '기한 넘긴 결재 · 기관 전체', n: 0, old: null, go: ['오래 머무는 결재', '#stale'] });
  });

  it('[BH-home-018] 사용 기한 — 집계 account(D-n · 날짜 · 진행 중 내 신청 수), null이면 줄 없음', () => {
    const rows = todo.todoRows({ today: T, roles: ['modeler'], until: '2026-12-10', sum: sum({ account: { until: '2026-12-10', daysLeft: 7, openRequests: 2 } }) });
    expect(rows.find((r) => r.t.startsWith('내 계정 사용 기한'))).toEqual({ w: 120, t: '내 계정 사용 기한 D-7 (2026-12-10)', n: 2, old: null, st: { tone: 'warn', text: '남은 일: 진행 중 신청' }, go: ['내 신청', '/approvals?box=mine'] });
    expect(todo.todoRows({ today: T, roles: ['modeler'], until: '2026-12-10', mine: [], sum: sum() }).some((r) => r.t.startsWith('내 계정 사용 기한'))).toBe(false);
  });

  it('[BH-home-019] 조회만 — 사전 항목 수는 집계 viewOnly.dictItems', () => {
    expect(todo.todoRows({ today: T, roles: [], until: null, dictCount: 1, sum: sum({ viewOnly: { dictItems: 42, auditor: false } }) })).toContainEqual({ w: 50, t: '조회 — 표준 사전', n: 42, old: null, go: ['표준 사전', '/dictionary'] });
  });
});

describe('flowFromSummary · apprRowsSum — 결재 흐름 · 내 결재 집계(TP5006-01)', () => {
  it('[BH-home-038][BH-home-039] 집계 flow — 대기 단계 수 · 평균 머문 일, 완료 · 반려·회수, 병목 단계 강조', () => {
    const f: HomeSummary['flow'] = { stages: [{ step: 'da', n: 3, avgDays: 4.5 }, { step: 'final', n: 1, avgDays: 1 }], done: 7, ended: 2, bottleneck: { step: 'da', avgDays: 4.5 } };
    const r = todo.flowFromSummary(f);
    expect(r.bars).toEqual([
      { l: 'DA 승인 대기', n: 3, a: 4.5 },
      { l: '최종 승인 대기', n: 1, a: 1 },
      { l: '완료', n: 7, a: null },
      { l: '반려·회수', n: 2, a: null },
    ]);
    expect(r.worst).toEqual({ l: 'DA 승인 대기', n: 3, a: 4.5 });
    expect(todo.flowFromSummary({ ...f, bottleneck: null }).worst).toBeNull();
  });

  it('[BH-home-045][BH-home-046] 집계 queue · orgLate — 내 차례 먼저(최대 5) · 기관 전체만 · 나머지 N건 · 머리 기한 넘김 수', () => {
    const q = { n: 7, late: 1, oldestDays: 9, top: [doc('R-1', 9, true), doc('R-2', 2, false), doc('R-3', 1, false), doc('R-4', 1, false), doc('R-5', 0, false)], more: 2 };
    const r = todo.apprRowsSum(q, { n: 3, top: [doc('R-1', 9, true), doc('R-8', 6, true, 'final'), doc('R-9', 5, true)] });
    expect(r.rows.map((x) => x.id)).toEqual(['R-1', 'R-2', 'R-3', 'R-4', 'R-5']);
    expect(r.rows[0]).toEqual({ id: 'R-1', title: '제목 R-1', who: '내 차례', age: 9, late: true });
    expect(r.late).toBe(3);
    expect(r.rest).toBe(4);
    expect(r.restHref).toBe('/approvals?box=all');
    // 내 차례가 없으면 기관 전체로 채움 · 둘 다 없으면 빈 줄(‘없습니다’)
    const o = todo.apprRowsSum(null, { n: 1, top: [doc('R-8', 6, true, 'final')] });
    expect(o.rows).toEqual([{ id: 'R-8', title: '제목 R-8', who: '최종 승인 · 기관 전체', age: 6, late: true }]);
    expect(todo.apprRowsSum({ n: 0, late: 0, oldestDays: null, top: [], more: 0 }, null)).toEqual({ rows: [], rest: 0, late: 0, restHref: '/approvals?box=queue' });
  });
});

const area = (o: Partial<Area> = {}): Area => ({ id: 'a1', name: '영역1', systemCode: 'ERP', off: false, tables: 3, bad: 0, version: { ver: 1, state: 'edit' }, ...o }) as Area;

describe('areaRow — 집계 대기 · 실패 중 ‘확정 신청’ 보류(BH-home-026 · TP5006-02)', () => {
  const base = { area: area(), sys: { name: 'ERP', dbms: 'PostgreSQL' }, comp: { tot: 4, bad: 0, rate: 100 }, canEdit: true };
  it('[BH-home-026] 집계를 읽는 중이면 ‘확정 신청’ 대신 보류(busy), 실패면 보류(fail)', () => {
    expect(areaRow({ ...base, linkHold: 'busy' }, null, T).next).toEqual({ k: 'hold', fail: false });
    expect(areaRow({ ...base, linkHold: 'fail' }, null, T).next).toEqual({ k: 'hold', fail: true });
  });
  it('[BH-home-026] 보류는 ‘확정 신청’ 자리만 — 미준수 · 빈 영역 · 확정 · 검토 분기는 그대로', () => {
    expect(areaRow({ ...base, comp: { tot: 4, bad: 1, rate: 75 }, linkHold: 'busy' }, null, T).next).toEqual({ k: 'std' });
    expect(areaRow({ ...base, area: area({ tables: 0 }), comp: null, linkHold: 'fail' }, null, T).next).toEqual({ k: 'empty', edit: true });
    expect(areaRow({ ...base, area: area({ version: { ver: 2, state: 'confirmed' } } as Partial<Area>), comp: null, linkHold: 'busy' }, null, T).next).toEqual({ k: 'next' });
    expect(areaRow({ ...base }, null, T).next).toEqual({ k: 'confirm' });
  });
});
