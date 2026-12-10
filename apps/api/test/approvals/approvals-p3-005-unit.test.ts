import { describe, expect, it } from 'vitest';
import { APPR_OP_ID_USED_MSG, APPR_UNDO_MSG } from '@neodb/domain';
import { canUserSeeDoc } from '@neodb/rules';
import { isDeadlock, isOpIdUsedConflict, opIdUsedError, undoError, undoRevOf, undoTargetOf } from '../../src/approvals/undo.js';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import { parseRecheckBody } from '../../src/approvals/approvals-input.js';
import { toApprovalDoc, type DocRow, type HistRow } from '../../src/approvals/approvals.sql.js';
import { CLIENT_AUDIT_MSG, parseClientAuditEvent } from '../../src/audit/client-audit.service.js';

/* T-P3-005 순수 함수 — 실행 취소 판정 입력 · 반려 표시 재검사 본문 · 클라이언트 사건 본문 · 판정 이력(apprLiveHist). API 동작은 통합 시험 approvals-p3-005.test.ts */

let seq = 0;
const h = (act: HistRow['act'], who: string, step: HistRow['step'] = 'da', at = new Date('2026-12-11T00:00:00Z')): HistRow =>
  ({ id: ++seq, docId: 'REQ-2026-0001', at, step, act, who, forId: null, self: false, why: '', items: [] });
const code = (e: unknown) => (e as { getResponse(): { code: string; field?: string; detail?: unknown; message: string } }).getResponse();
const thrown = (f: () => unknown) => { try { f(); } catch (e) { return code(e); } throw new Error('던지지 않음'); };

