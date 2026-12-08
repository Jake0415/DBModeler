// T-P2-403b 단위 — 재검사 판정 표 · 이름 정규형 대조 · 재생 합치기(F-420) · 서버 묶음 출처 · 쓰기 문 · 유휴 내리기 재예약(F-395) ·
// 동료 편집 보호 대상 · 내부 RPC 서버(비밀 · 상태) · 설정(F-495). DB 없이(저장소는 흉내).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Document } from '@hocuspocus/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { addEntity, addRelation, canonicalize, createDoc, deleteEntity, importLowName, liveItems, type BatchRequest } from '@neodb/model-doc';
import { lowName } from '@neodb/rules';
import { dbUrlWithTimeout, loadConfig } from '../src/config.js';
import { BatchWaitError, DocCtl, replayUpdate } from '../src/doc-ctl.js';
import { judgeBatchActor } from '../src/batch/tx.js';
import { importExcelKind } from '../src/batch/kinds/import-excel.js';
import { restoreKind } from '../src/batch/kinds/restore.js';
import type { UserRow } from '../src/auth/session.js';
import type { Store, UpdateRow } from '../src/store.js';
import { readSecrets, secretMatches, startRpc, type RpcServer } from '../src/rpc/server.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const user = (o: Partial<UserRow> = {}): UserRow => ({
  id: 'u', name: '시험', sessRev: 3, status: 'active', kind: 'in', until: null, viewScope: null, pwTemp: false, roles: ['modeler'], systems: ['HR'], ...o,
});

describe('재검사 판정 표 — api recheckActor와 같은 답(T-P2-403b 권한 영향)', () => {
  const today = '2026-12-08';
  it.each([
    ['정상(담당 modeler · rev 같음)', user(), null],
    ['사용자 없음', null, 'revoked'],
    ['계정 중지', user({ status: 'stopped' }), 'revoked'],
    ['사용 기한 지남', user({ until: '2026-12-01' }), 'revoked'],
    ['세션 rev 다름(회수)', user({ sessRev: 4 }), 'revoked'],
    ['담당 시스템 아님', user({ systems: ['FIN'] }), 'forbidden'],
    ['편집 역할 없음(da)', user({ roles: ['da'] }), 'forbidden'],
    ['biz 담당', user({ roles: ['biz'] }), null],
  ] as const)('[ARCH-13.1][F-422] %s → %s', (_n, u, want) => {
    expect(judgeBatchActor(u as UserRow | null, 3, 'HR', today)).toBe(want);
  });
});

describe('이름 정규형 대조', () => {
  it('[RV-R02] model-doc importLowName = rules lowName(NFC · 앞뒤 공백 · 소문자)', () => {
    for (const s of ['EMP_M', '  Emp_M ', '각', 'ÄÖ', 'TB_사원', '']) expect(importLowName(s)).toBe(lowName(s));
  });
});

/** 흉내 저장소 — 저장 성공 · 실패를 고른다 */
function fakeStore(o: { failSaves?: number } = {}) {
  let saves = 0;
  const rows: UpdateRow[] = [];
  const store = {
    async saveBatch(_a: string, _v: number, r: readonly UpdateRow[]) { saves++; if (saves <= (o.failSaves ?? 0)) throw new Error('저장 실패(흉내)'); rows.push(...r); },
    async readUpdates() { return []; },
    async insertCheckpoint() { /* 보지 않음 */ },
    async load() { return { cp: null, ups: [] }; },
    async baseSnapshot() { return null; },
    async lastDailyFirst() { return null; },
  };
  return { store: store as unknown as Store, rows, saves: () => saves };
}
const ctls: DocCtl[] = [];
afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); vi.useRealTimers(); });
function makeCtl(store: Store, env: Record<string, string> = {}) {
  const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_CHECKPOINT_EVERY: '100000', ...env });
  const doc = new Document(`model:${AREA}:1`);
  const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfg);
  ctl.attach();
  ctls.push(ctl);
  return { ctl, doc };
}
const until = async (p: () => boolean, ms = 2000) => { const t = Date.now(); while (!p()) { if (Date.now() - t > ms) throw new Error('시간 초과'); await new Promise((r) => setTimeout(r, 5)); } };

