import { describe, expect, it } from 'vitest';
import type { Actor, Role, Step, WorkState } from '@neodb/domain';
import { planWorkSet, type RulesCtx } from '@neodb/rules';
import { workOfRow } from '@neodb/db';
import type { DocRow, HistRow } from '../../src/approvals/approvals.sql.js';
import { AppError } from '../../src/common/errors.js';
import { liveTables, reviewInfoOf, tablesBasisOf, workDoneNotifyTo, workSetOutcome } from '../../src/model-versions/work-state.js';
import type { DocWithHist } from '../../src/model-versions/visible-doc.js';

/*
 * T-P2-G6F12b — 작성 상태(FB-3) 판정 → 응답 · 읽기 칸(순수 함수). 판정은 rules planWorkSet 하나, 여기는 그 결과를 계약 조각 model-work의 응답으로 옮기는 갈래.
 */
const AREA = '3b1f6c2e-8d4a-4f0e-9a7b-1c2d3e4f5a6b';
const NOW = '2026-12-09T03:00:00.000Z';
const CTX = { ver: 3, now: NOW, by: 'tmod' };
const EDIT = { state: 'edit' as const, archived: false, deleted: false };
const doing: WorkState = { ver: 3, st: 'doing', rev: 1, startAt: '2026-12-01T00:10:00.000Z' };
const errOf = (fn: () => unknown): { status: number; code: string; detail: unknown } => {
  try { fn(); } catch (e) {
    if (!(e instanceof AppError)) throw e;
    const b = e.getResponse() as { code: string; detail?: unknown };
    return { status: e.getStatus(), code: b.code, detail: b.detail };
  }
  throw new Error('오류가 나지 않았다');
};

describe('[BH-model-530][BH-model-531][BH-model-532][BH-model-533] 작성 상태 바꾸기 — 판정 갈래 → 응답', () => {
  it('[BH-model-533] deny review → 409 LOCK_HELD detail { reason, state }', () => {
    const plan = planWorkSet(doing, { ...EDIT, state: 'review' }, { st: 'done', expectRev: 1 }, CTX);
    expect(errOf(() => workSetOutcome(plan, 'review'))).toEqual({ status: 409, code: 'LOCK_HELD', detail: { reason: 'review', state: 'review' } });
  });

  it('[BH-model-533] deny confirmed → 409 CONFLICT_STATE detail { reason: confirmed, state: confirmed }', () => {
    const plan = planWorkSet(doing, { ...EDIT, state: 'confirmed' }, { st: 'done', expectRev: 1 }, CTX);
    expect(errOf(() => workSetOutcome(plan, 'confirmed'))).toEqual({ status: 409, code: 'CONFLICT_STATE', detail: { reason: 'confirmed', state: 'confirmed' } });
  });

  it('[BH-model-533] deny archived(보관된 영역) → 409 CONFLICT_STATE detail { reason: archived, state: edit }', () => {
    const plan = planWorkSet(doing, { ...EDIT, archived: true }, { st: 'done', expectRev: 1 }, CTX);
    expect(errOf(() => workSetOutcome(plan, 'edit'))).toEqual({ status: 409, code: 'CONFLICT_STATE', detail: { reason: 'archived', state: 'edit' } });
  });

  it('[BH-model-533] deny deleted(지운 영역) → 404 NOT_FOUND — 있는지 드러내지 않는다', () => {
    const plan = planWorkSet(doing, { ...EDIT, deleted: true }, { st: 'done', expectRev: 1 }, CTX);
    const e = errOf(() => workSetOutcome(plan, 'edit'));
    expect([e.status, e.code]).toEqual([404, 'NOT_FOUND']);
  });

  it('[BH-model-532] stale — expectRev가 지금 rev와 다름 → 409 CONFLICT_STALE_REVISION detail.work = 지금 기록(없으면 null)', () => {
    expect(errOf(() => workSetOutcome(planWorkSet(doing, EDIT, { st: 'done', expectRev: 0 }, CTX), 'edit')))
      .toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION', detail: { work: doing } });
    expect(errOf(() => workSetOutcome(planWorkSet(null, EDIT, { st: 'done', expectRev: 2 }, CTX), 'edit')))
      .toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION', detail: { work: null } });
  });

  it('[BH-model-531] same — 이미 그 상태 → 지금 기록 그대로 · 쓰지 않음(rev · 감사 · 알림 없음)', () => {
    expect(workSetOutcome(planWorkSet(doing, EDIT, { st: 'doing', expectRev: 1 }, CTX), 'edit')).toEqual({ work: doing, write: false });
  });

  it('[BH-model-530] set — 작업 완료 표시: rev + 1 · doneAt · by, 시작일은 그대로 / 첫 기록은 시작일 = 지금', () => {
    expect(workSetOutcome(planWorkSet(doing, EDIT, { st: 'done', expectRev: 1 }, CTX), 'edit'))
      .toEqual({ work: { ver: 3, st: 'done', rev: 2, startAt: doing.startAt, doneAt: NOW, by: 'tmod' }, write: true });
    expect(workSetOutcome(planWorkSet(null, EDIT, { st: 'done', expectRev: 0 }, CTX), 'edit'))
      .toEqual({ work: { ver: 3, st: 'done', rev: 1, startAt: NOW, doneAt: NOW, by: 'tmod' }, write: true });
  });

  it('[BH-model-528] 응답 조립 — 기록 없는 행은 work null, 있는 행은 값(작업 완료만 doneAt · by)', () => {
    const none = { ver: 3, workSt: null, workRev: 0, workStartAt: null, workDoneAt: null, workDoneBy: null };
    expect(workOfRow(none)).toBeNull();
    expect(workOfRow({ ...none, workSt: 'doing', workRev: 1, workStartAt: new Date(doing.startAt!) })).toEqual(doing);
    expect(workOfRow({ ver: 3, workSt: 'done', workRev: 2, workStartAt: new Date(doing.startAt!), workDoneAt: new Date(NOW), workDoneBy: 'tmod' }))
      .toEqual({ ver: 3, st: 'done', rev: 2, startAt: doing.startAt, doneAt: NOW, by: 'tmod' });
  });
});

