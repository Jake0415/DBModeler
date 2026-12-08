import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CHECKPOINT_RESTORE_MAX_KEYS, type CheckpointRestoreBody } from '@neodb/domain';
import { addEntity, addRelation, createDoc, deleteEntity, toSnapshot, type BatchFailure } from '@neodb/model-doc';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import { AppError } from '../../src/common/errors.js';
import {
  CHECKPOINT_RESTORE_BATCH_KIND, buildRestoreRequest, itemOf, kstMinute, parseCpId, parseListQuery, parseRestoreBody, restoreFailureError, restoreFingerprint, restoreResultOf, restoreWhy,
  snapshotOfState, statsOfBody, statsOfSnapshot, statsOfState, storedStats,
} from '../../src/model-checkpoints/checkpoints-core.js';

// T-P2-406kb 단위 — 시점 id · cursor 해석 · 본문 검사 표 · 묶음 요청 만들기(키 · 감사 문구 · label) · collab 실패 대응 표 · 요약 수
const AREA = '0b8c1f9e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';
type Body = { code: string; message: string; field?: string; detail?: unknown };
const bodyOf = (e: AppError) => e.getResponse() as Body;
const err = (fn: () => unknown): { status: number; code: string; field?: string; detail?: unknown } => {
  try { fn(); } catch (e) { if (e instanceof AppError) { const b = bodyOf(e); return { status: e.getStatus(), code: b.code, field: b.field, detail: b.detail }; } throw e; }
  throw new Error('오류가 나지 않았습니다');
};
const errOf = (e: AppError) => ({ status: e.getStatus(), code: bodyOf(e).code, detail: bodyOf(e).detail });

describe('[ARCH-13.1] 목록 쿼리 · 시점 id', () => {
  it('[ARCH-13.1] cursor = `<seq>-<kind>`(목록 종류만), limit 기본 50 · 1 ~ 100', () => {
    expect(parseListQuery({})).toEqual({ cursor: null, limit: 50 });
    expect(parseListQuery(undefined)).toEqual({ cursor: null, limit: 50 });
    expect(parseListQuery({ cursor: '412-before_import', limit: '100' })).toEqual({ cursor: { seq: 412, kind: 'before_import' }, limit: 100 });
    expect(parseListQuery({ cursor: '', limit: '' })).toEqual({ cursor: null, limit: 50 });
    for (const c of ['confirmed', '12-periodic', '12-submit', 'x', '-1-manual', '01-manual']) expect(err(() => parseListQuery({ cursor: c })), c).toMatchObject({ status: 400, code: 'VALIDATION_MALFORMED', field: 'cursor' });
    for (const l of ['0', '101', 'a', '1.5', '-1']) expect(err(() => parseListQuery({ limit: l })), l).toMatchObject({ status: 400, code: 'VALIDATION_FORMAT', field: 'limit' });
  });

  it('[ARCH-13.1] 경로 cpId — 목록 종류 · confirmed만, periodic · submit · 틀린 꼴은 404', () => {
    expect(parseCpId('0-before_import')).toEqual({ kind: 'checkpoint', seq: 0, cpKind: 'before_import' });
    expect(parseCpId('confirmed')).toEqual({ kind: 'confirmed' });
    for (const s of ['3-periodic', '3-submit', '3-BEFORE_IMPORT', 'abc', '3-', '']) expect(err(() => parseCpId(s)), s).toMatchObject({ status: 404, code: 'NOT_FOUND' });
  });

  it('[ARCH-13.1] 목록 행 — id = `<seq>-<kind>` · at ISO', () => {
    const at = new Date('2026-12-08T01:02:03Z');
    expect(itemOf({ seq: 5, kind: 'manual', label: null, by: null, byName: null, at, stats: null })).toEqual({ id: '5-manual', seq: 5, kind: 'manual', label: null, by: null, byName: null, at: at.toISOString(), stats: null });
  });
});

