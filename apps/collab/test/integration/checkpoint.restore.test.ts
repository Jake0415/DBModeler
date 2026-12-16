// T-P2-406kc 통합 — 종류 checkpoint_restore를 실제 collab 서버(포트 0) + 내부 RPC + @hocuspocus/provider + Testcontainers Postgres(0000 ~ 0015)로.
// 가져오기 → 편집 → before_import 시점으로 선택 되돌리기 · 전체 되돌리기(남이 바꾼 항목 포함 · 다시 되돌리기) · 멱등 재응답 · 동료 편집 보호 · 종속 규칙 다름 ·
// review · 고정 · 확정 · 확정본(confirmed) 시점 · 체크포인트 stats · 기존 import · restore와 함께.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PREFIX, defaultCheckPolicy } from '@neodb/domain';
import {
  SCHEMA_VER, addEntity, addRelation, batchPath, batchRequestKey, checkpointDiff, checkpointPick, checkpointStats, createDoc, defaultPick, deleteEntity, docName, entitiesMap, relationsMap, liveItems, toSnapshot,
  parseNotice, type BatchRequest, type CheckpointRestorePayload, type Snapshot,
} from '@neodb/model-doc';
import { checkpointRestoreRequestKey, submissionOf } from '@neodb/rules';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

const SECRET = 'cp-restore-secret';
const sha = (s: string) => s.padEnd(64, '0').slice(0, 64);
const fixture = JSON.parse(readFileSync(new URL('../../../../packages/model-doc/test/fixtures/batch-import-request.json', import.meta.url), 'utf8')) as BatchRequest;

