// T-P3-013 단위 — 지운 묶음 읽기 · 지우기, 빠른 재응답 조회의 기한(F-602), 서버 명령 경로의 실패 응답.
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_EDIT_RPC_PATHS, COLLAB_ROLE_CHANGED, TRASH_KINDS } from '@neodb/domain';
import { addEntity, addMemo, addRelation, addView, checkStructure, createDoc, docName, entitiesMap, hideKey, memosMap, relationsMap, viewsMap, type BatchRequest, type DenyReason } from '@neodb/model-doc';
import { runBatch, type BatchDeps } from '../src/batch/run.js';
import type { BatchKindHandler } from '../src/batch/types.js';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { editRoutes } from '../src/edit/route.js';
import type { EditDeps } from '../src/edit/run.js';
import { purgeItems, trashGroupOf } from '../src/edit/trash.js';
import type { Store } from '../src/store.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const BATCH = '00000000-0000-4000-8000-0000000000bb';
const NAME = docName(AREA, 1);
const del = (grp: string, at = '2026-12-11T00:00:00.000Z', by = 'mod') => ({ at, by, grp });
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_BATCH_TIMEOUT_MS: '150', COLLAB_CHECKPOINT_EVERY: '100000' });

describe('지운 묶음(F-529)', () => {
  const doc = () => {
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e1', name: '하나', attrs: [{ id: 'a', name: '가', del: del('ga') }, { id: 'b', name: '나', del: del('ga', '2026-12-12T00:00:00.000Z', 'kim') }], del: del('ge') });
    addEntity(d, { id: 'e2', name: '둘', attrs: [{ id: 'a', name: '가' }], del: del('ge') });
    addEntity(d, { id: 'e3', name: '셋' });
    addRelation(d, { id: 'r', from: 'e1', to: 'e3', kind: 'nonid', del: del('gr') });
    addView(d, { id: 'v', name: '보기', del: del('gv'), hide: ['r'] });
    addView(d, { id: 'v2', name: '보기2', hide: ['r'] });
    addMemo(d, { id: 'm', text: '메모 글', del: del('gm') });
    return d;
  };

  it('[BH-model-516] 묶음 이름 · 개수 · 항목 키 · 가장 늦게 지운 사람 — 화면 지운 항목 목록과 같은 글자', () => {
    const d = doc();
    expect(trashGroupOf(d, 'ge')!.now).toEqual({ grp: 'ge', label: '엔터티 삭제 · 하나 외 1', at: '2026-12-11T00:00:00.000Z', by: 'mod', n: { E: 2, A: 0, R: 0, M: 0, V: 0 }, itemKeys: ['E:e1', 'E:e2'] });
    expect(trashGroupOf(d, 'ga')!.now).toMatchObject({ label: '속성 삭제 · 하나 · 가 외 1', at: '2026-12-12T00:00:00.000Z', by: 'kim', itemKeys: ['A:e1:a', 'A:e1:b'] });
    expect(trashGroupOf(d, 'gr')!.now.label).toBe('관계 삭제 · 하나 → 셋');
    expect(trashGroupOf(d, 'gv')!.now.label).toBe('보기 삭제 · 보기');
    expect(trashGroupOf(d, 'gm')!.now.label).toBe('메모 삭제');
    expect(trashGroupOf(d, '없음')).toBeNull();
    expect(Object.keys(trashGroupOf(d, 'gm')!.now.n)).toEqual([...TRASH_KINDS]);
  });

  it('[BH-model-516] 지우기 — 그 묶음만 없애고, 관계를 숨기던 모든 보기의 표시를 지워 참조 손상을 남기지 않는다', () => {
    const d = doc();
    purgeItems(d, trashGroupOf(d, 'gr')!.items);
    expect(relationsMap(d).has('r')).toBe(false);
    for (const v of ['v', 'v2']) expect(viewsMap(d).get(v)!.has(hideKey('r'))).toBe(false);
    purgeItems(d, trashGroupOf(d, 'gv')!.items);
    purgeItems(d, trashGroupOf(d, 'gm')!.items);
    expect([viewsMap(d).size, memosMap(d).size]).toEqual([1, 0]);
    purgeItems(d, trashGroupOf(d, 'ge')!.items);
    expect([...entitiesMap(d).keys()]).toEqual(['e3']);
    expect(trashGroupOf(d, 'ga')).toBeNull(); // 홀로 남는 지운 속성도 함께
    expect(checkStructure(d)).toEqual([]);
  });

  it('[BH-model-516] 엔터티를 완전히 지우면 모든 보기에서 그 엔터티의 배치(pos)만 없앤다 — 속성 · 관계를 지울 때는 그대로', () => {
    const d = doc();
    const posOf = (v: string) => viewsMap(d).get(v)!.get('pos') as Y.Map<unknown> | undefined;
    d.transact(() => { for (const v of ['v', 'v2']) for (const e of ['e1', 'e2', 'e3']) posOf(v)!.set(e, { x: 1, y: 2 }); });
    addView(d, { id: 'v3', name: '배치 없음' });
    purgeItems(d, trashGroupOf(d, 'ga')!.items);
    purgeItems(d, trashGroupOf(d, 'gr')!.items);
    expect([...posOf('v')!.keys()].sort()).toEqual(['e1', 'e2', 'e3']);
    purgeItems(d, trashGroupOf(d, 'ge')!.items);
    for (const v of ['v', 'v2']) expect([...posOf(v)!.keys()], v).toEqual(['e3']);
    expect(checkStructure(d)).toEqual([]);
  });

  it('[F-804] model-doc DenyReason이 domain 사유를 담는다', () => {
    const r: DenyReason = COLLAB_ROLE_CHANGED;
    expect(r).toBe('role-changed');
  });
});