describe('[BH-system-076][TP2G6F12-01][ARCH-13.2] 테이블 수 — 호출자 열람 기준', () => {
  it('[BH-system-076] 작업 버전 = 작업본, 확정본 = 그 버전 사본', () => {
    expect(tablesBasisOf({ state: 'edit', snapshotId: null }, false, 's0')).toEqual({ kind: 'work' });
    expect(tablesBasisOf({ state: 'confirmed', snapshotId: 's2' }, false, 's2')).toEqual({ kind: 'snap', id: 's2' });
  });

  it('[TP2G6F12-01] 결재 중 — 제출 사본을 볼 수 있으면 제출 사본, 못 보면 마지막 확정본, 확정본도 없으면 없음(0)', () => {
    expect(tablesBasisOf({ state: 'review', snapshotId: 's3' }, true, 's2')).toEqual({ kind: 'snap', id: 's3' });
    expect(tablesBasisOf({ state: 'review', snapshotId: 's3' }, false, 's2')).toEqual({ kind: 'snap', id: 's2' });
    expect(tablesBasisOf({ state: 'review', snapshotId: 's3' }, false, null)).toEqual({ kind: 'none' });
  });

  it('[BH-system-076] 살아 있는 엔터티 수 — 참조(ref) 제외, 목록이 아니면 0', () => {
    expect(liveTables([{ id: 'e1', ref: null }, { id: 'e2' }, { id: 'e3', ref: { area: AREA, id: 'x' } }])).toBe(2);
    expect(liveTables(undefined)).toBe(0);
    expect(liveTables({})).toBe(0);
  });
});

