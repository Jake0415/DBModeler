// T-P5-214 단위 — 묶음 종류 import_dbcat(F-1650 · TP5209-01 가져온 테이블 보기) · 원본 문서 조회 기한(F-1668 — 쓰기 차례를 잡은 채 readExtraDocs 대기).
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, batchRequestKey, createDoc, docName, entitiesMap, liveItems, parseBatchRequest, type BatchRequest } from '@neodb/model-doc';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { defaultBatchKinds } from '../src/batch/kinds/index.js';
import { readExtraDocs, runBatch, type BatchDeps } from '../src/batch/run.js';
import { BatchError, type BatchCtx, type BatchKindHandler } from '../src/batch/types.js';
import type { Store } from '../src/store.js';

const AREA = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a2';
const B = '00000000-0000-4000-8000-0000000000b1';
const CB = '00000000-0000-4000-8000-0000000000c1';
const ctx: BatchCtx = { areaId: AREA, ver: 1, changeBatchId: CB, at: '2026-12-15T00:00:00.000Z' };
const col = (phys: string, pk = false) => ({ phys, logical: phys, t: 'VARCHAR2', len: '10', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });
const table = (phys: string) => ({ phys, logical: `표 ${phys}`, desc: null, logicalAlts: [], descAlts: [], columns: [col('ID', true), col('NM')] });
function dbcatReq(tables: string[], view = '가져온 테이블 (DB 카탈로그 CAT-HR-OP-2)'): BatchRequest {
  return parseBatchRequest({
    kind: 'import_dbcat', requestKey: batchRequestKey('import_dbcat', B, 1), baseSeq: 0, expect: { importBatchId: B, importBatchRev: 1, planSeq: 0 },
    actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: 'DB 카탈로그에서 모델로 가져오기', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
    payload: {
      batchId: B, fileHash: 'h', fileName: 'DB 카탈로그 CAT-HR-OP-2', draft: { tables: tables.map(table) },
      plan: { tables: tables.map((phys) => ({ phys, action: 'add', revive: null })), relations: [] }, otherEntities: {}, reviveEntities: {}, view: { name: view },
    },
  })!;
}

describe('[F-1650][TP5209-01] import_dbcat 처리기', () => {
  it('[F-1650] 등록표에 있고 change_batches kind import_dbcat · before_import · 시점 이름 ‘DB 카탈로그 가져오기 전 — <파일>’', () => {
    const h = defaultBatchKinds().get('import_dbcat')!;
    expect(h).toMatchObject({ kind: 'import_dbcat', batchKind: 'import_dbcat', checkpointKind: 'before_import' });
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    expect(h.build(d, dbcatReq(['EMP_M']), ctx).checkpointLabel).toBe('DB 카탈로그 가져오기 전 — DB 카탈로그 CAT-HR-OP-2');
  });

  it('[TP5209-01] 같은 묶음(같은 작업용 사본) 안에서 추가한 엔터티로 가져온 테이블 보기 — 기존 엔터티 제외 · imp = 묶음 id · 보기 id는 createdIds 밖', () => {
    const h = defaultBatchKinds().get('import_dbcat')!;
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e-old', name: '기존', phys: 'OLD_M' });
    const r = h.build(d, dbcatReq(['EMP_M', 'DEPT_M']), ctx);
    expect(r.review).toEqual([]);
    const items = liveItems(d);
    const v = items.views.find((x) => x.name === '가져온 테이블 (DB 카탈로그 CAT-HR-OP-2)')!;
    const emp = items.entities.find((e) => e.phys === 'EMP_M')!, dept = items.entities.find((e) => e.phys === 'DEPT_M')!;
    expect(v.imp).toBe(B);
    expect(v.pos.map((p) => p.entity).sort()).toEqual([emp.id, dept.id].sort());
    expect(r.createdIds).toEqual(expect.arrayContaining([emp.id, dept.id]));
    expect(r.createdIds).not.toContain(v.id);
  });

  it('[F-1730][TP5209-01] DB 카탈로그 가져오기 — 분류(cls)는 목업 dbcat.js clsOf대로(_M → M · _D → A) · 가져온 테이블 보기 격자(서로 다른 자리) 함께 · 기존 엔터티 분류는 손대지 않는다', () => {
    const h = defaultBatchKinds().get('import_dbcat')!;
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e-old', name: '기존', phys: 'OLD_M', cls: 'X' });
    addEntity(d, { id: 'e-none', name: '분류 없음', phys: 'NONE_M' });
    const r = h.build(d, dbcatReq(['EMP_M', 'DEPT_D']), ctx);
    expect(r.review).toEqual([]);
    const ents = entitiesMap(d);
    const items = liveItems(d);
    const emp = items.entities.find((e) => e.phys === 'EMP_M')!, dept = items.entities.find((e) => e.phys === 'DEPT_D')!;
    expect(ents.get(emp.id)!.get('cls')).toBe('M');
    expect(ents.get(dept.id)!.get('cls')).toBe('A');
    expect(ents.get('e-old')!.get('cls')).toBe('X');
    expect(ents.get('e-none')!.has('cls')).toBe(false);
    const v = items.views.find((x) => x.name.startsWith('가져온 테이블'))!;
    expect(v.pos.map((p) => p.entity).sort()).toEqual([emp.id, dept.id].sort());
    expect(new Set(v.pos.map((p) => `${p.x},${p.y}`)).size).toBe(2); // 격자 — 서로 다른 자리
  });

  it('[TP5209-01] 재검토(같은 이름)가 있으면 보기를 만들지 않는다 — 묶음 전체가 버려진다', () => {
    const h = defaultBatchKinds().get('import_dbcat')!;
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d, { id: 'e-emp', name: '사원', phys: 'EMP_M' });
    const r = h.build(d, dbcatReq(['EMP_M']), ctx);
    expect(r.review.map((x) => x.why)).toContain('same-name');
    expect(liveItems(d).views.some((x) => x.name.startsWith('가져온 테이블'))).toBe(false);
  });

  it('[F-1650] import_ddl은 그대로 — 보기 없음 · 시점 이름 ‘DDL 가져오기 전’', () => {
    const h = defaultBatchKinds().get('import_ddl')!;
    const d = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const q = dbcatReq(['EMP_M']);
    const { view: _v, ...p } = q.payload as Record<string, unknown>;
    const r = h.build(d, { ...q, kind: 'import_ddl', requestKey: batchRequestKey('import_ddl', B, 1), payload: { ...p, fileName: 'a.sql' } }, ctx);
    expect(r.checkpointLabel).toBe('DDL 가져오기 전 — a.sql');
    expect(liveItems(d).views.some((x) => x.name.startsWith('가져온 테이블'))).toBe(false);
  });
});

