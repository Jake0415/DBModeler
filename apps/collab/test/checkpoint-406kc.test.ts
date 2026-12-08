// T-P2-406kc 단위 — 종류 checkpoint_restore 처리기(build: keys 다시 맞춤 → review · 적용 · watch · 알림 mode) · 등록표 · domain 계약과 같음 · 시점 판 검사. DB 없이.
import { Document } from '@hocuspocus/server';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  CHECKPOINT_RESTORE_KEY_MAX, CHECKPOINT_RESTORE_MAX_KEYS, MODEL_CHECKPOINT_LISTED,
  type CheckpointRestorePayload as DomainPayload, type CheckpointStats,
} from '@neodb/domain';
import {
  CHECKPOINT_LISTED_KINDS, CHECKPOINT_RESTORE_KEYS_MAX, CHECKPOINT_RESTORE_KEY_LEN_MAX, addEntity, addRelation, checkpointDiff, createDoc, defaultPick, deleteEntity, entitiesMap, liveItems, toSnapshot,
  type BatchRequest, type CheckpointRestorePayload, type CheckpointStatsValue,
} from '@neodb/model-doc';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { checkpointRestoreKind, checkpointSnapshot, pickReview } from '../src/batch/kinds/checkpoint-restore.js';
import { importExcelKind } from '../src/batch/kinds/import-excel.js';
import { restoreKind } from '../src/batch/kinds/restore.js';
import { BatchError, type BatchCtx } from '../src/batch/types.js';
import { loadConfig } from '../src/config.js';
import { replayWithin } from '../src/batch/run.js';
import { DocCtl } from '../src/doc-ctl.js';
import type { Store } from '../src/store.js';

const META = { systemCode: 'HR', area: '00000000-0000-4000-8000-000000000001', ver: 1 };
const CTX: BatchCtx = { areaId: META.area, ver: 1, changeBatchId: '11111111-1111-4111-8111-111111111111', at: '2026-12-08T00:00:00.000Z' };

function doc0(): Y.Doc {
  const d = createDoc(META);
  addEntity(d, { id: 'e-a', name: '갑', phys: 'A', attrs: [{ id: 'a-a', name: 'k', phys: 'K', pk: true }] });
  addEntity(d, { id: 'e-b', name: '을', phys: 'B', attrs: [{ id: 'b-a', name: 'k', phys: 'K' }] });
  addRelation(d, { id: 'r-ab', from: 'e-a', to: 'e-b', kind: 'nonid', fk: [{ child: 'b-a', parent: 'a-a' }] });
  return d;
}
const req = (payload: Partial<CheckpointRestorePayload>): BatchRequest => ({
  kind: 'checkpoint_restore', requestKey: `checkpoint_restore:${META.area}:1:abc`, baseSeq: 3,
  expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u-me', name: '나', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '작업본 되돌리기', kind: 'work', target: 't', why: '', sysCode: 'HR' },
  payload: { source: { kind: 'checkpoint', seq: 2, cpKind: 'before_import' }, mode: 'pick', keys: [], label: '작업본 되돌리기 전', ...payload },
});

describe('[ARCH-13.1] 등록표 · domain 계약과 같음', () => {
  it('[ARCH-13.1] 기본 등록표에 checkpoint_restore가 더해지고 기존 두 종류는 그대로(before_restore · restore · request_key 기록)', () => {
    const k = defaultBatchKinds();
    expect([...k.keys()]).toEqual(['import_excel', 'restore', 'checkpoint_restore']);
    expect(k.get('import_excel')).toBe(importExcelKind);
    expect(k.get('restore')).toBe(restoreKind);
    expect(checkpointRestoreKind).toMatchObject({ checkpointKind: 'before_restore', batchKind: 'restore', recordRequestKey: true });
    expect(importExcelKind.recordRequestKey).toBeUndefined();
    expect(restoreKind.recordRequestKey).toBeUndefined();
  });

  it('[ARCH-13.1] model-doc 복제 값 = domain 값(목록 시점 종류 · 키 상한 · 키 길이) · payload · stats 형이 서로 맞음', () => {
    expect(CHECKPOINT_LISTED_KINDS).toEqual(MODEL_CHECKPOINT_LISTED);
    expect(CHECKPOINT_RESTORE_KEYS_MAX).toBe(CHECKPOINT_RESTORE_MAX_KEYS);
    expect(CHECKPOINT_RESTORE_KEY_LEN_MAX).toBe(CHECKPOINT_RESTORE_KEY_MAX);
    // 컴파일 때 양방향 대입 — 모양이 달라지면 typecheck가 깨진다
    const a: DomainPayload = { source: { kind: 'confirmed', baseVer: 1, snapshotId: 'x' }, mode: 'all', keys: [], label: 'l' } satisfies CheckpointRestorePayload;
    const b: CheckpointRestorePayload = a;
    const s: CheckpointStats = { entities: 1, attrs: 2, relations: 0 } satisfies CheckpointStatsValue;
    expect([b.mode, s.attrs]).toEqual(['all', 2]);
  });
});