const u = (id: string, roles: Role[], systems: string[]): Actor => ({ id, name: id, roles, systems, areas: [], status: 'active', kind: 'in' } as Actor);
const users: Actor[] = [u('tmod', ['modeler'], ['ERP']), u('tmod2', ['modeler'], ['ERP']), u('tda', ['da'], ['ERP']), u('tda2', ['da'], ['RQMS']), u('town', ['owner'], ['ERP']), u('tview', [], [])];
const ctx: RulesCtx = { today: '2026-12-09', org: { finalDict: true, finalModel: {}, selfAppr: true }, users, systemOfArea: (a) => (a === AREA ? 'ERP' : null) };
const me = (id: string) => users.find((x) => x.id === id)!;
function doc(o: { step: Step; at: string; id: string; approved?: boolean }): DocWithHist {
  const row = {
    id: o.id, type: 'model', step: o.step, line: ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: 'tmod', cc: [], key: `model:${AREA}`,
    area: AREA, title: 't', why: 'w', rev: 1, createdAt: new Date(o.at), doneAt: null, modelVer: 1, snapshotId: 's1', snapshotHash: 'a'.repeat(64),
  } as unknown as DocRow;
  const hist = [{ docId: o.id, at: new Date(o.at), step: 'da', act: 'submit', who: 'tmod', forId: null, self: false, why: 'w', items: [] }] as unknown as HistRow[];
  if (o.approved) hist.push({ docId: o.id, at: new Date(o.at), step: 'final', act: 'approve', who: 'town', forId: null, self: false, why: '', items: [] } as unknown as HistRow);
  return { row, hist };
}

describe('[BH-system-019][BH-system-077] 영역 읽기 칸 — 결재 단계 · 신청 시각', () => {
  it('[BH-system-077] 작업 버전은 둘 다 null', () => {
    expect(reviewInfoOf('edit', [doc({ step: 'rejected', at: '2026-12-01T00:00:00Z', id: 'REQ-1' })])).toMatchObject({ reviewStep: null, submittedAt: null, reviewDoc: null });
  });

  it('[BH-system-019] 결재 중 — 진행 중 문서의 단계 · 신청 시각(끝난 옛 문서는 보지 않는다)', () => {
    const r = reviewInfoOf('review', [doc({ step: 'rejected', at: '2026-12-01T00:00:00Z', id: 'REQ-1' }), doc({ step: 'final', at: '2026-12-05T02:00:00Z', id: 'REQ-2' })]);
    expect(r).toMatchObject({ reviewStep: 'final', submittedAt: '2026-12-05T02:00:00.000Z' });
    expect(r.reviewDoc?.id).toBe('REQ-2');
  });

  it('[BH-system-019] 확정 — 단계 없음 · 확정을 만든 문서의 신청 시각, 문서가 없으면(이전 판) null', () => {
    expect(reviewInfoOf('confirmed', [doc({ step: 'done', at: '2026-12-03T00:00:00Z', id: 'REQ-3', approved: true })])).toMatchObject({ reviewStep: null, submittedAt: '2026-12-03T00:00:00.000Z' });
    expect(reviewInfoOf('confirmed', [])).toMatchObject({ reviewStep: null, submittedAt: null });
  });
});

describe('[BH-model-534] 작업 완료 표시 알림 — 받는 사람', () => {
  it('[BH-model-534] 그 시스템의 DA 결재자 + 영역 담당, 표시한 본인은 뺀다', () => {
    expect(workDoneNotifyTo(ctx, { area: AREA, systemCode: 'ERP', owner: 'tmod2', me: me('tmod') }).sort()).toEqual(['tda', 'tmod2']);
  });

  it('[BH-model-534] 담당이 본인이거나 없거나 계정이 없으면 담당 몫은 없다 — DA만', () => {
    expect(workDoneNotifyTo(ctx, { area: AREA, systemCode: 'ERP', owner: 'tmod', me: me('tmod') })).toEqual(['tda']);
    expect(workDoneNotifyTo(ctx, { area: AREA, systemCode: 'ERP', owner: null, me: me('tmod') })).toEqual(['tda']);
    expect(workDoneNotifyTo(ctx, { area: AREA, systemCode: 'ERP', owner: 'gone', me: me('tmod') })).toEqual(['tda']);
  });
});
