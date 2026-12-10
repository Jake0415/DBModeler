import { describe, expect, it } from 'vitest';
import { APPR_UNDO_DENY_ERROR, APPR_UNDO_WINDOW_SEC, TEST_ACCOUNTS, apprActLabel } from '@neodb/domain';
import { actorOf, apprLiveHist, apprRecheckKeys, apprUndo, daIds, matrixCtx, type ApprFlowDoc, type ApprUndoTarget, type RulesCtx } from '@neodb/rules';
import type { Actor } from '@neodb/domain';

// T-P3-004 결재 처리 [실행 취소](BH-approvals-131 · 132 · F-690 · F-358) · 반려 표시 재검사 항목(F-828) — 순수 판정. 실행(트랜잭션 · 예약 · 알림)은 T-P3-005.
const users: Actor[] = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctxOf = (us: Actor[] = users): RulesCtx => ({ ...matrixCtx(us), org: { finalDict: true, finalModel: {} } });
const ctx = ctxOf();
const U = (id: string, us: Actor[] = users) => us.find((a) => a.id === id)!;
const at = new Date('2026-12-11T01:00:00Z');
const sec = (n: number) => new Date(at.getTime() + n * 1000);
const dictDoc = (o: Partial<ApprFlowDoc> = {}): ApprFlowDoc => ({
  id: 'D1', type: 'dict', step: 'final', req: 'tmod', line: ['da', 'final'], hist: [], rev: 4,
  items: [{ key: 'i1', status: 'pending' }, { key: 'i2', status: 'pending' }], ...o,
});
const modelDoc = (o: Partial<ApprFlowDoc> = {}): ApprFlowDoc => ({
  id: 'M1', type: 'model', step: 'rejected', req: 'tmod', area: 'e_hr', sysAt: { code: 'ERP' }, line: ['da', 'final'], hist: [], rev: 8, ...o,
});
const last = (o: Partial<ApprUndoTarget> = {}): ApprUndoTarget => ({ code: 'approve', step: 'da', whoId: 'tda', at, rev: 4, attachedFinal: false, ...o });
const ok = { now: sec(10), laterDecision: false };
const deny = (r: ReturnType<typeof apprUndo>) => (r.ok ? 'ok' : r.reason);

describe('실행 취소 — 거부(판정 순서)', () => {
  it('[BH-approvals-132] 되돌릴 결정이 없거나 승인 · 반려가 아니면 UNDO_NONE(409)', () => {
    expect(deny(apprUndo(ctx, dictDoc(), null, { rev: 4 }, U('tda'), ok))).toBe('UNDO_NONE');
    expect(deny(apprUndo(ctx, dictDoc(), last({ code: 'reject_items' }), { rev: 4 }, U('tda'), ok))).toBe('UNDO_NONE');
    expect(deny(apprUndo(ctx, dictDoc(), last({ code: 'withdraw' }), { rev: 4 }, U('tda'), ok))).toBe('UNDO_NONE');
    expect(APPR_UNDO_DENY_ERROR.UNDO_NONE).toBe('CONFLICT_STATE');
  });

  it('[BH-approvals-132] 그 결정을 한 사람만 — 다른 사람은 UNDO_NOT_DECIDER(403)', () => {
    expect(deny(apprUndo(ctx, dictDoc(), last(), { rev: 4 }, U('tmulti'), ok))).toBe('UNDO_NOT_DECIDER');
  });

  it('[BH-approvals-132] 이후에 다른 결재를 처리했으면 UNDO_LATER(‘이후에 다른 결재를 처리해 …’)', () => {
    expect(deny(apprUndo(ctx, dictDoc(), last(), { rev: 4 }, U('tda'), { ...ok, laterDecision: true }))).toBe('UNDO_LATER');
  });

  it('[BH-approvals-132] 그사이 문서가 바뀌었으면(If-Match · 결정 뒤 rev가 지금 rev와 다름) UNDO_CHANGED', () => {
    expect(deny(apprUndo(ctx, dictDoc(), last(), { rev: 3 }, U('tda'), ok))).toBe('UNDO_CHANGED');
    expect(deny(apprUndo(ctx, dictDoc({ rev: 5 }), last(), { rev: 5 }, U('tda'), ok))).toBe('UNDO_CHANGED');
  });

  it('[BH-approvals-132] 결정 뒤 5분이 지나면 UNDO_EXPIRED — 경계 5분은 허용', () => {
    expect(deny(apprUndo(ctx, dictDoc(), last(), { rev: 4 }, U('tda'), { ...ok, now: sec(APPR_UNDO_WINDOW_SEC) }))).toBe('ok');
    expect(deny(apprUndo(ctx, dictDoc(), last(), { rev: 4 }, U('tda'), { ...ok, now: sec(APPR_UNDO_WINDOW_SEC + 1) }))).toBe('UNDO_EXPIRED');
  });

  it('[BH-approvals-132] 마지막 승인으로 반영된(done) 문서는 UNDO_APPLIED — 사전 반영 · 모델 확정은 되돌리지 않는다', () => {
    expect(deny(apprUndo(ctx, dictDoc({ step: 'done' }), last({ step: 'final', whoId: 'town' }), { rev: 4 }, U('town'), ok))).toBe('UNDO_APPLIED');
  });
});