describe('[ARCH-13.1][W-5] checkpoint_restore build — 서버가 같은 종속 규칙으로 다시 맞춘다', () => {
  it('[ARCH-13.1] 보낸 keys가 종속 규칙과 다르면(되살릴 엔터티 빼고 딸린 행만) review · 문서 변화 없음', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    entitiesMap(d).get('e-b')!.set('name', '을2');
    deleteEntity(d, 'e-b', { by: 'u-x', at: CTX.at, grp: 'g1' });
    const before = Y.encodeStateAsUpdate(d);
    const r = checkpointRestoreKind.build(d, req({ keys: ['W:E:e-b'] }), CTX, { cp });
    expect(r.review).toEqual([{ id: 'e-b', kind: 'entity', why: 'changed' }]);
    expect(r.applied).toBeUndefined();
    expect(Y.encodeStateAsUpdate(d)).toEqual(before);
  });

  it('[ARCH-13.1] 비교 행에 없는 키 = gone', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    entitiesMap(d).get('e-a')!.set('name', '갑2');
    expect(checkpointRestoreKind.build(d, req({ keys: ['E:e-a', 'E:zz'] }), CTX, { cp }).review).toEqual([{ id: 'zz', kind: 'entity', why: 'gone' }]);
  });

  it('[ARCH-13.1][W-5] 맞으면 적용 — grp = 묶음 id · applied · watch(고른 행의 항목 키) · 감사 · 알림 mode · 시점 label', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    addEntity(d, { id: 'e-new', name: '신규', attrs: [{ id: 'n-a', name: 'x' }] });
    entitiesMap(d).get('e-a')!.set('name', '갑2');
    const keys = defaultPick(checkpointDiff(cp, d));
    const r = checkpointRestoreKind.build(d, req({ keys }), CTX, { cp });
    expect(r.review).toEqual([]);
    expect(r.applied).toBe(2);
    expect([...r.watch.entries()].sort()).toEqual([['e-a', 'entity'], ['e-new', 'entity'], ['n-a', 'attr']]);
    expect(r).toMatchObject({ checkpointLabel: '작업본 되돌리기 전', notice: { mode: 'pick' }, auditAfter: { mode: 'pick', applied: 2, picked: 2 } });
    expect(entitiesMap(d).get('e-new')!.get('del')).toEqual({ at: CTX.at, by: 'u-me', grp: CTX.changeBatchId });
    expect(liveItems(d)).toEqual(liveItems(doc0()));
  });

  it('[W-5] 전체(all) — keys를 무시하고 모든 행(남이 바꾼 항목 포함) · 같으면 rejected', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    entitiesMap(d).get('e-a')!.set('name', '갑2');
    deleteEntity(d, 'e-b', { by: 'u-x', at: CTX.at, grp: 'g1' });
    const r = checkpointRestoreKind.build(d, req({ mode: 'all', keys: [] }), CTX, { cp });
    expect(r).toMatchObject({ review: [], notice: { mode: 'all' } });
    expect(liveItems(d)).toEqual(liveItems(doc0()));
    expect(() => checkpointRestoreKind.build(d, req({ mode: 'all', keys: [] }), CTX, { cp })).toThrow(BatchError);
  });

  it('[ARCH-13.1] pickReview — 서버만 고른 키(강제)도 재검토 · 같은 항목은 한 번', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    deleteEntity(d, 'e-b', { by: 'u-x', at: CTX.at, grp: 'g1' });
    const rows = checkpointDiff(cp, d);
    expect(pickReview(rows, ['E:e-b'], ['E:e-b', 'R:r-ab'])).toEqual([{ id: 'r-ab', kind: 'relation', why: 'changed' }]);
  });

  it('[ARCH-13.1] 시점 판(schema_ver) — 범위 밖은 rejected, 안이면 스냅샷', () => {
    const d = doc0();
    const st = Y.encodeStateAsUpdate(d);
    expect(checkpointSnapshot(st, 1).entities).toHaveLength(2);
    for (const v of [0, 2]) expect(() => checkpointSnapshot(st, v)).toThrow(/읽을 수 없는 시점 판/);
  });
});