describe('[W-5] 되돌리기 본문 검사 표(domain checkCheckpointRestoreBody 그대로)', () => {
  const ok: Array<[unknown, CheckpointRestoreBody]> = [
    [{ mode: 'pick', keys: ['e1'], baseSeq: 0 }, { mode: 'pick', keys: ['e1'], baseSeq: 0 }],
    [{ mode: 'all', keys: [], baseSeq: 9 }, { mode: 'all', keys: [], baseSeq: 9 }],
    [{ mode: 'all', keys: ['e1', 'e2'], baseSeq: 9 }, { mode: 'all', keys: [], baseSeq: 9 }],
  ];
  it.each(ok)('[W-5] 통과 %j', (raw, want) => expect(parseRestoreBody(raw)).toEqual(want));

  const bad: Array<[unknown, string, string | undefined]> = [
    [{ mode: 'pick', keys: [], baseSeq: 0 }, 'VALIDATION_REQUIRED_SELECT', 'keys'],
    [{ mode: 'undo', keys: ['e1'], baseSeq: 0 }, 'VALIDATION_FORMAT', 'mode'],
    [{ mode: 'pick', keys: 'e1', baseSeq: 0 }, 'VALIDATION_FORMAT', 'keys'],
    [{ mode: 'pick', keys: [''], baseSeq: 0 }, 'VALIDATION_FORMAT', 'keys'],
    [{ mode: 'pick', keys: ['x'.repeat(201)], baseSeq: 0 }, 'VALIDATION_FORMAT', 'keys'],
    [{ mode: 'all', keys: Array.from({ length: CHECKPOINT_RESTORE_MAX_KEYS + 1 }, (_, i) => `k${i}`), baseSeq: 0 }, 'VALIDATION_FORMAT', 'keys'],
    [{ mode: 'pick', keys: ['e1'], baseSeq: -1 }, 'VALIDATION_FORMAT', 'baseSeq'],
    [{ mode: 'pick', keys: ['e1'], baseSeq: 1.5 }, 'VALIDATION_FORMAT', 'baseSeq'],
    [{ mode: 'pick', keys: ['e1'] }, 'VALIDATION_FORMAT', 'baseSeq'],
    [null, 'VALIDATION_MALFORMED', undefined],
    [[1], 'VALIDATION_MALFORMED', undefined],
  ];
  it.each(bad)('[W-5] 거절 %#', (raw, code, field) => {
    const e = err(() => parseRestoreBody(raw));
    expect(e.status).toBe(400);
    expect(e.code).toBe(code);
    expect(e.field).toBe(field);
  });

  it('[W-5] 고른 것 없음 문구 = ‘되돌릴 항목을 고르세요’(BH-model-521)', () => {
    try { parseRestoreBody({ mode: 'pick', keys: [], baseSeq: 0 }); } catch (e) { expect(bodyOf(e as AppError).message).toBe('되돌릴 항목을 고르세요'); return; }
    throw new Error('오류가 나지 않았습니다');
  });
});