describe('실행 취소 — 원래 결정 단계의 권한 · 범위 · 위임 재검사(TP3004-01 · 설계 §13.2 · §13.4)', () => {
  it('[ARCH-13.2] 담당 범위(시스템)를 잃은 결정자는 UNDO_FORBIDDEN(403) — 문서를 계속 볼 수 있어도', () => {
    const lost = users.map((u) => (u.id === 'tda' ? { ...u, systems: ['RQMS'] } : u));
    const r = apprUndo(ctxOf(lost), modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tda', lost), ok);
    expect(deny(r)).toBe('UNDO_FORBIDDEN');
    expect(APPR_UNDO_DENY_ERROR.UNDO_FORBIDDEN).toBe('FORBIDDEN');
  });

  it('[ARCH-13.2] 역할을 잃거나 중지된 결정자는 UNDO_FORBIDDEN', () => {
    const noRole = users.map((u) => (u.id === 'tda' ? { ...u, roles: ['modeler' as const] } : u));
    expect(deny(apprUndo(ctxOf(noRole), dictDoc(), last(), { rev: 4 }, U('tda', noRole), ok))).toBe('UNDO_FORBIDDEN');
    const stopped = users.map((u) => (u.id === 'tda' ? { ...u, status: 'stopped' as const } : u));
    expect(deny(apprUndo(ctxOf(stopped), dictDoc(), last(), { rev: 4 }, U('tda', stopped), ok))).toBe('UNDO_FORBIDDEN');
  });

  it('[ARCH-13.4] 위임이 끝난 대리인은 UNDO_FORBIDDEN — 위임 중이면 되돌릴 수 있다', () => {
    const on = users.map((u) => (u.id === 'tda' ? { ...u, deleg: { to: 'tda2', from: '2026-11-01', until: '2026-12-31' } } : u));
    const off = users.map((u) => (u.id === 'tda' ? { ...u, deleg: { to: 'tda2', from: '2026-11-01', until: '2026-11-30' } } : u));
    const t = last({ code: 'reject', rev: 8, whoId: 'tda2', forId: 'tda' });
    expect(deny(apprUndo(ctxOf(on), modelDoc(), t, { rev: 8 }, U('tda2', on), ok))).toBe('ok');
    expect(deny(apprUndo(ctxOf(off), modelDoc(), t, { rev: 8 }, U('tda2', off), ok))).toBe('UNDO_FORBIDDEN');
  });

  it('[ARCH-13.4] 대리로 한 결정은 같은 원 담당자의 위임으로만 — 다른 사람의 위임으로 바뀌었으면 UNDO_FORBIDDEN', () => {
    const other = users.map((u) => (u.id === 'tmulti' ? { ...u, deleg: { to: 'tda2', from: '2026-11-01', until: '2026-12-31' } } : u));
    const t = last({ code: 'reject', rev: 8, whoId: 'tda2', forId: 'tda' });
    expect(deny(apprUndo(ctxOf(other), modelDoc(), t, { rev: 8 }, U('tda2', other), ok))).toBe('UNDO_FORBIDDEN');
  });

  it('[ARCH-13.4] 판정 순서 — 결정자 아님(UNDO_NOT_DECIDER) 다음, 이후 결재(UNDO_LATER) 앞', () => {
    const lost = users.map((u) => (u.id === 'tda' ? { ...u, systems: ['RQMS'] } : u));
    expect(deny(apprUndo(ctxOf(lost), modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tmulti', lost), ok))).toBe('UNDO_NOT_DECIDER');
    expect(deny(apprUndo(ctxOf(lost), modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tda', lost), { ...ok, laterDecision: true }))).toBe('UNDO_FORBIDDEN');
  });
});

describe('실행 취소 — 반려 표시와 함께 한 승인(TP3004-02 · 목업 approvals.html 830 ~ 836 · 903 ~ 910)', () => {
  it('[BH-approvals-131] 같은 처리에서 반려한 항목을 대기로 되돌리고 풀린 예약을 다시 잡는다', () => {
    const doc = dictDoc({ items: [{ key: 'i1', status: 'rejected' }, { key: 'i2', status: 'pending' }] });
    const r = apprUndo(ctx, doc, last({ withItems: ['i1'] }), { rev: 4 }, U('tda'), ok);
    expect(r.ok && [r.effects, r.restoredItems, r.hist.items]).toEqual([['items.restore', 'reservations.restore_items', 'notify'], ['i1'], ['i1']]);
  });

  it('[BH-approvals-131] 자기 승인 + 반려 표시 — 최종 단계 떼기와 항목 되돌림을 함께', () => {
    const doc = dictDoc({ items: [{ key: 'i1', status: 'rejected' }, { key: 'i2', status: 'pending' }] });
    const r = apprUndo(ctx, doc, last({ whoId: 'tmulti', attachedFinal: true, withItems: ['i1'] }), { rev: 4 }, U('tmulti'), ok);
    expect(r.ok && r.effects).toEqual(['line.detach_final', 'items.restore', 'reservations.restore_items', 'notify']);
  });

  it('[BH-approvals-131] 함께 반려한 항목이 지금 반려 상태가 아니면(그사이 바뀜) UNDO_CHANGED', () => {
    const r = apprUndo(ctx, dictDoc(), last({ withItems: ['i1'] }), { rev: 4 }, U('tda'), ok);
    expect(deny(r)).toBe('UNDO_CHANGED');
  });

  it('[BH-approvals-131] 반려 표시 없이 한 승인 · 반려는 항목을 건드리지 않는다(restoredItems 없음)', () => {
    const r = apprUndo(ctx, dictDoc(), last({ withItems: [] }), { rev: 4 }, U('tda'), ok);
    expect(r.ok && r.effects).toEqual(['notify']);
    expect(r.ok && 'restoredItems' in r).toBe(false);
  });

  it('[BH-approvals-131] apprLiveHist — 되돌린 승인과 같은 처리의 항목별 반려 행도 뺀다(같은 사람 · 같은 단계 · 바로 앞)', () => {
    const rows = [
      { act: 'submit', whoId: 'tmod', step: 'da' },
      { act: 'reject_items', whoId: 'tda', step: 'da', items: ['i1'] },
      { act: 'approve', whoId: 'tda', step: 'da' },
      { act: 'undo', whoId: 'tda', step: 'da', items: ['i1'] },
    ];
    expect(apprLiveHist(rows)).toEqual([{ act: 'submit', whoId: 'tmod', step: 'da' }]);
    // undo 행에 items가 없으면(반려 표시 없는 승인 되돌림) 앞의 항목별 반려는 남는다
    const plain = [rows[1]!, rows[2]!, { act: 'undo', whoId: 'tda', step: 'da' }];
    expect(apprLiveHist(plain)).toEqual([rows[1]]);
  });
});

describe('실행 취소 — 전이', () => {
  it('[BH-approvals-132] 승인 되돌림 — 결정 단계로 · rev + 1 · 알림 · 이력 undo(이유 = 되돌린 결정 문구)', () => {
    const r = apprUndo(ctx, dictDoc(), last(), { rev: 4 }, U('tda'), ok);
    expect(r).toEqual({
      ok: true, undone: 'approve', from: 'final', to: 'da', line: ['da', 'final'], rev: 5, effects: ['notify'],
      hist: { step: 'da', act: '실행 취소', code: 'undo', whoId: 'tda', why: apprActLabel('da', 'approve') },
    });
  });

  it('[R-02] 자기 승인으로 붙인 최종 단계는 떼어 낸다(line.detach_final)', () => {
    const r = apprUndo(ctx, dictDoc({ line: ['da', 'final'], step: 'final' }), last({ attachedFinal: true, whoId: 'tmulti' }), { rev: 4 }, U('tmulti'), ok);
    expect(r.ok && r.line).toEqual(['da']);
    expect(r.ok && r.effects).toEqual(['line.detach_final', 'notify']);
  });

  it('[BH-approvals-132] 사전 반려 되돌림 — 예약 다시 잡기(reservations.restore) · 알림', () => {
    const r = apprUndo(ctx, dictDoc({ step: 'rejected' }), last({ code: 'reject' }), { rev: 4 }, U('tda'), ok);
    expect(r.ok && [r.from, r.to, r.effects, r.hist.why]).toEqual(['rejected', 'da', ['reservations.restore', 'notify'], 'DA 반려']);
  });

  it('[BH-approvals-132] 모델 반려 되돌림 — 모델 버전 edit → review(model.version_review)', () => {
    const r = apprUndo(ctx, modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tda'), ok);
    expect(r.ok && [r.to, r.effects, r.modelVersion]).toEqual(['da', ['model.version_review', 'notify'], 'review']);
  });
});

describe('되돌린 결정을 뺀 이력(apprLiveHist)', () => {
  it('[BH-approvals-132] undo 행과 그 사람의 바로 앞 승인 · 반려 행을 함께 뺀다 — 단계 승인자 판정에 남지 않음', () => {
    const rows = [
      { act: 'submit', whoId: 'tmod' },
      { act: 'approve', whoId: 'tda' },
      { act: 'comment', whoId: 'tmod' },
      { act: 'undo', whoId: 'tda' },
      { act: 'approve', whoId: 'tda2' },
    ];
    expect(apprLiveHist(rows)).toEqual([{ act: 'submit', whoId: 'tmod' }, { act: 'comment', whoId: 'tmod' }, { act: 'approve', whoId: 'tda2' }]);
    const doc = { id: 'D1', type: 'dict' as const, step: 'final' as const, req: 'tmod', line: ['da', 'final'] as const, hist: [] };
    const hist = apprLiveHist(rows).filter((x) => x.act === 'approve').map((x) => ({ step: 'da' as const, act: apprActLabel('da', 'approve'), whoId: x.whoId }));
    expect(daIds({ ...doc, line: [...doc.line], hist })).toEqual(['tda2']);
  });

  it('[BH-approvals-132] 되돌릴 행이 없으면 undo 행만 빠진다 · 다른 사람 결정은 건드리지 않는다', () => {
    expect(apprLiveHist([{ act: 'approve', whoId: 'tda' }, { act: 'undo', whoId: 'tda2' }])).toEqual([{ act: 'approve', whoId: 'tda' }]);
  });
});

describe('반려 표시 재검사 항목(F-828)', () => {
  const items = [{ key: 'i1', status: 'pending' as const }, { key: 'i2', status: 'rejected' as const }, { key: 'i3', status: 'pending' as const }];
  it('[F-828] 검사할 항목 = 반려되지 않고 제외 목록에 없는 항목(문서 순서)', () => {
    expect(apprRecheckKeys(items, ['i1'])).toEqual({ ok: true, keys: ['i3'] });
    expect(apprRecheckKeys(items, [])).toEqual({ ok: true, keys: ['i1', 'i3'] });
    // 이미 반려된 항목을 제외 목록에 넣어도 된다(화면의 반려 · 반려 표시 묶음)
    expect(apprRecheckKeys(items, ['i2', 'i3'])).toEqual({ ok: true, keys: ['i1'] });
  });
  it('[F-828] 문서에 없는 키는 거부(400 VALIDATION_FORMAT · field exclude)', () => {
    expect(apprRecheckKeys(items, ['i1', 'x9'])).toEqual({ ok: false, unknown: ['x9'] });
  });
});
