import { describe, expect, it } from 'vitest';
import { APPR_UNDO_DENY_ERROR, APPR_UNDO_WINDOW_SEC, TEST_ACCOUNTS, apprActLabel } from '@neodb/domain';
import { actorOf, apprLiveHist, apprRecheckKeys, apprUndo, daIds, type ApprFlowDoc, type ApprUndoTarget } from '@neodb/rules';

// T-P3-004 결재 처리 [실행 취소](BH-approvals-131 · 132 · F-690 · F-358) · 반려 표시 재검사 항목(F-828) — 순수 판정. 실행(트랜잭션 · 예약 · 알림)은 T-P3-005.
const U = (id: string) => actorOf(TEST_ACCOUNTS.find((a) => a.id === id)!);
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
    expect(deny(apprUndo(dictDoc(), null, { rev: 4 }, U('tda'), ok))).toBe('UNDO_NONE');
    expect(deny(apprUndo(dictDoc(), last({ code: 'reject_items' }), { rev: 4 }, U('tda'), ok))).toBe('UNDO_NONE');
    expect(deny(apprUndo(dictDoc(), last({ code: 'withdraw' }), { rev: 4 }, U('tda'), ok))).toBe('UNDO_NONE');
    expect(APPR_UNDO_DENY_ERROR.UNDO_NONE).toBe('CONFLICT_STATE');
  });

  it('[BH-approvals-132] 그 결정을 한 사람만 — 다른 사람은 UNDO_NOT_DECIDER(403)', () => {
    expect(deny(apprUndo(dictDoc(), last(), { rev: 4 }, U('tmulti'), ok))).toBe('UNDO_NOT_DECIDER');
  });

  it('[BH-approvals-132] 이후에 다른 결재를 처리했으면 UNDO_LATER(‘이후에 다른 결재를 처리해 …’)', () => {
    expect(deny(apprUndo(dictDoc(), last(), { rev: 4 }, U('tda'), { ...ok, laterDecision: true }))).toBe('UNDO_LATER');
  });

  it('[BH-approvals-132] 그사이 문서가 바뀌었으면(If-Match · 결정 뒤 rev가 지금 rev와 다름) UNDO_CHANGED', () => {
    expect(deny(apprUndo(dictDoc(), last(), { rev: 3 }, U('tda'), ok))).toBe('UNDO_CHANGED');
    expect(deny(apprUndo(dictDoc({ rev: 5 }), last(), { rev: 5 }, U('tda'), ok))).toBe('UNDO_CHANGED');
  });

  it('[BH-approvals-132] 결정 뒤 5분이 지나면 UNDO_EXPIRED — 경계 5분은 허용', () => {
    expect(deny(apprUndo(dictDoc(), last(), { rev: 4 }, U('tda'), { ...ok, now: sec(APPR_UNDO_WINDOW_SEC) }))).toBe('ok');
    expect(deny(apprUndo(dictDoc(), last(), { rev: 4 }, U('tda'), { ...ok, now: sec(APPR_UNDO_WINDOW_SEC + 1) }))).toBe('UNDO_EXPIRED');
  });

  it('[BH-approvals-132] 마지막 승인으로 반영된(done) 문서는 UNDO_APPLIED — 사전 반영 · 모델 확정은 되돌리지 않는다', () => {
    expect(deny(apprUndo(dictDoc({ step: 'done' }), last({ step: 'final' }), { rev: 4 }, U('tda'), ok))).toBe('UNDO_APPLIED');
  });
});

describe('실행 취소 — 전이', () => {
  it('[BH-approvals-132] 승인 되돌림 — 결정 단계로 · rev + 1 · 알림 · 이력 undo(이유 = 되돌린 결정 문구)', () => {
    const r = apprUndo(dictDoc(), last(), { rev: 4 }, U('tda'), ok);
    expect(r).toEqual({
      ok: true, undone: 'approve', from: 'final', to: 'da', line: ['da', 'final'], rev: 5, effects: ['notify'],
      hist: { step: 'da', act: '실행 취소', code: 'undo', whoId: 'tda', why: apprActLabel('da', 'approve') },
    });
  });

  it('[R-02] 자기 승인으로 붙인 최종 단계는 떼어 낸다(line.detach_final)', () => {
    const r = apprUndo(dictDoc({ line: ['da', 'final'], step: 'final' }), last({ attachedFinal: true, whoId: 'tmulti' }), { rev: 4 }, U('tmulti'), ok);
    expect(r.ok && r.line).toEqual(['da']);
    expect(r.ok && r.effects).toEqual(['line.detach_final', 'notify']);
  });

  it('[BH-approvals-132] 사전 반려 되돌림 — 예약 다시 잡기(reservations.restore) · 알림', () => {
    const r = apprUndo(dictDoc({ step: 'rejected' }), last({ code: 'reject' }), { rev: 4 }, U('tda'), ok);
    expect(r.ok && [r.from, r.to, r.effects, r.hist.why]).toEqual(['rejected', 'da', ['reservations.restore', 'notify'], 'DA 반려']);
  });

  it('[BH-approvals-132] 모델 반려 되돌림 — 모델 버전 edit → review(model.version_review)', () => {
    const r = apprUndo(modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tda'), ok);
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