describe('[W-5][ARCH-13.1] 묶음 요청 만들기(checkpoint_restore)', () => {
  const base = {
    areaId: AREA, areaName: '인사관리', ver: 2, sysCode: 'ERP', actor: { id: 'tmod', name: '모델러', sessRev: 3 }, origin: { ip: '10.0.0.1', ua: 'ua', requestId: 'rq-1' },
    idempotencyKey: 'k-1', cpId: '412-before_import', at: new Date('2026-12-08T00:30:00Z'), fingerprint: 'f'.repeat(64),
  };
  it('[W-5] pick — 키 · 감사 act · target · why · label · payload source', () => {
    const r = buildRestoreRequest({ ...base, body: { mode: 'pick', keys: ['e1', 'a1'], baseSeq: 430 }, source: { kind: 'checkpoint', seq: 412, cpKind: 'before_import' } });
    expect(r.kind).toBe(CHECKPOINT_RESTORE_BATCH_KIND);
    expect(r.requestKey).toBe(checkpointRestoreRequestKey(AREA, 2, 'tmod', 'k-1'));
    expect(r.baseSeq).toBe(430);
    expect(r.expect).toEqual({ importBatchId: null, importBatchRev: null });
    expect(r.actor).toEqual({ id: 'tmod', name: '모델러', sessRev: 3 });
    expect(r.origin).toEqual({ ip: '10.0.0.1', ua: 'ua', requestId: 'rq-1' });
    expect(r.audit).toMatchObject({ act: '작업본 되돌리기', kind: 'work', target: '인사관리 v2', why: '가져오기 직전 2026-12-08 09:30 시점으로', sysCode: 'ERP' });
    expect(r.audit.after).toEqual({ cpId: '412-before_import', mode: 'pick', keys: 2, baseSeq: 430, fp: 'f'.repeat(64) });
    expect(r.payload).toEqual({ source: { kind: 'checkpoint', seq: 412, cpKind: 'before_import' }, mode: 'pick', keys: ['e1', 'a1'], label: '작업본 되돌리기 전' });
  });
  it('[W-5] all — act ‘작업본 전체 되돌리기’(BH-522) · keys 비움 · confirmed source', () => {
    const r = buildRestoreRequest({ ...base, cpId: 'confirmed', body: { mode: 'all', keys: [], baseSeq: 1 }, source: { kind: 'confirmed', baseVer: 1, snapshotId: AREA } });
    expect(r.audit.act).toBe('작업본 전체 되돌리기');
    expect(r.audit.why).toBe('v1 확정본 2026-12-08 09:30 시점으로');
    expect(r.payload).toEqual({ source: { kind: 'confirmed', baseVer: 1, snapshotId: AREA }, mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' });
  });
  it('[W-5] 다른 사람 · 다른 키 = 다른 요청 키', () => {
    const k = (actorId: string, key: string) => buildRestoreRequest({ ...base, actor: { ...base.actor, id: actorId }, idempotencyKey: key, body: { mode: 'all', keys: [], baseSeq: 0 }, source: { kind: 'checkpoint', seq: 1, cpKind: 'manual' } }).requestKey;
    expect(k('tmod', 'a')).not.toBe(k('tbiz', 'a'));
    expect(k('tmod', 'a')).not.toBe(k('tmod', 'b'));
    expect(k('tmod', 'a')).toBe(k('tmod', 'a'));
  });
  it('[ARCH-13.1] 시각 문구 — 한국 시간 분 단위 · 종류 문구', () => {
    expect(kstMinute(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01 00:00');
    expect(restoreWhy({ kind: 'checkpoint', seq: 1, cpKind: 'daily_first' }, new Date('2026-01-01T00:00:00Z'))).toBe('하루 첫 저장 2026-01-01 09:00 시점으로');
  });
});

describe('[W-5] collab 실패 대응 표', () => {
  const t = (status: number, f: BatchFailure | null, seq = 0) => errOf(restoreFailureError(status, f, seq));
  it('[W-5] plan_changed → 409 RESTORE_PLAN_CHANGED(detail review · seq) — 이 종류만', () => {
    expect(t(409, { code: 'plan_changed', review: [{ id: 'e1', kind: 'entity', why: 'changed' }] }, 77)).toEqual({ status: 409, code: 'RESTORE_PLAN_CHANGED', detail: { review: [{ id: 'e1', kind: 'entity', why: 'changed' }], seq: 77 } });
    expect(t(409, { code: 'plan_changed' }, 5)).toEqual({ status: 409, code: 'RESTORE_PLAN_CHANGED', detail: { review: [], seq: 5 } });
  });
  it.each([
    [423, 'locked', 409, 'LOCK_HELD'],
    [409, 'confirmed', 409, 'CONFLICT_STATE'],
    [403, 'revoked', 401, 'SESSION_REVOKED'],
    [403, 'forbidden', 403, 'FORBIDDEN_STALE_PERMISSION'],
    [404, 'not_found', 404, 'NOT_FOUND'],
    [409, 'stale', 409, 'CONFLICT_STALE_REVISION'],
    [500, 'audit_failed', 500, 'SERVER_AUDIT_FAILED'],
    [503, 'unavailable', 409, 'CONFLICT_STATE'],
    [400, 'bad_request', 500, 'SERVER_INTERNAL'],
  ] as const)('[W-5] %i %s → %i %s', (st, code, wantSt, want) => {
    expect(t(st, { code })).toMatchObject({ status: wantSt, code: want });
  });
  it('[W-5] 확정본 · 결재 중 detail reason', () => {
    expect(t(409, { code: 'confirmed' }).detail).toEqual({ reason: 'confirmed' });
    expect(t(423, { code: 'locked' }).detail).toEqual({ reason: 'review' });
    expect(t(401, null)).toMatchObject({ status: 500, code: 'SERVER_INTERNAL' });
  });
});

describe('[ARCH-13.1] 요약 수 · 시점 스냅샷 · 성공 응답', () => {
  const mk = () => {
    const doc = createDoc({ systemCode: 'ERP', area: AREA, ver: 1 });
    addEntity(doc, { id: 'e1', name: '사원', attrs: [{ id: 'a1', name: '사번' }, { id: 'a2', name: '이름' }] });
    addEntity(doc, { id: 'e2', name: '부서', attrs: [{ id: 'a3', name: '부서코드' }] });
    addEntity(doc, { id: 'e3', name: '지운것', attrs: [{ id: 'a4', name: 'x' }] });
    addRelation(doc, { id: 'r1', from: 'e2', to: 'e1', kind: 'nonid' });
    deleteEntity(doc, 'e3', { by: 'tmod' });
    return doc;
  };
  it('[ARCH-13.1] state → toSnapshot · 지운 항목 제외 수', () => {
    const doc = mk();
    const state = Y.encodeStateAsUpdate(doc);
    expect(snapshotOfState(state)).toEqual(toSnapshot(doc));
    expect(statsOfState(state)).toEqual({ entities: 2, attrs: 3, relations: 1 });
    expect(statsOfSnapshot(toSnapshot(doc))).toEqual({ entities: 2, attrs: 3, relations: 1 });
    expect(statsOfBody(toSnapshot(doc))).toEqual({ entities: 2, attrs: 3, relations: 1 });
  });
  it('[ARCH-13.1] 저장된 stats 모양 · 틀린 body', () => {
    expect(storedStats({ entities: 1, attrs: 2, relations: 0 })).toEqual({ entities: 1, attrs: 2, relations: 0 });
    for (const v of [null, [], { entities: 1 }, { entities: -1, attrs: 0, relations: 0 }, { entities: '1', attrs: 0, relations: 0 }]) expect(storedStats(v)).toBeNull();
    expect(statsOfBody(null)).toBeNull();
    expect(statsOfBody({ entities: [] })).toBeNull();
    expect(statsOfBody({ entities: [{}, { attrs: [1] }], relations: [] })).toEqual({ entities: 2, attrs: 1, relations: 0 });
  });
  it('[W-5] 성공 응답 — applied는 collab 값, 없으면 DB에서 센 값 · replayed 그대로', () => {
    const r = { changeBatchId: AREA, seqFrom: 10, seqTo: 10, replayed: false };
    expect(restoreResultOf(r, 3)).toEqual({ ...r, applied: 3 });
    expect(restoreResultOf({ ...r, applied: 7 }, 3)).toEqual({ ...r, applied: 7 });
    expect(restoreResultOf({ ...r, applied: -1, replayed: true }, 3)).toEqual({ ...r, replayed: true, applied: 3 });
  });
});

describe('[TP2406kb-01] 요청 지문', () => {
  it('[W-5] 같은 시점 · 본문 = 같은 지문, 시점 · mode · keys · baseSeq 하나라도 다르면 다름 · all은 keys 무시', () => {
    const cp = { kind: 'checkpoint', seq: 1, cpKind: 'daily_first' } as const;
    const b = { mode: 'pick', keys: ['e1'], baseSeq: 3 } as const;
    const f = restoreFingerprint(cp, { ...b, keys: [...b.keys] });
    expect(f).toMatch(/^[0-9a-f]{64}$/);
    expect(restoreFingerprint(cp, { ...b, keys: ['e1'] })).toBe(f);
    for (const g of [restoreFingerprint({ ...cp, seq: 0 }, { ...b, keys: ['e1'] }), restoreFingerprint({ kind: 'confirmed' }, { ...b, keys: ['e1'] }), restoreFingerprint(cp, { ...b, keys: ['a1'] }), restoreFingerprint(cp, { ...b, keys: ['e1'], baseSeq: 4 }), restoreFingerprint(cp, { mode: 'all', keys: [], baseSeq: 3 })]) expect(g).not.toBe(f);
    expect(restoreFingerprint(cp, { mode: 'all', keys: ['x'], baseSeq: 3 })).toBe(restoreFingerprint(cp, { mode: 'all', keys: [], baseSeq: 3 }));
    // TP2406kb-R1-01 — 키 순서 · 중복은 지문에 영향 없음(중복 제거 + 정렬), 다른 집합은 다름
    const two = restoreFingerprint(cp, { ...b, keys: ['e1', 'a1'] });
    expect(restoreFingerprint(cp, { ...b, keys: ['a1', 'e1', 'e1'] })).toBe(two);
    expect(restoreFingerprint(cp, { ...b, keys: ['a1', 'e2'] })).not.toBe(two);
  });
});
