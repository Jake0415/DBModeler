// T-P2-406kc 묶음 프로토콜 — 종류 checkpoint_restore(payload 검사 · 요청 키 접두사 · 가져오기 묶음 칸 null) · 응답 applied · batch 알림 mode.
import { describe, expect, it } from 'vitest';
import {
  BATCH_KINDS, CHECKPOINT_LISTED_KINDS, CHECKPOINT_RESTORE_KEYS_MAX, batchRequestKey, parseBatchFailure, parseBatchReply, parseBatchRequest, parseNotice,
  type ServerNotice,
} from '../src/index.js';

const AREA = '11111111-1111-4111-8111-111111111111';
const SNAP = '22222222-2222-4222-8222-222222222222';
const IMP = '33333333-3333-4333-8333-333333333333';

const req = (over: Record<string, unknown> = {}, payload: Record<string, unknown> = {}): Record<string, unknown> => ({
  kind: 'checkpoint_restore',
  requestKey: `checkpoint_restore:${AREA}:1:0123456789abcdef0123456789abcdef`,
  baseSeq: 7,
  expect: { importBatchId: null, importBatchRev: null },
  actor: { id: 'u1', name: '김모델', sessRev: 1 },
  origin: { ip: null, ua: null, requestId: null },
  audit: { act: '작업본 되돌리기', kind: 'work', target: `${AREA}:1`, why: '', sysCode: 'ERP' },
  payload: { source: { kind: 'checkpoint', seq: 5, cpKind: 'before_import' }, mode: 'pick', keys: ['E:e1'], label: '작업본 되돌리기 전', ...payload },
  ...over,
});

describe('[ARCH-13.1][W-5] 묶음 종류 checkpoint_restore', () => {
  it('[ARCH-13.1] 종류 목록에 checkpoint_restore가 있고 기존 세 종류는 그대로다', () => {
    // T-P5-103(D-161): import_ddl · move(포트 요청) · move_out · move_in · move_revert · move_follow(단계 묶음)을 더함 — 기존 네 종류는 그대로 · T-P5-214: import_dbcat
    expect(BATCH_KINDS).toEqual(['import_excel', 'import_ddl', 'import_dbcat', 'restore', 'bulk', 'checkpoint_restore', 'move', 'move_out', 'move_in', 'move_revert', 'move_follow', 'lib_flag', 'area_retype', 'area_clone', 'area_revert']); // lib_flag = T-P5-403(D-169 §7) · area_* = T-P6-303(D-185)
    expect(CHECKPOINT_LISTED_KINDS).toEqual(['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual']);
    expect(CHECKPOINT_RESTORE_KEYS_MAX).toBe(20000);
  });

  it('[W-5] 시점 · 확정본 source · pick · all 요청을 받는다(가져오기 묶음 칸은 null)', () => {
    const a = parseBatchRequest(req());
    expect(a?.kind).toBe('checkpoint_restore');
    expect(a?.expect).toEqual({ importBatchId: null, importBatchRev: null });
    expect(a?.payload).toEqual({ source: { kind: 'checkpoint', seq: 5, cpKind: 'before_import' }, mode: 'pick', keys: ['E:e1'], label: '작업본 되돌리기 전' });
    expect(parseBatchRequest(req({}, { source: { kind: 'confirmed', baseVer: 2, snapshotId: SNAP }, mode: 'all', keys: [] }))?.kind).toBe('checkpoint_restore');
  });

  it.each([
    ['요청 키 접두사가 다름', req({ requestKey: `restore:${IMP}:undo:1` })],
    ['가져오기 묶음 id가 있음', req({ expect: { importBatchId: IMP, importBatchRev: 1 } })],
    ['periodic 시점', req({}, { source: { kind: 'checkpoint', seq: 5, cpKind: 'periodic' } })],
    ['submit 시점', req({}, { source: { kind: 'checkpoint', seq: 5, cpKind: 'submit' } })],
    ['음수 순번', req({}, { source: { kind: 'checkpoint', seq: -1, cpKind: 'manual' } })],
    ['확정본 snapshotId 형식', req({}, { source: { kind: 'confirmed', baseVer: 2, snapshotId: 'x' } })],
    ['확정본 baseVer 0', req({}, { source: { kind: 'confirmed', baseVer: 0, snapshotId: SNAP } })],
    ['모르는 source', req({}, { source: { kind: 'other' } })],
    ['mode 틀림', req({}, { mode: 'some' })],
    ['keys 문자열 아님', req({}, { keys: [1] })],
    ['keys 빈 문자열', req({}, { keys: [''] })],
    ['keys 너무 긺', req({}, { keys: ['x'.repeat(201)] })],
    ['keys 상한 넘음', req({}, { keys: Array.from({ length: 20001 }, (_, i) => `E:${i}`) })],
    ['label 없음', req({}, { label: '' })],
  ])('[ARCH-13.1] 형식이 틀리면 null — %s', (_n, body) => {
    expect(parseBatchRequest(body)).toBeNull();
  });

  it('[ARCH-13.1] 기존 restore · import_excel 검사는 그대로(키 형식 · 묶음 id 필수)', () => {
    const r = { ...req({ kind: 'restore', requestKey: batchRequestKey('restore', IMP, 2), expect: { importBatchId: IMP, importBatchRev: 2 } }), payload: { changeBatchId: SNAP, alsoRemove: [], removeIds: ['e1'] } };
    expect(parseBatchRequest(r)?.kind).toBe('restore');
    expect(parseBatchRequest({ ...r, expect: { importBatchId: null, importBatchRev: null } })).toBeNull();
    expect(parseBatchRequest({ ...r, requestKey: `checkpoint_restore:${AREA}:1:x` })).toBeNull();
  });

  it('[W-5] 응답 applied(선택) · 재검토 항목 종류 memo · view', () => {
    const base = { seqFrom: 3, seqTo: 3, changeBatchId: SNAP, createdIds: [], linkedRelIds: [], replayed: false };
    expect(parseBatchReply({ ...base, applied: 4 })).toEqual({ ...base, applied: 4 });
    expect(parseBatchReply(base)).toEqual(base);
    expect(parseBatchReply({ ...base, applied: -1 })).toBeNull();
    expect(parseBatchFailure({ code: 'plan_changed', review: [{ id: 'm1', kind: 'memo', why: 'changed' }, { id: 'v1', kind: 'view', why: 'gone' }] })?.review).toHaveLength(2);
  });

  it('[W-5] batch 알림 — kind checkpoint_restore · mode', () => {
    const n: ServerNotice = { t: 'batch', kind: 'checkpoint_restore', mode: 'all', changeBatchId: SNAP, seqTo: 9 };
    expect(parseNotice(JSON.stringify(n))).toEqual(n);
  });
});