describe('통합: 작업본 시점으로 되돌리기(T-P2-406kc)', () => {
  let w: World;
  let srv: CollabServer;
  let secretFile: string;
  const clients: TestClient[] = [];
  const open = async (who: string, areaId: string, ver = 1) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, ver), cookie: w.tok[who] }); clients.push(c); return c; };
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);
  const count = async (t: string, where: string, p: unknown[]) => Number((await w.sql<{ n: string }>(`select count(*) as n from ${t} where ${where}`, p))[0]!.n);
  const lastSeq = async (areaId: string, ver = 1) => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1 and ver = $2`, [areaId, ver]))[0]!.s ?? 0);

  async function post(areaId: string, body: unknown, ver = 1) {
    const res = await fetch(`${srv.rpcUrl}${batchPath(COLLAB_RPC_PREFIX, areaId, ver)}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET, 'x-request-id': 'rid-406kc' }, body: JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }
  async function restoreReq(areaId: string, payload: CheckpointRestorePayload, o: { who?: string; baseSeq: number; idem?: string; ver?: number }): Promise<BatchRequest> {
    const who = o.who ?? 'mod', ver = o.ver ?? 1;
    return {
      kind: 'checkpoint_restore', requestKey: checkpointRestoreRequestKey(areaId, ver, who, o.idem ?? randomUUID()), baseSeq: o.baseSeq,
      expect: { importBatchId: null, importBatchRev: null }, actor: { id: who, name: `시험 ${who}`, sessRev: await sessRev(who) },
      origin: { ip: '127.0.0.1', ua: null, requestId: null },
      audit: { act: payload.mode === 'all' ? '작업본 전체 되돌리기' : '작업본 되돌리기', kind: 'work', target: `${areaId}:${ver}`, why: `시점 ${payload.label}`, sysCode: 'HR', after: { cpId: 'x' } },
      payload,
    };
  }
  const cpSource = (seq: number, cpKind: 'before_import' | 'before_restore' | 'manual' = 'before_import') => ({ kind: 'checkpoint' as const, seq, cpKind });
  async function cpSnapshot(areaId: string, seq: number, kind: string): Promise<Snapshot> {
    const [r] = await w.sql<{ state: Buffer }>(`select state from model.ydoc_checkpoints where area_id = $1 and ver = 1 and seq = $2 and kind = $3`, [areaId, seq, kind]);
    const d = new Y.Doc();
    Y.applyUpdate(d, new Uint8Array(r!.state));
    return toSnapshot(d);
  }

  /** 기존 영역(엔터티 GRD_M — seq 0 체크포인트) */
  async function existingArea(name: string) {
    const areaId = await w.newArea('HR', name);
    const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
    addEntity(doc, { id: `grd-${areaId}`, name: '직급', phys: 'GRD_M', attrs: [{ id: `grd-cd-${areaId}`, name: '직급코드', phys: 'GRD_CD', pk: true, nn: true }] });
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
    return areaId;
  }
  /** 가져오기 한 번(EMP_M) — before_import 시점을 남긴다 */
  async function doImport(areaId: string, baseSeq: number) {
    const id = randomUUID();
    const phys = `EMP_${areaId.slice(0, 8).toUpperCase()}`;
    const draft = { ver: 1, tables: [{ phys, logical: `사원 ${phys}`, desc: null, logicalAlts: [], descAlts: [], columns: [
      { phys: 'ID', logical: '아이디', t: 'VARCHAR2', len: '10', scale: null, pk: true, required: true, defaultValue: null, desc: null, fkCand: null },
    ] }] };
    const plan = { tables: [{ phys, action: 'add', revive: null }], relations: [] };
    await w.sql(`insert into intake.batches (id, kind, system_code, target, area_id, status, rev, by, file_name, file_key, file_sha256, file_bytes, base_ver, base_seq)
      values ($1, 'model_def', 'HR', 'existing_area', $2, 'ready', 1, 'mod', '정의서.xlsx', 'k', $3, 10, 1, 0)`, [id, areaId, sha(id.replace(/-/g, ''))]);
    await w.sql(`insert into intake.model_drafts (batch_id, draft_ver, draft, plan, plan_seq) values ($1, 1, $2, $3, 0)`, [id, JSON.stringify(draft), JSON.stringify(plan)]);
    const req = {
      ...fixture, requestKey: batchRequestKey('import_excel', id, 1), baseSeq,
      expect: { importBatchId: id, importBatchRev: 1, planSeq: 0 }, actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') },
      audit: { act: '모델 엑셀 가져오기', kind: 'work', target: `정의서.xlsx (${id})`, why: '시험', sysCode: 'HR', after: { batchId: id } },
      payload: { batchId: id, fileHash: 'h', fileName: '정의서.xlsx', draft, plan, otherEntities: {}, reviveEntities: {} },
    } as BatchRequest;
    const r = await post(areaId, req);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return { id, phys, seqTo: r.body!.seqTo as number, changeBatchId: r.body!.changeBatchId as string };
  }

  beforeAll(async () => {
    w = await startWorld();
    secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-406kc-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '5000' }), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[ARCH-13.1][W-5] 가져오기 → 편집 → before_import 시점으로 고른 항목 되돌리기 — 갱신 1 · before_restore(label · stats) · change_batches restore + request_key · 감사 1 · 접속자 알림 mode pick', async () => {
    const areaId = await existingArea('되돌리기-선택');
    const a = await open('mod', areaId), b = await open('mod2', areaId);
    const imp = await doImport(areaId, 0);
    const cpSeq = imp.seqTo - 1;
    await waitFor(() => liveItems(a.doc).entities.some((e) => e.phys === imp.phys), 10_000, '가져온 엔터티');
    // 가져온 뒤 편집: 직급 이름을 바꾸고 새 엔터티를 그림
    a.doc.transact(() => { entitiesMap(a.doc).get(`grd-${areaId}`)!.set('name', '직급2'); addEntity(a.doc, { id: `post-${areaId}`, name: '뒤에 그림', phys: 'POST_M' }); });
    await waitFor(() => a.lastAckSeq === imp.seqTo + 1, 10_000, '편집 저장');
    const cp = await cpSnapshot(areaId, cpSeq, 'before_import');
    const rows = checkpointDiff(cp, a.doc);
    // 가져온 EMP_M은 남기고(고르지 않음) 직급 이름 · 뒤에 그린 엔터티만 되돌린다
    const empKey = rows.find((r) => r.name.startsWith('사원'))!.key;
    // 가져오기가 만든 보기(전체 · 물리 — EMP를 놓음)는 EMP에 딸린다(목업 UX3-01): EMP를 빼고 종속 규칙으로 맞추면(화면이 체크할 때마다) 보기 행도 빠진다(T-P6-R04)
    const viewKeys = rows.filter((r) => r.kind === 'view').map((r) => r.key).sort();
    expect(viewKeys).toEqual(['V:all', 'V:phys']);
    for (const vk of viewKeys) expect(rows.find((r) => r.key === vk)).toMatchObject({ op: 'del', of: [empKey], need: [empKey] });
    const fx = checkpointPick(rows, defaultPick(rows).filter((k) => k !== empKey));
    expect(fx.dropped).toEqual(viewKeys);
    const keys = fx.keys;
    expect(keys.sort()).toEqual([`E:grd-${areaId}`, `E:post-${areaId}`]);
    const empId = empKey.slice(2);
    const empPos = (d: Y.Doc) => Object.fromEntries(liveItems(d).views.map((v) => [v.id, v.pos.find((p) => p.entity === empId) ?? null]));
    const empPos0 = empPos(a.doc);
    expect(empPos0).toEqual({ all: expect.objectContaining({ entity: empId }), phys: expect.objectContaining({ entity: empId }) });
    const base = await lastSeq(areaId);
    const audits0 = await count('audit.events', `act = '작업본 되돌리기'`, []);
    const req = await restoreReq(areaId, { source: cpSource(cpSeq), mode: 'pick', keys, label: '작업본 되돌리기 전' }, { baseSeq: base });
    const r = await post(areaId, req);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ seqFrom: base + 1, seqTo: base + 1, applied: 2, replayed: false });
    const cb = r.body!.changeBatchId as string;
    for (const c of [a, b]) {
      await waitFor(() => c.of('batch').some((n) => n.kind === 'checkpoint_restore'), 10_000, 'batch 알림');
      expect(c.of('batch').find((n) => n.kind === 'checkpoint_restore')).toEqual({ t: 'batch', kind: 'checkpoint_restore', mode: 'pick', changeBatchId: cb, seqTo: base + 1 });
      await waitFor(() => entitiesMap(c.doc).get(`grd-${areaId}`)?.get('name') === '직급', 10_000, '되돌린 이름 방송');
      expect(entitiesMap(c.doc).get(`post-${areaId}`)!.get('del')).toEqual({ at: expect.any(String), by: 'mod', grp: cb });
      expect(liveItems(c.doc).entities.some((e) => e.phys === imp.phys)).toBe(true);     // 고르지 않은 항목은 그대로
      expect(empPos(c.doc)).toEqual(empPos0);                                              // 남긴 엔터티의 보기 위치도 그대로(T-P6-R04)
    }
    expect(await lastSeq(areaId)).toBe(base + 1);
    const [cpr] = await w.sql<{ seq: string; label: string; by: string; stats: unknown }>(`select seq, label, by, stats from model.ydoc_checkpoints where area_id = $1 and kind = 'before_restore'`, [areaId]);
    expect(cpr).toEqual({ seq: String(base), label: '작업본 되돌리기 전', by: 'mod', stats: { entities: 3, attrs: 2, relations: 0 } });
    const [cbr] = await w.sql<{ kind: string; request_key: string }>(`select kind, request_key from model.change_batches where id = $1`, [cb]);
    expect(cbr).toEqual({ kind: 'restore', request_key: req.requestKey });
    expect(await count('audit.events', `act = '작업본 되돌리기'`, [])).toBe(audits0 + 1);
    const [au] = await w.sql<{ after: Record<string, unknown> }>(`select after from audit.events where after->>'changeBatchId' = $1`, [cb]);
    expect(au!.after).toMatchObject({ cpId: 'x', mode: 'pick', applied: 2, picked: 2, changeBatchId: cb, seqFrom: base + 1 });
    expect(await count('model.item_changes', 'area_id = $1 and seq = $2 and batch_id = $3', [areaId, base + 1, cb])).toBe(2);
    // before_import(묶음 공통 흐름) 시점에도 stats
    expect((await w.sql<{ stats: unknown }>(`select stats from model.ydoc_checkpoints where area_id = $1 and kind = 'before_import'`, [areaId]))[0]!.stats).toEqual({ entities: 1, attrs: 1, relations: 0 });
  });

  /** 받은 순간의 문서 상태가 DB에 저장된 순번 seq까지의 체크포인트(seq 0) · 갱신을 모두 담는가(T-P2-406s) */
  async function holdsUpTo(areaId: string, state: Uint8Array, seq: number): Promise<boolean> {
    const d = new Y.Doc();
    Y.applyUpdate(d, state);
    if (d.store.pendingStructs !== null || d.store.pendingDs !== null) return false; // 앞선 내용 없이 받은 갱신(보류)
    const snap = Y.snapshot(d);
    const cps = await w.sql<{ state: Buffer }>(`select state from model.ydoc_checkpoints where area_id = $1 and ver = 1 and seq = 0`, [areaId]);
    const ups = await w.sql<{ update: Buffer }>(`select update from model.ydoc_updates where area_id = $1 and ver = 1 and seq <= $2 order by seq`, [areaId, seq]);
    return [...cps.map((r) => r.state), ...ups.map((r) => r.update)].every((u) => Y.snapshotContainsUpdate(snap, new Uint8Array(u)));
  }
  /** 받은 seq 알림 모두 — 알림마다 첫 동기화 뒤였고 그 순간 상태가 seq까지 저장분을 담는다(TP2406s-02: 같은 순번이 다시 와도 따로 검증) */
  async function expectEverySeqHolds(c: TestClient, areaId: string): Promise<void> {
    expect(c.seqSeen.length).toBeGreaterThan(0);
    for (const [i, s] of c.seqSeen.entries()) {
      expect(s.synced, `seq 알림 ${i}(seq ${s.seq})가 첫 동기화 전에 옴`).toBe(true);
      expect(await holdsUpTo(areaId, s.state, s.seq), `seq 알림 ${i}(seq ${s.seq}) 받은 순간 저장분 누락`).toBe(true);
    }
  }

  it('[ARCH-13.1][T-P2-406s] 반영 순번 알림 — 첫 동기화 직후 = 그때 저장 순번 · 동료 편집 · 가져오기(batch) · 전체 되돌리기 뒤 Y 갱신 다음에 seq(받은 순간 그 순번까지 저장된 내용을 모두 가짐)', async () => {
    const areaId = await existingArea('반영순번');
    const grd = `grd-${areaId}`;
    const a = await open('mod', areaId);
    // 첫 동기화 직후 — 그때 저장 순번(seq 0 체크포인트만 = 0)
    await waitFor(() => a.of('seq').length > 0, 10_000, '첫 동기화 seq');
    expect(a.of('seq')[0]!.seq).toBe(await lastSeq(areaId));
    // A가 받는 순서(Y 갱신 'u' · 알림)
    const log: string[] = [];
    a.doc.on('update', () => { log.push('u'); });
    a.provider.on('stateless', ({ payload }: { payload: string }) => {
      const n = parseNotice(payload);
      if (n?.t === 'seq') log.push(`seq:${n.seq}`); else if (n) log.push(n.t);
    });
    const b = await open('mod2', areaId);
    expect(b.of('seq')[0]!.seq).toBe(0);
    // 1) 동료(B) 편집 → A는 그 Y 갱신을 받은 뒤 순번 알림
    b.doc.transact(() => { entitiesMap(b.doc).get(grd)!.set('phys', 'GRD_Y'); });
    await waitFor(() => b.lastAckSeq === 1, 10_000, 'B 저장');
    await waitFor(() => log.includes('seq:1'), 10_000, 'A seq 1');
    expect(log.indexOf('u')).toBeGreaterThanOrEqual(0);
    expect(log.indexOf('u')).toBeLessThan(log.indexOf('seq:1'));
    // 2) 가져오기(서버 묶음) → Y 갱신 → batch → seq(seqTo)
    log.length = 0;
    const imp = await doImport(areaId, 1);
    await waitFor(() => log.includes(`seq:${imp.seqTo}`), 10_000, 'A seq 가져오기');
    const iu = log.indexOf('u'), ib = log.indexOf('batch'), is = log.indexOf(`seq:${imp.seqTo}`);
    expect(iu).toBeGreaterThanOrEqual(0);
    expect(iu).toBeLessThan(ib);
    expect(ib).toBeLessThan(is);
    // 3) 전체 되돌리기 → Y 갱신 → batch(checkpoint_restore) → seq
    log.length = 0;
    const cp = await cpSnapshot(areaId, imp.seqTo - 1, 'before_import');
    const r = await post(areaId, await restoreReq(areaId, { source: cpSource(imp.seqTo - 1), mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' }, { baseSeq: await lastSeq(areaId) }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const restored = await lastSeq(areaId);
    expect(restored).toBeGreaterThan(imp.seqTo);
    await waitFor(() => log.includes(`seq:${restored}`), 10_000, 'A seq 되돌리기');
    expect(log.indexOf('u')).toBeLessThan(log.indexOf('batch'));
    expect(log.indexOf('batch')).toBeLessThan(log.indexOf(`seq:${restored}`));
    const back = new Y.Doc();
    Y.applyUpdate(back, a.seqSeen.find((s) => s.seq === restored)!.state);
    expect(checkpointDiff(cp, back)).toEqual([]); // 받은 순간 이미 시점 값
    // 4) 나중에 붙은 연결 — 첫 동기화 직후 seq = 그때 저장 순번
    const c = await open('mod3', areaId);
    await waitFor(() => c.of('seq').length > 0, 10_000, 'C 첫 seq');
    expect(c.of('seq')[0]!.seq).toBe(restored);
    // 알림마다 받은 순간 상태를 따로 검증 — A · B · C 모두(C의 첫 알림 포함, TP2406s-02)
    await expectEverySeqHolds(a, areaId);
    await expectEverySeqHolds(b, areaId);
    await expectEverySeqHolds(c, areaId);
  });

  it('[ARCH-13.1][T-P2-406s] TP2406s-01 — 등록된 새 연결의 첫 동기화 요청을 붙든 사이 동료 저장이 끝나도 그 연결의 첫 seq는 첫 동기화 뒤 · 받은 순간 그 순번까지 저장분을 담음', async () => {
    const areaId = await existingArea('반영순번-첫동기화');
    const grd = `grd-${areaId}`;
    const a = await open('mod', areaId);
    // C — 인증 · 등록(hello)은 되고 첫 SyncStep1은 붙든다
    const c = TestClient.start({ url: srv.url, name: docName(areaId, 1), cookie: w.tok.mod3, holdSync: true });
    clients.push(c);
    await waitFor(() => c.of('hello').length > 0 && c.of('state').length > 0, 10_000, 'C 등록');
    expect(c.synced).toBe(false);
    // 그 사이 동료(A) 저장 — A는 seq 1을 받는다
    a.doc.transact(() => { entitiesMap(a.doc).get(grd)!.set('phys', 'GRD_Z'); });
    await waitFor(() => a.lastAckSeq === 1, 10_000, 'A 저장');
    await waitFor(() => a.of('seq').some((n) => n.seq === 1), 10_000, 'A seq 1');
    await new Promise((res) => setTimeout(res, 200)); // C에게 보냈다면 도착할 시간
    // 첫 동기화 전에는 seq 알림이 없다
    expect(c.seqSeen).toEqual([]);
    c.releaseSync();
    await waitFor(() => c.synced && c.seqSeen.length > 0, 10_000, 'C 첫 동기화 · seq');
    expect(c.seqSeen[0]!.seq).toBe(1);
    expect(entitiesMap(c.doc).get(grd)!.get('phys')).toBe('GRD_Z');
    await expectEverySeqHolds(c, areaId);
    await expectEverySeqHolds(a, areaId);
  });

  it('[W-5] 전체 되돌리기 — 남이 바꾼 항목 포함 모두 시점 값 · 알림 mode all · 그 자체를 새 before_restore 시점에서 다시 되돌릴 수 있음', async () => {
    const areaId = await existingArea('되돌리기-전체');
    const a = await open('mod', areaId), b = await open('mod2', areaId);
    const imp = await doImport(areaId, 0);
    await waitFor(() => liveItems(b.doc).entities.some((e) => e.phys === imp.phys), 10_000, '가져옴');
    b.doc.transact(() => { entitiesMap(b.doc).get(`grd-${areaId}`)!.set('phys', 'GRD_X'); });   // 남(mod2)이 바꿈
    await waitFor(() => b.lastAckSeq === imp.seqTo + 1, 10_000, '남의 편집 저장');
    const cp = await cpSnapshot(areaId, imp.seqTo - 1, 'before_import');
    const base = await lastSeq(areaId);
    const r = await post(areaId, await restoreReq(areaId, { source: cpSource(imp.seqTo - 1), mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' }, { baseSeq: base }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await waitFor(() => a.of('batch').some((n) => n.kind === 'checkpoint_restore'), 10_000, '알림');
    expect(a.of('batch').find((n) => n.kind === 'checkpoint_restore')).toMatchObject({ mode: 'all' });
    await waitFor(() => checkpointDiff(cp, a.doc).length === 0, 10_000, "시점 값");
    expect(checkpointDiff(cp, a.doc)).toEqual([]);
    expect(checkpointDiff(cp, b.doc)).toEqual([]);
    // 다시 되돌리기 — 방금 남은 before_restore 시점으로 전체
    const again = base;
    const cp2 = await cpSnapshot(areaId, again, 'before_restore');
    const r2 = await post(areaId, await restoreReq(areaId, { source: cpSource(again, 'before_restore'), mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' }, { baseSeq: await lastSeq(areaId) }));
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);
    await waitFor(() => checkpointDiff(cp2, a.doc).length === 0, 10_000, '다시 되돌림');
    expect(entitiesMap(a.doc).get(`grd-${areaId}`)!.get('phys')).toBe('GRD_X');
  });

  it('[ARCH-13.1] 같은 requestKey 두 번 — 두 번째 replayed: true · 같은 묶음 · applied · DB 행 증가 없음', async () => {
    const areaId = await existingArea('되돌리기-멱등');
    const a = await open('mod', areaId);
    const imp = await doImport(areaId, 0);
    await waitFor(() => liveItems(a.doc).entities.length === 2, 10_000, '가져옴');
    const cp = await cpSnapshot(areaId, imp.seqTo - 1, 'before_import');
    const keys = defaultPick(checkpointDiff(cp, a.doc));
    const req = await restoreReq(areaId, { source: cpSource(imp.seqTo - 1), mode: 'pick', keys, label: '작업본 되돌리기 전' }, { baseSeq: await lastSeq(areaId), idem: 'idem-1' });
    const r1 = await post(areaId, req);
    expect(r1.status, JSON.stringify(r1.body)).toBe(200);
    const n = [await lastSeq(areaId), await count('model.change_batches', 'area_id = $1', [areaId]), await count('model.ydoc_checkpoints', 'area_id = $1', [areaId]), await count('audit.events', `after->>'changeBatchId' = $1`, [r1.body!.changeBatchId])];
    const r2 = await post(areaId, req);
    expect(r2.status).toBe(200);
    expect(r2.body).toEqual({ ...r1.body, replayed: true });
    expect([await lastSeq(areaId), await count('model.change_batches', 'area_id = $1', [areaId]), await count('model.ydoc_checkpoints', 'area_id = $1', [areaId]), await count('audit.events', `after->>'changeBatchId' = $1`, [r1.body!.changeBatchId])]).toEqual(n);
  });

  it('[ARCH-13.1] TP2406kc-06 같은 요청 키 두 요청이 겹쳐도 — 둘 다 200 · 같은 changeBatchId · applied, 한쪽만 replayed', async () => {
    const areaId = await existingArea('되돌리기-겹침');
    const a = await open('mod', areaId);
    const imp = await doImport(areaId, 0);
    await waitFor(() => liveItems(a.doc).entities.length === 2, 10_000, '가져옴');
    const cp = await cpSnapshot(areaId, imp.seqTo - 1, 'before_import');
    const keys = defaultPick(checkpointDiff(cp, a.doc));
    const req = await restoreReq(areaId, { source: cpSource(imp.seqTo - 1), mode: 'pick', keys, label: '작업본 되돌리기 전' }, { baseSeq: await lastSeq(areaId), idem: 'idem-race' });
    const n0 = await count('model.change_batches', 'area_id = $1', [areaId]);
    const [r1, r2] = await Promise.all([post(areaId, req), post(areaId, req)]);
    expect([r1.status, r2.status], JSON.stringify([r1.body, r2.body])).toEqual([200, 200]);
    expect(r1.body!.changeBatchId).toBe(r2.body!.changeBatchId);
    expect(r1.body!.applied).toBe(r2.body!.applied);
    expect([r1.body!.replayed, r2.body!.replayed].sort()).toEqual([false, true]);
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(n0 + 1);
  });

  it('[ARCH-13.1] 기준 순번 뒤 동료가 고른 항목을 고침 — 409 plan_changed + review · 문서 · DB 변화 없음(관련 없는 편집은 막지 않음)', async () => {
    const areaId = await existingArea('되돌리기-동료');
    const a = await open('mod', areaId), b = await open('mod2', areaId);
    const imp = await doImport(areaId, 0);
    await waitFor(() => liveItems(b.doc).entities.length === 2, 10_000, '가져옴');
    const cp = await cpSnapshot(areaId, imp.seqTo - 1, 'before_import');
    const emp = liveItems(a.doc).entities.find((e) => e.phys === imp.phys)!;
    const keys = [`E:${emp.id}`];
    const base = await lastSeq(areaId);
    b.doc.transact(() => { entitiesMap(b.doc).get(emp.id)!.set('desc', '동료가 고침'); });
    await waitFor(() => b.lastAckSeq === base + 1, 10_000, '동료 저장');
    const n0 = await count('model.change_batches', 'area_id = $1', [areaId]);
    const r = await post(areaId, await restoreReq(areaId, { source: cpSource(imp.seqTo - 1), mode: 'pick', keys, label: 'l' }, { baseSeq: base }));
    expect(r).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: emp.id, kind: 'entity', why: 'changed' }] } });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(n0);
    expect(await lastSeq(areaId)).toBe(base + 1);
    expect(isLiveEnt(a.doc, emp.id)).toBe(true);
    // 같은 비교를 새 기준 순번으로 다시 보내면 적용된다
    const ok = await post(areaId, await restoreReq(areaId, { source: cpSource(imp.seqTo - 1), mode: 'pick', keys: checkpointDiff(cp, a.doc).filter((x) => x.key === `E:${emp.id}`).map((x) => x.key), label: 'l' }, { baseSeq: base + 1 }));
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
  });

  it('[ARCH-13.1] TP2406kc-07 보낸 keys가 종속 규칙과 다름(되살릴 엔터티는 빼고 딸린 관계 · 속성만) — 409 review · 문서 · 저장 순번 불변', async () => {
    const areaId = await existingArea('되돌리기-종속');
    const a = await open('mod', areaId);
    const x1 = `x1-${areaId}`, x2 = `x2-${areaId}`, r12 = `r12-${areaId}`, xa = `x1a-${areaId}`;
    a.doc.transact(() => {
      addEntity(a.doc, { id: x1, name: '갑', phys: 'X1', attrs: [{ id: xa, name: '갑키', phys: 'X1_K', pk: true }] });
      addEntity(a.doc, { id: x2, name: '을', phys: 'X2' });
      addRelation(a.doc, { id: r12, from: x1, to: x2, kind: 'nonid' });
    });
    await waitFor(() => a.lastAckSeq === 1, 10_000, '저장');
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver, label) values ($1, 1, 1, 'manual', $2, $3, '이름 붙인 시점')`, [areaId, Buffer.from(Y.encodeStateAsUpdate(a.doc)), SCHEMA_VER]);
    a.doc.transact(() => { attrMap(a.doc, x1, xa).set('phys', 'X1_KEY'); });
    await waitFor(() => a.lastAckSeq === 2, 10_000, '속성 고침 저장');
    deleteEntity(a.doc, x1, { by: 'mod', at: new Date().toISOString(), grp: 'g-x' });
    await waitFor(() => a.lastAckSeq === 3, 10_000, '지움 저장');
    const cp = await cpSnapshot(areaId, 1, 'manual');
    const rows = checkpointDiff(cp, a.doc);
    expect(rows.map((r) => r.key).sort()).toEqual([`A:${x1}:${xa}`, `E:${x1}`, `R:${r12}`]);
    const n0 = await count('model.change_batches', 'area_id = $1', [areaId]);
    const before = Y.encodeStateAsUpdate(a.doc);
    const r = await post(areaId, await restoreReq(areaId, { source: cpSource(1, 'manual'), mode: 'pick', keys: [`R:${r12}`, `A:${x1}:${xa}`], label: 'l' }, { baseSeq: 3 }));
    expect(r).toMatchObject({ status: 409, body: { code: 'plan_changed', review: [{ id: r12, kind: 'relation', why: 'changed' }, { id: xa, kind: 'attr', why: 'changed' }].sort((p, q) => (p.id < q.id ? -1 : 1)) } });
    expect(await count('model.change_batches', 'area_id = $1', [areaId])).toBe(n0);
    expect(await lastSeq(areaId)).toBe(3);
    await new Promise((res) => setTimeout(res, 100));
    expect(Y.encodeStateAsUpdate(a.doc)).toEqual(before);
    expect(isLiveEnt(a.doc, x1)).toBe(false);
    // 없는 시점 = 404
    expect((await post(areaId, await restoreReq(areaId, { source: cpSource(99, 'manual'), mode: 'all', keys: [], label: 'l' }, { baseSeq: 3 }))).status).toBe(404);
  });

  it('[ARCH-13.1] TP2406kc-02 엔터티는 남기고 관계 삭제 행만 직접 고름(lone) — 200 · 관계만 지운 항목으로', async () => {
    const areaId = await existingArea('되돌리기-관계만');
    const a = await open('mod', areaId);
    const y1 = `y1-${areaId}`, y2 = `y2-${areaId}`, ry = `ry-${areaId}`;
    a.doc.transact(() => {
      addEntity(a.doc, { id: y1, name: '병', phys: 'Y1' });
      addEntity(a.doc, { id: y2, name: '정', phys: 'Y2' });
      addRelation(a.doc, { id: ry, from: y1, to: y2, kind: 'nonid' });
    });
    await waitFor(() => a.lastAckSeq === 1, 10_000, '저장');
    const cp = await cpSnapshot(areaId, 0, 'manual');
    expect(checkpointDiff(cp, a.doc).map((r) => r.key).sort()).toEqual([`E:${y1}`, `E:${y2}`, `R:${ry}`]);
    const r = await post(areaId, await restoreReq(areaId, { source: cpSource(0, 'manual'), mode: 'pick', keys: [`R:${ry}`], label: 'l' }, { baseSeq: 1 }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ applied: 1 });
    await waitFor(() => !isLiveRel(a.doc, ry), 10_000, '관계 지움 반영');
    expect([isLiveEnt(a.doc, y1), isLiveEnt(a.doc, y2)]).toEqual([true, true]);
  });

  it('[ARCH-13.1] TP2406kc-R1-01 속성이 있는 참조 사본이 시점 뒤 생겼어도 전체 되돌리기 200(쓰기 검증 ref-modified 없음)', async () => {
    const areaId = await existingArea('되돌리기-참조사본');
    const a = await open('mod', areaId);
    const rid = `ref-${areaId}`;
    a.doc.transact(() => {
      addEntity(a.doc, { id: rid, name: '참조 사본', phys: 'REF_M', ref: { area: w.areas.hr2, id: 'e-orig' }, attrs: [{ name: 'k', phys: 'K' }, { name: 'j', phys: 'J' }] });
    });
    await waitFor(() => a.lastAckSeq === 1, 10_000, '저장');
    const r = await post(areaId, await restoreReq(areaId, { source: cpSource(0, 'manual'), mode: 'all', keys: [], label: 'l' }, { baseSeq: 1 }));
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await waitFor(() => !isLiveEnt(a.doc, rid), 10_000, '참조 사본 지움 반영');
  });

  it('[ARCH-13.1] review 423 locked · 고정 중 423 · 확정 버전 409 confirmed — 공통 재검사를 그대로 탄다', async () => {
    const payload = { source: cpSource(0, 'manual'), mode: 'all' as const, keys: [], label: 'l' };
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3) on conflict do nothing`, [w.areas.review, Buffer.from(Y.encodeStateAsUpdate(createDoc({ systemCode: 'HR', area: w.areas.review, ver: 1 }))), SCHEMA_VER]);
    expect((await post(w.areas.review, await restoreReq(w.areas.review, payload, { baseSeq: 0 }))).body).toMatchObject({ code: 'locked' });
    const fz = await existingArea('되돌리기-고정');
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now(), frozen_by = 'mod', freeze_key = 'K', freeze_expires_at = now() + interval '1 hour' where area_id = $1`, [fz, sha('ab')]);
    expect((await post(fz, await restoreReq(fz, payload, { baseSeq: 0 }))).body).toMatchObject({ code: 'locked' });
    const cf = await existingArea('되돌리기-확정');
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 0, 'mod', $4) returning id`, [cf, sha('cd'), JSON.stringify({}), defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1`, [cf, s!.id]);
    expect(await post(cf, await restoreReq(cf, payload, { baseSeq: 0 }))).toMatchObject({ status: 409, body: { code: 'confirmed' } });
  });

  it('[ARCH-13.1] confirmed 시점(base_ver 확정본)으로 되돌리기 — 같은 id 유지 · 지운 항목 없이 확정본 값', async () => {
    const areaId = await w.newArea('HR', '되돌리기-확정본');
    const body = toSnapshot((() => {
      const d = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
      addEntity(d, { id: `k1-${areaId}`, name: '부서', phys: 'DEPT', attrs: [{ id: `k1a-${areaId}`, name: '부서코드', phys: 'DEPT_CD', pk: true }] });
      return d;
    })());
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 0, 'mod', $4) returning id`, [areaId, sha('ef'), JSON.stringify(submissionOf(body as never)), defaultCheckPolicy().ver]);   // 실제 저장 모양(submissionOf — schemaVer · meta 없음, TP2406kc-01)
    await w.sql(`update model.model_versions set state = 'confirmed', snapshot_id = $2 where area_id = $1 and ver = 1`, [areaId, s!.id]);
    await w.sql(`insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)`, [areaId]);
    const a = await open('mod', areaId, 2);
    await waitFor(() => liveItems(a.doc).entities.length === 1, 10_000, '확정본으로 시작');
    a.doc.transact(() => {
      entitiesMap(a.doc).get(`k1-${areaId}`)!.set('name', '부서2');
      addEntity(a.doc, { id: `k2-${areaId}`, name: '새것', phys: 'NEWT' });
    });
    await waitFor(() => a.lastAckSeq >= 1, 10_000, '저장');
    const base = await lastSeq(areaId, 2);
    const r = await post(areaId, await restoreReq(areaId, { source: { kind: 'confirmed', baseVer: 1, snapshotId: s!.id }, mode: 'all', keys: [], label: '작업본 전체 되돌리기 전' }, { baseSeq: base, ver: 2 }), 2);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await waitFor(() => checkpointDiff(body, a.doc).length === 0, 10_000, '확정본 값');
    expect(liveItems(a.doc).entities.map((e) => e.id)).toEqual([`k1-${areaId}`]);
    expect(entitiesMap(a.doc).get(`k2-${areaId}`)!.get('del')).toBeTruthy();        // 맵에 남은 제자리 지움
    // 확정본이 바뀌었다고 보내면 409 stale
    const bad = await post(areaId, await restoreReq(areaId, { source: { kind: 'confirmed', baseVer: 1, snapshotId: randomUUID() }, mode: 'all', keys: [], label: 'l' }, { baseSeq: base + 1, ver: 2 }), 2);
    expect(bad).toMatchObject({ status: 409, body: { code: 'stale' } });
    // 근거 base_ver가 사라짐(null) = 404가 아니라 409 stale(TP2406kc-08 · F-587)
    await w.sql(`update model.model_versions set base_ver = null where area_id = $1 and ver = 2`, [areaId]);
    const gone = await post(areaId, await restoreReq(areaId, { source: { kind: 'confirmed', baseVer: 1, snapshotId: s!.id }, mode: 'all', keys: [], label: 'l' }, { baseSeq: base + 1, ver: 2 }), 2);
    expect(gone).toMatchObject({ status: 409, body: { code: 'stale' } });
  });

  it('[ARCH-13.1] 체크포인트 stats — daily_first(사용자 저장 흐름) 열 값 = liveItems 수', async () => {
    const areaId = await w.newArea('HR', '되돌리기-stats');
    const a = await open('mod', areaId);
    a.doc.transact(() => { addEntity(a.doc, { name: '첫 저장', phys: 'FIRST', attrs: [{ name: 'k', phys: 'K' }] }); });
    await waitFor(() => a.lastAckSeq >= 1, 10_000, '첫 저장');
    for (let t = Date.now(); (await count('model.ydoc_checkpoints', `area_id = $1 and kind = 'daily_first'`, [areaId])) < 1;) {
      if (Date.now() - t > 10_000) throw new Error('daily_first 시간 초과');
      await new Promise((res) => setTimeout(res, 50));
    }
    const [r] = await w.sql<{ stats: unknown; state: Buffer }>(`select stats, state from model.ydoc_checkpoints where area_id = $1 and kind = 'daily_first'`, [areaId]);
    const d = new Y.Doc();
    Y.applyUpdate(d, new Uint8Array(r!.state));
    expect(r!.stats).toEqual(checkpointStats(d));
  });
});

function attrMap(doc: Y.Doc, e: string, a: string): Y.Map<unknown> {
  return (entitiesMap(doc).get(e)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(a)!;
}
function isLiveRel(doc: Y.Doc, id: string): boolean {
  const r = relationsMap(doc).get(id);
  return !!r && (r.get('del') === undefined || r.get('del') === null);
}
function isLiveEnt(doc: Y.Doc, id: string): boolean {
  const e = entitiesMap(doc).get(id);
  return !!e && (e.get('del') === undefined || e.get('del') === null);
}
