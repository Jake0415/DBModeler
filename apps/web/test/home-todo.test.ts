// T-P4-107 홈 계산(순수 함수) — 목업 home.html 89 ~ 129 · 180 ~ 193 · 211 ~ 222줄 · rules lineGaps(결재 공백)
import { describe, expect, it } from 'vitest';
import type { ApprovalSummary, Area, System } from '@neodb/api-client';
import { apprRows, daysTo, flowBars, mineSplit, splitTodo, todoRows, urgentOf } from '../src/pages/home/todo';
import { gapSystems, userToActor } from '../src/pages/home/useHome';
import { orgToday } from '../src/context';
import { userItem } from './fixtures';

const T = '2026-12-03';
const sum = (o: Partial<ApprovalSummary> & { id: string }): ApprovalSummary => ({
  area: null,
  createdAt: '2026-12-02T01:00:00.000Z',
  doneAt: null,
  line: { policyVer: 1, steps: ['da', 'final'], systemCode: null },
  myTurn: false,
  req: 'me',
  rev: 1,
  step: 'da',
  title: `제목 ${o.id}`,
  type: 'dict',
  ...o,
});
const late = (id: string, step: ApprovalSummary['step'] = 'da') => sum({ id, step, createdAt: '2026-11-28T01:00:00.000Z' });

describe('todoRows', () => {
  it('[BH-home-010] 대리인(역할 없음)도 내 차례 문서가 있으면 결재 대기 줄, 없으면 줄 없음', () => {
    expect(todoRows({ today: T, roles: [], until: null, queue: [sum({ id: 'a' })] }).map((r) => r.t)).toEqual(['결재 대기 · 내 차례']);
    expect(todoRows({ today: T, roles: [], until: null, queue: [] })).toEqual([]);
  });

  it('[BH-home-010] 기한 넘김이 없으면 상태 칸이 비고 급한 순서는 100', () => {
    const [r] = todoRows({ today: T, roles: ['owner'], until: null, queue: [sum({ id: 'a' })] });
    expect(r).toEqual({ w: 100, t: '결재 대기 · 내 차례', n: 1, old: 1, go: ['결재함', '/approvals?box=queue'] });
  });

  it('[BH-home-014][BH-home-017] Admin — 만료 · 기관 전체 0건이면 상태 없이 0건 줄(문제 없음 줄로)', () => {
    const rows = todoRows({ today: T, roles: ['admin'], until: null, expiring: [], orgLate: { n: 0, old: null, sla: 3 }, gaps: [], myAdminWait: 0, profileReqs: [] });
    expect(rows.map((r) => [r.t, r.n, r.st])).toEqual([
      ['7일 안 만료 계정', 0, undefined],
      ['기한 넘긴 결재 · 기관 전체', 0, undefined],
    ]);
    expect(splitTodo(rows)).toEqual({ act: [], calm: '7일 안 만료 계정 0건, 기한 넘긴 결재 · 기관 전체 0건' });
  });

  it('[BH-home-014] Admin이 아니면 만료 · 공백 · 기관 전체 값을 받아도 줄을 만들지 않는다', () => {
    expect(todoRows({ today: T, roles: ['da'], until: null, expiring: [{ name: '가', d: 1 }], gaps: ['X'], orgLate: { n: 2, old: 4, sla: 3 } })).toEqual([]);
  });

  it('[BH-home-020] 미준수 영역이 없으면 [업무 영역](#areas)', () => {
    const [r] = todoRows({ today: T, roles: ['modeler'], until: null, modelerBad: { n: 0, area: null } });
    expect(r!.go).toEqual(['업무 영역', '#areas']);
    expect(r!.w).toBe(60);
  });

  it('[BH-home-022] 보완 필요가 없으면 [내 신청]', () => {
    const [r] = todoRows({ today: T, roles: [], until: null, mine: [sum({ id: 'a', step: 'done' })] });
    expect(r).toEqual({ w: 85, t: '보완 필요 · 내 신청', n: 0, old: null, go: ['내 신청', '/approvals?box=mine'] });
  });

  it('[N-04] 기한 D-14는 줄이 있고 D-15는 없다 · 내 신청 값을 못 읽으면 줄 없음', () => {
    expect(todoRows({ today: T, roles: ['modeler'], until: '2026-12-17', mine: [] }).map((r) => r.t)).toContain('내 계정 사용 기한 D-14 (2026-12-17)');
    expect(todoRows({ today: T, roles: ['modeler'], until: '2026-12-18', mine: [] }).map((r) => r.t).join()).not.toContain('사용 기한');
    expect(todoRows({ today: T, roles: ['modeler'], until: '2026-12-10' })).toEqual([]);
  });

  it('[BH-home-019] 감리 겸 다른 역할이면 감리 안내 없음', () => {
    expect(todoRows({ today: T, roles: ['auditor', 'modeler'], until: null, auditDone: 3 })).toEqual([]);
  });
});