describe('F-420 — 재생은 합쳐 한 번 적용', () => {
  it('[F-420] 하나씩 적용과 합쳐 한 번 적용의 정규화 결과가 같다 · 갱신 1000건 적재 시간', async () => {
    const src = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const cp = Y.encodeStateAsUpdate(src);
    const ups: Uint8Array[] = [];
    src.on('update', (u: Uint8Array) => ups.push(u));
    for (let i = 0; i < 1000; i++) addEntity(src, { id: `e${i}`, name: `엔터티${i}`, phys: `T_${i}`, attrs: [{ id: `a${i}`, name: '키', pk: true }] });
    const one = new Y.Doc();
    Y.applyUpdate(one, cp);
    for (const u of ups) Y.applyUpdate(one, u);
    const merged = new Y.Doc();
    Y.applyUpdate(merged, replayUpdate(cp, ups)!);
    expect(canonicalize(liveItems(merged))).toBe(canonicalize(liveItems(one)));
    expect(replayUpdate(null, [])).toBeNull();
    // DocCtl.load로 1000건 재생 시간(기준 2초 이하)
    const f = fakeStore();
    (f.store as unknown as { load: () => Promise<unknown> }).load = async () => ({ cp: { seq: 0, state: Buffer.from(cp), schemaVer: 1, at: new Date() }, ups: ups.map((u, i) => ({ seq: i + 1, update: Buffer.from(u) })) });
    const { ctl, doc } = makeCtl(f.store);
    const t0 = performance.now();
    const r = await ctl.load();
    const ms = performance.now() - t0;
    console.info(`[F-420] 갱신 1000건 재생 ${ms.toFixed(0)}ms`);
    expect(r.replayed).toBe(1000);
    expect(ctl.lastSeq).toBe(1000);
    expect(liveItems(doc).entities).toHaveLength(1000);
    expect(ms).toBeLessThan(2000);
  });
});

describe('서버 묶음 — 쓰기 문 · 출처', () => {
  it('[F-422][ARCH-13.1] batchBegin은 쓰기 문을 닫고 저장 대기열이 빈 뒤 돌아온다 · end 뒤 열린다', async () => {
    const f = fakeStore();
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1); // 대기열에 갱신 하나
    expect(ctl.writeGate).toBeNull();
    const end = await ctl.batchBegin(Date.now() + 2000);
    expect(f.rows.length).toBe(1); // 묶음 시작 전에 저장됨
    expect(ctl.pendingUpdates).toBe(0);
    const gate = ctl.writeGate;
    expect(gate).not.toBeNull();
    let passed = false;
    void gate!.then(() => { passed = true; });
    await new Promise((r) => setTimeout(r, 20));
    expect(passed).toBe(false); // 묶음 중 쓰기는 기다린다
    end();
    await until(() => passed);
    expect(ctl.writeGate).toBeNull();
  });

  it('[F-422] 저장이 기한 안에 끝나지 않으면 BatchWaitError — 문이 다시 열린다', async () => {
    const f = fakeStore({ failSaves: 1000 });
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await expect(ctl.batchBegin(Date.now() + 150)).rejects.toBeInstanceOf(BatchWaitError);
    expect(ctl.writeGate).toBeNull();
    expect(ctl.batchActive).toBe(false);
  });

  it('[F-422] 묶음은 문서마다 차례대로 — 앞 묶음이 끝나야 다음이 시작한다', async () => {
    const { ctl } = makeCtl(fakeStore().store);
    const end1 = await ctl.batchBegin(Date.now() + 2000);
    let second = false;
    const p2 = ctl.batchBegin(Date.now() + 2000).then((e) => { second = true; return e; });
    await new Promise((r) => setTimeout(r, 30));
    expect(second).toBe(false);
    end1();
    (await p2)();
    expect(second).toBe(true);
  });

  it('[F-422][ARCH-13.1] 서버 묶음 출처로 반영한 갱신은 저장 대기열에 다시 들어가지 않는다 · 순번을 앞당긴다 · batch 알림', async () => {
    const f = fakeStore();
    const { ctl, doc } = makeCtl(f.store);
    const broadcast = vi.spyOn(ctl, 'broadcast');
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const sv = Y.encodeStateVector(peer);
    addEntity(peer, { id: 'e1', name: '가져옴' });
    ctl.applyBatch(Y.encodeStateAsUpdate(peer, sv), 5, 4, { t: 'batch', kind: 'import_excel', changeBatchId: 'c', seqTo: 5 });
    await new Promise((r) => setTimeout(r, 30));
    expect(ctl.pendingUpdates).toBe(0);
    expect(f.saves()).toBe(0);
    expect(ctl.lastSeq).toBe(5);
    expect(liveItems(doc).entities.map((e) => e.id)).toEqual(['e1']);
    expect(broadcast).toHaveBeenCalledWith({ t: 'batch', kind: 'import_excel', changeBatchId: 'c', seqTo: 5 });
    expect(ctl.stats.drift).toBe(0); // 작업용 사본도 맞췄다
  });
});

