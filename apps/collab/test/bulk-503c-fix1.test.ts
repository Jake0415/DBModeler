// T-P2-503c 수정 1 단위 — 리뷰 TP2503c-02(사전 세대 불일치 전 같은 키 재응답 다시 확인) · 03(비교 · 쓰기 대상 = (entityId, itemId)) · 04(사유 저장 칸이 바뀌면 같은 문자열도 새 칸에). DB 없이.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { JUDGE_RULES_VER, alignWatch, type StdAlignAction, type StdAlignItemKind, type StdAlignValues } from '@neodb/domain';
import {
  addEntity, attrsOf, createDoc, toSnapshot,
  type BatchReply, type BatchRequest, type BulkAlignItem, type BulkAlignPayload,
} from '@neodb/model-doc';
import { alignItemNow } from '@neodb/rules';
import { bulkKind, modelOfSnapshot } from '../src/batch/kinds/bulk.js';
import { runBatch, type BatchDeps } from '../src/batch/run.js';
import { BatchError, type BatchCtx, type BatchKindHandler } from '../src/batch/types.js';
import { loadConfig } from '../src/config.js';
import type { Store } from '../src/store.js';

const META = { systemCode: 'HR', area: '00000000-0000-4000-8000-000000000001', ver: 1 };
const CTX: BatchCtx = { areaId: META.area, ver: 1, changeBatchId: '11111111-1111-4111-8111-111111111111', at: '2026-12-08T00:00:00.000Z' };
const BASIS = { srcSeq: 3, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: JUDGE_RULES_VER };

/** 엔터티 하나만 본 지금 값 — 같은 속성 id가 다른 엔터티에 있어도 그 엔터티 아래 속성 */
function wasOf(d: Y.Doc, kind: StdAlignItemKind, entityId: string, id: string, action: StdAlignAction): StdAlignValues {
  const snap = toSnapshot(d);
  const m = modelOfSnapshot(kind === 'attr' ? { entities: snap.entities.filter((e) => e.id === entityId), relations: [] } : snap);
  const now = alignItemNow(m, kind, id) ?? {};
  return Object.fromEntries(alignWatch(kind, action).map((k) => [k, now[k] ?? null]));
}
const itemOf = (d: Y.Doc, kind: StdAlignItemKind, itemId: string, entityId: string, action: BulkAlignItem['action'], set: BulkAlignItem['set']): BulkAlignItem =>
  ({ itemId, kind, entityId, action, was: wasOf(d, kind, entityId, itemId, action), set });
const req = (items: BulkAlignItem[]): BatchRequest<BulkAlignPayload> => ({
  kind: 'bulk', requestKey: `bulk:${META.area}:1:abc`, baseSeq: 3,
  expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u-me', name: '나', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '표준 맞추기 적용', kind: 'work', target: 't', why: '', sysCode: 'HR' },
  payload: { label: 'l', basis: BASIS, items },
});
const attrOf = (d: Y.Doc, e: string, a: string) => toSnapshot(d).entities.find((x) => x.id === e)!.attrs.find((x) => x.id === a)!;

describe('[ARCH-13.1] TP2503c-03 비교 · 쓰기 대상 = (엔터티 id, 속성 id)', () => {
  /** 두 엔터티에 같은 속성 id 'a-dup'(D-057 — 엔터티 안에서만 고유) */
  function dupDoc(): Y.Doc {
    const d = createDoc(META);
    addEntity(d, { id: 'e-a', name: '갑', phys: 'TA', attrs: [{ id: 'a-dup', name: '코드', phys: 'CD', type: 'V', len: 10, s: 'ex', exReason: '갑 사유' }] });
    addEntity(d, { id: 'e-b', name: '을', phys: 'TB', attrs: [{ id: 'a-dup', name: '코드', phys: 'CD', type: 'V', len: 10 }] });
    return d;
  }

  it('[ARCH-13.1] 다른 엔터티의 같은 id 속성만 바뀜 — 보낸 엔터티 아래 속성은 그대로라 적용', () => {
    const d = dupDoc();
    const item = itemOf(d, 'attr', 'a-dup', 'e-b', 'mark_na', { s: 'na', why: '을 비대상' });
    attrsOf(d, 'e-a')!.get('a-dup')!.set('name', '갑코드');
    const r = bulkKind.build(d, req([item]), CTX);
    expect(r).toMatchObject({ applied: 1, skipped: [] });
    expect(attrOf(d, 'e-b', 'a-dup')).toMatchObject({ s: 'na', naReason: '을 비대상' });
    expect(attrOf(d, 'e-a', 'a-dup')).toMatchObject({ name: '갑코드', s: 'ex', exReason: '갑 사유' });
  });

  it('[ARCH-13.1] 보낸 엔터티 아래 속성의 비교 필드가 바뀜 — changed(앞 엔터티의 같은 id 속성으로 보지 않음)', () => {
    const d = dupDoc();
    const item = itemOf(d, 'attr', 'a-dup', 'e-b', 'mark_na', { s: 'na', why: '을 비대상' });
    attrsOf(d, 'e-b')!.get('a-dup')!.set('name', '을코드');
    const r = bulkKind.build(d, req([item]), CTX);
    expect(r).toMatchObject({ applied: 0, skipped: [{ id: 'a-dup', kind: 'attr', why: 'changed' }] });
    expect(attrOf(d, 'e-b', 'a-dup')).not.toHaveProperty('s');
  });

  it('[ARCH-13.1] 보낸 엔터티 아래 속성의 표준 표시가 바뀜(같은 id가 겹쳐도 표시를 읽음) — changed', () => {
    const d = dupDoc();
    const item = itemOf(d, 'attr', 'a-dup', 'e-a', 'mark_na', { s: 'na', why: '새 사유' });
    expect(item.was).toMatchObject({ s: 'ex', why: '갑 사유' });
    attrsOf(d, 'e-a')!.get('a-dup')!.set('s', 'ok');
    expect(bulkKind.build(d, req([item]), CTX).skipped).toEqual([{ id: 'a-dup', kind: 'attr', why: 'changed' }]);
  });
});