describe('urgentOf', () => {
  it('[BH-home-004] DA · 기관 담당자가 아니면 내 차례 기한 넘김은 배너로 올리지 않는다', () => {
    expect(urgentOf({ today: T, roles: ['modeler'], queue: [late('a')] })).toBeNull();
  });
  it('[BH-home-005] 보완 필요 여러 건이면 [내 신청 열기]', () => {
    expect(urgentOf({ today: T, roles: [], mine: [sum({ id: 'a', step: 'rejected' }), sum({ id: 'b', step: 'withdrawn' })] })).toEqual({
      icon: 'warn',
      lead: '보완 필요한 내 신청',
      n: 2,
      action: '내 신청 열기',
      href: '/approvals?box=mine',
    });
  });
  it('[BH-home-006] Admin이 아니면 기관 전체 기한 넘김 배너 없음', () => {
    expect(urgentOf({ today: T, roles: ['da'], orgLate: { n: 3, old: 5, sla: 3 } })).toBeNull();
  });
});

describe('apprRows · mineSplit · flowBars', () => {
  it('[BH-home-045] 내 차례가 5건이면 기관 전체는 싣지 않고 나머지로 센다 · 단계 모르는 기관 전체 문서는 ‘기관 전체’', () => {
    const q = Array.from({ length: 5 }, (_, i) => sum({ id: `q${i}` }));
    const a = apprRows(q, [{ id: 'o1', title: 'x', days: 9 }], T);
    expect(a.rows.map((r) => r.id)).toEqual(['q0', 'q1', 'q2', 'q3', 'q4']);
    expect(a.rest).toBe(1);
    expect(a.late).toBe(1);
    const b = apprRows([], [{ id: 'o1', title: 'x', days: 9 }, { id: 'o2', title: 'y', days: 4, step: 'final' }], T);
    expect(b.rows.map((r) => [r.id, r.who])).toEqual([
      ['o1', '기관 전체'],
      ['o2', '최종 승인 · 기관 전체'],
    ]);
  });

  it('[BH-home-033] 보완 필요 먼저', () => {
    const m = mineSplit([sum({ id: 'a' }), sum({ id: 'b', step: 'withdrawn' }), sum({ id: 'c', step: 'done' })]);
    expect(m.open.map((d) => d.id)).toEqual(['b', 'a']);
    expect(m.done.map((d) => d.id)).toEqual(['c']);
  });

  it('[BH-home-038][BH-home-039] 업무 검토 문서가 있으면 그 막대도 · 기한 미만이면 병목 없음', () => {
    const f = flowBars([sum({ id: 'a', step: 'biz' }), sum({ id: 'b', step: 'da' })], T, 3);
    expect(f.bars.map((b) => [b.l, b.n, b.a])).toEqual([
      ['DA 승인 대기', 1, 1],
      ['업무 검토 대기', 1, 1],
      ['최종 승인 대기', 0, 0],
      ['완료', 0, null],
      ['반려·회수', 0, null],
    ]);
    expect(f.worst).toBeNull();
    expect(flowBars([late('x', 'final')], T, 3).worst!.l).toBe('최종 승인 대기');
  });

  it('daysTo — 기한 없으면 null', () => {
    expect(daysTo(null, T)).toBeNull();
    expect(daysTo('2026-12-01', T)).toBe(-2);
  });
});