describe('[ARCH-13.1] 체크포인트 stats — 문서 저장 흐름(대기열 시점 · daily_first)', () => {
  it('[ARCH-13.1] checkpoint(submit · before_*) · daily_first는 그때 문서의 수를 stats로 넘기고, periodic은 null', async () => {
    const got: { kind: string; stats: unknown }[] = [];
    const store = {
      async saveBatch() { /* 저장 성공 */ },
      async readUpdates() { return []; },
      async insertCheckpoint(_a: string, _v: number, cp: { kind: string; stats?: unknown }) { got.push({ kind: cp.kind, stats: cp.stats ?? null }); },
      async load() { return { cp: null, ups: [] }; },
      async baseSnapshot() { return null; },
      async lastDailyFirst() { return null; },
    } as unknown as Store;
    const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_SAVE_OP_TIMEOUT_MS: '500', COLLAB_CHECKPOINT_EVERY: '100000' });
    const doc = new Document(`model:${META.area}:1`);
    const ctl = new DocCtl(doc.name, doc, META.area, 1, 'HR', 'edit', store, cfg);
    ctl.attach();
    try {
      addEntity(doc, { id: 'e1', name: '갑', attrs: [{ id: 'a1', name: 'k' }, { id: 'a2', name: 'j' }] });
      addEntity(doc, { id: 'e2', name: '을' });
      addRelation(doc, { id: 'r', from: 'e1', to: 'e2', kind: 'nonid' });
      await ctl.checkpoint('submit', { label: 'k', by: 'u' });
      ctl.markDailyFirst('2026-12-08');
      await ctl.checkpoint('before_import', { label: 'x', by: 'u' });
      await ctl.maybePeriodic(true);
      const want = { entities: 2, attrs: 2, relations: 1 };
      expect(got.filter((g) => g.kind !== 'periodic')).toEqual([{ kind: 'submit', stats: want }, { kind: 'daily_first', stats: want }, { kind: 'before_import', stats: want }]);
      expect(got.filter((g) => g.kind === 'periodic').every((g) => g.stats === null)).toBe(true);
    } finally {
      ctl.dispose();
    }
  });
});

describe('[ARCH-13.1] 수정 1 — TP2406kc-02 · 09', () => {
  it('[ARCH-13.1] TP2406kc-02 엔터티는 남기고 관계 삭제 행만 직접 고르면(lone) 서버도 받아 관계만 지운다', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    addEntity(d, { id: 'e-c', name: '병' });
    addRelation(d, { id: 'r-ac', from: 'e-a', to: 'e-c', kind: 'nonid' });
    addEntity(d, { id: 'e-d', name: '정' });
    addRelation(d, { id: 'r-cd', from: 'e-c', to: 'e-d', kind: 'nonid' });
    const r = checkpointRestoreKind.build(d, req({ keys: ['R:r-cd'] }), CTX, { cp });
    expect(r.review).toEqual([]);
    expect(r.applied).toBe(1);
    expect(entitiesMap(d).get('e-c')!.get('del')).toBeUndefined();
    expect(liveItems(d).relations.map((x) => x.id)).toEqual(['r-ab', 'r-ac']);
  });

  it('[ARCH-13.1] TP2406kc-09 재검토 항목 = 행 자체의 안정 id · 종류, 사라진 행은 키 형식에서 복원', () => {
    const d = doc0();
    const cp = toSnapshot(d);
    addEntity(d, { id: 'e-n', name: '신규', attrs: [{ id: 'aa-first', name: 'x' }] });
    const rows = checkpointDiff(cp, d);
    expect(pickReview(rows, [], ['E:e-n'])).toEqual([{ id: 'e-n', kind: 'entity', why: 'changed' }]);
    expect(pickReview(rows, ['A:e-a:a-gone', 'R:r-gone', 'M:m-gone', 'V:v-gone', 'P:v-x:e-a', 'W:A:e-a:a-w'], [])).toEqual([
      { id: 'a-gone', kind: 'attr', why: 'gone' }, { id: 'a-w', kind: 'attr', why: 'gone' }, { id: 'm-gone', kind: 'memo', why: 'gone' },
      { id: 'r-gone', kind: 'relation', why: 'gone' }, { id: 'v-gone', kind: 'view', why: 'gone' }, { id: 'v-x', kind: 'view', why: 'gone' },
    ]);
  });
});

describe('[ARCH-13.1] 수정 2 — TP2406kc-R1-02', () => {
  it('[ARCH-13.1] 계획 전 재응답 조회도 묶음 기한 · 종료 신호를 따른다 — 넘으면 unavailable(503), 남은 기한을 문장 기한으로', async () => {
    const calls: string[] = [];
    const tx = { execute: async (q: unknown) => { calls.push(JSON.stringify(q)); return { rows: [] }; } };
    const db = { transaction: async <T,>(cb: (t: typeof tx) => Promise<T>) => cb(tx) } as never;
    let replays = 0;
    const h = { ...checkpointRestoreKind, replay: async () => { replays++; return null; } };
    const r = req({});
    await expect(replayWithin(db, h, r, 1000, () => 2000)).rejects.toMatchObject({ code: 'unavailable' });
    const ac = new AbortController();
    ac.abort();
    await expect(replayWithin(db, h, r, 5000, () => 1000, ac.signal)).rejects.toMatchObject({ code: 'unavailable' });
    expect(replays).toBe(0);
    expect(await replayWithin(db, h, r, 1500, () => 1000)).toBeNull();
    expect(replays).toBe(1);
    expect(calls[0]).toContain('statement_timeout = 500');
    expect(calls[0]).toContain('lock_timeout = 500');
  });
});
