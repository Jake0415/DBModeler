// T-P6-302 수정 1 · TP6302-03 — 가져오기 취소(restore) · 시점 되돌리기(checkpoint_restore) 처리기의 DB 경로(멱등 재응답 · prepare · check ·
// refineReview · businessTx)를 DB 없이 본다. 가짜 q는 문장 글자로 답을 고르고, 보낸 문장 · 매개변수를 남긴다(같은 경로는 통합 시험이 실제 DB로 본다).
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  SCHEMA_VER, addEntity, addRelation, checkpointDiff, createDoc, defaultPick, liveItems, setAttr, toSnapshot, type BatchRequest, type BatchReviewItem, type CheckpointRestorePayload,
  type RestorePayload,
} from '@neodb/model-doc';
import { checkpointRestoreKind, checkpointSnapshot, confirmedSnapshot, pickReview, type CheckpointPrepared } from '../src/batch/kinds/checkpoint-restore.js';
import { restoreKind } from '../src/batch/kinds/restore.js';
import { BatchError, type BatchCtx } from '../src/batch/types.js';

const AREA = '00000000-0000-4000-8000-0000000000a1';
const IB = '00000000-0000-4000-8000-0000000000b1';
const CB = '00000000-0000-4000-8000-0000000000c1';
const CTX: BatchCtx = { areaId: AREA, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000c2', at: '2026-12-18T01:00:00.000Z' };
const META = { systemCode: 'HR', area: AREA, ver: 1 };
const dialect = new PgDialect();

/** 문장 글자 → 행. 답이 없으면 빈 행. 부른 문장(글자 · 매개변수)을 calls에 남긴다 */
function fakeQ(route: (text: string, params: unknown[]) => unknown[] | undefined) {
  const calls: Array<{ text: string; params: unknown[] }> = [];
  const q = {
    execute: async (s: SQL) => {
      const { sql: text, params } = dialect.sqlToQuery(s);
      calls.push({ text, params });
      return { rows: route(text, params) ?? [] };
    },
  };
  return { q: q as never, calls };
}
const has = (text: string, ...frags: string[]) => frags.every((f) => text.includes(f));
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof BatchError ? e.code : String(e); } };

const CB_ROW = { id: CB, seq_from: '5', seq_to: '5', created_ids: ['e1'], linked_rel_ids: [] };