describe('[BH-home-016] 결재 공백 — rules lineGaps', () => {
  const sys = (code: string, finalModel = true) => ({ code, name: `시스템 ${code}`, finalModel }) as unknown as System;
  const area = (id: string, off = false) => ({ id, off }) as unknown as Area;
  it('DA가 없으면 공백, DA만 있고 최종 승인 사용이면 공백, 최종 승인을 끄면 DA만으로 충분 · 영역 없는 시스템 · 꺼진 영역만 있는 시스템은 보지 않는다', () => {
    const da = userItem({ id: 'd', roles: ['da'], systems: ['A', 'B'] });
    const sa = [
      { system: sys('A'), areas: [area('a1')] },
      { system: sys('B', false), areas: [area('b1')] },
      { system: sys('C'), areas: [] },
      { system: sys('D'), areas: [area('d1', true)] },
    ];
    expect(gapSystems(sa, [], T)).toEqual(['시스템 A', '시스템 B']);
    expect(gapSystems(sa, [da], T)).toEqual(['시스템 A']);
    expect(gapSystems(sa, [da, userItem({ id: 'o', roles: ['owner'], systems: ['A'] })], T)).toEqual([]);
  });
  it('userToActor — 기한 · 조회 범위 예외는 있을 때만', () => {
    expect(userToActor(userItem({ id: 'x', until: null, viewScope: null }))).not.toHaveProperty('until');
    expect(userToActor(userItem({ id: 'x', until: '2026-12-31', viewScope: 'org' }))).toMatchObject({ until: '2026-12-31', viewScope: 'org' });
  });
});

describe('[TP4107-01] 머문 일 · 기한 — 현재 단계 진입(stepAt) 기준(rules stepEnteredAt · 목업 app.js docAge 2705줄)', () => {
  // 오래전 신청 + 오늘 최종 승인 단계 진입
  const fresh = sum({ id: 'f1', step: 'final', createdAt: '2026-10-01T01:00:00.000Z', stepAt: '2026-12-03T00:30:00.000Z' });
  it('기한 넘김 아님 — 오늘 할 일 · 긴급 배너 · 내 결재 · 결재 흐름이 같은 값(0일)', () => {
    const [r] = todoRows({ today: T, roles: ['owner'], until: null, queue: [fresh] });
    expect(r).toEqual({ w: 100, t: '결재 대기 · 내 차례', n: 1, old: 0, go: ['결재함', '/approvals?box=queue'] });
    expect(urgentOf({ today: T, roles: ['owner'], queue: [fresh] })).toBeNull();
    expect(apprRows([fresh], [], T)).toEqual({ rows: [{ id: 'f1', title: '제목 f1', who: '내 차례', age: 0, late: false }], rest: 0, late: 0, restHref: '/approvals?box=queue' });
    expect(flowBars([fresh], T, 3)).toMatchObject({ bars: [{ l: 'DA 승인 대기', n: 0 }, { l: '최종 승인 대기', n: 1, a: 0 }, { l: '완료' }, { l: '반려·회수' }], worst: null });
  });
  it('stepAt이 기한을 넘겼으면 신청일이 최근이어도(같은 날 신청 · 진입) 넘김 — stepAt 없으면 신청일', () => {
    const old = sum({ id: 'o1', step: 'final', createdAt: '2026-11-29T01:00:00.000Z', stepAt: '2026-11-29T02:00:00.000Z' });
    expect(urgentOf({ today: T, roles: ['owner'], queue: [old] })).toMatchObject({ lead: '기한 넘긴 결재', n: 1 });
    expect(apprRows([late('x')], [], T).rows[0]).toMatchObject({ age: 5, late: true });
  });
});

