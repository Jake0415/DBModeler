import { describe, expect, it } from 'vitest';
import { APPR_UNDO_MSG } from '@neodb/domain';
import { canUserSeeDoc } from '@neodb/rules';
import { undoError, undoRevOf, undoTargetOf } from '../../src/approvals/undo.js';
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
  it('[TP3004-02][BH-approvals-132] 반려 표시와 함께 한 승인 — 바로 앞(의견 제외) 같은 사람 · 같은 단계 reject_items의 항목 = withItems · 대리면 forId', () => {
    const ri = { ...h('reject_items', 'a', 'da'), items: ['k1', 'k2'] };
    const ap = { ...h('approve', 'a', 'da'), forId: 'boss' };
    expect(undoTargetOf([h('submit', 'r'), ri, h('comment', 'a'), ap])).toMatchObject({ code: 'approve', rev: 3, withItems: ['k1', 'k2'], forId: 'boss' });
    // 다른 사람 · 다른 단계의 항목 반려, 반려가 아닌 결정은 withItems 없음
    expect(undoTargetOf([h('submit', 'r'), { ...h('reject_items', 'b', 'da'), items: ['k1'] }, h('approve', 'a', 'da')])!.withItems).toBeUndefined();
    expect(undoTargetOf([h('submit', 'r'), { ...ri }, h('reject', 'a', 'da')])!.withItems).toBeUndefined();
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
  it('[TP3004-02] 항목을 함께 되돌린 undo는 그 승인 앞 reject_items도 판정 이력에서 뺀다', () => {
    const doc = toApprovalDoc(done, [h('submit', 'r'), { ...h('reject_items', 'a'), items: ['k1'] }, h('approve', 'a'), { ...h('undo', 'a'), items: ['k1'] }, h('reject', 'b')]);
    expect(doc.hist.map((x) => x.whoId)).toEqual(['b']);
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
});