describe('F-395 — 내리기 전 저장 실패 뒤 다시 내리기', () => {
  it('[F-395] 저장 재시도가 성공하고 연결이 없으면 내린다', async () => {
    const f = fakeStore({ failSaves: 2 });
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await expect(ctl.flush()).rejects.toThrow('저장 실패');
    const unload = vi.fn();
    ctl.retryUnloadWhenSaved(unload, () => true);
    await until(() => unload.mock.calls.length > 0);
    expect(f.saves()).toBe(3);
  });

  it('[F-395] 그사이 연결이 다시 생겼으면 내리지 않는다', async () => {
    const f = fakeStore({ failSaves: 1 });
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    await expect(ctl.flush()).rejects.toThrow();
    const unload = vi.fn();
    ctl.retryUnloadWhenSaved(unload, () => false);
    await until(() => f.saves() >= 2);
    await new Promise((r) => setTimeout(r, 20));
    expect(unload).not.toHaveBeenCalled();
  });

  it('[F-395] 묶음 중이면 묶음이 끝난 뒤에 판단한다(가짜 타이머)', async () => {
    vi.useFakeTimers();
    const f = fakeStore({ failSaves: 1 });
    const { ctl, doc } = makeCtl(f.store);
    doc.getMap('m').set('a', 1);
    const fl = ctl.flush().catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(1);
    expect(await fl).toBeInstanceOf(Error);
    const unload = vi.fn();
    ctl.retryUnloadWhenSaved(unload, () => true);
    const begin = ctl.batchBegin(Date.now() + 5_000);
    await vi.advanceTimersByTimeAsync(100); // 재시도 대기(10 ~ 20ms) 지나 저장 성공 — 묶음 중이라 아직 안 내림
    const end = await begin;
    expect(unload).not.toHaveBeenCalled();
    end();
    expect(unload).toHaveBeenCalledTimes(1);
  });
});