describe('[F-690] 실행 취소 판정 입력(undoTargetOf)', () => {
  it('[BH-approvals-132] 마지막 rev 이력 행 = 되돌릴 결정 · 결정 뒤 rev = 1 + rev 행 수 · 의견 · 서버 이력은 세지 않는다', () => {
    const t = undoTargetOf([h('submit', 'r'), h('approve', 'a', 'da'), h('comment', 'c'), h('reject', 'b', 'biz'), h('comment', 'x')]);
    expect(t).toMatchObject({ code: 'reject', step: 'biz', whoId: 'b', rev: 3, attachedFinal: false });
  });
  it('[BH-approvals-132] 자기 승인으로 최종 단계를 붙였으면 attachedFinal', () => {
    expect(undoTargetOf([h('submit', 'r'), h('approve', 'r'), h('attach_final', 'r')])).toMatchObject({ code: 'approve', rev: 2, attachedFinal: true });
  });
  it('[F-690] 결정이 없으면 null · 마지막이 undo · 회수면 그 act(apprUndo가 UNDO_NONE)', () => {
    expect(undoTargetOf([h('submit', 'r'), h('comment', 'c')])).toBeNull();
    expect(undoTargetOf([h('submit', 'r'), h('approve', 'a'), h('undo', 'a')])).toMatchObject({ code: 'undo', rev: 3 });
    expect(undoTargetOf([h('submit', 'r'), h('withdraw', 'r')])).toMatchObject({ code: 'withdraw' });
  });
  it('[TP3004-R1-02][BH-approvals-132] 반려 표시와 함께 한 승인 — 같은 처리 id(op_id) · 같은 사람 · 같은 단계 reject_items의 항목 = withItems · 대리면 forId', () => {
    const op = '0b0c0d0e-0000-4000-8000-000000000001';
    const ri = { ...h('reject_items', 'a', 'da'), items: ['k1', 'k2'], opId: op };
    const ap = { ...h('approve', 'a', 'da'), forId: 'boss', opId: op };
    expect(undoTargetOf([h('submit', 'r'), ri, h('comment', 'a'), ap])).toMatchObject({ code: 'approve', rev: 3, withItems: ['k1', 'k2'], forId: 'boss' });
    // 따로 끝낸 반려(처리 id 없음 · 다름)는 바로 앞 · 같은 사람이어도 되돌리지 않는다
    expect(undoTargetOf([h('submit', 'r'), { ...ri, opId: null }, { ...ap, opId: null }])!.withItems).toBeUndefined();
    expect(undoTargetOf([h('submit', 'r'), ri, { ...ap, opId: '0b0c0d0e-0000-4000-8000-000000000002' }])!.withItems).toBeUndefined();
    // 다른 사람의 항목 반려, 반려가 아닌 결정은 withItems 없음
    expect(undoTargetOf([h('submit', 'r'), { ...ri, who: 'b' }, ap])!.withItems).toBeUndefined();
    expect(undoTargetOf([h('submit', 'r'), ri, { ...h('reject', 'a', 'da'), opId: op }])!.withItems).toBeUndefined();
  });
  it('[TP3004-R3-01] 결정은 이력 행 id(doc_history.id)로 찾는다 — 띄엄띄엄한 id(다른 문서 이력이 사이에)여도 그 승인의 반려 표시 항목', () => {
    const op = '0b0c0d0e-0000-4000-8000-00000000000a';
    const hist: HistRow[] = [
      { ...h('submit', 'r'), id: 101 },
      { ...h('reject_items', 'a', 'da'), id: 340, items: ['k3'], opId: op },
      { ...h('comment', 'a'), id: 341 },
      { ...h('approve', 'a', 'da'), id: 977, opId: op },
    ];
    expect(undoTargetOf(hist)).toMatchObject({ code: 'approve', rev: 3, withItems: ['k3'], id: 977 });
  });
  it('[TP3004-R2-01] 앞선 결정이 이미 쓴 처리 id의 승인은 처리 id 없음 — 그 처리의 반려 표시를 함께 되돌리지 않는다(결정 행 객체 그대로 판정)', () => {
    const op = '0b0c0d0e-0000-4000-8000-000000000009';
    const hist = [h('submit', 'r'), { ...h('reject_items', 'a', 'da'), items: ['k1'], opId: op }, { ...h('approve', 'a', 'da'), opId: op }, h('undo', 'a', 'da'), { ...h('approve', 'a', 'da'), opId: op }];
    expect(undoTargetOf(hist)).toMatchObject({ code: 'approve', rev: 5 });
    expect(undoTargetOf(hist)!.withItems).toBeUndefined();
  });
  it('[TP3004-R2-01] 처리 id 재사용 — 23505 doc_history_op_uq(감싼 cause 포함)만 409 CONFLICT_STATE · detail.reason OP_ID_USED · 문구 APPR_OP_ID_USED_MSG', () => {
    expect(isOpIdUsedConflict({ code: '23505', constraint: 'doc_history_op_uq' })).toBe(true);
    expect(isOpIdUsedConflict({ message: 'x', cause: { code: '23505', constraint: 'doc_history_op_uq' } })).toBe(true);
    expect(isOpIdUsedConflict({ code: '23505', constraint: 'documents_key_open_uq' })).toBe(false);
    expect(isOpIdUsedConflict(new Error('x'))).toBe(false);
    const e = opIdUsedError();
    expect(e.getStatus()).toBe(409);
    expect(code(e)).toMatchObject({ code: 'CONFLICT_STATE', message: APPR_OP_ID_USED_MSG, detail: { reason: 'OP_ID_USED' } });
  });
  it('[TP3005-03] 마지막 사용자 결정이 재검사 실패면 그 act(UNDO_NONE) — rev는 rev 행만 센다', () => {
    // DA 승인 → 최종 승인 재검사 실패: 앞 단계 승인을 되돌리지 않는다
    const t = undoTargetOf([h('submit', 'r'), h('approve', 'a', 'da'), h('recheck_fail', 'f', 'final')]);
    expect(t).toMatchObject({ code: 'recheck_fail', whoId: 'f', rev: 2 });
    // 재검사 실패 뒤 다른 결정이 있으면 그 결정
    expect(undoTargetOf([h('submit', 'r'), h('recheck_fail', 'a', 'da'), h('approve', 'a', 'da')])).toMatchObject({ code: 'approve', rev: 2 });
  });
  it('[F-690] If-Match — 숫자 · 따옴표 · W/ 그대로, 숫자가 아니면 -1(UNDO_CHANGED로 판정)', () => {
    expect(undoRevOf('3')).toBe(3);
    expect(undoRevOf('W/"7"')).toBe(7);
    expect(undoRevOf('abc')).toBe(-1);
  });
  it('[F-690][D-097] 거부 이유 → 오류 코드 · 목업 문구 · detail.undo', () => {
    expect(undoError('UNDO_NOT_DECIDER').getStatus()).toBe(403);
    expect(code(undoError('UNDO_NOT_DECIDER'))).toMatchObject({ code: 'FORBIDDEN', message: APPR_UNDO_MSG.UNDO_NOT_DECIDER, detail: { undo: 'UNDO_NOT_DECIDER' } });
    expect(code(undoError('UNDO_CHANGED'))).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { undo: 'UNDO_CHANGED' } });
    expect(code(undoError('UNDO_EXPIRED'))).toMatchObject({ code: 'CONFLICT_STATE', message: APPR_UNDO_MSG.UNDO_EXPIRED });
    expect(code(undoError('UNDO_APPLIED'))).toMatchObject({ code: 'CONFLICT_STATE', detail: { undo: 'UNDO_APPLIED' } });
  });
});