const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });
function makeCtl(store: Store): DocCtl {
  const d = new Document(NAME);
  const ctl = new DocCtl(d.name, d, AREA, 1, 'HR', 'edit', store, cfg);
  ctl.attach();
  ctls.push(ctl);
  return ctl;
}

describe('빠른 재응답 조회의 기한(F-602)', () => {
  it('[F-602] 차례를 얻기 전 재응답 조회가 끝나지 않으면 묶음 기한에 503', async () => {
    const store = {
      async readTarget() { return { systemCode: 'HR', state: 'edit' as const }; },
      db: { transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ execute: async () => ({ rows: [] }) }) },
    } as unknown as Store;
    const h = { kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk', replay: () => new Promise(() => undefined) } as unknown as BatchKindHandler;
    const req: BatchRequest = {
      kind: 'bulk', requestKey: `bulk:${BATCH}:1`, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
      actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
      payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] },
    };
    const deps: BatchDeps = { store, cfg, ctls: new Map(), kinds: new Map([['bulk', h]]), log: () => undefined, isShuttingDown: () => false, openDoc: async () => ({ disconnect: async () => undefined }) };
    const t0 = Date.now();
    expect(await runBatch(deps, AREA, 1, req, null)).toMatchObject({ status: 503, body: { code: 'unavailable', message: '묶음 기한을 넘김' } });
    expect(Date.now() - t0).toBeLessThan(3_000);
  }, 10_000);
});