describe('동료 편집 보호 대상(watch) · 재검토', () => {
  const req = (kind: 'import_excel' | 'restore', payload: unknown): BatchRequest => ({
    kind, requestKey: 'k', baseSeq: 3, expect: { importBatchId: '00000000-0000-4000-8000-0000000000bb', importBatchRev: 1 },
    actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: '', why: '', sysCode: 'HR' }, payload,
  });
  const ctx = { areaId: AREA, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000cc', at: '2026-12-08T00:00:00.000Z' };
  const col = (phys: string, pk = false) => ({ phys, logical: phys, t: 'V', len: '5', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });

  it('[ARCH-13.1][RV-R02] import_excel — target 부모 엔터티 · 그 FK 대상 속성 · 되살릴 엔터티를 지켜보고, 부모가 사라졌거나 같은 물리명이 생겼으면 재검토', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(doc, { id: 'p', name: '부모', phys: 'P_M', attrs: [{ id: 'pk', name: '키', phys: 'K' }, { id: 'other', name: '다른', phys: 'X' }] });
    const payload = {
      batchId: '00000000-0000-4000-8000-0000000000bb', fileHash: 'h', fileName: 'f.xlsx',
      draft: { tables: [{ phys: 'C_M', logical: '자식', desc: null, logicalAlts: [], descAlts: [], columns: [col('ID', true), col('K')] }] },
      plan: { tables: [{ phys: 'C_M', action: 'add', revive: null }], relations: [{ child: 'C_M', parentKind: 'target', parentPhys: 'P_M', parentAreaId: AREA, parentEntityId: 'p', columns: [{ col: 'K', parentCol: 'K' }], status: 'new', take: true }] },
      otherEntities: {}, reviveEntities: {},
    };
    const ok = importExcelKind.build(doc, req('import_excel', payload), ctx);
    expect(ok.review).toEqual([]);
    expect([...ok.watch]).toEqual([['p', 'entity'], ['pk', 'attr']]);
    expect(ok.linkedRelIds).toHaveLength(1);
    expect(ok.checkpointLabel).toBe('엑셀 가져오기 전 — f.xlsx');
    // 같은 물리명이 생긴 문서 · 부모가 지워진 문서
    const d2 = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(d2, { id: 'p', name: '부모', phys: 'P_M', attrs: [{ id: 'pk', name: '키', phys: 'K' }] });
    addEntity(d2, { id: 'dup', name: '같은', phys: 'c_m' });
    deleteEntity(d2, 'p', { by: 'u' });
    expect(importExcelKind.build(d2, req('import_excel', payload), ctx).review).toEqual([{ id: 'dup', kind: 'entity', why: 'same-name' }, { id: 'p', kind: 'entity', why: 'gone' }]);
  });

  it('[F-427][ARCH-13.1] restore — removeIds만 지운다(alsoRemove로 넓히지 않음) · 지울 엔터티의 속성 · 이어진 관계를 지켜본다', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    addEntity(doc, { id: 'e1', name: '가져옴', attrs: [{ id: 'a1', name: '키' }] });
    addEntity(doc, { id: 'e2', name: '고친 가져옴', attrs: [{ id: 'a2', name: '키' }, { id: 'a3', name: '지울 속성' }] });
    addEntity(doc, { id: 'keep', name: '원래', attrs: [{ id: 'k1', name: '키' }] });
    addRelation(doc, { id: 'r1', from: 'keep', to: 'e1', kind: 'nonid' });
    const b = restoreKind.build(doc, req('restore', { changeBatchId: '00000000-0000-4000-8000-0000000000aa', alsoRemove: ['a3', 'e2'], removeIds: ['e1', 'a1', 'a3'] }), ctx);
    const live = liveItems(doc);
    expect(live.entities.map((e) => e.id)).toEqual(['e2', 'keep']);
    expect(live.entities.find((e) => e.id === 'e2')!.attrs.map((a) => a.id)).toEqual(['a2']);
    expect(live.relations).toEqual([]); // 지운 엔터티에 이어진 관계도 같은 grp로
    const grp = (doc.getMap('entities').get('e1') as Y.Map<unknown>).get('del') as { grp: string };
    expect(grp.grp).toBe(ctx.changeBatchId);
    expect(Object.fromEntries(b.watch)).toEqual({ e1: 'entity', a1: 'attr', a3: 'attr', r1: 'relation' });
    expect(b.whyOf!('r1')).toBe('new-relation');
    expect(b.whyOf!('e1')).toBe('changed');
  });
});