describe('[MD-52] TP2503c-04 사유 저장 칸이 바뀌면 같은 문자열도 새 칸에 쓴다', () => {
  function doc1(): Y.Doc {
    const d = createDoc(META);
    addEntity(d, { id: 'e', name: '갑', phys: 'T', attrs: [
      { id: 'a-ex', name: '하나', phys: 'A1', s: 'ex', exReason: '감사 열' },
      { id: 'a-na', name: '둘', phys: 'A2', s: 'na', naReason: '임시 열' },
    ] });
    return d;
  }
  it('[MD-52] 예외 → 비대상, 요청 사유 = 기존 예외 사유(alignChanges가 why를 뺌) — naReason에 그 사유', () => {
    const d = doc1();
    // rules alignChanges: why 전후가 같아 fields에서 빠진다 → set에는 s만
    const r = bulkKind.build(d, req([itemOf(d, 'attr', 'a-ex', 'e', 'mark_na', { s: 'na' })]), CTX);
    expect(r.applied).toBe(1);
    expect(attrOf(d, 'e', 'a-ex')).toMatchObject({ s: 'na', naReason: '감사 열' });
    expect(alignItemNow(modelOfSnapshot(toSnapshot(d)), 'attr', 'a-ex')).toMatchObject({ s: 'na', why: '감사 열' });
  });
  it('[MD-52] 비대상 → 예외, 같은 사유 — exReason에 그 사유', () => {
    const d = doc1();
    bulkKind.build(d, req([itemOf(d, 'attr', 'a-na', 'e', 'keep_ex', { s: 'ex' })]), CTX);
    expect(attrOf(d, 'e', 'a-na')).toMatchObject({ s: 'ex', exReason: '임시 열' });
  });
  it('[MD-52] 같은 칸 안의 상태 전환(사유 칸 그대로)은 사유를 건드리지 않는다', () => {
    const d = doc1();
    bulkKind.build(d, req([itemOf(d, 'attr', 'a-ex', 'e', 'apply_term', { s: 'ok' })]), CTX);
    expect(attrOf(d, 'e', 'a-ex')).toMatchObject({ s: 'ok', exReason: '감사 열' });
    expect(attrOf(d, 'e', 'a-ex')).not.toHaveProperty('naReason');
  });
});

describe('[ARCH-13.1] TP2503c-02 사전 세대 불일치로 끝내기 전에 같은 키의 커밋 결과를 다시 본다', () => {
  const cfg = () => loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_CHECKPOINT_EVERY: '100000', COLLAB_BATCH_TIMEOUT_MS: '2000' });
  const reply: BatchReply = { seqFrom: 5, seqTo: 5, changeBatchId: '22222222-2222-4222-8222-222222222222', createdIds: [], linkedRelIds: [], replayed: true, applied: 1, review: [{ id: 'a', kind: 'attr', why: 'gone' }] };
  function deps(kind: BatchKindHandler): BatchDeps {
    const store = {
      async readTarget() { return { systemCode: 'HR', state: 'edit' as const }; },
      db: { transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ execute: async () => ({ rows: [] }) }) },
    } as unknown as Store;
    return { store, cfg: cfg(), ctls: new Map(), kinds: new Map([[kind.kind, kind]]), log: () => undefined, isShuttingDown: () => false, openDoc: async () => ({ disconnect: async () => undefined }) };
  }
  /** 첫 조회 땐 없고(첫 묶음 커밋 전) 세대 확인은 stale(그사이 첫 묶음 커밋 → 세대 오름), 다시 보면 첫 묶음 결과가 있다 */
  const racing = (): BatchKindHandler & { calls: string[] } => {
    const calls: string[] = [];
    let committed = false;
    return {
      calls, kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk', recordRequestKey: true,
      async replay() { calls.push('replay'); return committed ? reply : null; },
      build() { throw new Error('만들지 않는다'); },
      async check() { calls.push('check'); committed = true; throw new BatchError('stale', {}, '세대 바뀜'); },
      async businessTx() { /* 없음 */ },
    };
  };

  it('[ARCH-13.1] stale 대신 첫 결과를 replayed로(같은 applied · review)', async () => {
    const k = racing();
    const r = await runBatch(deps(k), META.area, 1, req([]), null);
    expect(r).toEqual({ status: 200, body: reply });
    expect(k.calls).toEqual(['replay', 'check', 'replay']);
  });

  it('같은 키 결과가 끝내 없으면 그대로 409 stale', async () => {
    const k: BatchKindHandler = { ...racing(), async replay() { return null; } };
    const r = await runBatch(deps(k), META.area, 1, req([]), null);
    expect(r).toMatchObject({ status: 409, body: { code: 'stale' } });
  });
});