/* ---------------- F-1668 원본 문서 조회 기한 ---------------- */
const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_BATCH_TIMEOUT_MS: '150', COLLAB_CHECKPOINT_EVERY: '100000' });
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

describe('[F-1668] 원본 문서 조회(readExtraDocs)에 묶음의 남은 기한 · 종료 신호', () => {
  const hang = () => new Promise<never>(() => undefined);
  const storeOf = (): Store => ({
    async readTarget(areaId: string) { return areaId === AREA ? { systemCode: 'HR', state: 'edit' as const } : hang(); },
    db: { transaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn({ execute: async () => ({ rows: [] }) }) },
  }) as unknown as Store;

  it('[F-1668] 기한을 넘기면 BatchError unavailable(묶음 기한을 넘김) · 종료 신호면 바로 취소', async () => {
    const deps = { store: storeOf(), cfg, ctls: new Map(), kinds: new Map(), log: () => undefined, isShuttingDown: () => false, openDoc: async () => ({ disconnect: async () => undefined }) } as unknown as BatchDeps;
    const t0 = Date.now();
    const e = await readExtraDocs(deps, [{ areaId: OTHER, ver: 1 }], { deadline: Date.now() + 100, now: Date.now }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(BatchError);
    expect(e).toMatchObject({ code: 'unavailable', message: '묶음 기한을 넘김' });
    expect(Date.now() - t0).toBeLessThan(2_000);
    const ac = new AbortController();
    const p = readExtraDocs(deps, [{ areaId: OTHER, ver: 1 }], { deadline: Date.now() + 60_000, now: Date.now, signal: ac.signal }).catch((x: unknown) => x);
    ac.abort();
    expect(await p).toMatchObject({ code: 'unavailable', message: 'collab 종료 중 — 묶음 취소' });
    // 기한 안에 끝나면 그대로 — 없는 문서는 빠진다
    const none = { ...deps, store: { ...storeOf(), readTarget: async () => null } } as unknown as BatchDeps;
    expect((await readExtraDocs(none, [{ areaId: OTHER, ver: 1 }], { deadline: Date.now() + 1_000, now: Date.now })).size).toBe(0);
  }, 10_000);

  it('[F-1668] 대상 쓰기 차례를 잡은 채 원본 조회가 기한을 넘기면 묶음은 503 기한 오류로 끝나고 쓰기 차례가 풀린다', async () => {
    const store = storeOf();
    const d = new Document(docName(AREA, 1));
    Y.applyUpdate(d, Y.encodeStateAsUpdate(createDoc({ systemCode: 'HR', area: AREA, ver: 1 })));
    const ctl = new DocCtl(d.name, d, AREA, 1, 'HR', 'edit', store, cfg);
    ctl.attach();
    ctls.push(ctl);
    let built = false;
    const h = {
      kind: 'bulk', checkpointKind: 'before_bulk', batchKind: 'bulk',
      async replay() { return null; }, async check() { /* 없음 */ }, async businessTx() { /* 없음 */ },
      async prepareTx() { return null; },
      extraDocs: () => [{ areaId: OTHER, ver: 1 }],
      build() { built = true; return { createdIds: [], linkedRelIds: [], review: [], watch: new Map(), fileHash: null, checkpointLabel: 'x' }; },
    } as unknown as BatchKindHandler;
    const req = {
      kind: 'bulk', requestKey: `bulk:${AREA}:1:k`, baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
      actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
      payload: { label: 'l', basis: { srcSeq: 0, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [] },
    };
    const deps: BatchDeps = {
      store, cfg, ctls: new Map([[d.name, ctl]]), kinds: new Map([['bulk', h]]), log: () => undefined, isShuttingDown: () => false,
      openDoc: async () => ({ disconnect: async () => undefined }),
    } as unknown as BatchDeps;
    const t0 = Date.now();
    expect(await runBatch(deps, AREA, 1, req, null)).toMatchObject({ status: 503, body: { code: 'unavailable', message: '묶음 기한을 넘김' } });
    expect(Date.now() - t0).toBeLessThan(3_000);
    expect(built).toBe(false);
    expect(ctl.writeGate).toBeNull(); // 쓰기 차례가 풀렸다 — 다음 묶음이 바로 시작할 수 있다
    const end = await ctl.batchBegin(Date.now() + 1_000);
    end();
  }, 10_000);
});
