/** T-P5-006 수정 2 — 목록 날짜 기준 판정에도 기관 SLA(목업 app.js 2711줄 docLate: getOrg().sla || 3) 적용(TP5006-01) */
import { describe, expect, it } from 'vitest';
import * as todo from '../src/pages/home/todo';

const T = '2026-12-03';
type Doc = NonNullable<todo.TodoInput['queue']>[number];
type Sum = NonNullable<todo.TodoInput['sum']>;
const sum = (o: Partial<Sum> = {}): Sum => ({ slaDays: 3, queue: { n: 1, late: 0, oldestDays: 0, top: [], more: 0 }, orgLate: null, myFix: { n: 0, first: null }, account: null, viewOnly: null, ...o });
/** days일 전 신청한 DA 단계 문서(KST 같은 날) */
const doc = (id: string, days: number, step: 'da' | 'biz' | 'final' = 'da'): Doc => {
  const d = new Date(Date.UTC(2026, 11, 3 - days, 1, 0, 0)).toISOString();
  return { id, title: `제목 ${id}`, type: 'dict', step, createdAt: d, stepAt: d, line: [] } as unknown as Doc;
};
const qRow = (rows: todo.TodoRow[]) => rows.find((r) => r.t === '결재 대기 · 내 차례')!;

describe('기관 SLA 5일 — 목록 날짜 기준 기한 넘김(TP5006-01 · 목업 docLate)', () => {
  it('[BH-home-004][BH-home-010] SLA 5일 · 4일 된 내 차례 결재 → 기한 넘김 아님(오늘 할 일 · 긴급 배너)', () => {
    const i: todo.TodoInput = { today: T, apprToday: T, roles: ['da'], until: null, queue: [doc('REQ-2026-0001', 4)], sla: 5 };
    expect(qRow(todo.todoRows(i)).st).toBeUndefined();
    expect(todo.urgentOf(i)).toBeNull();
  });

  it('[BH-home-004][BH-home-010] SLA 5일 · 6일 된 내 차례 결재 → 기한 넘김 1(오늘 할 일 · 긴급 배너)', () => {
    const i: todo.TodoInput = { today: T, apprToday: T, roles: ['da'], until: null, queue: [doc('REQ-2026-0001', 6)], sla: 5 };
    expect(qRow(todo.todoRows(i)).st).toEqual({ tone: 'err', text: '기한 넘김 1' });
    expect(todo.urgentOf(i)).toMatchObject({ lead: '기한 넘긴 결재', n: 1 });
  });

  it('[BH-home-004] 집계가 있어도 목록 기한 넘김은 집계 SLA(5일)로 — 4일 된 결재는 배너 없음, 6일은 배너', () => {
    const s = sum({ slaDays: 5 });
    expect(todo.urgentOf({ today: T, apprToday: T, roles: ['da'], queue: [doc('REQ-2026-0001', 4)], sum: s })).toBeNull();
    expect(todo.urgentOf({ today: T, apprToday: T, roles: ['da'], queue: [doc('REQ-2026-0001', 6)], sum: s })).toMatchObject({ lead: '기한 넘긴 결재', n: 1 });
  });

  it('[BH-home-045] 내 결재 · 기한 넘김 — SLA 5일이면 4일 된 결재는 late 아님, 6일은 late', () => {
    const a = todo.apprRows([doc('REQ-2026-0001', 4), doc('REQ-2026-0002', 6)], [], T, 0, 5);
    expect(a.rows.map((r) => [r.id, r.late])).toEqual([
      ['REQ-2026-0002', true],
      ['REQ-2026-0001', false],
    ]);
    expect(a.late).toBe(1);
  });

  it('[BH-home-038] 결재 흐름 병목 — SLA 5일: 평균 4일이면 병목 없음, 6일이면 병목', () => {
    expect(todo.flowBars([doc('REQ-2026-0001', 4)], T, 5).worst).toBeNull();
    expect(todo.flowBars([doc('REQ-2026-0001', 6)], T, 5).worst).toMatchObject({ l: 'DA 승인 대기', n: 1 });
  });

  it('[BH-home-004] 결재 통계를 못 읽어도(sla 없음) 홈 집계 slaDays(5)를 쓴다 — 4일 된 결재는 기한 넘김 아님', () => {
    const i: todo.TodoInput = { today: T, apprToday: T, roles: ['da'], until: null, queue: [doc('REQ-2026-0001', 4)], sum: sum({ slaDays: 5 }) };
    expect(qRow(todo.todoRows(i)).st).toBeUndefined();
    expect(todo.slaOf(i)).toBe(5);
  });

  it('SLA를 아무 데서도 못 받으면 목업 기본 3일 — 3일 된 결재는 기한 넘김', () => {
    const i: todo.TodoInput = { today: T, apprToday: T, roles: ['da'], until: null, queue: [doc('REQ-2026-0001', 3)] };
    expect(todo.slaOf(i)).toBe(3);
    expect(qRow(todo.todoRows(i)).st).toEqual({ tone: 'err', text: '기한 넘김 1' });
  });
});
