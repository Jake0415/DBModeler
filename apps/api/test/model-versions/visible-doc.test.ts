import { describe, expect, it } from 'vitest';
import type { Actor, Role, Step } from '@neodb/domain';
import type { RulesCtx } from '@neodb/rules';
import type { DocRow, HistRow } from '../../src/approvals/approvals.sql.js';
import { snapshotAccess, snapshotKindOf, visibleDocOf, type DocWithHist } from '../../src/model-versions/visible-doc.js';

/*
 * T-P2-602 — 사본 열람 판정(F-449 · 설계 §13.2 · 계약 modelVersionsGetSnapshot 설명) 표 시험.
 * visibleDocOf = 볼 수 있는 문서 중 가장 최근(신청 시각 · 번호 내림차순), snapshotAccess = 확정본은 문서 없이도 허용(docId null) · 그 밖은 볼 수 있는 문서가 있어야.
 */
const AREA = '3b1f6c2e-8d4a-4f0e-9a7b-1c2d3e4f5a6b';
const u = (id: string, roles: Role[], systems: string[], areas: string[] = []): Actor => ({ id, name: id, roles, systems, areas, status: 'active', kind: 'in' } as Actor);
const users: Actor[] = [
  u('tmod', ['modeler'], ['ERP']), u('tda', ['da'], ['ERP']), u('town', ['owner'], ['ERP']), u('tview', [], []),
  u('tbiz', ['biz'], ['ERP'], [AREA]), u('tbiz2', ['biz'], ['ERP']), u('tmod2', ['modeler'], ['ERP']),
];
const ctx: RulesCtx = { today: '2026-12-08', org: { finalDict: true, finalModel: {}, selfAppr: true }, users, systemOfArea: (a) => (a === AREA ? 'ERP' : null) };
const me = (id: string) => users.find((x) => x.id === id)!;

let n = 0;
function doc(o: { step: Step; line?: string[]; at: string; id?: string; req?: string; cc?: string[] }): DocWithHist {
  const id = o.id ?? `REQ-2026-${String(++n).padStart(4, '0')}`;
  const row = {
    id, type: 'model', step: o.step, line: o.line ?? ['da', 'final'], systemCode: 'ERP', policyVer: 0, req: o.req ?? 'tmod', cc: o.cc ?? [], key: `model:${AREA}`,
    area: AREA, title: 't', why: 'w', rev: 1, createdAt: new Date(o.at), doneAt: null, modelVer: 1, snapshotId: 's1', snapshotHash: 'a'.repeat(64), createdUs: o.at,
  } as unknown as DocRow;
  const hist: HistRow[] = [{ docId: id, at: new Date(o.at), step: 'da', act: 'submit', who: row.req, forId: null, self: false, why: 'w', items: [] }];
  return { row, hist };
}

describe('[F-449][ARCH-13.2] 사본에 연결된 결재 문서 고르기', () => {
  it('[ARCH-13.2] 결재 중 문서 — 신청자 · 결재선(DA · 최종) · 할당 업무 담당자는 보고, 조회만 · 비할당 업무 담당자 · 다른 모델러는 못 본다', () => {
    const d = doc({ step: 'biz', line: ['da', 'biz', 'final'], at: '2026-12-08T01:00:00Z' });
    const seen = (id: string) => visibleDocOf(ctx, me(id), [d])?.id ?? null;
    expect(['tmod', 'tda', 'town', 'tbiz'].map(seen)).toEqual([d.row.id, d.row.id, d.row.id, d.row.id]);
    expect(['tview', 'tbiz2', 'tmod2'].map(seen)).toEqual([null, null, null]);
  });

  it('[F-449] 문서가 여럿이면 볼 수 있는 것 중 가장 최근 — 같은 시각이면 번호 큰 것', () => {
    const old = doc({ step: 'done', at: '2026-12-01T00:00:00Z', id: 'REQ-2026-0100' });
    const mid = doc({ step: 'done', at: '2026-12-05T00:00:00Z', id: 'REQ-2026-0101', req: 'tmod2' });
    const same = doc({ step: 'done', at: '2026-12-05T00:00:00Z', id: 'REQ-2026-0102' });
    expect(visibleDocOf(ctx, me('tmod'), [old, mid, same])?.id).toBe('REQ-2026-0102');
    // 끝난 문서는 조회 범위 안 결재 역할이면 본다(DA)
    expect(visibleDocOf(ctx, me('tda'), [old, mid])?.id).toBe('REQ-2026-0101');
  });

  it('[F-449] 확정본 — 볼 수 있는 문서가 없어도 허용(docId null), 있으면 그 번호 · 결재 중 · 반려 사본은 못 보면 null(→ 404)', () => {
    const done = doc({ step: 'done', at: '2026-12-02T00:00:00Z' });
    const live = doc({ step: 'da', at: '2026-12-03T00:00:00Z' });
    const rej = doc({ step: 'rejected', at: '2026-12-04T00:00:00Z' });
    // D-063 · TP2604f-04: 확정본 docId = 확정을 만든 문서(가장 먼저 끝난 done) — 볼 수 있는 다른 문서가 있어도 · 못 봐도 같다. 반려 · 회수는 고르지 않음
    expect(snapshotAccess(ctx, me('tview'), 'confirmed', [done])).toEqual({ docId: done.row.id });
    const done2 = doc({ step: 'done', at: '2026-12-05T00:00:00Z', req: 'tmod2', cc: ['tview'] });
    expect(visibleDocOf(ctx, me('tview'), [done, done2])?.id).toBe(done2.row.id);
    expect(snapshotAccess(ctx, me('tview'), 'confirmed', [done2, rej, done])).toEqual({ docId: done.row.id });
    expect(snapshotAccess(ctx, me('tda'), 'confirmed', [done, done2, rej])).toEqual({ docId: done.row.id });
    // 확정을 만든 문서가 없는 이전 판 자료 — 볼 수 있는 문서, 없으면 null
    expect(snapshotAccess(ctx, me('tda'), 'confirmed', [rej])).toEqual({ docId: rej.row.id });
    expect(snapshotAccess(ctx, me('tview'), 'confirmed', [rej])).toEqual({ docId: null });
    expect(snapshotAccess(ctx, me('tmod'), 'confirmed', [done])).toEqual({ docId: done.row.id });
    expect(snapshotAccess(ctx, me('tview'), 'review', [live])).toBeNull();
    expect(snapshotAccess(ctx, me('tview'), 'ended', [rej])).toBeNull();
    expect(snapshotAccess(ctx, me('tda'), 'ended', [rej])).toEqual({ docId: rej.row.id });
  });

  it('[F-449] 사본 종류 — 진행 중 문서가 가리키면 review · 확정 버전의 snapshot_id면 confirmed · 나머지 ended', () => {
    const live = doc({ step: 'final', at: '2026-12-03T00:00:00Z' }).row;
    const rej = doc({ step: 'withdrawn', at: '2026-12-03T00:00:00Z' }).row;
    expect(snapshotKindOf({ snapshotId: 's1', version: { state: 'review', snapshotId: 's1' }, docs: [live] })).toBe('review');
    expect(snapshotKindOf({ snapshotId: 's1', version: { state: 'confirmed', snapshotId: 's1' }, docs: [] })).toBe('confirmed');
    expect(snapshotKindOf({ snapshotId: 's0', version: { state: 'confirmed', snapshotId: 's1' }, docs: [rej] })).toBe('ended');
    expect(snapshotKindOf({ snapshotId: 's0', version: { state: 'edit', snapshotId: null }, docs: [rej] })).toBe('ended');
  });
});
