// T-P5-103 통합 — 실제 collab 서버(포트 0) + 내부 RPC + @hocuspocus/provider + Testcontainers Postgres(0043까지).
// 엔터티 영역 이동(D-161 이동 요청 하나 → move_out · move_in, 실패면 move_revert) · 이동 중 편집 거부 · 원본 저장 확인 · 멱등 재응답 ·
// 참조 가져오기 쓰기 검증(원본 확정본 근거) · 자동 배치 한 갱신 반영.
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { COLLAB_RPC_PATHS, COLLAB_RPC_PREFIX, defaultCheckPolicy } from '@neodb/domain';
import {
  ALL_VIEW, SCHEMA_VER, addEntity, addRelation, applyAutoLayout, createDoc, docName, entitiesMap, importRefCopies, isLive, movePath, relationsMap, setPositions,
  type RefSource,
} from '@neodb/model-doc';
import { moveFollowKind, moveInKind, moveRevertKind } from '../../src/batch/kinds/move.js';
import { BatchError, type BatchKindHandler } from '../../src/batch/types.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import { pendingMovesSql, pgMoveLocks, type MoveLease } from '../../src/batch/move-recover.js';
import { moveKeyFor } from '../../src/batch/move-run.js';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createDb } from '@neodb/db';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';
import { rememberActor, startApi, type TestApi } from '../../../api/test/integration/api.js';
import { insertSnapshot } from '../../../../packages/db/test/integration/snapshot-fixture.js';

const SECRET = 'move-5103-secret';

