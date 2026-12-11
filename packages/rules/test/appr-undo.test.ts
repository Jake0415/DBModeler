import { describe, expect, it } from 'vitest';
import { APPR_UNDO_DENY_ERROR, APPR_UNDO_WINDOW_SEC, TEST_ACCOUNTS, apprActLabel } from '@neodb/domain';
import { actorOf, apprLiveHist, apprRecheckKeys, apprUndo, apprUndoWithItems, daIds, matrixCtx, type ApprFlowDoc, type ApprUndoTarget, type RulesCtx } from '@neodb/rules';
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

  it('[BH-approvals-132] 내가 결정한 뒤 다른 사람이 이어 결정했으면(본 rev ≠ 지금 rev) 결정자 아님보다 UNDO_CHANGED가 먼저 — 본 rev가 지금과 같으면 UNDO_NOT_DECIDER', () => {
    const next = last({ whoId: 'town', rev: 5 });
    const decided = { ...ok, decided: true };
    expect(deny(apprUndo(ctx, dictDoc({ rev: 5 }), next, { rev: 4 }, U('tda'), decided))).toBe('UNDO_CHANGED');
    expect(deny(apprUndo(ctx, dictDoc({ rev: 5 }), next, { rev: 5 }, U('tda'), decided))).toBe('UNDO_NOT_DECIDER');
    // 이 문서를 결정한 적이 없는 사람은 본 rev와 상관없이 UNDO_NOT_DECIDER
    for (const rev of [4, 5]) expect(deny(apprUndo(ctx, dictDoc({ rev: 5 }), next, { rev }, U('tda'), ok)), String(rev)).toBe('UNDO_NOT_DECIDER');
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

  // TP3004-R1-01 — 되돌릴 자격 = 원래 결정의 자격 그대로(직접은 결정자의 직접 자격, 대리는 원 담당자의 직접 자격 + 그 위임)
  const del = (to: string) => ({ to, from: '2026-11-01', until: '2026-12-31' });
  const tweak = (m: Record<string, Partial<Actor>>) => users.map((u) => (m[u.id] ? { ...u, ...m[u.id] } : u));
  it('[ARCH-13.4] 직접 결정자가 범위를 잃고 다른 사람의 위임만 있으면 UNDO_FORBIDDEN — 위임으로 바뀐 자격으로는 되돌리지 않는다', () => {
    const us = tweak({ tda: { systems: ['RQMS'] }, tmulti: { deleg: del('tda') } });
    const r = apprUndo(ctxOf(us), modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tda', us), ok);
    expect(deny(r)).toBe('UNDO_FORBIDDEN');
  });

  it('[ARCH-13.4] 원 담당자가 직접 범위를 잃으면 UNDO_FORBIDDEN — 원 담당자가 다른 위임을 받았어도 · 대리인에게 직접 자격이 있어도', () => {
    const t = last({ code: 'reject', rev: 8, whoId: 'tda2', forId: 'tda' });
    // 원 담당자 tda: 범위 상실 + tmulti의 위임을 받음(원 담당자 자신의 canUserAct는 위임으로 통과)
    const viaOther = tweak({ tda: { systems: ['RQMS'], deleg: del('tda2') }, tmulti: { deleg: del('tda') } });
    expect(deny(apprUndo(ctxOf(viaOther), modelDoc(), t, { rev: 8 }, U('tda2', viaOther), ok))).toBe('UNDO_FORBIDDEN');
    // 대리인 tda2가 이제 직접 자격(ERP)이 있어도 — 원 담당자 범위 상실 + 다른 위임
    const agentDirect = tweak({ tda: { systems: ['RQMS'], deleg: del('tda2') }, tda2: { systems: ['ERP'] }, tmulti: { deleg: del('tda') } });
    expect(deny(apprUndo(ctxOf(agentDirect), modelDoc(), t, { rev: 8 }, U('tda2', agentDirect), ok))).toBe('UNDO_FORBIDDEN');
    // 원 담당자 범위 상실 · 대리인 직접 자격만
    const onlyAgent = tweak({ tda: { systems: ['RQMS'], deleg: del('tda2') }, tda2: { systems: ['ERP'] } });
    expect(deny(apprUndo(ctxOf(onlyAgent), modelDoc(), t, { rev: 8 }, U('tda2', onlyAgent), ok))).toBe('UNDO_FORBIDDEN');
  });

  it('[ARCH-13.4] 정상 — 직접 결정자가 직접 자격을 유지 · 대리인이 원 담당자 위임(원 담당자 직접 자격 유지)으로 되돌린다', () => {
    expect(deny(apprUndo(ctx, modelDoc(), last({ code: 'reject', rev: 8 }), { rev: 8 }, U('tda'), ok))).toBe('ok');
    const on = tweak({ tda: { deleg: del('tda2') } });
    const t = last({ code: 'reject', rev: 8, whoId: 'tda2', forId: 'tda' });
    expect(deny(apprUndo(ctxOf(on), modelDoc(), t, { rev: 8 }, U('tda2', on), ok))).toBe('ok');
    // 대리인이 그사이 직접 자격도 얻었어도 원 담당자 위임이 살아 있으면 허용
    const both = tweak({ tda: { deleg: del('tda2') }, tda2: { systems: ['ERP'] } });
    expect(deny(apprUndo(ctxOf(both), modelDoc(), t, { rev: 8 }, U('tda2', both), ok))).toBe('ok');
  });

  it('[ARCH-13.4] 대리인 조건 — 대리인이 결재 역할을 잃었거나 임시 비밀번호면 UNDO_FORBIDDEN(원 담당자 위임이 살아 있어도)', () => {
    const t = last({ code: 'reject', rev: 8, whoId: 'tda2', forId: 'tda' });
    const noRole = tweak({ tda: { deleg: del('tda2') }, tda2: { roles: ['modeler'] } });
    expect(deny(apprUndo(ctxOf(noRole), modelDoc(), t, { rev: 8 }, U('tda2', noRole), ok))).toBe('UNDO_FORBIDDEN');
    const temp = tweak({ tda: { deleg: del('tda2') }, tda2: { pwTemp: true } });
    expect(deny(apprUndo(ctxOf(temp), modelDoc(), t, { rev: 8 }, U('tda2', temp), ok))).toBe('UNDO_FORBIDDEN');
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

  // TP3004-R1-02 — 같은 처리는 처리 id(이력 op_id)로만 묶는다. ‘같은 사람 · 같은 단계 · 바로 앞’ 추정은 따로 끝낸 반려까지 되돌린다.
  // TP3004-R3-01 — 되돌릴 결정은 이력 행 id(doc_history.id)로만 찾는다. (사람 · 단계 · 처리 id) 값으로 찾으면 아직 이력에 없는 새 승인을 기존 승인으로 잘못 본다.
  const P1 = '11111111-1111-4111-8111-111111111111';
  const P2 = '22222222-2222-4222-8222-222222222222';
  /** 이력 행에 id(1부터 — doc_history.id bigserial)를 붙인다 */
  const withIds = <T extends object>(rows: T[]) => rows.map((r, i) => ({ id: i + 1, ...r }));
  it('[BH-approvals-131] apprUndoWithItems — 결정과 같은 처리 id의 항목별 반려 키만(같은 사람 · 같은 단계)', () => {
    const rej = (opId: string | null, items: string[], whoId = 'tda', step = 'da') => ({ act: 'reject_items', whoId, step, opId, items });
    const apr = (opId: string | null) => ({ act: 'approve', whoId: 'tda', step: 'da', opId });
    /** 앞선 이력 뒤에 승인 한 줄을 남기고 그 승인(마지막 행 id)의 함께 반려한 항목 */
    const undoOf = (pre: object[], opId: string | null) => {
      const rows = withIds([...pre, apr(opId)]);
      return apprUndoWithItems(rows, rows.length);
    };
    // 같은 처리 → 그 항목
    expect(undoOf([rej(P1, ['i1', 'i2'])], P1)).toEqual(['i1', 'i2']);
    // 따로 끝낸 반려(처리 id 다름 · 없음) → 없음
    expect(undoOf([rej(P1, ['i1'])], P2)).toEqual([]);
    expect(undoOf([rej(null, ['i1'])], P2)).toEqual([]);
    // 결정에 처리 id가 없으면(반려 표시 없는 승인 · 0025 전 행) 바로 앞 반려가 있어도 없음
    expect(undoOf([rej(null, ['i1'])], null)).toEqual([]);
    // 같은 처리 id라도 다른 사람 · 다른 단계의 행은 넣지 않는다
    expect(undoOf([rej(P1, ['i1'], 'tmulti'), rej(P1, ['i2'], 'tda', 'final')], P1)).toEqual([]);
  });

  it('[BH-approvals-131] 독립 반려 뒤 승인 취소 → 반려 유지, 같은 처리 → 복원(apprUndoWithItems → apprUndo)', () => {
    const doc = dictDoc({ items: [{ key: 'i1', status: 'rejected' }, { key: 'i2', status: 'pending' }] });
    const rej = { act: 'reject_items', whoId: 'tda', step: 'da', opId: P1, items: ['i1'] };
    const indep = withIds([rej, { act: 'approve', whoId: 'tda', step: 'da', opId: P2 }]);
    const r1 = apprUndo(ctx, doc, last({ withItems: apprUndoWithItems(indep, 2) }), { rev: 4 }, U('tda'), ok);
    expect(r1.ok && [r1.effects, 'restoredItems' in r1]).toEqual([['notify'], false]);
    const same = withIds([rej, { act: 'approve', whoId: 'tda', step: 'da', opId: P1 }]);
    const r2 = apprUndo(ctx, doc, last({ withItems: apprUndoWithItems(same, 2) }), { rev: 4 }, U('tda'), ok);
    expect(r2.ok && r2.restoredItems).toEqual(['i1']);
  });

  it('[BH-approvals-131] apprLiveHist — 되돌린 승인과 같은 처리 id의 항목별 반려 행만 뺀다(따로 끝낸 반려는 남는다)', () => {
    const sub = { act: 'submit', whoId: 'tmod', step: 'da', opId: null };
    const same = [
      sub,
      { act: 'reject_items', whoId: 'tda', step: 'da', opId: P1, items: ['i1'] },
      { act: 'approve', whoId: 'tda', step: 'da', opId: P1 },
      { act: 'undo', whoId: 'tda', step: 'da', opId: null, items: ['i1'] },
    ];
    expect(apprLiveHist(same)).toEqual([sub]);
    // 바로 앞 · 같은 사람 · 같은 단계라도 처리 id가 다르거나 없으면 남는다(undo 행에 items가 있어도)
    const indep = [sub, { ...same[1]!, opId: P2 }, same[2]!, same[3]!];
    expect(apprLiveHist(indep)).toEqual([sub, indep[1]]);
    const legacy = [sub, { ...same[1]!, opId: null }, { ...same[2]!, opId: null }, same[3]!];
    expect(apprLiveHist(legacy)).toEqual([sub, legacy[1]]);
  });

  const sub = { act: 'submit', whoId: 'tmod', step: 'da', opId: null };
  const rej = (opId: string | null, items: string[], step = 'da') => ({ act: 'reject_items', whoId: 'tmulti', step, opId, items });
  const apr = (opId: string | null, step = 'da') => ({ act: 'approve', whoId: 'tmulti', step, opId });
  const und = (items: string[] = [], step = 'da') => ({ act: 'undo', whoId: 'tmulti', step, opId: null, items });

  // TP3004-R2-01 — 한 처리 id는 결정(승인 · 반려) 하나에만 묶인다. 이미 결정 행이 쓴 처리 id로 들어온 두 번째 결정은 처리 id 없음으로 본다
  // (서버는 409 CONFLICT_STATE · detail.reason OP_ID_USED — DB 0026 doc_history_op_uq). 복원 대상 = 그 결정보다 앞서 같은 처리에서 반려 표시한 항목만.
  describe('처리 id 한 번(TP3004-R2-01)', () => {
    it('[BH-approvals-131] 같은 처리 id로 반려 표시 → 승인 → (실행 취소) → 다시 반려 표시 → 승인: 두 번째 승인은 처리 id 없음 — 첫 처리 항목은 복원 대상이 아니다', () => {
      // 첫 처리(i1)를 되돌린 뒤 i1을 따로 다시 반려(처리 id 없음)하고, 같은 처리 id로 i2를 반려 표시 + 승인
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), und(['i1']), rej(null, ['i1']), rej(P1, ['i2']), apr(P1)]);
      expect(apprUndoWithItems(rows, 7)).toEqual([]);
      // 첫 결정 행은 그대로 자기 처리의 항목만
      expect(apprUndoWithItems(rows, 3)).toEqual(['i1']);
      // 다른 사람 · 다른 결정(반려)이 먼저 쓴 처리 id여도 이미 쓴 것 — 그 뒤 결정은 처리 id 없음
      const other = withIds([{ ...apr(P1), whoId: 'tda' }, rej(P1, ['i2']), apr(P1)]);
      expect(apprUndoWithItems(other, 3)).toEqual([]);
      const rejected = withIds([{ act: 'reject', whoId: 'tmulti', step: 'da', opId: P1 }, rej(P1, ['i2']), apr(P1)]);
      expect(apprUndoWithItems(rejected, 3)).toEqual([]);
    });

    it('[BH-approvals-131] 결정 뒤에 같은 처리 id로 남은 반려 표시는 그 결정에 묶이지 않는다', () => {
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), rej(P1, ['i2'])]);
      expect(apprUndoWithItems(rows, 3)).toEqual(['i1']);
    });

    it('[BH-approvals-131] 두 처리(처리 id 다름) → 두 번째 실행 취소는 두 번째 처리의 항목만 되돌리고 첫 처리 항목(지금 반려)은 그대로', () => {
      // i1 반려 표시 + 승인(P1) → 실행 취소(i1 복원) → i1을 따로 다시 반려 → i2 반려 표시 + 승인(P2)
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), und(['i1']), rej(null, ['i1']), rej(P2, ['i2']), apr(P2)]);
      const doc = dictDoc({ items: [{ key: 'i1', status: 'rejected' }, { key: 'i2', status: 'rejected' }, { key: 'i3', status: 'pending' }] });
      const withItems = apprUndoWithItems(rows, 7);
      expect(withItems).toEqual(['i2']);
      const r = apprUndo(ctx, doc, last({ whoId: 'tmulti', withItems }), { rev: 4 }, U('tmulti'), ok);
      expect(r.ok && [r.restoredItems, r.hist.items]).toEqual([['i2'], ['i2']]);
    });

    it('[BH-approvals-131] 처리 id를 다시 쓴 승인을 되돌려도 첫 처리 항목은 복원하지 않는다(apprUndo — 지금 반려인 i1 유지)', () => {
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), und(['i1']), rej(null, ['i1']), rej(P1, ['i2']), apr(P1)]);
      const doc = dictDoc({ items: [{ key: 'i1', status: 'rejected' }, { key: 'i2', status: 'rejected' }] });
      const r = apprUndo(ctx, doc, last({ withItems: apprUndoWithItems(rows, 7) }), { rev: 4 }, U('tda'), ok);
      expect(r.ok && [r.effects, 'restoredItems' in r]).toEqual([['notify'], false]);
    });

    it('[BH-approvals-131] apprLiveHist — 처리 id를 다시 쓴 승인을 되돌리면 그 승인만 빠진다(같은 처리 id의 반려 표시 · 첫 처리 행은 그대로 판정)', () => {
      const rows = [sub, rej(P1, ['i1']), apr(P1), und(['i1']), rej(P1, ['i2']), apr(P1), und()];
      // 첫 실행 취소 → 첫 승인 + i1 반려 표시가 빠지고, 두 번째 실행 취소 → 두 번째 승인만 빠진다(i2 반려는 복원되지 않았으니 남는다)
      expect(apprLiveHist(rows)).toEqual([sub, rows[4]]);
    });
  });

  // TP3004-R3-01 — 결정은 이력 행 id로만 찾는다. 이력에 없는 id · 결정 행이 아닌 id · 두 번 이상 나오는 id → 없음.
  describe('결정은 이력 행 id로 찾는다(TP3004-R3-01)', () => {
    it('[BH-approvals-131] 같은 사람 · 단계 · 처리 id의 새 승인(아직 이력에 없음) → 없음 — 기존 승인에 묶인 반려 항목을 돌려주지 않는다', () => {
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1)]);
      // 새 승인 행이 들어갈 id(4) · 아무 행도 아닌 id
      expect(apprUndoWithItems(rows, 4)).toEqual([]);
      expect(apprUndoWithItems(rows, 999)).toEqual([]);
      // 기존 승인은 자기 처리의 항목
      expect(apprUndoWithItems(rows, 3)).toEqual(['i1']);
    });

    it('[BH-approvals-131] 같은 처리 id의 두 번째 승인이 이력에 있음 → 없음(첫 승인은 자기 처리 항목만)', () => {
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), rej(P1, ['i2']), apr(P1)]);
      expect(apprUndoWithItems(rows, 5)).toEqual([]);
      expect(apprUndoWithItems(rows, 3)).toEqual(['i1']);
    });

    it('[BH-approvals-131] 정상 처리 → 그 처리의 반려 항목만(다른 처리 · 따로 끝낸 반려 · 다른 사람 반려 제외)', () => {
      const rows = withIds([
        sub, rej(P1, ['i1']), apr(P1), und(['i1']), rej(null, ['i3']), { ...rej(P2, ['i5']), whoId: 'tda' }, rej(P2, ['i2', 'i4']), rej(P2, ['i2']), apr(P2),
      ]);
      expect(apprUndoWithItems(rows, 9)).toEqual(['i2', 'i4']);
    });

    it('[BH-approvals-131] id가 결정 행이 아니거나(반려 표시 · 제출 · 실행 취소) 반려 결정이면 없음 · 같은 id가 둘 이상이면 없음', () => {
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), und(['i1'])]);
      expect([1, 2, 4].map((id) => apprUndoWithItems(rows, id))).toEqual([[], [], []]);
      const rejected = withIds([sub, rej(P1, ['i1']), { act: 'reject', whoId: 'tmulti', step: 'da', opId: P1 }]);
      expect(apprUndoWithItems(rejected, 3)).toEqual([]);
      const dup = [...rows.slice(0, 3), { ...apr(P1), id: 3 }];
      expect(apprUndoWithItems(dup, 3)).toEqual([]);
    });

    it('[BH-approvals-132] apprLiveHist — 같은 규칙: 되돌린 승인은 그 행 자체(위치)로 보고, 처리 id를 앞선 결정이 썼으면 묶인 반려 행이 없다', () => {
      // 같은 처리 id의 두 번째 승인을 되돌림 → 그 승인만 빠지고 i2 반려 표시 · 첫 처리는 남는다
      const rows = withIds([sub, rej(P1, ['i1']), apr(P1), rej(P1, ['i2']), apr(P1), und()]);
      expect(apprLiveHist(rows).map((r) => r.id)).toEqual([1, 2, 3, 4]);
      // 정상 처리를 되돌림 → 그 승인과 같은 처리 반려 표시만 빠진다(따로 끝낸 반려 i3는 남는다)
      const norm = withIds([sub, rej(null, ['i3']), rej(P2, ['i2']), apr(P2), und(['i2'])]);
      expect(apprLiveHist(norm).map((r) => r.id)).toEqual([1, 2]);
    });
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