describe('[TP6302-03] restore — 멱등 재응답 · check · businessTx · refineReview', () => {
  const req = (o: Partial<BatchRequest> = {}): BatchRequest => ({
    kind: 'restore', requestKey: `restore:${IB}:2`, baseSeq: 3, expect: { importBatchId: IB, importBatchRev: 2 },
    actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: '가져오기 취소', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
    payload: { changeBatchId: CB, alsoRemove: [], removeIds: [] } satisfies RestorePayload, ...o,
  });
  const at = { areaId: AREA, ver: 1 };

  it('replay — 묶음 행 없음 · 취소 안 됨 · rev가 다름 · undone_by 없음은 null, 취소가 커밋됐으면 그 묶음 응답(replayed)', async () => {
    const rows = (b: unknown, cb: unknown) => fakeQ((t) => (has(t, 'from intake.batches') ? (b ? [b] : []) : has(t, 'select undone_by') ? (cb ? [cb] : []) : has(t, 'seq_from') ? [CB_ROW] : undefined)).q;
    expect(await restoreKind.replay(rows(null, null), req(), at)).toBeNull();
    expect(await restoreKind.replay(rows({ status: 'applied', rev: '3' }, null), req(), at)).toBeNull();
    expect(await restoreKind.replay(rows({ status: 'undone', rev: '9' }, null), req(), at)).toBeNull();
    expect(await restoreKind.replay(rows({ status: 'undone', rev: '3' }, { undone_by: null }), req(), at)).toBeNull();
    expect(await restoreKind.replay(rows({ status: 'undone', rev: '3' }, { undone_by: CB }), req(), at))
      .toEqual({ seqFrom: 5, seqTo: 5, changeBatchId: CB, createdIds: ['e1'], linkedRelIds: [], replayed: true });
  });

  it('check — 묶음 행 없음 not_found · 상태 · rev · 묶음 id 다름 stale · change_batches 영역 · 버전 · undone_by 다름 stale · 맞으면 통과', async () => {
    const run = (b: unknown, cb: unknown) => code(restoreKind.check(fakeQ((t) => (has(t, 'from intake.batches') ? (b ? [b] : []) : has(t, 'for update') ? (cb ? [cb] : []) : undefined)).q, req(), CTX));
    const okB = { status: 'applied', rev: '2', change_batch_id: CB }, okCb = { area_id: AREA, ver: 1, undone_by: null };
    expect(await run(null, okCb)).toBe('not_found');
    expect(await run({ ...okB, status: 'undone' }, okCb)).toBe('stale');
    expect(await run({ ...okB, rev: '3' }, okCb)).toBe('stale');
    expect(await run({ ...okB, change_batch_id: 'x' }, okCb)).toBe('stale');
    expect(await run(okB, null)).toBe('stale');
    expect(await run(okB, { ...okCb, area_id: 'other' })).toBe('stale');
    expect(await run(okB, { ...okCb, ver: 2 })).toBe('stale');
    expect(await run(okB, { ...okCb, undone_by: 'z' })).toBe('stale');
    expect(await run(okB, okCb)).toBe('ok');
  });

  it('businessTx — 원래 묶음 undone_by = 새 묶음 id · 가져오기 묶음 행 undone · rev + 1', async () => {
    const { q, calls } = fakeQ(() => undefined);
    await restoreKind.businessTx(q, req(), { ...CTX, seqFrom: 6, seqTo: 6 });
    expect(calls.map((c) => [/update (\S+)/.exec(c.text)![1], c.params])).toEqual([
      ['model.change_batches', [CTX.changeBatchId, CB]],
      ['intake.batches', [IB]],
    ]);
    expect(calls[1]!.text).toMatch(/status = 'undone', rev = rev \+ 1/);
  });

  it('refineReview — new-relation이 없으면 그대로 · baseSeq까지 기록이 있거나 처음 상태(순번 0)에 있던 관계는 changed, 정말 새 관계는 new-relation', async () => {
    const review: BatchReviewItem[] = [{ id: 'e1', kind: 'entity', why: 'changed' }];
    const none = fakeQ(() => { throw new Error('부르면 안 됨'); });
    expect(await restoreKind.refineReview!(none.q, req(), CTX, review)).toBe(review);
    const d0 = createDoc(META);
    addEntity(d0, { id: 'e1', name: '갑', phys: 'A' });
    addEntity(d0, { id: 'e2', name: '을', phys: 'B' });
    const r0 = addRelation(d0, { from: 'e1', to: 'e2', kind: 'nonid' });
    const items = [{ id: 'r-log', kind: 'relation', why: 'new-relation' }, { id: r0, kind: 'relation', why: 'new-relation' }, { id: 'r-new', kind: 'relation', why: 'new-relation' }] as BatchReviewItem[];
    const withCp = fakeQ((t) => (has(t, 'from model.item_changes') ? [{ k: 'r-log' }] : has(t, 'from model.ydoc_checkpoints') ? [{ state: Buffer.from(Y.encodeStateAsUpdate(d0)) }] : undefined));
    expect(await restoreKind.refineReview!(withCp.q, req(), CTX, items)).toEqual([
      { id: 'r-log', kind: 'relation', why: 'changed' }, { id: r0, kind: 'relation', why: 'changed' }, { id: 'r-new', kind: 'relation', why: 'new-relation' },
    ]);
    expect(withCp.calls[0]!.params).toEqual([AREA, 1, 3, ['r-log', r0, 'r-new']]);
    // 처음 상태 체크포인트가 없으면 기록만 본다 · 모두 기록에 있으면 체크포인트를 읽지 않는다
    const noCp = fakeQ((t) => (has(t, 'from model.item_changes') ? [{ k: 'r-log' }] : undefined));
    expect((await restoreKind.refineReview!(noCp.q, req(), CTX, items)).map((r) => r.why)).toEqual(['changed', 'new-relation', 'new-relation']);
    const allLog = fakeQ((t) => (has(t, 'from model.item_changes') ? [{ k: 'r-log' }] : undefined));
    expect(await restoreKind.refineReview!(allLog.q, req(), CTX, [items[0]!])).toEqual([{ id: 'r-log', kind: 'relation', why: 'changed' }]);
    expect(allLog.calls).toHaveLength(1);
  });
});