describe('통합: 엔터티 영역 이동 · 참조 가져오기 · 자동 배치(T-P5-103)', () => {
  let w: World;
  let srv: CollabServer;
  let secretFile: string;
  let n = 0;
  const clients: TestClient[] = [];
  /** 시험 전용 걸쇠 — 대상 넣기(move_in)의 업무 단계에서 기다린다(원본 빼기는 커밋된 뒤 · 대상 커밋 전 — 이동 중) */
  let latch: Promise<void> | null = null;
  /** 시험 전용 — 원본 빼기가 커밋된 뒤 대상 넣기 트랜잭션 전에 한 번 부른다(수정 1 TP5103-01: 권한 회수 · 판 고정을 그 사이에) */
  let beforeIn: (() => Promise<void>) | null = null;
  const latchedIn: BatchKindHandler = {
    ...moveInKind,
    async prepare() { const f = beforeIn; beforeIn = null; if (f) await f(); return undefined; },
    async businessTx(tx, req, ctx) { await moveInKind.businessTx(tx, req, ctx); if (latch) await latch; },
  };
  /** 시험 전용(수정 2 TP5103-01) — 원본 복구(move_revert)를 이 횟수만큼 잠시 실패(503)시킨다 */
  let revertFails = 0;
  const flakyRevert: BatchKindHandler = {
    ...moveRevertKind,
    async prepare() { if (revertFails > 0) { revertFails--; throw new BatchError('unavailable', {}, '시험 — 복구 잠시 실패'); } return undefined; },
  };
  const open = async (areaId: string, who = 'mod') => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: w.tok[who] }); clients.push(c); return c; };
  const lastSeq = async (areaId: string) => Number((await w.sql<{ s: string | null }>(`select max(seq) as s from model.ydoc_updates where area_id = $1 and ver = 1`, [areaId]))[0]!.s ?? 0);
  const count = async (t: string, where: string, p: unknown[]) => Number((await w.sql<{ n: string }>(`select count(*) as n from ${t} where ${where}`, p))[0]!.n);
  const sessRev = async (who: string) => Number((await w.sql<{ sess_rev: string }>(`select sess_rev from iam.users where id = $1`, [who]))[0]!.sess_rev);

  async function seed(areaId: string, doc: Y.Doc) {
    await w.sql(`insert into model.ydoc_checkpoints (area_id, ver, seq, kind, state, schema_ver) values ($1, 1, 0, 'manual', $2, $3)`, [areaId, Buffer.from(Y.encodeStateAsUpdate(doc)), SCHEMA_VER]);
  }
  /** 원본(고객 → 주문) · 대상(결제 + 고객 참조 사본) 영역 */
  async function pair() {
    const src = await w.newArea('HR', `이동원본${++n}`), tgt = await w.newArea('HR', `이동대상${n}`);
    const s = createDoc({ systemCode: 'HR', area: src, ver: 1 });
    addEntity(s, { id: 'e-cust', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true }] });
    addEntity(s, { id: 'e-ord', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'o-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }] });
    addRelation(s, { id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'o-cust', parent: 'a-no' }] });
    setPositions(s, ALL_VIEW, new Map([['e-cust', { x: 10, y: 20 }], ['e-ord', { x: 200, y: 20 }]]));
    await seed(src, s);
    const t = createDoc({ systemCode: 'HR', area: tgt, ver: 1 });
    addEntity(t, { id: 'e-pay', name: '결제', phys: 'TB_PAY' });
    addEntity(t, { id: 'e-cust', name: '고객', phys: 'TB_CUST', ref: { area: src, id: 'e-cust', ver: 1 }, attrs: [{ id: 'c-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true }] });
    await seed(tgt, t);
    return { src, tgt };
  }
  async function moveBody(src: string, tgt: string, o: { baseSeq?: number; key?: string } = {}) {
    return {
      kind: 'move', requestKey: o.key ?? `api-${++n}`, from: { areaId: src, ver: 1, baseSeq: o.baseSeq ?? await lastSeq(src) }, to: { areaId: tgt, ver: 1 }, entityId: 'e-cust',
      actor: { id: 'mod', name: '시험 mod', sessRev: await sessRev('mod') }, origin: { ip: '127.0.0.1', ua: null, requestId: null },
      audit: { act: '엔터티 영역 이동', kind: 'work', target: '고객', why: '원본 → 대상', sysCode: 'HR' },
    };
  }
  async function post(body: unknown, rpcPath = movePath(COLLAB_RPC_PREFIX)) {
    const res = await fetch(`${srv.rpcUrl}${rpcPath}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET }, body: JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null };
  }

  beforeAll(async () => {
    w = await startWorld();
    secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'collab-5103-')), 'secret');
    writeFileSync(secretFile, `${SECRET}\n`);
    srv = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '8000', COLLAB_CHECK_NEW_REFS: '1' }), () => undefined, { kinds: [latchedIn, flakyRevert] });
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[ERD-06] 이동 요청 하나 → 원본에서 빠지고 대상 참조 사본이 실체로(X-03) — change_batches move 두 행 · 감사 두 행 · 접속자 moving 알림 · 같은 키 재응답', async () => {
    const { src, tgt } = await pair();
    const a = await open(src), b = await open(tgt);
    const body = await moveBody(src, tgt);
    const r = await post(body);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ entityId: 'e-cust', replayed: false });
    await waitFor(() => !isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본에서 빠짐');
    await waitFor(() => entitiesMap(b.doc).get('e-cust')?.get('ref') === undefined, 10_000, '대상 실체');
    expect(isLive(entitiesMap(a.doc).get('e-ord'))).toBe(true);
    expect(await count('model.change_batches', `kind = 'move' and area_id = any($1::uuid[])`, [[src, tgt]])).toBe(2);
    expect(await count('audit.events', `act = '엔터티 영역 이동' and after->>'requestKey' = $1`, [body.requestKey])).toBe(2);
    expect(await count('model.ydoc_checkpoints', `area_id = $1 and label like '엔터티 영역 이동 전%'`, [src])).toBe(1);
    await waitFor(() => a.of('moving').length >= 2 && b.of('moving').length >= 2, 10_000, 'moving 알림');
    expect(a.of('moving').map((m) => m.on)).toEqual([true, false]);
    expect(b.of('moving')[0]).toMatchObject({ entity: 'e-cust', on: true });
    const again = await post(body);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ replayed: true, entityId: 'e-cust' });
    expect(await count('model.change_batches', `kind = 'move' and area_id = any($1::uuid[])`, [[src, tgt]])).toBe(2);
  });

  describe('[D-163] API에서 실제 collab으로 이동', () => {
    let api: TestApi;
    beforeAll(async () => {
      vi.stubEnv('COLLAB_RPC_URL', srv.rpcUrl!);
      vi.stubEnv('COLLAB_RPC_SECRET_FILE', secretFile);
      try {
        api = await startApi(w.appUrl);
        rememberActor(w.tok.mod!, 'mod');
      } finally { vi.unstubAllEnvs(); }
    });
    afterAll(async () => { await api?.close(); });
    const submit = (src: string, tgt: string, key: string, baseSeq = 0) => api.call('POST', `/api/v1/areas/${src}/entities/e-cust/move`, {
      cookie: w.tok.mod, body: { to: tgt, baseSeq }, headers: { 'idempotency-key': key },
    });
    const batches = (src: string, tgt: string) => w.sql<{ id: string; request_key: string }>(
      "select id, request_key from model.change_batches where kind = 'move' and area_id = any($1::uuid[]) order by request_key", [[src, tgt]]);
    const nextVersion = async (area: string) => {
      const snapshot = await insertSnapshot(w.pg.owner.pool, { areaId: area, ver: 1, by: 'mod', checkVer: defaultCheckPolicy().ver });
      await w.sql("update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1", [area, snapshot.id]);
      await w.sql("update model.model_versions set state = 'confirmed' where area_id = $1 and ver = 1", [area]);
      await w.sql("insert into model.model_versions (area_id, ver, state, base_ver) values ($1, 2, 'edit', 1)", [area]);
    };

    it('[ERD-06][D-163] 커밋 뒤 응답 유실과 두 영역 판 변경 뒤 같은 키는 처음 두 묶음과 같은 이동 결과를 돌려준다', async () => {
      const { src, tgt } = await pair();
      const key = `retry-${src}`;
      const send = fetch;
      const lost = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (...args) => {
        const committed = await send(...args);
        if (!committed.ok) return committed;
        await committed.arrayBuffer();
        throw new Error('이동 커밋 직후 연결 종료');
      });
      try {
        const first = await submit(src, tgt, key);
        // T-P6-205 F-1754(ba18017c): 커밋 뒤 응답 유실(되돌림 503 아님) = 결과 불명 → 같은 Idempotency-Key로 다시(retry same_key)
        expect([first.status, first.body.detail]).toEqual([409, { reason: 'collab_unavailable', retry: 'same_key' }]);
      } finally { lost.mockRestore(); }
      const stored = await batches(src, tgt);
      const scope = createHash('sha256').update(`mod:${key}`).digest('hex').slice(0, 32);
      const prefix = `move:i${scope}:${src}:e-cust:${tgt}:0`;
      expect(stored.map((r) => r.request_key)).toEqual([`${prefix}:in`, `${prefix}:out`]);
      for (const area of [src, tgt]) await nextVersion(area);
      const retry = await submit(src, tgt, key);
      expect(retry.status, JSON.stringify(retry.body)).toBe(200);
      expect(retry.body).toMatchObject({ fromAreaId: src, toAreaId: tgt, newEntityId: 'e-cust', cut: 1, fkToPlain: 1,
        batches: { source: stored[1]!.id, target: stored[0]!.id } });
      expect(await batches(src, tgt)).toEqual(stored);
    });

    async function reference(src: string, name: string, id = 'copy') {
      const areaId = await w.newArea('HR', name);
      const doc = createDoc({ systemCode: 'HR', area: areaId, ver: 1 });
      addEntity(doc, { id, name: '고객', phys: 'TB_CUST', ref: { area: src, id: 'e-cust', ver: 1 } });
      await seed(areaId, doc);
      doc.destroy();
      return { areaId, name };
    }

    it('[ERD-06][TP5103-12] A→B 참조 반영 중 B→C를 요청하면 제3영역이 C까지 따라간다', async () => {
      const { src, tgt } = await pair();
      const final = await w.newArea('HR', '연쇄 이동 대상');
      const ref = await reference(src, '연쇄 이동 참조');
      const client = await open(ref.areaId);
      let release!: () => void;
      const hold = new Promise<void>((resolve) => { release = resolve; });
      const follow = vi.spyOn(moveFollowKind, 'businessTx').mockImplementationOnce(() => hold);
      const first = submit(src, tgt, `chain1-${src}`);
      let second;
      try {
        await waitFor(() => follow.mock.calls.length === 1, 5000, '첫 이동 참조 저장 중');
        second = submit(tgt, final, `chain2-${src}`, 1);
        // 독립 시험 DB에서 두 번째 요청이 첫 트랜잭션의 잠금을 기다릴 때까지 겹친다.
        await vi.waitFor(async () => expect(await count('pg_locks', 'not granted', [])).toBeGreaterThan(0), { timeout: 5000 });
      } finally { release(); follow.mockRestore(); }
      const [ab, bc] = await Promise.all([first, second]);
      for (const result of [ab, bc]) {
        expect(result.status, JSON.stringify(result.body)).toBe(200);
        expect(result.body).toMatchObject({ refsFollowed: [ref], refsLater: [] });
      }
      await waitFor(() => (entitiesMap(client.doc).get('copy')?.get('ref') as { area?: string })?.area === final, 3000, 'C를 가리킴');
      expect(entitiesMap(client.doc).get('copy')!.get('ref')).toMatchObject({ area: final, id: bc.body.newEntityId });
    });

    it('[ERD-06][TP5103-12] C도 A의 참조이고 C를 먼저 잠그는 B→C가 겹쳐도 참조를 미루지 않고 C에서 실체로 바꾼다', async () => {
      const { src, tgt } = await pair();
      const other = await reference(src, '연쇄 이동 승격', 'e-cust');
      const [c, b] = [tgt, other.areaId].sort() as [string, string];
      const client = await open(c);
      const gate = Promise.withResolvers<void>();
      const insert = vi.spyOn(latchedIn, 'businessTx').mockImplementationOnce(() => gate.promise);
      const first = submit(src, b, `promote1-${src}`);
      let second;
      try {
        await waitFor(() => insert.mock.calls.length === 1, 5000, 'B에 저장 중');
        second = submit(b, c, `promote2-${src}`, 1);
        await vi.waitFor(async () => expect(await count('pg_locks', 'not granted', [])).toBeGreaterThan(0), { timeout: 5000 });
      } finally { gate.resolve(); insert.mockRestore(); }
      const [ab, bc] = await Promise.all([first, second]);
      expect([ab.status, bc.status]).toEqual([200, 200]);
      expect(ab.body).toMatchObject({ refsFollowed: [{ areaId: c }], refsLater: [] });
      expect(bc.body).toMatchObject({ newEntityId: 'e-cust', refsFollowed: [], refsLater: [] });
      await waitFor(() => entitiesMap(client.doc).get('e-cust')?.get('ref') === undefined, 3000, 'C에서 실체로 승격');
      expect(isLive(entitiesMap(client.doc).get('e-cust'))).toBe(true);
    });

    it('[ERD-06][TP5103-13] 참조 결과 감사 실패는 세 문서를 복원하고 같은 키 재시도도 500 SERVER_AUDIT_FAILED', async () => {
      const { src, tgt } = await pair();
      const ref = await reference(src, '감사 실패 참조');
      const a = await open(src), b = await open(tgt), c = await open(ref.areaId);
      const key = `audit-${src}`;
      await w.sql(`create function audit.fail_move_refs() returns trigger language plpgsql as $$
        begin if new.after->>'move' = 'refs' then raise exception '참조 결과 감사 실패'; end if; return new; end $$;
        create trigger fail_move_refs before insert on audit.events for each row execute function audit.fail_move_refs()`);
      try {
        const first = await submit(src, tgt, key);
        expect([first.status, first.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
      } finally { await w.sql('drop trigger fail_move_refs on audit.events; drop function audit.fail_move_refs()'); }
      const stored = await batches(src, tgt);
      expect(stored.map((r) => r.request_key.split(':').at(-1))).toEqual(['out', 'revert']);
      const retry = await submit(src, tgt, key);
      expect([retry.status, retry.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
      expect(await batches(src, tgt)).toEqual(stored);
      expect(await batches(tgt, ref.areaId)).toEqual([]);
      expect([await lastSeq(tgt), await lastSeq(ref.areaId)]).toEqual([0, 0]);
      await waitFor(() => a.of('batch').length === 2, 3000, '원본 되돌림');
      expect(isLive(entitiesMap(a.doc).get('e-cust'))).toBe(true);
      expect(isLive(relationsMap(a.doc).get('r-co'))).toBe(true);
      expect(entitiesMap(b.doc).get('e-cust')!.get('ref')).toMatchObject({ area: src, id: 'e-cust' });
      expect(entitiesMap(c.doc).get('copy')!.get('ref')).toMatchObject({ area: src, id: 'e-cust' });
    });

    it('[ERD-06][D-163] 제3영역의 참조는 즉시 따라가고 반영 실패는 다음으로 남는다. 응답 유실 뒤에도 같은 결과와 묶음을 유지한다', async () => {
      const { src, tgt } = await pair();
      const followed = await reference(src, '따라갈 참조'), deferred = await reference(src, '반영 도중 고정할 참조');
      const completed = await reference(src, '반영 도중 작업 완료할 참조');
      const unavailable = await reference(src, '적재 실패할 참조');
      const a = await open(followed.areaId), b = await open(deferred.areaId);
      const key = `follow-${src}`;
      beforeIn = async () => {
        await freeze(deferred.areaId, `hold-${src}`);
        await w.sql("update model.model_versions set work_st = 'done', work_rev = work_rev + 1, work_start_at = now(), work_done_at = now(), work_done_by = 'mod' where area_id = $1", [completed.areaId]);
      };
      const connect = srv.hocuspocus.openDirectConnection.bind(srv.hocuspocus);
      const load = vi.spyOn(srv.hocuspocus, 'openDirectConnection').mockImplementation(async (name, ctx) => {
        if (name === docName(unavailable.areaId, 1)) throw new Error('참조 문서 적재 실패');
        return connect(name, ctx);
      });
      const send = fetch;
      const lost = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (...args) => {
        const committed = await send(...args);
        if (!committed.ok) return committed;
        await committed.arrayBuffer();
        throw new Error('참조 처리 뒤 응답 유실');
      });
      try {
        const first = await submit(src, tgt, key);
        // T-P6-205 F-1754(ba18017c): 참조 처리 뒤 응답 유실 = 결과 불명 → retry same_key
        expect([first.status, first.body.detail]).toEqual([409, { reason: 'collab_unavailable', retry: 'same_key' }]);
      } finally { lost.mockRestore(); load.mockRestore(); beforeIn = null; }
      const main = await batches(src, tgt), refs = await batches(followed.areaId, deferred.areaId);
      expect(main).toHaveLength(2);
      expect(main.map((r) => r.request_key.split(':').at(-1))).toEqual(['in', 'out']);
      const sourceDoc = (await open(src)).doc, targetDoc = (await open(tgt)).doc;
      expect(isLive(entitiesMap(sourceDoc).get('e-cust'))).toBe(false);
      expect(isLive(entitiesMap(targetDoc).get('e-cust'))).toBe(true);
      expect(entitiesMap(targetDoc).get('e-cust')!.get('ref')).toBeUndefined();
      expect(refs.map((r) => r.request_key)).toEqual([main[1]!.request_key.replace(/:out$/, `:follow:${followed.areaId}`)]);
      await waitFor(() => (entitiesMap(a.doc).get('copy')?.get('ref') as { area?: string } | undefined)?.area === tgt, 3000, '제3영역 참조가 새 원본을 가리킴');
      expect(entitiesMap(b.doc).get('copy')!.get('ref')).toMatchObject({ area: src, id: 'e-cust' });
      await w.sql('update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null where area_id = $1', [deferred.areaId]);
      await nextVersion(followed.areaId);
      const retry = await submit(src, tgt, key);
      expect(retry.status, JSON.stringify(retry.body)).toBe(200);
      expect(retry.body).toMatchObject({ newEntityId: 'e-cust', refsFollowed: [followed],
        batches: { source: main[1]!.id, target: main[0]!.id } });
      expect(retry.body.refsLater).toHaveLength(3);
      expect(retry.body.refsLater).toEqual(expect.arrayContaining([deferred, completed, unavailable]));
      expect(await lastSeq(unavailable.areaId)).toBe(0);
      expect(await batches(completed.areaId, deferred.areaId)).toEqual([]);
      expect(await batches(src, tgt)).toEqual(main);
      expect(await batches(followed.areaId, deferred.areaId)).toEqual(refs);
      expect(entitiesMap(b.doc).get('copy')!.get('ref')).toMatchObject({ area: src });
    });

    it('[ERD-06][TP5103-15] 두 참조 중 쓰기 차례를 얻지 못한 영역만 미루고 이동과 나머지 참조를 커밋한다', async () => {
      const { src, tgt } = await pair();
      const followed = await reference(src, '반영할 참조'), deferred = await reference(src, '쓰기 대기 참조');
      const a = await open(followed.areaId), b = await open(deferred.areaId);
      const release = await srv.ctls.get(docName(deferred.areaId, 1))!.batchBegin(Date.now() + 8000);
      try {
        const result = await submit(src, tgt, `busy-${src}`);
        expect(result.status, JSON.stringify(result.body)).toBe(200);
        expect(result.body).toMatchObject({ refsFollowed: [followed], refsLater: [deferred] });
        expect([await lastSeq(src), await lastSeq(tgt), await lastSeq(followed.areaId), await lastSeq(deferred.areaId)]).toEqual([1, 1, 1, 0]);
        await waitFor(() => (entitiesMap(a.doc).get('copy')?.get('ref') as { area?: string })?.area === tgt, 3000, '참조 반영');
        expect(entitiesMap(b.doc).get('copy')!.get('ref')).toMatchObject({ area: src, id: 'e-cust' });
      } finally { release(); }
    });

    it('[ERD-06][D-163] 대상 423 뒤 고정을 풀어도 같은 키는 처음 실패를 돌려주고 묶음을 추가하지 않는다', async () => {
      const { src, tgt } = await pair();
      beforeIn = () => freeze(tgt, `freeze-${n}`).then(() => undefined);
      const key = `locked-${src}`;
      const rpcFailures: Array<{ status: number; body: unknown }> = [];
      const send = fetch;
      const observed = vi.spyOn(globalThis, 'fetch').mockImplementation(async (...args) => {
        const response = await send(...args);
        rpcFailures.push({ status: response.status, body: await response.clone().json() });
        return response;
      });
      try {
        const first = await submit(src, tgt, key);
        expect([first.status, first.body.code]).toEqual([409, 'LOCK_HELD']);
        const stored = await batches(src, tgt);
        expect(stored).toHaveLength(2);
        await w.sql('update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null where area_id = $1', [tgt]);
        await nextVersion(tgt);
        const retry = await submit(src, tgt, key);
        expect([retry.status, retry.body.code, retry.body.detail]).toEqual([first.status, first.body.code, first.body.detail]);
        expect(rpcFailures[0]).toMatchObject({ status: 423, body: { code: 'locked', step: 'in', reverted: true } });
        expect(rpcFailures).toEqual([rpcFailures[0], rpcFailures[0]]);
        expect(await batches(src, tgt)).toEqual(stored);
      } finally { observed.mockRestore(); beforeIn = null; }
    });
  });

  it('[ERD-06] 원본 저장 확인 — baseSeq가 지금 원본 순번과 다르면 409 stale(step out) · 두 문서 그대로', async () => {
    const { src, tgt } = await pair();
    const before = [await lastSeq(src), await lastSeq(tgt)];
    const r = await post(await moveBody(src, tgt, { baseSeq: 99 }));
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'stale', step: 'out', reverted: false });
    expect([await lastSeq(src), await lastSeq(tgt)]).toEqual(before);
  });

  it('[ERD-06] 이동 중(원본 빼기 커밋 뒤 · 대상 넣기 전) 원본에서 그 엔터티를 되살리는 편집은 reject moving — 다른 엔터티 편집은 저장', async () => {
    const { src, tgt } = await pair();
    const a = await open(src);
    let release!: () => void;
    latch = new Promise<void>((res) => { release = res; });
    const pending = post(await moveBody(src, tgt));
    try {
      await waitFor(() => !isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본에서 빠짐');
      await waitFor(() => a.of('moving').some((m) => m.on), 10_000, '이동 중 알림');
      a.doc.transact(() => { entitiesMap(a.doc).get('e-cust')!.delete('del'); });
      await waitFor(() => a.of('reject').length > 0, 10_000, '거부');
      expect(a.of('reject')[0]).toMatchObject({ reason: 'moving' });
    } finally {
      latch = null;
      release();
    }
    expect((await pending).status).toBe(200);
  });

  it('[ERD-06] 대상이 결재 중(423)이면 원본을 되돌리고 대상 실패를 돌려준다(reverted) — 원본 엔터티 · 관계 다시 살아남', async () => {
    const { src, tgt } = await pair();
    const a = await open(src);
    // 대상 버전을 확정 신청 고정 중으로(0009 model_versions_freeze_ck 칸 전부) — 넣기는 423 locked
    await w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now(), frozen_by = 'mod', freeze_key = 'k-5103', freeze_expires_at = now() + interval '1 hour'
      where area_id = $1 and ver = 1`, [tgt, 'a'.repeat(64)]);
    const body = await moveBody(src, tgt);
    const r = await post(body);
    expect(r.status, JSON.stringify(r.body)).toBe(423);
    expect(r.body).toMatchObject({ code: 'locked', step: 'in', reverted: true });
    expect(await post(body)).toEqual(r);
    await waitFor(() => isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본 되돌림');
    expect(await count('model.change_batches', `kind = 'move' and area_id = $1`, [src])).toBe(2); // 빼기 + 되돌리기
    expect(await count('model.change_batches', `kind = 'move' and area_id = $1`, [tgt])).toBe(0);
  });

  /* ---------- 수정 1(리뷰 1 TP5103-01 ~ 04) ---------- */
  const bumpRev = (d: number) => w.sql(`update iam.users set sess_rev = sess_rev + $1 where id = 'mod'`, [d]);
  const freeze = (area: string, key: string) => w.sql(`update model.model_versions set frozen_seq = 0, frozen_hash = $2, frozen_at = now(), frozen_by = 'mod', freeze_key = $3, freeze_expires_at = now() + interval '1 hour'
    where area_id = $1 and ver = 1`, [area, 'b'.repeat(64), key]);

  it('[ERD-06] TP5103-01 빼기 뒤 실행자 권한이 회수되면 대상 넣기는 403 — 원본은 시스템 복구로 되돌려 엔터티 · 관계가 원본에 그대로', async () => {
    const { src, tgt } = await pair();
    const a = await open(src, 'mod2');
    beforeIn = () => bumpRev(1).then(() => undefined);
    let r;
    try {
      r = await post(await moveBody(src, tgt));
    } finally {
      beforeIn = null;
      await bumpRev(-1);
    }
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(r.body).toMatchObject({ code: 'revoked', step: 'in', reverted: true });
    await waitFor(() => isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본 되돌림');
    expect(isLive(relationsMap(a.doc).get('r-co'))).toBe(true);
    expect(await count('model.change_batches', `kind = 'move' and area_id = $1`, [src])).toBe(2); // 빼기 + 되돌리기
    expect(await count('model.change_batches', `kind = 'move' and area_id = $1`, [tgt])).toBe(0);
    await waitFor(() => a.of('moving').some((m) => !m.on), 10_000, '이동 막기 풂');
  });

  it('[ERD-06] TP5103-01 빼기 뒤 원본 · 대상 판이 고정되면 대상 넣기는 423 — 원본은 판 고정을 넘어 되돌려 엔터티가 원본에 그대로', async () => {
    const { src, tgt } = await pair();
    const a = await open(src, 'mod2');
    beforeIn = async () => { await freeze(src, `k-src-${n}`); await freeze(tgt, `k-tgt-${n}`); };
    const r = await post(await moveBody(src, tgt));
    beforeIn = null;
    expect(r.status, JSON.stringify(r.body)).toBe(423);
    expect(r.body).toMatchObject({ code: 'locked', step: 'in', reverted: true });
    await waitFor(() => isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본 되돌림');
    expect(isLive(relationsMap(a.doc).get('r-co'))).toBe(true);
    expect(await count('model.change_batches', `kind = 'move' and area_id = $1`, [src])).toBe(2);
  });

  it('[ERD-06] TP5103-02 같은 키 재요청 — 본문(baseSeq · 대상)을 바꾸면 409 stale, 실행자 권한이 회수되면 재응답 전에 403', async () => {
    const { src, tgt } = await pair();
    const body = await moveBody(src, tgt);
    expect((await post(body)).status).toBe(200);
    const r1 = await post({ ...body, from: { ...body.from, baseSeq: body.from.baseSeq + 1 } });
    expect(r1.status, JSON.stringify(r1.body)).toBe(409);
    expect(r1.body).toMatchObject({ code: 'stale', step: 'out' });
    expect(String(r1.body!.message)).toMatch(/^request_key_reused/);
    const other = await pair();
    const r2 = await post({ ...body, to: { areaId: other.tgt, ver: 1 } });
    expect(r2.status).toBe(409);
    await bumpRev(1);
    try {
      const r3 = await post(body);
      expect(r3.status, JSON.stringify(r3.body)).toBe(403);
      expect(r3.body).toMatchObject({ code: 'revoked', step: 'out' });
    } finally {
      await bumpRev(-1);
    }
    expect(await count('model.change_batches', `kind = 'move' and area_id = any($1::uuid[])`, [[src, tgt, other.tgt]])).toBe(2);
  });

  it('[ERD-06] TP5103-03 이동 중 대상 참조 사본의 좌표 · 그 사본에 새로 잇는 관계, 원본의 좌표는 reject moving(양쪽 문서)', async () => {
    const { src, tgt } = await pair();
    const a = await open(src), b1 = await open(tgt, 'mod2'), b2 = await open(tgt, 'mod3');
    // 원본 빼기 커밋 뒤 · 대상 넣기 시작 전(대상 쓰기 문이 아직 열림 — 넣기 묶음 중이면 사용자 쓰기는 문 앞에서 기다린다)
    beforeIn = async () => {
      await waitFor(() => b1.of('moving').some((m) => m.on) && a.of('moving').some((m) => m.on), 10_000, '이동 중 알림');
      b1.doc.transact(() => { setPositions(b1.doc, ALL_VIEW, new Map([['e-cust', { x: 77, y: 77 }]])); });
      b2.doc.transact(() => { addRelation(b2.doc, { id: 'r-pc', from: 'e-cust', to: 'e-pay', kind: 'nonid' }); });
      a.doc.transact(() => { setPositions(a.doc, ALL_VIEW, new Map([['e-cust', { x: 55, y: 55 }]])); });
      await waitFor(() => b1.of('reject').length > 0, 10_000, '대상 좌표 거부');
      await waitFor(() => b2.of('reject').length > 0, 10_000, '대상 새 관계 거부');
      await waitFor(() => a.of('reject').length > 0, 10_000, '원본 좌표 거부');
    };
    const r = await post(await moveBody(src, tgt));
    beforeIn = null;
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    for (const c of [b1, b2, a]) expect(c.of('reject')[0]).toMatchObject({ reason: 'moving' });
    expect(await count('model.item_changes', `area_id = $1 and item_key = 'r-pc'`, [tgt])).toBe(0);
  });

  it('[ERD-06] TP5103-04 다른 시스템 영역으로는 collab도 거절 — 400 bad_request(other_system · step out) · 원본 그대로', async () => {
    const { src } = await pair();
    const fin = await w.newArea('FIN', `이동타시스템${++n}`);
    await seed(fin, createDoc({ systemCode: 'FIN', area: fin, ver: 1 }));
    const before = await lastSeq(src);
    const r = await post(await moveBody(src, fin));
    expect(r.status, JSON.stringify(r.body)).toBe(400);
    expect(r.body).toMatchObject({ code: 'bad_request', step: 'out', reverted: false });
    expect(String(r.body!.message)).toMatch(/^other_system/);
    expect(await lastSeq(src)).toBe(before);
    expect(await count('model.change_batches', `area_id = any($1::uuid[])`, [[src, fin]])).toBe(0);
  });

  /* ---------- 수정 2(재리뷰 1 TP5103-01 · 06) ---------- */
  const verRev = async (area: string) => Number((await w.sql<{ rev: string }>(`select rev from model.model_versions where area_id = $1 and ver = 1`, [area]))[0]!.rev);
  const moveRows = (area: string) => count('model.change_batches', `kind = 'move' and area_id = $1`, [area]);
  /** 서버 문서(접속자 쪽 사본이 아니라 collab이 가진 문서)에서 엔터티가 살아 있는가 */
  const srvLive = (area: string) => isLive(entitiesMap(srv.ctls.get(docName(area, 1))!.document).get('e-cust'));

  it('[ERD-06][TP5103-01] 복구 중 대기한 재요청과 복구 완료 뒤 재요청은 넣기 없이 처음 423을 재응답한다', async () => {
    const { src, tgt } = await pair();
    await open(src);
    const body = await moveBody(src, tgt);
    beforeIn = async () => { await freeze(tgt, 'retry-target'); };
    revertFails = 3;
    const first = await post(body);
    expect(first).toMatchObject({ status: 423, body: { code: 'locked', step: 'in', reverted: false } });
    const expected = { ...first, body: { ...first.body, reverted: true } };
    const gate = Promise.withResolvers<void>();
    const prepare = vi.spyOn(flakyRevert, 'prepare').mockImplementationOnce(async () => { await gate.promise; });
    const begin = vi.spyOn(srv.moveRecovery, 'begin');
    const insert = vi.spyOn(latchedIn, 'replay');
    try {
      const recovering = post(body);
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
      const concurrent = post(body);
      await vi.waitFor(() => expect(begin).toHaveBeenCalledTimes(2));
      expect(insert).toHaveBeenCalledTimes(0);
      gate.resolve();
      expect(await Promise.all([recovering, concurrent])).toEqual([expected, expected]);
      expect(await post(body)).toEqual(expected);
      expect(insert).toHaveBeenCalledTimes(0);
      expect(await moveRows(src)).toBe(2);
      expect(await moveRows(tgt)).toBe(0);
    } finally {
      gate.resolve();
      prepare.mockRestore();
      begin.mockRestore();
      insert.mockRestore();
    }
  });

  it('[ERD-06] TP5103-01 복구 3회 실패 뒤 원본 고정을 거절하고 같은 키 복구 뒤 고정을 허용한다', async () => {
    const { src, tgt } = await pair();
    await open(src);
    const body = await moveBody(src, tgt);
    beforeIn = async () => { await freeze(tgt, 'pending-target'); };
    revertFails = 3;
    const first = await post(body);
    expect(first).toMatchObject({ status: 423, body: { code: 'locked', step: 'in', reverted: false } });
    const [record] = await w.sql<{ after: Record<string, unknown> }>(`select e.after from audit.events e join model.change_batches b on e.target = b.id::text
      where b.area_id = $1 and e.result = 'failed' and e.act = '엔터티 영역 이동 복구 대기'`, [src]);
    expect(record?.after).toMatchObject({ status: 423, body: { code: 'locked' } });
    const pin = () => post({ areaId: src, ver: 1, key: 'pending-source', by: 'mod' }, COLLAB_RPC_PATHS.freeze);
    expect(await pin()).toMatchObject({ status: 200, body: { ok: false, reason: 'not_edit' } });
    expect(await count('model.ydoc_checkpoints', "area_id = $1 and kind = 'submit'", [src])).toBe(0);
    await w.sql('update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null where area_id = $1', [tgt]);
    expect(await post(body)).toEqual({ ...first, body: { ...first.body, reverted: true } });
    expect(await moveRows(tgt)).toBe(0);
    expect(await moveRows(src)).toBe(2);
    expect(srvLive(src)).toBe(true);
    expect(await pin()).toMatchObject({ status: 200, body: { ok: true, seq: await lastSeq(src) } });
  });

  it('[ERD-06] TP5103-01 복구가 3번 모두 503이면 미완료 복구로 남고(빼기 행만 · 막기 유지 — 되살리는 편집 reject moving) collab 주기 처리가 이어서 원본을 되살린다', async () => {
    const { src, tgt } = await pair();
    const a = await open(src, 'mod2');
    const b = await open(src);
    beforeIn = async () => { await freeze(tgt, `k-tgt-${n}`); };
    revertFails = 3;
    let r;
    try {
      r = await post(await moveBody(src, tgt));
    } finally {
      beforeIn = null;
      revertFails = 0;
    }
    expect(r.status, JSON.stringify(r.body)).toBe(423);
    expect(r.body).toMatchObject({ code: 'locked', step: 'in', reverted: false });
    expect(await moveRows(src)).toBe(1); // 빼기 행 = 미완료 복구 기록(이동 키 · 원본 영역 · 판 · 묶음 id)
    expect(srvLive(src)).toBe(false);
    // 복구 전 — 그 엔터티를 되살리는 편집은 막힌다(막기 기한이 지나도 — 단위 시험 keep)
    b.doc.transact(() => { entitiesMap(b.doc).get('e-cust')!.delete('del'); });
    await waitFor(() => b.of('reject').some((x) => x.reason === 'moving'), 10_000, '복구 전 편집 거부');
    expect(srvLive(src)).toBe(false);
    const res = await srv.moveRecovery.sweep(0);
    expect(res.failed).toBe(0);
    expect(res.recovered).toBeGreaterThanOrEqual(1);
    await waitFor(() => isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본 되살림');
    expect(srvLive(src)).toBe(true);
    expect(isLive(relationsMap(a.doc).get('r-co'))).toBe(true);
    expect(await moveRows(src)).toBe(2); // 빼기 + 되돌리기
    expect(await moveRows(tgt)).toBe(0);
    await waitFor(() => a.of('moving').some((m) => !m.on), 10_000, '이동 막기 풂');
    expect((await srv.moveRecovery.sweep(0)).found).toBe(0);
  });

  it('[ERD-06] TP5103-09 권한 회수 뒤 오래된 원본은 저장된 빼기를 재생하고 되돌리기 커밋 순번을 확인해야 reverted를 반환한다', async () => {
    const { src, tgt } = await pair();
    await open(src, 'mod2');
    const body = await moveBody(src, tgt);
    const ctl = srv.ctls.get(docName(src, 1))!;
    const apply = vi.spyOn(ctl, 'applyBatch').mockImplementationOnce(() => undefined);
    beforeIn = () => bumpRev(1).then(() => undefined);
    revertFails = 3;
    try {
      // F-1700: 넣기(move_in)도 계획을 저장 트랜잭션 안에서 만든다(e8ec661f · TP5403-07) — 공통 순서(tx.ts: 실행자 재검사 → 버전 상태 → 계획 · check)대로
      // 권한 회수(403 revoked)가 오래된 원본 문서의 not_moved_out(409)보다 먼저다. 되돌리기 3번 모두 503이라 미완료 복구로 남는다.
      expect(await post(body)).toMatchObject({ status: 403, body: { code: 'revoked', message: 'revoked', step: 'in', reverted: false } });
      expect(apply).toHaveBeenCalled(); // 빼기는 커밋됐지만 메모리 문서에는 반영되지 않았다
      expect(await moveRows(src)).toBe(1); // 빼기 행만 = 미완료 복구 기록
      expect(ctl.lastSeq).toBeLessThan(await lastSeq(src));
      expect(srvLive(src)).toBe(true); // 메모리에 빼기가 빠졌다
      expect(await post(body)).toMatchObject({ status: 403, body: { code: 'revoked', reverted: true } });
      expect(await count('model.change_batches b join model.ydoc_updates u on u.batch_id = b.id and u.seq = b.seq_to', "b.area_id = $1 and b.request_key like '%:revert'", [src])).toBe(1);
      expect(ctl.lastSeq).toBe(await lastSeq(src));
      expect(srvLive(src)).toBe(true);
      expect(await moveRows(tgt)).toBe(0);
    } finally {
      apply.mockRestore();
      beforeIn = null;
      revertFails = 0;
      await bumpRev(-1);
    }
  });

  it('[ERD-06] TP5103-01 권한이 회수된 실행자의 같은 키 재요청 — 권한 검사 전에 미완료 복구를 이어서 하고 원래 실패(403 · step in · reverted) · 새 이동은 여전히 403', async () => {
    const { src, tgt } = await pair();
    const a = await open(src, 'mod2');
    const body = await moveBody(src, tgt);
    beforeIn = () => bumpRev(1).then(() => undefined);
    revertFails = 3;
    let r1, r2, r3;
    try {
      r1 = await post(body);
      expect(r1.status, JSON.stringify(r1.body)).toBe(403);
      expect(r1.body).toMatchObject({ code: 'revoked', step: 'in', reverted: false });
      expect(await moveRows(src)).toBe(1);
      expect(isLive(entitiesMap(a.doc).get('e-cust'))).toBe(false);
      r2 = await post(body);
      r3 = await post({ ...body, requestKey: `api-${++n}`, from: { ...body.from, baseSeq: await lastSeq(src) } });
    } finally {
      beforeIn = null;
      revertFails = 0;
      await bumpRev(-1);
    }
    expect(r2.status, JSON.stringify(r2.body)).toBe(403);
    expect(r2.body).toMatchObject({ code: 'revoked', step: 'in', reverted: true });
    await waitFor(() => isLive(entitiesMap(a.doc).get('e-cust')), 10_000, '원본 되살림');
    expect(isLive(relationsMap(a.doc).get('r-co'))).toBe(true);
    expect(r3.status, JSON.stringify(r3.body)).toBe(403); // 새 이동은 권한 검사(빼기 403)
    expect(r3.body).toMatchObject({ step: 'out' });
    expect(await moveRows(src)).toBe(2);
    expect(await moveRows(tgt)).toBe(0);
  });

  it('[ERD-06] TP5103-06 판 고정 중 복구가 커밋되면 같은 트랜잭션에서 원본 버전 rev가 오른다(api 고정 기록 · 확정 신청 커밋의 rev 대조 → 409) — 고정이 없던 복구는 rev 그대로', async () => {
    const { src, tgt } = await pair();
    const s0 = await verRev(src), t0 = await verRev(tgt);
    beforeIn = async () => { await freeze(src, `k-src-${n}`); await freeze(tgt, `k-tgt-${n}`); };
    const r = await post(await moveBody(src, tgt));
    beforeIn = null;
    expect(r.status, JSON.stringify(r.body)).toBe(423);
    expect(r.body).toMatchObject({ step: 'in', reverted: true });
    expect(await verRev(src)).toBe(s0 + 1);
    expect(await verRev(tgt)).toBe(t0);
    const [au] = await w.sql<{ after: Record<string, unknown> }>(`select after from audit.events where after->>'move' = 'revert' and after->>'changeBatchId' = (select id::text from model.change_batches where area_id = $1 and request_key like '%:revert')`, [src]);
    expect(au?.after).toMatchObject({ freezeVoided: true });
    // (F-1615) 이 인스턴스에 고정이 보이지 않던 원본의 복구도 rev를 올린다 — 다른 인스턴스가 메모리 고정한 뒤 · 고정 칸 기록 전일 수 있어서(기록이 rev 대조로 409).
    // 감사 freezeVoided는 이 인스턴스가 본 고정만 — 여기서는 없다
    const p2 = await pair();
    const s2 = await verRev(p2.src);
    beforeIn = async () => { await freeze(p2.tgt, `k-tgt2-${n}`); };
    const r2 = await post(await moveBody(p2.src, p2.tgt));
    beforeIn = null;
    expect(r2.body).toMatchObject({ reverted: true });
    expect(await verRev(p2.src)).toBe(s2 + 1);
    const [au2] = await w.sql<{ after: Record<string, unknown> }>(`select after from audit.events where after->>'move' = 'revert' and after->>'changeBatchId' = (select id::text from model.change_batches where area_id = $1 and request_key like '%:revert')`, [p2.src]);
    expect(au2?.after).toBeDefined();
    expect(au2!.after.freezeVoided).toBeUndefined();
  });

  it('[ERD-06] F-1615 다른 인스턴스의 메모리 고정(이 인스턴스에 안 보임) 뒤 복구가 커밋되면 그 고정의 기록(rev = 고정 전 rev)은 맞지 않는다 — 복구와 고정 기록이 버전 rev로 직렬화', async () => {
    const { src, tgt } = await pair();
    const before = await verRev(src); // 다른 인스턴스의 고정이 기대하는 rev(api expectedRev)
    beforeIn = async () => { await freeze(tgt, `k-tgt3-${n}`); };
    const r = await post(await moveBody(src, tgt));
    beforeIn = null;
    expect(r.body).toMatchObject({ reverted: true });
    // api recordFreeze와 같은 조건부 기록 — rev = expectedRev가 아니면 0행(409 CONFLICT_STALE_REVISION)
    const upd = await w.sql<{ ver: number }>(`update model.model_versions set freeze_key = 'k-other', frozen_seq = 0, frozen_hash = $3, frozen_at = now(), frozen_by = 'mod', freeze_expires_at = now() + interval '1 hour'
      where area_id = $1 and ver = 1 and state = 'edit' and rev = $2 returning ver`, [src, before, 'b'.repeat(64)]);
    expect(upd).toHaveLength(0);
  });

  /** 확정본 v1이 있는 원본 영역(엔터티 e-src) */
  async function confirmedSource(): Promise<{ area: string; src: RefSource }> {
    const area = await w.newArea('HR', `참조원본${++n}`);
    const entity = { name: '코드', phys: 'TB_CD', desc: '', attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '' }] };
    const body = JSON.stringify({ entities: [{ id: 'e-src', ...entity }], relations: [], views: [], memos: [] });
    const [s] = await w.sql<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 1, 'mod', $4) returning id`,
      [area, createHash('sha256').update(area).digest('hex'), body, defaultCheckPolicy().ver]);
    await w.sql(`update model.model_versions set state = 'review', snapshot_id = $2 where area_id = $1 and ver = 1`, [area, s!.id]);
    await w.sql(`update model.model_versions set state = 'confirmed' where area_id = $1 and ver = 1`, [area]);
    return { area, src: { area, id: 'e-src', ver: 1, entity } };
  }

  it('[ERD-06] 참조 가져오기 — 원본 확정본과 같은 참조 사본은 저장, 내용을 바꾼 사본은 ref-modified로 거부', async () => {
    const { area, src } = await confirmedSource();
    const here = await w.newArea('HR', `참조대상${++n}`);
    const c = await open(here);
    expect(importRefCopies(c.doc, [{ source: src, x: 5, y: 5 }]).ok).toBe(true);
    await waitFor(() => c.lastAckSeq >= 1, 10_000, '저장');
    expect(c.of('reject')).toEqual([]);
    const here2 = await w.newArea('HR', `참조대상${++n}`);
    const d = await open(here2);
    importRefCopies(d.doc, [{ source: { ...src, entity: { ...src.entity, name: '가짜' } }, x: 0, y: 0 }]);
    await waitFor(() => d.of('reject').length > 0, 10_000, '거부');
    expect(d.of('reject')[0]).toMatchObject({ reason: 'ref-modified', issues: [{ code: 'ref-modified', path: 'entities.e-src' }] });
    expect(await lastSeq(here2)).toBe(0);
    expect(area).toBeTruthy();
  });

  it('[DG-R02] 자동 배치 — 여러 좌표가 저장 한 행(ydoc_updates 1)으로 저장되고 다른 접속자에게 같이 반영', async () => {
    const { src } = await pair();
    const a = await open(src), b = await open(src, 'mod2');
    const before = await lastSeq(src);
    expect(applyAutoLayout(a.doc, ALL_VIEW, new Map([['e-cust', { x: 0, y: 0 }], ['e-ord', { x: 300, y: 0 }]]))).toBe(2);
    await waitFor(() => a.lastAckSeq > before, 10_000, '저장');
    expect(await lastSeq(src)).toBe(before + 1);
    const pos = () => (b.doc.getMap('views').get(ALL_VIEW) as Y.Map<unknown> | undefined)?.get('pos') as Y.Map<{ x: number }> | undefined;
    await waitFor(() => pos()?.get('e-ord')?.x === 300 && pos()?.get('e-cust')?.x === 0, 10_000, '다른 접속자 반영');
  });

  // T-P6-301 수정 1 — 같은 DB를 쓰는 두 인스턴스(A = srv가 이동 실행 · B = 원본을 빼기 전부터 연 인스턴스)
  it('[ERD-06] TP6301-01 · 03 빼기 커밋 전에 원본을 연 다른 인스턴스(B)도 DB 대조로 막기를 걸어 편집을 거절하고, 나이 기준을 넘긴 B의 복구는 A가 실행 중(이동 키 잠금)인 이동을 되돌리지 않는다', async () => {
    const { src, tgt } = await pair();
    const srvB = await startCollab(w.cfg({ COLLAB_RPC_PORT: '0', COLLAB_RPC_HOST: '127.0.0.1', COLLAB_RPC_SECRET_FILE: secretFile, COLLAB_BATCH_TIMEOUT_MS: '8000', COLLAB_MOVE_HOLD_MS: '600000' }), () => undefined, { kinds: [latchedIn, flakyRevert] });
    const bc = await TestClient.open({ url: srvB.url, name: docName(src, 1), cookie: w.tok.mod });
    clients.push(bc);
    let release!: () => void;
    latch = new Promise<void>((res) => { release = res; });
    const body = await moveBody(src, tgt);
    const pending = post(body);
    try {
      expect(isLive(entitiesMap(bc.doc).get('e-cust'))).toBe(true); // B 메모리에는 빼기가 없다
      const t0 = Date.now();
      while ((await count('model.change_batches', `area_id = $1 and request_key like 'move:%:out'`, [src])) !== 1) {
        if (Date.now() - t0 > 10_000) throw new Error('A 빼기 커밋을 10초 안에 보지 못함');
        await new Promise((res) => setTimeout(res, 50));
      }
      await srvB.moveRecovery.syncHolds();
      await waitFor(() => bc.of('moving').some((m) => m.on && m.entity === 'e-cust'), 10_000, 'B 막기 알림');
      await waitFor(() => !isLive(entitiesMap(bc.doc).get('e-cust')), 10_000, 'B 문서가 DB와 맞춰짐');
      bc.doc.transact(() => { entitiesMap(bc.doc).get('e-cust')!.delete('del'); });
      await waitFor(() => bc.of('reject').length > 0, 10_000, 'B 편집 거절');
      expect(bc.of('reject')[0]).toMatchObject({ reason: 'moving' });
      // 나이 기준(0)을 넘긴 복구 — A가 이동 키 잠금을 쥐고 있어 되돌리지 않는다(막기만)
      expect(await srvB.moveRecovery.sweep(0)).toMatchObject({ recovered: 0 });
      expect(await srvB.moveRecovery.onOpen(src, 1)).toMatchObject({ recovered: 0 });
      expect(await count('model.change_batches', `area_id = $1 and request_key like 'move:%:revert'`, [src])).toBe(0);
    } finally {
      latch = null;
      release();
    }
    const r = await pending;
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await count('model.change_batches', `area_id = $1 and request_key like 'move:%:revert'`, [src])).toBe(0);
    // 넣기 커밋 뒤 B의 DB 대조가 막기를 푼다
    await srvB.moveRecovery.syncHolds();
    await waitFor(() => bc.of('moving').some((m) => !m.on && m.entity === 'e-cust'), 10_000, 'B 막기 풂');
    // 이동이 끝나 잠금이 풀렸으므로 B도 같은 키 잠금을 잡을 수 있다(재요청은 정상 재응답)
    const again = await fetch(`${srv.rpcUrl}${movePath(COLLAB_RPC_PREFIX)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-neodb-rpc-secret': SECRET }, body: JSON.stringify(body) });
    expect(again.status).toBe(200);
    bc.destroy();
    await srvB.shutdown();
  });

  it('[ERD-06] TP6301-03 pgMoveLocks(실제 Postgres) — 한 연결이 쥔 이동 키 잠금은 다른 연결이 못 잡고(null) · 기다리다 풀리면 잡는다 · TP6301-02 쪽 넘김 조회가 실행된다', async () => {
    const p1 = createDb(w.appUrl, 2).pool, p2 = createDb(w.appUrl, 2).pool;
    try {
      const l1 = pgMoveLocks(p1, 10), l2 = pgMoveLocks(p2, 10);
      const r1 = await l1.acquire('it-key', 0);
      expect(r1).not.toBeNull();
      expect(await l2.acquire('it-key', 0)).toBeNull();
      const other = await l2.acquire('other-key', 0);
      expect(other).not.toBeNull();
      await other!();
      const waiting = l2.acquire('it-key', 5_000);
      await new Promise((res) => setTimeout(res, 50));
      await r1!();
      const r2 = await waiting;
      expect(r2).not.toBeNull();
      await r2!();
      const q = new PgDialect().sqlToQuery(pendingMovesSql({ docs: [{ areaId: w.areas.hr, ver: 1 }], moveKeys: ['k'], afterId: '00000000-0000-4000-8000-000000000000' }));
      expect(await w.sql(q.sql, q.params)).toEqual([]);
    } finally {
      await p1.end();
      await p2.end();
    }
  });

  // 이 시험 컨테이너에서 해당 요청의 세션만 끊고 잠금이 풀릴 때까지 기다린다.
  async function cutMove(key: string) {
    const { rows } = await w.pg.pool.query<{ cut: boolean }>(`select pg_terminate_backend(pid, 3000) as cut from pg_locks
      where locktype = 'advisory' and granted and objsubid = 1 and database = (select oid from pg_database where datname = current_database())
      and classid = ((hashtextextended($1, 0) >> 32) & 4294967295)::oid and objid = (hashtextextended($1, 0) & 4294967295)::oid`, ['neodb:move:' + key]);
    expect(rows).toEqual([{ cut: true }]);
  }

  it('[ERD-06][TP6301-RR2-01] 마지막 확인 뒤 COMMIT 직전에 잠금 연결을 끊고 다른 세션이 같은 키를 잡으면 이전 넣기와 되돌리기는 저장되지 않는다', async () => {
    const { src, tgt } = await pair();
    const body = await moveBody(src, tgt);
    const key = moveKeyFor(body.requestKey);
    const { pool } = createDb(w.appUrl, 1);
    let next: MoveLease | null = null;
    const hook = vi.spyOn(latchedIn, 'businessTx').mockImplementationOnce(async (tx, req, ctx) => {
      await moveInKind.businessTx(tx, req, ctx);
      const execute = tx.execute.bind(tx);
      vi.spyOn(tx, 'execute').mockImplementation(((q: SQL) => {
        if (new PgDialect().sqlToQuery(q).sql !== 'commit') return execute(q);
        return (async () => {
          await cutMove(key);
          next = await pgMoveLocks(pool).acquire(key, 1000);
          return execute(q);
        })();
      }) as typeof tx.execute);
    });
    try {
      const r = await post(body);
      expect(next).not.toBeNull();
      expect(r).toMatchObject({ status: 503, body: { step: 'in', reverted: false } });
      expect(await moveRows(tgt)).toBe(0);
      expect(await moveRows(src)).toBe(1);
      expect(await lastSeq(tgt)).toBe(0);
    } finally {
      hook.mockRestore();
      await (next as MoveLease | null)?.();
      await pool.end();
      await srv.moveRecovery.sweep(0);
    }
  });

  it('[ERD-06][TP6301-RR2-02] sweep 도중 끊긴 잠금을 onOpen이 다시 잡아도 복구가 커밋되지 않고 다음 sweep만 한 번 되돌린다', async () => {
    const { src, tgt } = await pair();
    await open(src);
    const body = await moveBody(src, tgt);
    beforeIn = () => freeze(tgt, 'rr2-target').then(() => undefined);
    revertFails = 3;
    expect(await post(body)).toMatchObject({ status: 423, body: { reverted: false } });
    await w.sql(`update model.change_batches set at = now() - interval '1 hour' where area_id = $1 and kind = 'move'`, [src]);
    const gate = Promise.withResolvers<void>();
    const prepare = vi.spyOn(flakyRevert, 'prepare').mockImplementationOnce(async () => { await gate.promise; });
    const recover = vi.spyOn(srv.moveRecovery, 'recover');
    const sweep = srv.moveRecovery.sweep(0);
    try {
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
      await cutMove(moveKeyFor(body.requestKey));
      const openRecovery = srv.moveRecovery.onOpen(src, 1);
      await vi.waitFor(() => expect(recover).toHaveBeenCalledTimes(2));
      gate.resolve();
      for (const r of await Promise.all([sweep, openRecovery])) expect(r).toMatchObject({ recovered: 0, failed: 1 });
      expect(await moveRows(src)).toBe(1);
      expect(srvLive(src)).toBe(false);
      expect(await srv.moveRecovery.sweep(0)).toMatchObject({ recovered: 1, failed: 0 });
      expect(await moveRows(src)).toBe(2);
      expect(srvLive(src)).toBe(true);
    } finally {
      gate.resolve();
      prepare.mockRestore();
      recover.mockRestore();
      await sweep;
    }
  });

  it('[ERD-06][TP6301-RR2-03] 조회가 기한보다 늦게 끝나도 Postgres에 잠금이 남지 않는다', async () => {
    const { pool } = createDb(w.appUrl, 2);
    const c = await pool.connect();
    const { pid } = (await c.query('select pg_backend_pid() as pid')).rows[0];
    const query = c.query.bind(c);
    vi.spyOn(c, 'query').mockImplementationOnce(((text: string, params: unknown[]) =>
      query(text + ' from pg_sleep(0.3)', params)) as typeof c.query);
    let late: MoveLease | null = null;
    try {
      late = await pgMoveLocks({ connect: async () => c }).acquire('rr2-late', 80);
      expect(late).toBeNull();
      await vi.waitFor(async () => expect(await w.sql('select pid from pg_stat_activity where pid = $1', [pid])).toEqual([]));
      const next = await pgMoveLocks(pool).acquire('rr2-late', 0);
      expect(next).not.toBeNull();
      await next!();
    } finally {
      await late?.();
      await pool.end();
    }
  });

  it('[ERD-06] TP6301-RR1-01 쓰기 경계(실제 Postgres) — 쥔 잠금은 다른 연결의 트랜잭션에서 pg_locks로 보이고 · 잠금 연결이 끊기면(서버가 끊음) 잃음 · 프로세스 유지 · 다른 연결이 잡는다', async () => {
    const lp = createDb(w.appUrl, 2).pool;
    const { db, pool: tp } = createDb(w.appUrl, 2);
    try {
      const locks = pgMoveLocks(lp, 10);
      const lease = await locks.acquire('rr1-key', 0);
      expect(lease).not.toBeNull();
      expect(await db.transaction((tx) => lease!.held!(tx))).toBe(true);
      const other = await locks.acquire('rr1-other', 0);
      expect(await db.transaction((tx) => other!.held!(tx))).toBe(true);
      await other!();
      expect(await db.transaction((tx) => other!.held!(tx))).toBe(false);
      // 잠금 연결을 서버 쪽에서 끊는다(이 시험이 만든 연결만)
      await tp.query(`select pg_terminate_backend(pid) from pg_locks where locktype = 'advisory' and granted and objsubid = 1
        and classid = ((hashtextextended($1, 0) >> 32) & 4294967295)::oid and objid = (hashtextextended($1, 0) & 4294967295)::oid`, ['neodb:move:rr1-key']);
      await waitFor(() => lease!.lost!() === true, 5_000);
      expect(await db.transaction((tx) => lease!.held!(tx))).toBe(false);
      await lease!(); // 이미 버린 연결 — 다시 돌려주지 않는다(던지지 않음)
      const again = await locks.acquire('rr1-key', 0);
      expect(again).not.toBeNull();
      await again!();
    } finally {
      await lp.end();
      await tp.end();
    }
  });
});