describe('[F-690] 판정 이력에서 실행 취소한 결정을 뺀다(toApprovalDoc · apprLiveHist)', () => {
  const done = { id: 'REQ-2026-0001', type: 'dict', step: 'rejected', req: 'r', cc: [], line: ['da', 'final'], area: null, systemCode: null } as unknown as DocRow;
  it('[BH-approvals-132] 되돌린 승인 · undo 행은 판정 이력에 없다 — 남은 결정만', () => {
    const doc = toApprovalDoc(done, [h('submit', 'r'), h('approve', 'a'), h('undo', 'a'), h('reject', 'b')]);
    expect(doc.hist.map((x) => x.whoId)).toEqual(['b']);
  });
  it('[TP3004-R1-02] 승인을 되돌리면 같은 처리 id의 reject_items도 판정 이력에서 빠지고 · 따로 끝낸 반려는 남는다', () => {
    const op = '0b0c0d0e-0000-4000-8000-000000000003';
    const doc = toApprovalDoc(done, [h('submit', 'r'), { ...h('reject_items', 'a'), items: ['k1'], opId: op }, { ...h('approve', 'a'), opId: op }, { ...h('undo', 'a'), items: ['k1'] }, h('reject', 'b')]);
    expect(doc.hist.map((x) => x.whoId)).toEqual(['b']);
    const apart = toApprovalDoc(done, [h('submit', 'r'), { ...h('reject_items', 'a'), items: ['k1'] }, h('approve', 'a'), h('undo', 'a'), h('reject', 'b')]);
    expect(apart.hist.map((x) => x.whoId)).toEqual(['a', 'b']);
  });
  it('[BH-approvals-132] 되돌리기만 한 참여자는 끝난 문서의 참여자로 보지 않는다(열람 판정)', () => {
    const ctx = { org: { finalDict: true, selfAppr: true }, users: [], systems: [], areas: [] } as never;
    const user = (id: string) => ({ id, name: id, roles: ['tmod'], status: 'active' }) as never;
    const hist = [h('submit', 'r'), h('approve', 'a'), h('undo', 'a'), h('reject', 'b')];
    expect(canUserSeeDoc(ctx, user('a'), toApprovalDoc(done, hist))).toBe(false);
  });
});