describe('[TP6302-03] checkpoint_restore — 멱등 재응답 · prepare · check · build 분기', () => {
  const req = (payload: Partial<CheckpointRestorePayload> = {}): BatchRequest => ({
    kind: 'checkpoint_restore', requestKey: `checkpoint_restore:${AREA}:1:abc`, baseSeq: 3,
    expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u-me', name: '나', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: '작업본 되돌리기', kind: 'work', target: 't', why: '', sysCode: 'HR' },
    payload: { source: { kind: 'checkpoint', seq: 2, cpKind: 'before_import' }, mode: 'pick', keys: [], label: '작업본 되돌리기 전', ...payload },
  });
  const CONF = { kind: 'confirmed' as const, baseVer: 1, snapshotId: 's-1' };
  const at = { areaId: AREA, ver: 2 };
  const doc0 = () => {
    const d = createDoc(META);
    addEntity(d, { id: 'e1', name: '사원', phys: 'EMP', attrs: [{ id: 'a1', name: '사번', phys: 'EMP_NO', pk: true }] });
    return d;
  };

  it('replay — request_key 묶음 없음 · 응답 행 없음 null · 감사 applied가 있으면 붙이고 없거나 틀리면 뺀다', async () => {
    const q = (cb: unknown, reply: unknown, applied: unknown) => fakeQ((t) => (has(t, 'where request_key') ? (cb ? [cb] : []) : has(t, 'seq_from') ? (reply ? [reply] : [])
      : has(t, 'from audit.events') ? (applied === undefined ? [] : [{ applied }]) : undefined)).q;
    const base = { seqFrom: 5, seqTo: 5, changeBatchId: CB, createdIds: ['e1'], linkedRelIds: [], replayed: true };
    expect(await checkpointRestoreKind.replay(q(null, null, undefined), req(), at)).toBeNull();
    expect(await checkpointRestoreKind.replay(q({ id: CB }, null, undefined), req(), at)).toBeNull();
    expect(await checkpointRestoreKind.replay(q({ id: CB }, CB_ROW, '3'), req(), at)).toEqual({ ...base, applied: 3 });
    expect(await checkpointRestoreKind.replay(q({ id: CB }, CB_ROW, null), req(), at)).toEqual(base);
    expect(await checkpointRestoreKind.replay(q({ id: CB }, CB_ROW, undefined), req(), at)).toEqual(base);
    expect(await checkpointRestoreKind.replay(q({ id: CB }, CB_ROW, '-1'), req(), at)).toEqual(base);
  });

  it('prepare(시점) — 행 없음 not_found · 판 밖 rejected · 이름 없는 시점은 종류 이름', async () => {
    const d = doc0();
    const st = Buffer.from(Y.encodeStateAsUpdate(d));
    const q = (row: unknown) => fakeQ((t) => (has(t, 'from model.ydoc_checkpoints') ? (row ? [row] : []) : undefined)).q;
    expect(await code(checkpointRestoreKind.prepare!(q(null), req(), at))).toBe('not_found');
    expect(await code(checkpointRestoreKind.prepare!(q({ state: st, schema_ver: SCHEMA_VER + 1, label: null }), req(), at))).toBe('rejected');
    const p = await checkpointRestoreKind.prepare!(q({ state: st, schema_ver: SCHEMA_VER, label: null }), req(), at) as CheckpointPrepared;
    expect([p.label, p.cp.entities.map((e) => e.id)]).toEqual(['가져오기 직전', ['e1']]);
    const named = await checkpointRestoreKind.prepare!(q({ state: st, schema_ver: SCHEMA_VER, label: '내 시점' }), req(), at) as CheckpointPrepared;
    expect(named.label).toBe('내 시점');
    expect(() => checkpointSnapshot(new Uint8Array(st), 0)).toThrow(BatchError);
  });

  it('prepare(확정본) · check — 버전 없음 not_found · 근거 다름 stale · 본문 없음 not_found · 모양 틀림 rejected · 맞으면 스냅샷', async () => {
    const body = JSON.parse(JSON.stringify(toSnapshot(doc0()))) as Record<string, unknown>;
    const row = { base_ver: 1, state: 'confirmed', snapshot_id: 's-1', body };
    const q = (r: unknown) => fakeQ((t) => (has(t, 'from model.model_versions v') ? (r ? [r] : []) : undefined)).q;
    const prep = (r: unknown) => checkpointRestoreKind.prepare!(q(r), req({ source: CONF }), at);
    expect(await code(prep(null))).toBe('not_found');
    expect(await code(prep({ ...row, base_ver: null }))).toBe('stale');
    expect(await code(prep({ ...row, base_ver: 2 }))).toBe('stale');
    expect(await code(prep({ ...row, state: 'edit' }))).toBe('stale');
    expect(await code(prep({ ...row, snapshot_id: 's-2' }))).toBe('stale');
    expect(await code(prep({ ...row, body: null }))).toBe('not_found');
    expect(await code(prep({ ...row, body: { entities: 'x' } }))).toBe('rejected');
    const p = await prep(row) as CheckpointPrepared;
    expect([p.label, p.cp.entities.map((e) => e.id)]).toEqual(['v1 확정본', ['e1']]);
    expect(() => confirmedSnapshot({}, META)).toThrow(/읽을 수 없는 확정본/);
    // check — 시점이 그사이 없어졌나 · 확정본 근거가 그대로인가(같은 트랜잭션)
    const cpQ = (r: unknown) => fakeQ((t) => (has(t, 'from model.ydoc_checkpoints') ? (r ? [r] : []) : undefined)).q;
    expect(await code(checkpointRestoreKind.check(cpQ(null), req(), { ...CTX, ver: 2 }))).toBe('not_found');
    expect(await code(checkpointRestoreKind.check(cpQ({ one: 1 }), req(), { ...CTX, ver: 2 }))).toBe('ok');
    expect(await code(checkpointRestoreKind.check(q({ ...row, snapshot_id: 'z' }), req({ source: CONF }), { ...CTX, ver: 2 }))).toBe('stale');
    expect(await code(checkpointRestoreKind.check(q(row), req({ source: CONF }), { ...CTX, ver: 2 }))).toBe('ok');
    await expect(checkpointRestoreKind.businessTx(fakeQ(() => undefined).q, req(), { ...CTX, seqFrom: 1, seqTo: 1 })).resolves.toBeUndefined();
  });

  it('build — 전체 되돌리기: 같으면 rejected, 다르면 restoreAll(시점 이름) · 고른 되돌리기: 보낸 keys가 서버 판정과 다르면 review(바뀜 · 사라짐)', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    expect(() => checkpointRestoreKind.build(d, req({ mode: 'all' }), CTX, { cp, label: '가져오기 직전' })).toThrow(BatchError);
    setAttr(d, 'e1', 'a1', { name: '고친 사번' });
    addEntity(d, { id: 'e2', name: '부서', phys: 'DEPT' });
    const all = checkpointRestoreKind.build(d, req({ mode: 'all' }), CTX, { cp, label: '가져오기 직전' });
    expect([all.review, all.restoreAll, all.notice, all.applied! > 0]).toEqual([[], { label: '가져오기 직전' }, { mode: 'all' }, true]);
    expect(liveItems(d).entities.map((e) => [e.id, e.attrs[0]?.name])).toEqual([['e1', '사번']]);
    // 고른 되돌리기 — 있는 키 + 없는 키
    const d2 = doc0();
    const cp2 = toSnapshot(d2);
    setAttr(d2, 'e1', 'a1', { name: '고친 사번' });
    const rows = checkpointDiff(cp2, d2);
    const good = defaultPick(rows);
    expect(good.length).toBeGreaterThan(0);
    const r = checkpointRestoreKind.build(d2, req({ keys: [...good, 'E:e-gone'] }), CTX, { cp: cp2 });
    expect(r.review).toEqual([{ id: 'e-gone', kind: 'entity', why: 'gone' }]);
    expect(r.watch.size).toBe(0);
    // 행 키 → 재검토 id · 종류(배치 · 보기 · 메모 · 관계 · 속성)
    expect(pickReview([], ['W:P:v1:e1', 'V:v2', 'M:m1', 'R:r1', 'A:e1:a9', 'A:a8'], [])).toEqual([
      { id: 'a8', kind: 'attr', why: 'gone' }, { id: 'a9', kind: 'attr', why: 'gone' }, { id: 'm1', kind: 'memo', why: 'gone' },
      { id: 'r1', kind: 'relation', why: 'gone' }, { id: 'v1', kind: 'view', why: 'gone' }, { id: 'v2', kind: 'view', why: 'gone' },
    ]);
  });
});