describe('내부 RPC 서버 — 비밀 · 상태(602a 계약)', () => {
  let rpc: RpcServer | null = null;
  afterEach(async () => { await rpc?.close(100); rpc = null; });
  const dir = mkdtempSync(path.join(tmpdir(), 'collab-rpc-'));
  const file = path.join(dir, 'secret');
  writeFileSync(file, 'new-secret\nold-secret\n');

  it('[F-422] 상수 시간 비교 — 교체 중 두 줄 모두 받고, 틀리거나 비거나 파일이 없으면 거짓', () => {
    expect(readSecrets(file)).toEqual(['new-secret', 'old-secret']);
    expect(secretMatches('new-secret', readSecrets(file))).toBe(true);
    expect(secretMatches('old-secret', readSecrets(file))).toBe(true);
    expect(secretMatches('nope', readSecrets(file))).toBe(false);
    expect(secretMatches('', readSecrets(file))).toBe(false);
    expect(secretMatches(undefined, readSecrets(file))).toBe(false);
    expect(readSecrets(path.join(dir, 'none'))).toEqual([]);
    expect(secretMatches('new-secret', [])).toBe(false);
  });

  it('[F-422] 405 · 401(본문 없음) · 404 · 413 · 400 · 200 · 종료 중 503 · X-Request-Id 전달', async () => {
    const seen: (string | null)[] = [];
    rpc = await startRpc({
      host: '127.0.0.1', port: 0, secretFile: file, log: () => undefined,
      routes: [{ match: (p) => (p === '/internal/v1/echo' ? {} : null), maxBytes: 64, handle: async ({ body, requestId }) => { seen.push(requestId); return { status: 200, body: { got: body } }; } }],
    });
    const url = `http://127.0.0.1:${rpc.port}/internal/v1/echo`;
    const call = (o: { method?: string; secret?: string; body?: string; url?: string }) => fetch(o.url ?? url, { method: o.method ?? 'POST', headers: { 'content-type': 'application/json', ...(o.secret ? { 'x-neodb-rpc-secret': o.secret } : {}), 'x-request-id': 'rid-1' }, ...(o.method === 'GET' ? {} : { body: o.body ?? '{}' }) });
    expect((await call({ method: 'GET', secret: 'new-secret' })).status).toBe(405);
    const r401 = await call({ secret: 'wrong' });
    expect(r401.status).toBe(401);
    expect(await r401.text()).toBe('');
    expect((await call({ secret: 'new-secret', url: `http://127.0.0.1:${rpc.port}/internal/v1/none` })).status).toBe(404);
    expect((await call({ secret: 'new-secret', body: JSON.stringify({ x: 'y'.repeat(100) }) })).status).toBe(413);
    expect((await call({ secret: 'old-secret', body: 'not json' })).status).toBe(400);
    const r = await call({ secret: 'new-secret', body: '{"a":1}' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ got: { a: 1 } });
    expect(seen).toEqual(['rid-1']);
    rpc.stopAccepting();
    expect((await call({ secret: 'new-secret' })).status).toBe(503);
  });
});

describe('설정(F-495)', () => {
  it('[F-495] 기한 값은 int4 범위 안이어야 한다 — 넘으면 설정을 읽을 때 거부', () => {
    expect(() => loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_DB_STATEMENT_TIMEOUT_MS: '2147483648' })).toThrow('COLLAB_DB_STATEMENT_TIMEOUT_MS');
    expect(() => loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_BATCH_TIMEOUT_MS: '99999999999' })).toThrow('COLLAB_BATCH_TIMEOUT_MS');
    const c = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_AUTH_VERIFY_TIMEOUT_MS: '7000' });
    expect(c).toMatchObject({ loadTimeoutMs: 7000, batchTimeoutMs: 15_000, maxBatchBytes: 32 * 1024 * 1024, rpcPort: 4321, rpcSecretFile: '/run/secrets/collab_rpc' });
  });

  it('[F-495] statement_timeout은 연결 시작 매개변수로 — 기존 options를 남기고 범위 밖은 거부', () => {
    expect(new URL(dbUrlWithTimeout('postgres://u:p@h:5432/d', 15000)).searchParams.get('options')).toBe('-c statement_timeout=15000');
    expect(new URL(dbUrlWithTimeout('postgres://u:p@h:5432/d?options=-c%20search_path%3Dx', 10)).searchParams.get('options')).toBe('-c search_path=x -c statement_timeout=10');
    expect(() => dbUrlWithTimeout('postgres://h/d', 0)).toThrow();
    expect(() => dbUrlWithTimeout('postgres://h/d', 2 ** 31)).toThrow();
  });
});