describe('[F-828] 반려 표시 재검사 본문(parseRecheckBody)', () => {
  it('[F-828] exclude 배열 그대로(빈 배열 허용)', () => {
    expect(parseRecheckBody({ exclude: [] })).toEqual([]);
    expect(parseRecheckBody({ exclude: ['i1', 'i2'] })).toEqual(['i1', 'i2']);
  });
  it('[F-828] 형식 오류 = 400 VALIDATION_FORMAT(field exclude) · 모르는 칸 = VALIDATION_MALFORMED', () => {
    expect(thrown(() => parseRecheckBody({}))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'exclude' });
    expect(thrown(() => parseRecheckBody({ exclude: 'i1' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'exclude' });
    expect(thrown(() => parseRecheckBody({ exclude: ['a', 'a'] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'exclude' });
    expect(thrown(() => parseRecheckBody({ exclude: [''] }))).toMatchObject({ code: 'VALIDATION_FORMAT' });
    expect(thrown(() => parseRecheckBody({ exclude: ['x'.repeat(65)] }))).toMatchObject({ code: 'VALIDATION_FORMAT' });
    expect(thrown(() => parseRecheckBody({ exclude: [], x: 1 }))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(thrown(() => parseRecheckBody([]))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });
});

describe('[F-642] 클라이언트 사건 본문(parseClientAuditEvent)', () => {
  const ok = { event: 'model.discard_leave', areaId: '0E9B3C1A-1111-4222-8333-444455556666', ver: 2, unsaved: 3 };
  it('[F-642][BH-model-504] 허용 사건 · 영역 소문자 · keepWhy 없음 = 빈 값', () => {
    expect(parseClientAuditEvent(ok)).toEqual({ event: 'model.discard_leave', areaId: '0e9b3c1a-1111-4222-8333-444455556666', ver: 2, unsaved: 3, keepWhy: '' });
    expect(parseClientAuditEvent({ ...ok, keepWhy: '브라우저 저장소 가득' }).keepWhy).toBe('브라우저 저장소 가득');
  });
  it('[F-642] 모르는 사건 400 VALIDATION_FORMAT(field event) · 영역 없음 400 VALIDATION_REQUIRED_INPUT · 입력 이름 칸은 받지 않는다(MALFORMED)', () => {
    expect(thrown(() => parseClientAuditEvent({ ...ok, event: 'x.y' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'event', message: CLIENT_AUDIT_MSG.event });
    expect(thrown(() => parseClientAuditEvent({ ...ok, areaId: undefined }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'areaId', message: CLIENT_AUDIT_MSG.areaRequired });
    expect(thrown(() => parseClientAuditEvent({ ...ok, areaId: 'nope' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areaId' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, ver: 0 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, ver: undefined }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'ver' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, unsaved: -1 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'unsaved' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, unsaved: undefined }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'unsaved' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, keepWhy: 'x'.repeat(201) }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'keepWhy' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, sys: '가짜 시스템' }))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(thrown(() => parseClientAuditEvent('x'))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });
  it('[R-14] model.erd_export(T-P3-033) — 닫힌 본문 { areaId, ver, scope, format, mode } · 값 밖 400 · 다른 사건의 칸은 MALFORMED', () => {
    const erd = { event: 'model.erd_export', areaId: ok.areaId, ver: 2, scope: 'view', format: 'png', mode: 'logical' };
    expect(parseClientAuditEvent(erd)).toEqual({ ...erd, areaId: ok.areaId.toLowerCase() });
    for (const field of ['scope', 'format', 'mode']) {
      expect(thrown(() => parseClientAuditEvent({ ...erd, [field]: undefined }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field });
      expect(thrown(() => parseClientAuditEvent({ ...erd, [field]: 'x' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field });
      expect(thrown(() => parseClientAuditEvent({ ...erd, [field]: ['view'] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field });
    }
    expect(thrown(() => parseClientAuditEvent({ ...erd, ver: 0 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'ver' });
    expect(thrown(() => parseClientAuditEvent({ ...erd, unsaved: 1 }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'unsaved' });
    expect(thrown(() => parseClientAuditEvent({ ...erd, fileName: '가짜.png' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'fileName' });
    expect(thrown(() => parseClientAuditEvent({ ...ok, scope: 'view' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'scope' });
  });
});

describe('[TP3005-R1-01] 교착(40P01) 안전망 — 500이 아니라 계약의 409', () => {
  const deadlock = () => Object.assign(new Error('deadlock detected'), { code: '40P01' });
  const svcWith = (err: unknown) => new ApprovalsService({ transaction: () => Promise.reject(err) } as never, null as never, null as never, null as never);
  const actor = { id: 'tda' } as never;
  const origin = { ip: null, rev: null };
  const caught = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e; } throw new Error('던지지 않음'); };
  it('[TP3005-R1-01] 실행 취소 — 교착(감싼 cause 포함)이면 409 CONFLICT_STALE_REVISION · detail.undo UNDO_CHANGED', async () => {
    for (const err of [deadlock(), { message: 'x', cause: deadlock() }]) {
      const e = await caught(svcWith(err).undo(actor, 'REQ-2026-0001', '3', origin));
      expect(code(e)).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { undo: 'UNDO_CHANGED' } });
    }
  });
  it('[TP3005-R1-01] 전이(반려) — 교착이면 409 CONFLICT_STALE_REVISION, 교착이 아닌 DB 오류는 그대로 던진다', async () => {
    const e = await caught(svcWith(deadlock()).act(actor, 'REQ-2026-0001', 'reject', '3', { why: '보완' }, origin));
    expect(code(e)).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
    const other = Object.assign(new Error('boom'), { code: '57014' });
    expect(await caught(svcWith(other).act(actor, 'REQ-2026-0001', 'reject', '3', { why: '보완' }, origin))).toBe(other);
    expect(isDeadlock({ code: '40001' })).toBe(false);
  });
});