describe('[TP4107-02][BH-home-043 · 045 · 046] Admin 내 결재 · 기한 넘김 — 머리 · 나머지는 전체 건수', () => {
  it('볼 수 있는 기한 초과 6건 + 내 차례 0건 → 머리 6 · 5줄 · 나머지 1건', () => {
    const org = Array.from({ length: 5 }, (_, i) => ({ id: `o${i}`, title: 't', days: 9 - i }));
    const a = apprRows([], org, T, 6);
    expect(a.late).toBe(6);
    expect(a.rows).toHaveLength(5);
    expect(a.rest).toBe(1);
  });
  it('내 차례 기한 넘김 2건이 전체에 들어 있으면 겹쳐 세지 않는다(전체 4 = 내 차례 2 + 기관만 2)', () => {
    const a = apprRows([late('q1'), late('q2')], [{ id: 'q1', title: 't', days: 5 }, { id: 'o1', title: 't', days: 4 }], T, 4);
    expect(a).toMatchObject({ late: 4, rest: 1 });
    expect(a.rows.map((r) => r.id)).toEqual(['q1', 'q2', 'o1']);
  });
});

describe('[TP4107-R01][BH-home-046] 나머지 n건 링크 — 기관 전체 문서가 들어 있으면 볼 수 있는 전체(box=all)', () => {
  it('내 차례 0건 · 기관 전체 기한 넘김 6건 → 나머지 1건은 기관 전체 → box=all', () => {
    const org = Array.from({ length: 5 }, (_, i) => ({ id: `o${i}`, title: 't', days: 9 - i }));
    expect(apprRows([], org, T, 6)).toMatchObject({ rest: 1, restHref: '/approvals?box=all' });
  });
  it('내 차례 7건 · 기관 전체 없음 → 나머지 2건은 내 차례 → box=queue', () => {
    const q = Array.from({ length: 7 }, (_, i) => late(`q${i}`));
    expect(apprRows(q, [], T)).toMatchObject({ rest: 2, restHref: '/approvals?box=queue' });
  });
  it('내 차례 6건 + 기관 전체만 1건 → 나머지 2건에 기관 전체가 섞임 → box=all', () => {
    const q = Array.from({ length: 6 }, (_, i) => late(`q${i}`));
    expect(apprRows(q, [{ id: 'o1', title: 't', days: 4 }], T, 7)).toMatchObject({ rest: 2, restHref: '/approvals?box=all' });
  });
});

describe('[TP4107-R04][F-1400] 기한 넘김 기준 = 한국 시간(기관 집계 appr-stats와 같은 날짜 경계)', () => {
  it('KST 자정 직후 단계 진입(UTC로는 전날) — 머문 일은 KST 날짜로 센다(브라우저 시간대와 무관)', () => {
    // 2026-11-29T15:30Z = KST 11-30 00:30 → 12-03까지 3일(기한 3일 = 넘김). UTC 날짜(11-29)로 세면 4일
    const d = sum({ id: 'k1', step: 'final', createdAt: '2026-11-20T01:00:00.000Z', stepAt: '2026-11-29T15:30:00.000Z' });
    expect(apprRows([d], [], T).rows[0]).toMatchObject({ age: 3, late: true });
    // 2026-11-30T14:59Z = KST 11-30 23:59 → 3일
    const e = sum({ id: 'k2', step: 'final', createdAt: '2026-11-20T01:00:00.000Z', stepAt: '2026-11-30T14:59:00.000Z' });
    expect(apprRows([e], [], T).rows[0]).toMatchObject({ age: 3, late: true });
    // 2026-11-30T15:00Z = KST 12-01 00:00 → 2일(넘김 아님)
    const f = sum({ id: 'k3', step: 'final', createdAt: '2026-11-20T01:00:00.000Z', stepAt: '2026-11-30T15:00:00.000Z' });
    expect(apprRows([f], [], T).rows[0]).toMatchObject({ age: 2, late: false });
    expect(urgentOf({ today: T, roles: ['owner'], queue: [f] })).toBeNull();
  });
  it('오늘(기관 기준) = KST 날짜 — UTC 15:00 이후는 다음 날', () => {
    expect(orgToday(new Date('2026-12-02T15:30:00.000Z'))).toBe('2026-12-03');
    expect(orgToday(new Date('2026-12-02T14:59:59.000Z'))).toBe('2026-12-02');
  });
});