describe('서버 명령 경로의 실패 응답', () => {
  const body = { areaId: AREA, ver: 1, expectHash: null, actor: { id: 'mod', name: 'm', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null } };
  const user = { id: 'mod', name: 'm', sess_rev: 1, status: 'active', kind: 'in', until: null, view_scope: null, pw_temp: false, roles: ['modeler'], systems: ['HR'] };
  /** 실제 쿼리 대신 순서대로 답하는 트랜잭션 — commit이 던지면 커밋 결과 불명 */
  function world(o: { commit?: () => void; committed?: (update: Uint8Array) => Uint8Array | null; canceled?: boolean }) {
    let saved: Uint8Array | null = null;
    const chain = (rows: unknown[]) => { const c: Record<string, unknown> = {}; for (const k of ['from', 'innerJoin', 'where', 'onConflictDoNothing', 'returning', 'set']) c[k] = () => c; c.for = () => c; c.then = (f: (x: unknown) => unknown) => Promise.resolve(rows).then(f); return c; };
    const v = { state: 'edit', ver: 1, workSt: 'doing', workRev: 1, workStartAt: new Date(), workDoneAt: null, workDoneBy: null, frozen: false, name: '영역', systemCode: 'HR', off: false, deletedAt: null };
    const tx = {
      execute: async (q: unknown) => {
        if (o.canceled) throw Object.assign(new Error('취소'), { code: '57014' });
        const s = JSON.stringify(q);
        return { rows: s.includes('select system_code') ? [{ system_code: 'HR' }] : s.includes('iam.users u') ? [user] : [] };
      },
      select: () => chain([v]),
      insert: () => ({ values: (x: unknown) => { const r = Array.isArray(x) ? x[0] as { update?: Uint8Array } : {}; if (r.update) saved = new Uint8Array(r.update); return chain([{ hash: 'h' }]); } }),
    };
    const store = {
      db: { transaction: async <T,>(fn: (t: unknown) => Promise<T>) => { const r = await fn(tx); if (saved) o.commit?.(); return r; } },
      async readUpdates(_a: string, _v: number, seq: number) { const u = saved && o.committed ? o.committed(saved) : null; return u ? [{ seq, update: Buffer.from(u) }] : []; },
      async saveBatch() { /* 없음 */ }, async insertCheckpoint() { /* 없음 */ },
    } as unknown as Store;
    const ctl = makeCtl(store);
    const deps: EditDeps = { store, cfg, ctls: new Map([[NAME, ctl]]), log: () => undefined, isShuttingDown: () => false, openDoc: async () => ({ disconnect: async () => undefined }) };
    return { ctl, deps };
  }
  const call = (deps: EditDeps) => editRoutes(deps).find((r) => r.match(COLLAB_EDIT_RPC_PATHS.reflectPhys))!.handle({ params: {}, body, requestId: 'r' });

  it('[ARCH-13.1] 커밋 결과를 모르지만 저장 행이 있으면 — 문서에 반영하고 성공', async () => {
    const { ctl, deps } = world({ commit: () => { throw new Error('연결 끊김'); }, committed: (u) => u });
    expect(await call(deps)).toMatchObject({ status: 200, body: { ok: true, seq: 1, same: false } });
    expect(ctl.lastSeq).toBe(1);
    expect((ctl.document as Y.Doc).getMap('meta').has('pm')).toBe(true);
    expect(ctl.dead).toBe(false);
  });

  it('[ARCH-13.1] 커밋 결과를 모르고 저장 행도 없으면 — 문서를 무효화하고 503', async () => {
    const { ctl, deps } = world({ commit: () => { throw new Error('연결 끊김'); } });
    expect((await call(deps)).status).toBe(503);
    expect(ctl.dead).toBe(true);
    expect((ctl.document as Y.Doc).getMap('meta').has('pm')).toBe(false);
  });

  it('[ARCH-13.1] 다른 쓰기가 문을 쥐고 있으면 기한에 503 · 문장 취소도 503 · 종료 중 503', async () => {
    const a = world({});
    const end = await a.ctl.batchBegin(Date.now() + 1000);
    expect((await call(a.deps)).status).toBe(503);
    end();
    expect((await call(a.deps)).status).toBe(200);
    expect((await call(world({ canceled: true }).deps)).status).toBe(503);
    expect((await call({ ...a.deps, isShuttingDown: () => true })).status).toBe(503);
    expect((await call({ ...a.deps, signal: AbortSignal.abort() })).status).toBe(503);
  });
});
