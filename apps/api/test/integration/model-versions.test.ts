import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import * as Y from 'yjs';
import { appendTypeLog, readRulePolicy, readTypeRuleVer, saveRulePolicy, schema } from '@neodb/db';
import {
  COLLAB_RPC_PATHS, COLLAB_RPC_SECRET_HEADER, decodeModelVersionStateNotice, defaultCheckPolicy, defaultPolicyBody,
  type ModelUnfreezeReason, type ModelVersionStateNotice, type Role,
} from '@neodb/domain';
import { addEntity, entitiesMap, initDoc, setAttrStd, toSnapshot, attrsOf, physSnapshotOf, reflectToPhys } from '@neodb/model-doc';
import { snapshotHash } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { NEXT_VERSION_ACT, freezeKeyOf, freezeOwnerOf } from '../../src/model-versions/model-versions.service.js';
import { countRefs } from '../../src/dict/dict-refs.sql.js';
import { PW, addUser,appUrl, startApi, until, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P2-602 통합 — 확정 신청(고정 → 검증 → 커밋) · 사본 조회(열람 범위 · F-449) · 제출 사본 항목 · 승인 재검사(§13.3) · 다음 작업 버전 · 참조자 후보 · 결재 상세 모델 칸(F-519).
 * collab은 **가짜 내부 RPC 서버**(이 파일 안 HTTP — @neodb/domain collab-rpc 경로 · 비밀 헤더 · 응답 형 그대로)가 대신한다: freeze는 DB의 마지막 갱신 순번을 고정 순번으로,
 * 그 순번까지 다시 만든 문서의 rules snapshotHash를 해시로 돌려준다(602c와 같은 계약). 실제 collab 연동은 602c 병합 뒤 따로.
 * 모델 내용은 model.ydoc_updates에 Y 갱신을 직접 넣어 만든다. 지금 model-doc 사본에는 표준 표시(s)가 없어 NA 규칙 이름(등록일시 · 수정일시)만 통과한다(보고).
 */
const DI = schema.docItems;
const D = schema.documents, H = schema.docHistory, O = schema.outboxEvents, AE = schema.auditEvents, MV = schema.modelVersions, SNAP = schema.snapshots, UA = schema.userAreas, UR = schema.userRoles;
type Method = 'GET' | 'POST' | 'PATCH';
interface MkUser { roles: Role[]; systems: string[] }
const ACCOUNTS: Record<string, MkUser> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tbiz2: { roles: ['biz'], systems: ['ERP'] },
  tview: { roles: [], systems: [] },
  tother: { roles: ['modeler'], systems: ['RQMS'] },
};
const SECRET = 'rpc-secret-602';

/* ---------- 가짜 collab RPC ---------- */
type Mode = 'ok' | 'hang' | 'badHash';
interface Call { op: 'freeze' | 'unfreeze'; key: string; area: string; ver: number; reason?: ModelUnfreezeReason; idleInTx: number }

describe('통합: 확정 신청 · 모델 버전(T-P2-602)', () => {
  let pg: TestPg;
  let api: TestApi;
  let listener: PoolClient;
  let rpc: Server;
  let mode: Mode = 'ok';
  /** freeze 응답 전에 기다릴 것(동시 신청 순서 고정 — TPG6F10-03) */
  let freezeGate: ((key: string) => Promise<void>) | null = null;
  const calls: Call[] = [];
  const frozen = new Map<string, { key: string; seq: number; at: string; hash: string }>();
  const notes: ModelVersionStateNotice[] = [];
  const ck: Record<string, string> = {};
  let eHr = '', ePay = '', eRq = '';

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; key?: string; ifMatch?: number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key) headers['idempotency-key'] = o.key;
    else if (method === 'POST' && url.startsWith('/systems')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }

  /** 그 버전 문서 — 갱신 전부 재생(체크포인트 없음) */
  async function replay(area: string, ver: number, upTo = Number.MAX_SAFE_INTEGER): Promise<Y.Doc> {
    const { rows } = await pg.owner.pool.query<{ update: Buffer }>('select update from model.ydoc_updates where area_id = $1 and ver = $2 and seq <= $3 order by seq', [area, ver, upTo]);
    const doc = new Y.Doc();
    if (rows.length) Y.applyUpdate(doc, Y.mergeUpdates(rows.map((r) => new Uint8Array(r.update))));
    return doc;
  }
  async function maxSeq(area: string, ver: number): Promise<number> {
    const { rows } = await pg.owner.pool.query<{ n: number }>('select coalesce(max(seq), 0)::int as n from model.ydoc_updates where area_id = $1 and ver = $2', [area, ver]);
    return rows[0]!.n;
  }
  /** 작업본 편집 = 갱신 한 행(collab 내구 저장 흉내) — 새 순번 */
  async function edit(area: string, ver: number, fn: (doc: Y.Doc) => void): Promise<number> {
    const doc = await replay(area, ver);
    const sv = Y.encodeStateVector(doc);
    fn(doc);
    const seq = (await maxSeq(area, ver)) + 1;
    await pg.owner.pool.query('insert into model.ydoc_updates (area_id, ver, seq, update) values ($1, $2, $3, $4)', [area, ver, seq, Buffer.from(Y.encodeStateAsUpdate(doc, sv))]);
    return seq;
  }
  /** 통과하는 모델(NA 규칙 이름 속성 · PK · 정의) */
  const goodModel = (area: string, ver: number) => (doc: Y.Doc) => {
    initDoc(doc, { systemCode: 'ERP', area, ver });
    addEntity(doc, { id: 'e1', name: '사원정보', phys: 'TB_EMP', desc: '사원의 기본 정보를 담는 엔터티', attrs: [
      { id: 'a1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시' },
      { id: 'a2', name: '수정일시', phys: 'MDFCN_DT', type: 'D', desc: '행을 수정한 일시' },
    ] });
  };
  const verRow = async (area: string, ver = 1) => (await pg.db.select().from(MV).where(and(eq(MV.areaId, area), eq(MV.ver, ver))))[0]!;
  const snapCount = async (area: string) => Number((await pg.db.select({ n: sql<number>`count(*)` }).from(SNAP).where(eq(SNAP.areaId, area)))[0]!.n);
  const docCount = async (area: string) => Number((await pg.db.select({ n: sql<number>`count(*)` }).from(D).where(eq(D.area, area)))[0]!.n);
  const unfreezes = (area: string) => calls.filter((c) => c.op === 'unfreeze' && c.area === area).map((c) => c.reason);
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 10)); };
  const submit = (who: string, area: string, ver: number, body: Record<string, unknown>, key = `k-${randomUUID()}`) => req('POST', `/areas/${area}/versions/${ver}/submit`, { who, key, body });
  const body = async (area: string, ver = 1, extra: Record<string, unknown> = {}) => ({ expectedRev: Number((await verRow(area, ver)).rev), expectedSeq: await maxSeq(area, ver), title: '모델 확정', why: '1차 확정 신청', ...extra });

  const mkArea = async (name: string, code = 'ERP') => {
    const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    // 가짜 collab RPC 서버 — 공유 비밀 · 경로 · 응답 형은 domain collab-rpc 그대로
    rpc = createServer((rq, rs: ServerResponse) => {
      let raw = '';
      rq.on('data', (c) => { raw += c; });
      rq.on('end', async () => {
        const send = (st: number, b?: unknown) => { rs.writeHead(st, { 'content-type': 'application/json' }); rs.end(b === undefined ? '' : JSON.stringify(b)); };
        if (rq.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] !== SECRET) return send(401);
        const b = JSON.parse(raw) as { areaId: string; ver: number; key: string; reason?: ModelUnfreezeReason };
        const { rows } = await pg.owner.pool.query<{ n: number }>("select count(*)::int as n from pg_stat_activity where datname = current_database() and state like 'idle in transaction%'");
        const op = rq.url === COLLAB_RPC_PATHS.freeze ? 'freeze' : 'unfreeze';
        calls.push({ op, key: b.key, area: b.areaId, ver: b.ver, ...(b.reason ? { reason: b.reason } : {}), idleInTx: rows[0]!.n });
        const id = `${b.areaId}:${b.ver}`;
        if (op === 'unfreeze') {
          // 602c FreezeService.unfreeze와 같게(F-566) — 버전 행부터 읽는다: 없으면 not_found(메모리 고정이 남아 있어도)
          const u = await pg.owner.pool.query<{ freeze_key: string | null; frozen_seq: string | null }>('select freeze_key, frozen_seq from model.model_versions where area_id = $1 and ver = $2', [b.areaId, b.ver]);
          if (!u.rows[0]) return send(200, { ok: false, reason: 'not_found' });
          const f = frozen.get(id);
          if (!f) {
            // 602c — 메모리 고정이 없으면 DB 칸으로 답한다(칸 비우기는 API 몫)
            const k = u.rows[0].freeze_key;
            if (k === null) return send(200, { ok: false, reason: 'not_frozen' });
            if (k !== b.key) return send(200, { ok: false, reason: 'key_mismatch' });
            return send(200, { ok: true, seq: Number(u.rows[0]!.frozen_seq), at: new Date().toISOString() });
          }
          if (f.key !== b.key) return send(200, { ok: false, reason: 'key_mismatch' });
          frozen.delete(id);
          return send(200, { ok: true, seq: f.seq, at: new Date().toISOString() });
        }
        if (freezeGate) await freezeGate(b.key);
        if (mode === 'hang') return; // 응답하지 않음 — API 시간 제한(10초)
        const readV = () => pg.owner.pool.query<{ state: string; freeze_key: string | null; frozen_seq: string | null; frozen_hash: string | null; frozen_at: Date | null; expired: boolean }>(
          'select state, freeze_key, frozen_seq, frozen_hash, frozen_at, (frozen_seq is not null and freeze_expires_at <= now()) as expired from model.model_versions where area_id = $1 and ver = $2', [b.areaId, b.ver]);
        let v = await readV();
        if (!v.rows[0]) return send(200, { ok: false, reason: 'not_found' });
        if (v.rows[0].state !== 'edit') return send(200, { ok: false, reason: 'not_edit' });
        // 602c(F-566) — 만료된 고정 칸은 먼저 만료 정리(store.releaseExpired: 같은 key · 만료일 때만 칸 비우기 + rev +1) 뒤 다시 읽는다. 메모리 고정도 DB를 따른다
        if (v.rows[0].expired) {
          await pg.owner.pool.query(`update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null, freeze_key = null, freeze_expires_at = null,
            rev = rev + 1, updated_at = now() where area_id = $1 and ver = $2 and state = 'edit' and freeze_key = $3 and freeze_expires_at < now()`, [b.areaId, b.ver, v.rows[0].freeze_key]);
          v = await readV();
          if (!v.rows[0]) return send(200, { ok: false, reason: 'not_found' });
          if (v.rows[0].state !== 'edit') return send(200, { ok: false, reason: 'not_edit' });
        }
        // 602c(실제 collab과 맞춤) — DB 고정 칸이 있으면 그것이 근거: 다른 key면 frozen_other_key, 같은 key면 그 값(멱등 · 메모리 고정의 key도 DB로 맞춤 — setFreeze)
        const row = v.rows[0];
        if (row.freeze_key !== null) {
          if (row.freeze_key !== b.key) return send(200, { ok: false, reason: 'frozen_other_key' });
          const fromDb = { key: b.key, seq: Number(row.frozen_seq), at: new Date(row.frozen_at!).toISOString(), hash: row.frozen_hash! };
          frozen.set(id, fromDb);
          return send(200, { ok: true, seq: fromDb.seq, at: fromDb.at, hash: fromDb.hash });
        }
        // 메모리 고정은 DB를 따른다(602c — 반려 · 회수 NOTIFY 뒤 해제): DB 칸이 비었고 상태가 edit이면 옛 고정은 풀린 것
        if (frozen.get(id) && frozen.get(id)!.key !== b.key && v.rows[0].freeze_key === null) frozen.delete(id);
        const cur = frozen.get(id);
        if (cur && cur.key !== b.key) return send(200, { ok: false, reason: 'frozen_other_key' });
        if (cur) return send(200, { ok: true, ...cur });
        const seq = await maxSeq(b.areaId, b.ver);
        const hash = mode === 'badHash' ? 'e'.repeat(64) : snapshotHash(toSnapshot(await replay(b.areaId, b.ver, seq)));
        const f = { key: b.key, seq, at: new Date().toISOString(), hash };
        frozen.set(id, f);
        return send(200, { ok: true, seq, at: f.at, hash });
      });
    });
    await new Promise<void>((r) => rpc.listen(0, '127.0.0.1', () => r()));
    const addr = rpc.address();
    const dir = mkdtempSync(join(tmpdir(), 'neodb-602-'));
    writeFileSync(join(dir, 'secret'), `${SECRET}\n`);
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
    process.env.COLLAB_RPC_SECRET_FILE = join(dir, 'secret');
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    const r0 = await api.login('tadm', PW);
    ck.tadm = r0.cookie!;
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    eHr = await mkArea('인사관리');
    ePay = await mkArea('급여');
    eRq = await mkArea('요구사항', 'RQMS');
    // 외주 모델러 — 조회 범위 = 담당 시스템만(범위 밖 403 시험)
    await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tother'));
    await pg.owner.db.insert(UA).values({ userId: 'tbiz', areaId: eHr, by: 'tadm' });
    listener = await pg.pool.connect();
    listener.on('notification', (m) => { const n = m.payload ? decodeModelVersionStateNotice(m.payload) : null; if (n) notes.push(n); });
    await listener.query('listen model_version_state');
  });

  afterAll(async () => {
    listener?.release();
    await api?.close();
    rpc?.closeAllConnections();
    await new Promise((r) => rpc?.close(r));
    await pg?.stop();
    delete process.env.COLLAB_RPC_URL;
    delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  let docId = '', snapId = '', snapHash = '', firstKey = '';

  describe('확정 신청(modelVersionsSubmit)', () => {
    it('[ARCH-13.1] 정상 신청 → 201 · 사본 1행 · 결재 문서(type model · 결재선 da → biz → final) · 버전 review · 고정 칸 비움 · outbox · NOTIFY frozen · review · RPC 때 열린 트랜잭션 0', async () => {
      await edit(eHr, 1, goodModel(eHr, 1));
      const seq = await maxSeq(eHr, 1);
      firstKey = `k-${randomUUID()}`;
      const r = await submit('tmod', eHr, 1, await body(eHr), firstKey);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ frozenSeq: seq });
      expect(r.body.snapshotHash).toMatch(/^sha256:[0-9a-f]{64}$/);
      docId = r.body.docId as string; snapId = r.body.snapshotId as string; snapHash = (r.body.snapshotHash as string).slice(7);
      expect(r.headers.location).toBe(`/api/v1/approvals/${docId}`);
      expect(snapHash).toBe(snapshotHash(toSnapshot(await replay(eHr, 1, seq))));
      const [s] = await pg.db.select().from(SNAP).where(eq(SNAP.id, snapId));
      expect(s).toMatchObject({ areaId: eHr, ver: 1, hash: snapHash, seq, origin: 'submit', checkVer: defaultCheckPolicy().ver, baseVer: null, baseHash: null, by: 'tmod' });
      const [d] = await pg.db.select().from(D).where(eq(D.id, docId));
      expect(d).toMatchObject({ type: 'model', step: 'da', line: ['da', 'biz', 'final'], systemCode: 'ERP', area: eHr, modelVer: 1, req: 'tmod', snapshotId: snapId, snapshotHash: snapHash });
      expect(d!.submitMeta).toMatchObject({ v: 1, check: { block: 0, rulesVer: defaultCheckPolicy().ver }, diffCount: null });
      // BH-model-535 — 묶음(struct · std · name · sync)별 { block, warn } · 묶음 합 = 합계(F-734)
      const chk = (d!.submitMeta as { check: Record<string, { block: number; warn: number }> & { block: number; warn: number } }).check;
      for (const g of ['struct', 'std', 'name', 'sync']) expect(chk[g], g).toEqual({ block: expect.any(Number), warn: expect.any(Number) });
      expect(['struct', 'std', 'name', 'sync'].reduce((n, g) => n + chk[g]!.block, 0)).toBe(chk.block);
      expect(['struct', 'std', 'name', 'sync'].reduce((n, g) => n + chk[g]!.warn, 0)).toBe(chk.warn);
      // BH-ddl-027 — 사본에 제출 당시 시스템 스키마
      expect(s!.schemaName).toBe('erp');
      const v = await verRow(eHr);
      expect(v).toMatchObject({ state: 'review', snapshotId: snapId, frozenSeq: null, freezeKey: null, frozenHash: null, freezeExpiresAt: null });
      expect((await pg.db.select({ act: H.act }).from(H).where(eq(H.docId, docId))).map((h) => h.act)).toEqual(['submit']);
      const ob = await pg.db.select({ payload: O.payload }).from(O).where(eq(O.bizKey, `appr:${docId}:1:notify`));
      expect(ob[0]!.payload).toMatchObject({ docId, act: 'submit', to: 'da', req: 'tmod' });
      expect((await pg.db.select({ act: AE.act }).from(AE).where(eq(AE.act, '확정 신청'))).length).toBe(1);
      await settle();
      expect(notes.filter((n) => n.areaId === eHr).map((n) => [n.event, n.state])).toEqual([['frozen', 'edit'], ['review', 'review']]);
      expect(notes.find((n) => n.event === 'review')).toMatchObject({ seq, hash: snapHash, docId });
      const fc = calls.filter((c) => c.area === eHr);
      expect(fc.map((c) => c.op)).toEqual(['freeze']);
      expect(fc[0]!.idleInTx).toBe(0);
    });

    it('[ARCH-13.1][TP2601-03] 같은 키 재시도 = 같은 201 본문(업무 다시 안 함) · 같은 키 다른 본문 = 409 CONFLICT_DUPLICATE', async () => {
      const again = await submit('tmod', eHr, 1, { expectedRev: 1, expectedSeq: await maxSeq(eHr, 1), title: '모델 확정', why: '1차 확정 신청' }, firstKey);
      expect(again.status, JSON.stringify(again.body)).toBe(201);
      expect(again.body).toMatchObject({ docId, snapshotId: snapId });
      expect(await snapCount(eHr)).toBe(1);
      const other = await submit('tmod', eHr, 1, { expectedRev: 1, expectedSeq: 0, title: '다른 제목', why: '다른 사유' }, firstKey);
      expect(other.status).toBe(409);
      expect(other.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key' });
    });

    it('[D-040][BH-model-358] 결재 중(review) 버전 신청 → 409 CONFLICT_DUPLICATE(진행 중 문서 번호 · ‘이미 진행 중인 확정 신청 <문서>이 있습니다’) · 낡은 rev여도 같음 · RPC 안 부름 · 문서 1건', async () => {
      const n = calls.length;
      for (const extra of [{}, { expectedRev: Number((await verRow(eHr)).rev) + 5 }]) {
        const r = await submit('tmod', eHr, 1, await body(eHr, 1, extra));
        expect(r.status).toBe(409);
        expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', message: `이미 진행 중인 확정 신청 ${docId}이 있습니다`, detail: { reason: 'in_review', docId, state: 'review' } });
      }
      expect(calls.length).toBe(n);
      expect(await docCount(eHr)).toBe(1);
    });

    it('[TPG6F10-01][ARCH-13.2] 중복 신청 — 진행 중 문서를 볼 수 없는 같은 영역 모델러(tmod2)는 번호 없이 ‘이미 진행 중인 확정 신청이 있습니다’(코드 그대로)', async () => {
      const r = await submit('tmod2', eHr, 1, await body(eHr));
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', message: '이미 진행 중인 확정 신청이 있습니다', detail: { reason: 'in_review', state: 'review' } });
      expect(r.body.detail).not.toHaveProperty('docId');
      expect(JSON.stringify(r.body)).not.toContain(docId);
      // 볼 수 있는 신청자는 번호 그대로
      const mine = await submit('tmod', eHr, 1, await body(eHr));
      expect(mine.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { docId } });
    });

    it('[BH-system-076] 영역 응답 reviewDocId — 결재 중 + 그 문서를 볼 수 있는 호출자만(목록 · 한 건 · 고치기), 못 보면 칸 없음', async () => {
      for (const who of ['tmod', 'tda', 'tbiz']) {
        const one = await req('GET', `/areas/${eHr}`, { who });
        expect(one.status, who).toBe(200);
        expect(one.body.reviewDocId, who).toBe(docId);
      }
      for (const who of ['tmod2', 'tbiz2', 'tview']) {
        const one = await req('GET', `/areas/${eHr}`, { who });
        expect(one.status, who).toBe(200);
        expect(one.body, who).not.toHaveProperty('reviewDocId');
      }
      const list = await req('GET', '/systems/ERP/areas', { who: 'tmod' });
      const items = list.body.items as Array<{ id: string; reviewDocId?: string }>;
      expect(items.find((x) => x.id === eHr)!.reviewDocId).toBe(docId);
      expect(items.find((x) => x.id === ePay)).not.toHaveProperty('reviewDocId');
      const list2 = await req('GET', '/systems/ERP/areas', { who: 'tmod2' });
      expect((list2.body.items as Array<{ id: string }>).find((x) => x.id === eHr)).not.toHaveProperty('reviewDocId');
      const cur = await req('GET', `/areas/${eHr}`, { who: 'tmod' });
      const up = await req('PATCH', `/areas/${eHr}`, { who: 'tmod', ifMatch: Number(cur.body.rev), body: { description: '인사 영역(수정)' } });
      expect(up.status, JSON.stringify(up.body)).toBe(200);
      expect(up.body.reviewDocId).toBe(docId);
      expect(up.body).not.toHaveProperty('noEditor');
      const up2 = await req('PATCH', `/areas/${eHr}`, { who: 'tmod2', ifMatch: Number(up.body.rev), body: { description: '인사 영역' } });
      expect(up2.status, JSON.stringify(up2.body)).toBe(200);
      expect(up2.body).not.toHaveProperty('reviewDocId');
    });

    it('[ARCH-13.2] 사본 조회 — 결재 중 제출 사본: 신청자 · DA · 최종 · 할당 업무 담당자 200 / 조회만 · 비할당 업무 담당자 · 다른 모델러 404 · 범위 밖 403', async () => {
      for (const who of ['tmod', 'tda', 'town', 'tbiz']) {
        const r = await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who });
        expect(r.status, `${who} ${JSON.stringify(r.body)}`).toBe(200);
        expect(r.body).toMatchObject({ kind: 'review', docId, meta: { id: snapId, hash: `sha256:${snapHash}`, origin: 'submit' } });
        expect((r.body.body as { entities: unknown[] }).entities).toHaveLength(1);
      }
      for (const who of ['tview', 'tbiz2', 'tmod2']) {
        const r = await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who });
        expect(r.status, who).toBe(404);
        expect(r.body).toMatchObject({ code: 'NOT_FOUND' });
      }
      expect((await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who: 'tother' })).status).toBe(403);
      // 목록 — review 사본은 볼 수 있는 사람에게만
      const mine = await req('GET', `/areas/${eHr}/versions`, { who: 'tmod' });
      expect(mine.status).toBe(200);
      expect(mine.body).toMatchObject({ latestConfirmed: null, items: [{ ver: 1, state: 'review', docId, snapshot: { id: snapId } }] });
      const view = await req('GET', `/areas/${eHr}/versions`, { who: 'tview' });
      expect(view.body).toMatchObject({ items: [{ ver: 1, state: 'review', docId: null, snapshot: null, freeze: null }] });
    });

    it('[ARCH-13.2] 제출 사본 항목 — 첫 버전(비교 기준 없음)은 모두 add · 못 보는 사람 404', async () => {
      const r = await req('GET', `/approvals/${docId}/snapshot/items`, { who: 'tda' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ total: 2, baseVer: null, baseHash: null, snapshotHash: `sha256:${snapHash}`, nextCursor: null });
      expect((r.body.items as Array<{ attr: string; change: string }>).map((x) => [x.attr, x.change])).toEqual([['등록일시', 'add'], ['수정일시', 'add']]);
      const page = await req('GET', `/approvals/${docId}/snapshot/items?limit=1`, { who: 'tda' });
      expect((page.body.items as unknown[]).length).toBe(1);
      expect(page.body.nextCursor).toEqual(expect.any(String));
      expect((await req('GET', `/approvals/${docId}/snapshot/items`, { who: 'tview' })).status).toBe(404);
    });

    it('[F-519] 결재 상세 — 모델 칸(ver · snapshotId · snapshotHash · check …) · stepApprovers', async () => {
      const r = await req('GET', `/approvals/${docId}`, { who: 'tda' });
      expect(r.status).toBe(200);
      // 신청 기록 준수율 = rules complianceOf(MD-54 · D-089): 속성은 모두 비대상, 엔터티 1개는 엔터티 용어 미지정이라 미준수 → 0% · 미준수 1
      expect(r.body).toMatchObject({ ver: 1, snapshotId: snapId, snapshotHash: `sha256:${snapHash}`, snapshotLegacy: false, check: { block: 0 }, rate: 0, bad: 1, exList: [], linkedReqs: [], diffCount: null, stepApprovers: 1 });
      // BH-model-535 — 기록의 묶음 수가 상세 check로(파서가 버리지 않음)
      expect(r.body.check).toMatchObject({ struct: { block: 0 }, std: { block: 0 }, name: { block: 0 }, sync: { block: 0 } });
      // TPG6F29-03 · MD-55: 같은 제출 사본의 산출물 준수검사도 같은 분모 · 미준수 · % — 자동 비대상 2는 세 경로 모두 분모에서 빠진다
      const c = await req('GET', `/areas/${eHr}/compliance?snap=${docId}`, { who: 'tda' });
      expect(c.status).toBe(200);
      expect(c.body).toMatchObject({ rate: 0, bad: 1, tot: 1, na: 2 });
      expect({ rate: c.body.rate, bad: c.body.bad }).toEqual({ rate: r.body.rate, bad: r.body.bad });
    });

    it('[ARCH-13.1][ARCH-13.4][BH-model-060][BH-model-430] 결재 → 확정(재검사 통과) — 다음 작업 버전을 만들지 않는다(D-070 1) → 확정본 조회 · 목록 latestConfirmed', async () => {
      for (const [who, rev] of [['tda', 1], ['tbiz', 2], ['town', 3]] as const) {
        const r = await req('POST', `/approvals/${docId}/approve`, { who, ifMatch: rev, body: {} });
        expect(r.status, `${who} ${JSON.stringify(r.body)}`).toBe(200);
      }
      expect((await verRow(eHr)).state).toBe('confirmed');
      expect(await verRow(eHr, 2)).toBeUndefined();
      expect((await pg.db.select({ act: AE.act }).from(AE).where(eq(AE.act, NEXT_VERSION_ACT))).length).toBe(0);
      const list = await req('GET', `/areas/${eHr}/versions`, { who: 'tview' });
      expect(list.body).toMatchObject({ latestConfirmed: 1, items: [{ ver: 1, state: 'confirmed', snapshot: { id: snapId }, docId }] });
      expect((list.body.items as unknown[]).length).toBe(1);
      // D-063(T-P2-604f): 확정본은 볼 수 있는 문서가 없어도 승인 문서 id를 준다 — 문서 자체는 여전히 404(존재 숨김)
      expect((await req('GET', `/approvals/${docId}`, { who: 'tview' })).status).toBe(404);
      // BH-system-076 — 확정되면 진행 중 문서가 없으니 칸 없음
      expect((await req('GET', `/areas/${eHr}`, { who: 'tmod' })).body).not.toHaveProperty('reviewDocId');
    });

    it('[F-449][D-063][TP2604f-04] 확정본에 나중 done 문서 2개(볼 수 있는 것 1 · 0)가 더 이어져도 — docId = 확정을 만든 승인 문서(누가 보든 같음) · 그 문서는 tview에게 404', async () => {
      const r0 = await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who: 'tview' });
      expect(r0.status, JSON.stringify(r0.body)).toBe(200);
      expect(r0.body).toMatchObject({ kind: 'confirmed', docId, meta: { id: snapId } });
      const mk = async (id: string, at: string, cc: string[]) => pg.owner.db.insert(D).values({
        id, type: 'model', step: 'done', line: ['da', 'final'], systemCode: 'ERP', req: 'tmod2', cc, key: `model:${eHr}`, area: eHr, modelVer: 1,
        title: '추가 문서', why: '같은 사본', snapshotId: snapId, snapshotHash: snapHash, createdAt: new Date(at), doneAt: new Date(at),
      } as never);
      await mk('REQ-2099-0001', '2099-01-01T00:00:00Z', ['tview']);
      await mk('REQ-2099-0002', '2099-02-01T00:00:00Z', []);
      const r = await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who: 'tview' });
      expect(r.body).toMatchObject({ kind: 'confirmed', docId });
      expect((await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who: 'tda' })).body).toMatchObject({ docId });
      expect((await req('GET', `/areas/${eHr}/versions`, { who: 'tview' })).body).toMatchObject({ items: [{ ver: 1, docId }] });
      // tview는 확정을 만든 문서 상세를 못 본다(404) — 화면은 목록 docId로 사본을 열고 결재 링크만 숨긴다
      expect((await req('GET', `/approvals/${docId}`, { who: 'tview' })).status).toBe(404);
    });

    it('[TP2602-05][TP2604f-04] 확정본에 끝난 상태가 다른 연결 문서(승인 · 회수) — 목록 docId = 사본 조회 docId = 확정을 만든 승인 문서', async () => {
      await pg.owner.db.insert(D).values({
        id: 'REQ-2099-0003', type: 'model', step: 'withdrawn', line: ['da', 'final'], systemCode: 'ERP', req: 'tmod2', cc: ['tview'], key: `model:${eHr}`, area: eHr, modelVer: 1,
        title: '회수한 문서', why: '같은 사본', snapshotId: snapId, snapshotHash: snapHash, createdAt: new Date('2099-03-01T00:00:00Z'), doneAt: new Date('2099-03-01T00:00:00Z'),
      } as never);
      for (const who of ['tda', 'tview']) {
        const snap = await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who });
        const list = await req('GET', `/areas/${eHr}/versions`, { who });
        const item = (list.body.items as Array<{ ver: number; docId: string | null }>).find((x) => x.ver === 1)!;
        expect(item.docId, who).toBe(snap.body.docId);
      }
      // 회수 문서가 가장 최근이고 볼 수 있어도 확정본 docId는 확정을 만든 문서
      for (const who of ['tda', 'tview']) expect((await req('GET', `/areas/${eHr}/versions/1/snapshot`, { who })).body, who).toMatchObject({ docId });
    });

    it('[ARCH-13.1][BH-model-061][BH-model-062] 다음 작업 버전 — 명시 시작만: 범위 밖 403 · 겹친 요청 둘이면 행 하나(201 + 200 created false) · 감사 1행 · 다시 200 · 확정 전 v2에서 409 not_confirmed · 없는 v9 404(F-505)', async () => {
      expect((await req('POST', `/areas/${eHr}/versions/1/next`, { who: 'tview', key: `k-${randomUUID()}` })).status).toBe(403);
      expect(await verRow(eHr, 2)).toBeUndefined();
      const both = await Promise.all([1, 2].map(() => req('POST', `/areas/${eHr}/versions/1/next`, { who: 'tmod', key: `k-${randomUUID()}` })));
      expect(both.map((r) => r.status).sort()).toEqual([200, 201]);
      expect(both.find((r) => r.status === 201)!.body).toEqual({ ver: 2, baseVer: 1, state: 'edit', rev: 1, created: true });
      expect((await pg.db.select().from(MV).where(eq(MV.areaId, eHr))).map((v) => v.ver).sort()).toEqual([1, 2]);
      expect((await pg.db.select({ target: AE.target }).from(AE).where(eq(AE.act, NEXT_VERSION_ACT))).map((a) => a.target)).toEqual([expect.stringMatching(/ v2$/)]);
      const open = await req('POST', `/areas/${eHr}/versions/1/next`, { who: 'tmod', key: `k-${randomUUID()}` });
      expect(open.status, JSON.stringify(open.body)).toBe(200);
      expect(open.body).toEqual({ ver: 2, baseVer: 1, state: 'edit', rev: 1, created: false });
      const nc = await req('POST', `/areas/${eHr}/versions/2/next`, { who: 'tmod', key: `k-${randomUUID()}` });
      expect(nc.status).toBe(409);
      expect(nc.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'not_confirmed', ver: 2, state: 'edit' } });
      expect((await req('POST', `/areas/${eHr}/versions/9/next`, { who: 'tmod', key: `k-${randomUUID()}` })).status).toBe(404);
      expect((await req('POST', `/areas/${eHr}/versions/1/next`, { who: 'tview', key: `k-${randomUUID()}` })).status).toBe(403);
    });

    it('[ARCH-13.1][TP2601-04] v2 신청 — 비교 기준 v1 해시 · 신청 시점 diffCount · 항목 add · change · del', async () => {
      await edit(eHr, 2, (doc) => {
        initDoc(doc, { systemCode: 'ERP', area: eHr, ver: 2 });
        addEntity(doc, { id: 'e1', name: '사원정보', phys: 'TB_EMP', desc: '사원의 기본 정보와 소속을 담는 엔터티', attrs: [
          { id: 'a1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시(변경)' },
          { id: 'a3', name: '등록자ID', phys: 'REG_ID', type: 'V', len: 20, desc: '행을 등록한 사람' },
        ] });
      });
      const r = await submit('tmod', eHr, 2, await body(eHr, 2));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const [s] = await pg.db.select().from(SNAP).where(eq(SNAP.id, r.body.snapshotId as string));
      expect(s).toMatchObject({ ver: 2, baseVer: 1, baseHash: snapHash });
      const [d] = await pg.db.select({ m: D.submitMeta }).from(D).where(eq(D.id, r.body.docId as string));
      expect((d!.m as { diffCount: { total: number; chgA: number; addA: number; delA: number } }).diffCount).toMatchObject({ chgA: 1, addA: 1, delA: 1 });
      const it2 = await req('GET', `/approvals/${r.body.docId as string}/snapshot/items`, { who: 'tda' });
      expect(it2.body).toMatchObject({ baseVer: 1, baseHash: `sha256:${snapHash}` });
      expect((it2.body.items as Array<{ attr: string; change: string }>).map((x) => [x.attr, x.change])).toEqual([['등록일시', 'change'], ['등록자ID', 'add'], ['수정일시', 'del']]);
      const ch = await req('GET', `/approvals/${r.body.docId as string}/snapshot/items?changed=true&q=REG_ID`, { who: 'tda' });
      expect((ch.body.items as Array<{ attr: string }>).map((x) => x.attr)).toEqual(['등록자ID']);
      // [F-748][BH-model-468] 변경분만 — change 행에 was(바뀐 칸만 직전 확정본 v1 값), add · del 행은 칸 없음
      const chAll = await req('GET', `/approvals/${r.body.docId as string}/snapshot/items?changed=true`, { who: 'tda' });
      expect((chAll.body.items as Array<{ attr: string; change: string; was?: unknown }>).map((x) => [x.attr, x.change, x.was])).toEqual([
        ['등록일시', 'change', { desc: '행을 등록한 일시' }], ['등록자ID', 'add', undefined], ['수정일시', 'del', undefined],
      ]);
      // [F-754][T-P3-004] 엔터티 머리 — 정의만 바뀐 엔터티: 행마다 entityDesc = 새 정의 · entityChange change · entityWas = v1 전 값 전체
      for (const x of chAll.body.items as Array<Record<string, unknown>>) {
        expect(x, String(x.attr)).toMatchObject({ entityDesc: '사원의 기본 정보와 소속을 담는 엔터티', entityChange: 'change', entityWas: { entity: '사원정보', table: 'TB_EMP', desc: '사원의 기본 정보를 담는 엔터티' } });
      }
      // 회수 → 같은 내용 두 번째 신청: 새 사본 행(해시 같음 · 순번 다름)
      const w = await req('POST', `/approvals/${r.body.docId as string}/withdraw`, { who: 'tmod', ifMatch: 1, body: { why: '다시 신청' } });
      expect(w.status, JSON.stringify(w.body)).toBe(200);
      await edit(eHr, 2, (doc) => { addEntity(doc, { id: 'tmp', name: '임시', phys: 'TB_TMP', desc: '곧 지움' }); });
      await edit(eHr, 2, (doc) => { entitiesMap(doc).get('tmp')!.set('del', { at: new Date().toISOString(), by: 'tmod', grp: 'g1' }); });
      const r2 = await submit('tmod', eHr, 2, await body(eHr, 2));
      expect(r2.status, JSON.stringify(r2.body)).toBe(201);
      expect(r2.body.snapshotHash).toBe(r.body.snapshotHash);
      expect(r2.body.snapshotId).not.toBe(r.body.snapshotId);
      expect(r2.body.frozenSeq).toBeGreaterThan(r.body.frozenSeq as number);
      // 해시만으로 조회 — 결재 중 사본(새 것)이 회수 사본보다 먼저
      const byHash = await req('GET', `/areas/${eHr}/versions/2/snapshot?hash=${encodeURIComponent(r.body.snapshotHash as string)}`, { who: 'tmod' });
      expect(byHash.body).toMatchObject({ kind: 'review', meta: { id: r2.body.snapshotId } });
      const ended = await req('GET', `/areas/${eHr}/versions/2/snapshot?snapshotId=${r.body.snapshotId as string}`, { who: 'tmod' });
      expect(ended.body).toMatchObject({ kind: 'ended', docId: r.body.docId });
      expect((await req('GET', `/areas/${eHr}/versions/2/snapshot?snapshotId=${r.body.snapshotId as string}&hash=sha256:${'0'.repeat(64)}`, { who: 'tmod' })).status).toBe(404);
      expect((await req('GET', `/areas/${eHr}/versions/2/snapshot?hash=${encodeURIComponent(r.body.snapshotHash as string)}`, { who: 'tview' })).status).toBe(404);
    });

    it('[M-6] 설명 누락 엔터티 · 미등록 단어 속성 · 컬럼 물리명 중복 → 422 detail(name · std · struct) · unfreeze check_failed · 버전 edit · 고정 칸 비움', async () => {
      await edit(ePay, 1, (doc) => {
        initDoc(doc, { systemCode: 'ERP', area: ePay, ver: 1 });
        addEntity(doc, { id: 'p1', name: '급여정보', phys: 'TB_PAY', desc: '', attrs: [
          { id: 'q1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'q2', name: '수정일시', phys: 'REG_DT', type: 'D', desc: '행을 수정한 일시' },
          { id: 'q3', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, desc: '고객을 구분하는 번호' },
        ] });
      });
      const r = await submit('tmod', ePay, 1, await body(ePay));
      expect(r.status, JSON.stringify(r.body)).toBe(422);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MODEL_CHECK', detail: { block: 3, stdJudged: true, syncBasis: 'none' } });
      const items = (r.body.detail as { items: Array<{ grp: string; code: string; lvl: string }> }).items.filter((i) => i.lvl === 'block');
      expect(items.map((i) => [i.grp, i.code])).toEqual([['name', 'entDef'], ['std', 'attrStd'], ['struct', 'dupCol']]);
      expect(unfreezes(ePay)).toEqual(['check_failed']);
      expect(await verRow(ePay)).toMatchObject({ state: 'edit', frozenSeq: null, freezeKey: null });
      expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
      expect((await pg.db.select({ why: AE.why }).from(AE).where(eq(AE.act, '확정 신청 실패 — 고정 해제'))).some((a) => a.why.includes('VALIDATION_MODEL_CHECK'))).toBe(true);
    });

    it('[F-481][F-689] 마지막 [물리에 반영] 뒤 바꾼 논리 변경이 있으면 422(sync 막음 · syncBasis phys), 다시 반영하면 201 · 조회 재검사도 같은 기준', async () => {
      const a = await mkArea('물리반영');
      await edit(a, 1, goodModel(a, 1));
      const reflect = () => edit(a, 1, () => undefined).then(async () => {
        const doc = await replay(a, 1);
        const snap = physSnapshotOf(doc), hash = snapshotHash(snap);
        await pg.owner.db.insert(schema.physBases).values({ areaId: a, ver: 1, hash, body: JSON.parse(JSON.stringify(snap)) as Record<string, unknown>, by: 'tmod' }).onConflictDoNothing();
        await edit(a, 1, (d) => { reflectToPhys(d, { hash, by: 'tmod' }); });
      });
      await reflect();
      await edit(a, 1, (d) => { attrsOf(d, 'e1')!.get('a2')!.set('phys', 'CHG_DT'); attrsOf(d, 'e1')!.get('a2')!.set('name', '수정일시'); });
      const bad = await submit('tmod', a, 1, await body(a));
      expect(bad.status, JSON.stringify(bad.body)).toBe(422);
      const detail = bad.body.detail as { syncBasis: string; items: Array<{ grp: string; code: string; lvl: string; msg: string }> };
      expect(detail.syncBasis).toBe('phys');
      expect(detail.items.filter((i) => i.grp === 'sync')).toEqual([expect.objectContaining({ code: 'syncPend', lvl: 'block', msg: '컬럼명 MDFCN_DT → CHG_DT — 물리에 반영 대기' })]);
      await reflect();
      const ok = await submit('tmod', a, 1, await body(a));
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
      const d = await req('GET', `/approvals/${ok.body.docId as string}`, { who: 'tda' });
      expect((d.body.recheck as { model?: { syncBasis: string } } | undefined)?.model?.syncBasis).toBe('phys');
    });

    it('[D-040] 다른 키 고정 중 → 409 FROZEN(RPC 안 부름) · expectedRev 다름 → 409 STALE · 고정 순번 > expectedSeq → 409 STALE(detail.frozenSeq) + 고정 풀림', async () => {
      // 급여 영역을 통과하는 모델로 바꾼다(엔터티 정의 · 물리명)
      await edit(ePay, 1, (doc) => {
        const e = entitiesMap(doc).get('p1')!;
        e.set('desc', '직원 급여의 지급 정보를 담는 엔터티');
        const attrs = e.get('attrs') as Y.Map<Y.Map<unknown>>;
        attrs.get('q2')!.set('phys', 'MDFCN_DT');
        attrs.get('q3')!.set('del', { at: new Date().toISOString(), by: 'tmod', grp: 'g2' });
      });
      const at = new Date();
      await pg.owner.db.update(MV).set({ frozenSeq: 0, frozenHash: 'f'.repeat(64), frozenAt: at, frozenBy: 'tmod2', freezeKey: 'other-key', freezeExpiresAt: new Date(at.getTime() + 600_000) })
        .where(and(eq(MV.areaId, ePay), eq(MV.ver, 1)));
      const n = calls.length;
      const fz = await submit('tmod', ePay, 1, await body(ePay));
      expect(fz.status).toBe(409);
      expect(fz.body).toMatchObject({ code: 'CONFLICT_FROZEN' });
      expect(calls.length).toBe(n);
      // 목록 — 고정 정보는 누구에게나
      expect((await req('GET', `/areas/${ePay}/versions`, { who: 'tview' })).body).toMatchObject({ items: [{ ver: 1, freeze: { state: 'frozen', seq: 0, by: 'tmod2' } }] });
      await pg.owner.db.update(MV).set({ frozenSeq: null, frozenHash: null, frozenAt: null, frozenBy: null, freezeKey: null, freezeExpiresAt: null }).where(and(eq(MV.areaId, ePay), eq(MV.ver, 1)));
      const rev = await submit('tmod', ePay, 1, await body(ePay, 1, { expectedRev: 99 }));
      expect(rev.status).toBe(409);
      expect(rev.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      const seq = await maxSeq(ePay, 1);
      const st = await submit('tmod', ePay, 1, await body(ePay, 1, { expectedSeq: seq - 1 }));
      expect(st.status, JSON.stringify(st.body)).toBe(409);
      expect(st.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { frozenSeq: seq } });
      expect(unfreezes(ePay)).toEqual(['check_failed', 'cancelled']);
      expect(await verRow(ePay)).toMatchObject({ state: 'edit', frozenSeq: null, freezeKey: null });
    });

    it('[ARCH-13.1] collab 응답 없음 → 503 · 해시 불일치 → 500 · 커밋 직전 권한 회수 → 403 STALE — 각각 unfreeze 1회 · 행 0', async () => {
      const before = unfreezes(ePay).length;
      mode = 'hang';
      const t0 = Date.now();
      const hang = await submit('tmod', ePay, 1, await body(ePay));
      mode = 'ok';
      expect(hang.status, JSON.stringify(hang.body)).toBe(503);
      expect(hang.body).toMatchObject({ code: 'SERVER_UNAVAILABLE' });
      expect(Date.now() - t0).toBeGreaterThanOrEqual(9_000);
      expect(unfreezes(ePay).slice(before)).toEqual(['cancelled']);
      mode = 'badHash';
      const bad = await submit('tmod', ePay, 1, await body(ePay));
      mode = 'ok';
      expect(bad.status, JSON.stringify(bad.body)).toBe(500);
      expect(unfreezes(ePay).slice(before)).toEqual(['cancelled', 'commit_failed']);
      expect(await verRow(ePay)).toMatchObject({ state: 'edit', frozenSeq: null });
      // 커밋 트랜잭션의 사용자 재검사 직전에 역할을 뺀다(다른 연결 — 커밋됨)
      const hook = api.interleave('before', /from "iam"\."users".*for share/i, () => pg.owner.db.delete(UR).where(and(eq(UR.userId, 'tmod'), eq(UR.role, 'modeler'))));
      const lost = await submit('tmod', ePay, 1, await body(ePay));
      hook.off();
      await pg.owner.db.insert(UR).values({ userId: 'tmod', role: 'modeler' });
      expect(hook.fired).toBe(true);
      expect(lost.status, JSON.stringify(lost.body)).toBe(403);
      expect(lost.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      expect(unfreezes(ePay).slice(before)).toEqual(['cancelled', 'commit_failed', 'commit_failed']);
      expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
      expect(await verRow(ePay)).toMatchObject({ state: 'edit', frozenSeq: null, freezeKey: null });
      expect(calls.filter((c) => c.area === ePay).every((c) => c.idleInTx === 0)).toBe(true);
    }, 60_000);

    it('[ARCH-13.4][F-1743] 잠금 순서 — IAM 회수가 실행자 행을 쥔 동안 모델 확정 신청은 신청번호(appr:doc-id)를 쥐지 않고 기다린다(사전 신청이 번호를 바로 받음 · 교착 없음) · 회수 커밋 뒤 401 SESSION_REVOKED · 행 0', async () => {
      const before = unfreezes(ePay).length;
      const b = await body(ePay); // 시험 연결을 잡기 전에(소유자 풀이 작다)
      const iam = await pg.owner.pool.connect();
      let r: Reply | null = null, got: boolean | null = null;
      try {
        // 커밋 트랜잭션의 실행자 재검사(사용자 행 FOR SHARE) 직전에 IAM 회수가 그 행을 잡는다(커밋 전)
        const hook = api.interleave('before', /from "iam"\."users".*for share/i, async () => {
          await iam.query('begin');
          await iam.query("update iam.users set sess_rev = sess_rev + 1 where id = 'tmod'");
        });
        const p = submit('tmod', ePay, 1, b);
        await until(async () => hook.fired && Number((await iam.query<{ n: string }>("select count(*) n from pg_locks where not granted and locktype in ('transactionid', 'tuple')")).rows[0]!.n) > 0, '신청이 실행자 행을 기다림');
        hook.off();
        // 사전 신청 경로(⑦ 번호 발급)가 지금 신청번호 잠금을 받을 수 있다 — 모델 확정 신청이 번호를 쥔 채 실행자 행을 기다리지 않는다
        got = (await iam.query<{ ok: boolean }>("select pg_try_advisory_xact_lock(hashtextextended('appr:doc-id', 0)) ok")).rows[0]!.ok;
        await iam.query('commit'); // 회수 커밋(신청번호 잠금도 함께 놓는다)
        r = await p;
      } finally {
        await iam.query('rollback').catch(() => undefined);
        iam.release();
      }
      expect(got).toBe(true);
      expect(r!.status, r!.raw).toBe(401);
      expect(r!.body).toMatchObject({ code: 'SESSION_REVOKED' });
      ck.tmod = (await api.login('tmod', PW)).cookie!;
      expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
      expect(unfreezes(ePay).slice(before)).toEqual(['commit_failed']);
    }, 60_000);

    it('[TP6202-02] 업무 영역 정리가 먼저 커밋됨(사용 중지 · 삭제 보관) → 커밋 트랜잭션이 버전 행을 잠근 뒤 영역 상태를 다시 읽어 409 area_off(삭제 보관은 미리 검사 403) — 사본 · 문서 0, 고정 풀림', async () => {
      const AR = schema.areas;
      const before = unfreezes(ePay).length;
      try {
        // 정리(area-life: 영역 행 → 버전 행 잠금 → 이력 다시 모음 → 사용 중지)가 미리 검사(⑤) 뒤 · 커밋(⑥) 전에 끝난 상태
        await pg.owner.db.update(AR).set({ off: true, offAt: new Date(), offBy: 'tadm', offWhy: '정리' }).where(eq(AR.id, ePay));
        const r = await submit('tmod', ePay, 1, await body(ePay));
        expect(r.status, r.raw).toBe(409);
        expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'area_off' } });
        expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
        expect((await verRow(ePay)).state).toBe('edit');
        await pg.owner.db.update(AR).set({ deletedAt: new Date(), deletedBy: 'tadm', purgeAt: new Date(Date.now() + 86_400_000) }).where(eq(AR.id, ePay));
        // 삭제 보관 영역은 미리 검사(범위 판정 — 지운 영역은 담당 범위에 없음)에서 이미 403으로 막힌다(커밋까지 가지 않음)
        const g = await submit('tmod', ePay, 1, await body(ePay));
        expect([g.status, g.body.code], g.raw).toEqual([403, 'FORBIDDEN_SCOPE']);
        expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
      } finally {
        await pg.owner.db.update(AR).set({ off: false, offAt: null, offBy: null, offWhy: null, deletedAt: null, deletedBy: null, purgeAt: null }).where(eq(AR.id, ePay));
      }
      expect(unfreezes(ePay).slice(before)).toContain('commit_failed');
    }, 60_000);

    it('[TP6202-RR1-02] 응답 순서 — 미리 검사 통과 뒤(커밋 트랜잭션 시작) 영역 중지 + 세션 회수가 함께 커밋 → 기존 401 SESSION_REVOKED(실패 감사도 SESSION_REVOKED) · 영역 중지만 → 409 area_off', async () => {
      const AR = schema.areas;
      const failAudit = async () => (await pg.db.select({ why: AE.why }).from(AE).where(eq(AE.act, '확정 신청 실패 — 고정 해제')).orderBy(desc(AE.id)).limit(1))[0]?.why ?? '';
      /** 커밋 트랜잭션의 첫 잠금(시스템 행 FOR SHARE) 직전 — 미리 검사(⑤) · 고정은 끝났다 — 에 다른 연결로 바꾸고 커밋한다 */
      const race = async (revoke: boolean) => {
        const before = unfreezes(ePay).length;
        const b = await body(ePay);
        const hook = api.interleave('before', /"systems".*for share/i, async () => {
          await pg.owner.pool.query("update catalog.areas set off = true, off_at = now(), off_by = 'tadm', off_why = '정리' where id = $1", [ePay]);
          if (revoke) await pg.owner.pool.query("update iam.users set sess_rev = sess_rev + 1 where id = 'tmod'");
        });
        try {
          const r = await submit('tmod', ePay, 1, b);
          expect(hook.fired, '커밋 트랜잭션까지 갔다').toBe(true);
          expect(unfreezes(ePay).slice(before)).toEqual(['commit_failed']);
          return r;
        } finally {
          hook.off();
          await pg.owner.db.update(AR).set({ off: false, offAt: null, offBy: null, offWhy: null }).where(eq(AR.id, ePay));
        }
      };
      const both = await race(true);
      ck.tmod = (await api.login('tmod', PW)).cookie!;
      expect([both.status, both.body.code], both.raw).toEqual([401, 'SESSION_REVOKED']);
      expect(await failAudit()).toContain('(SESSION_REVOKED)');
      expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
      const off = await race(false);
      expect([off.status, off.body.code, (off.body.detail as { reason?: string } | undefined)?.reason], off.raw).toEqual([409, 'CONFLICT_STATE', 'area_off']);
      expect(await failAudit()).toContain('(CONFLICT_STATE)');
      expect([await snapCount(ePay), await docCount(ePay)]).toEqual([0, 0]);
      expect((await verRow(ePay)).state).toBe('edit');
    }, 60_000);

    it('[ARCH-13.1] 권한 · 범위 — 범위 밖 모델러 403 SCOPE · 조회만 403 · 참조자 후보 밖 400 · 결재 공백 409', async () => {
      expect((await submit('tother', ePay, 1, await body(ePay))).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await submit('tview', ePay, 1, await body(ePay))).status).toBe(403);
      const cc = await submit('tmod', ePay, 1, await body(ePay, 1, { cc: ['tother'] }));
      expect(cc.status).toBe(400);
      expect(cc.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cc' });
      // 참조자 후보 — 그 시스템 담당만 · 나 제외 · 기본 = 기관 담당자
      const cand = await req('GET', `/areas/${ePay}/cc-candidates`, { who: 'tmod' });
      expect(cand.status).toBe(200);
      const ids = (cand.body.items as Array<{ id: string }>).map((x) => x.id);
      expect(ids).toEqual(expect.arrayContaining(['tda', 'town', 'tbiz', 'tmod2']));
      expect(ids).not.toContain('tmod');
      expect(ids).not.toContain('tother');
      expect(cand.body.defaultIds).toEqual(['town']);
      expect((await req('GET', `/areas/${eRq}/cc-candidates`, { who: 'tmod' })).status).toBe(403);
    });
  });

  describe('마지막 승인 직전 재검사(§13.3)', () => {
    it('[ARCH-13.3] 신청 뒤 연결 용어 신청이 반려됨 → 최종 승인 409 detail.recheck · 이력 recheck_fail · 버전 review 그대로 / 다시 진행 중이면 승인 → 확정', async () => {
      // RQMS 대신 ERP 급여 영역 v1을 문서째 DB로(연결 용어 신청 표시가 있는 사본 — model-doc 사본에는 아직 표시 칸이 없어 직접 만든다)
      await pg.owner.db.insert(D).values({ id: 'REQ-2099-0100', type: 'dict', step: 'da', line: ['da', 'final'], req: 'tda', key: 'dict:b-100', title: '용어 신청', why: '용어' } as never);
      // 연결은 같은 이름 · 종류(term) 항목을 품은 사전 신청일 때만(TP2602s-01)
      await pg.owner.db.insert(DI).values({ docId: 'REQ-2099-0100', key: 'k1', seq: 1, kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO' } as never);
      const bodyJson = {
        schemaVer: 1, meta: { systemCode: 'ERP', area: ePay, ver: 1 }, relations: [], views: [], memos: [],
        entities: [{ id: 'p1', name: '급여정보', phys: 'TB_PAY', desc: '직원 급여의 지급 정보를 담는 엔터티', ref: null, attrs: [
          { id: 'q1', name: '등록일시', phys: 'REG_DT', type: 'D', len: null, scale: null, pk: true, nn: true, dom: null, desc: '행을 등록한 일시' },
          { id: 'q3', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '고객을 구분하는 번호' },
        ] }],
        extra: { attrs: { q3: { s: 'req', reqDoc: 'REQ-2099-0100' } } },
      };
      const hash = createHash('sha256').update('recheck-602').digest('hex');
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: ePay, ver: 1, hash, body: bodyJson, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver }).returning({ id: SNAP.id });
      await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, ePay), eq(MV.ver, 1)));
      const meta = { v: 1, check: { block: 0, warn: 0, rulesVer: 3 }, rate: 100, bad: 0, exList: [], linkedReqs: [{ item: '급여정보.고객번호', entityId: 'p1', attrId: 'q3', docId: 'REQ-2099-0100' }], diffCount: null };
      await pg.owner.db.insert(D).values({
        id: 'REQ-2099-0101', type: 'model', step: 'final', line: ['da', 'final'], systemCode: 'ERP', req: 'tmod', key: `model:${ePay}`, area: ePay, modelVer: 1,
        title: '급여 확정', why: '확정 신청', snapshotId: s!.id, snapshotHash: hash, submitMeta: meta, rev: 2,
      } as never);
      await pg.owner.db.insert(H).values([{ docId: 'REQ-2099-0101', step: 'da', act: 'submit', who: 'tmod', why: '확정 신청' }, { docId: 'REQ-2099-0101', step: 'da', act: 'approve', who: 'tda', why: '' }]);
      // F-519 — 연결 사전 문서는 열람 판정을 통과한 사람에게만 docId · step
      const asMod = await req('GET', '/approvals/REQ-2099-0101', { who: 'tmod' });
      expect(asMod.body).toMatchObject({ linkedReqs: [{ item: '급여정보.고객번호', docId: null, step: null }], stepApprovers: 1 });
      expect((await req('GET', '/approvals/REQ-2099-0101', { who: 'tda' })).body).toMatchObject({ linkedReqs: [{ docId: 'REQ-2099-0100', step: 'da' }] });
      // 연결 신청 반려 → 재검사 막음
      await pg.owner.db.update(D).set({ step: 'rejected', doneAt: new Date() }).where(eq(D.id, 'REQ-2099-0100'));
      const no = await req('POST', '/approvals/REQ-2099-0101/approve', { who: 'town', ifMatch: 2, body: {} });
      expect(no.status, JSON.stringify(no.body)).toBe(409);
      expect(no.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: '급여정보.고객번호' }] } });
      expect((await pg.db.select({ act: H.act }).from(H).where(eq(H.docId, 'REQ-2099-0101')).orderBy(H.id)).map((h) => h.act)).toEqual(['submit', 'approve', 'recheck_fail']);
      expect(await verRow(ePay)).toMatchObject({ state: 'review' });
      expect((await pg.db.select({ step: D.step, rev: D.rev }).from(D).where(eq(D.id, 'REQ-2099-0101')))[0]).toMatchObject({ step: 'final', rev: 2 });
      // 다시 진행 중이지만 신청 항목 이름이 다름(잘못된 연결) → 재검사 막음(TP2602s-01)
      await pg.owner.db.update(D).set({ step: 'da', doneAt: null }).where(eq(D.id, 'REQ-2099-0100'));
      await pg.owner.db.update(DI).set({ name: '다른용어' }).where(eq(DI.docId, 'REQ-2099-0100'));
      const wrong = await req('POST', '/approvals/REQ-2099-0101/approve', { who: 'town', ifMatch: 2, body: {} });
      expect(wrong.status, JSON.stringify(wrong.body)).toBe(409);
      expect(wrong.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: '급여정보.고객번호' }] } });
      // 같은 이름 항목 · 진행 중 → 통과
      await pg.owner.db.update(DI).set({ name: '고객번호' }).where(eq(DI.docId, 'REQ-2099-0100'));
      const ok = await req('POST', '/approvals/REQ-2099-0101/approve', { who: 'town', ifMatch: 2, body: {} });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(await verRow(ePay)).toMatchObject({ state: 'confirmed' });
    });

    it('[ARCH-13.2] 제출 사본 항목 — 이전 판(legacy) 사본은 줄 없음 · 사전 문서 404', async () => {
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: eRq, ver: 1, hash: 'd'.repeat(64), body: {}, seq: 0, by: 'tother', origin: 'legacy', checkVer: null }).returning({ id: SNAP.id });
      await pg.owner.db.insert(D).values({
        id: 'REQ-2099-0200', type: 'model', step: 'done', line: ['da', 'final'], systemCode: 'RQMS', req: 'tother', key: `model:${eRq}`, area: eRq, modelVer: 1,
        title: '옛 문서', why: '이전 판', snapshotId: s!.id, snapshotHash: 'd'.repeat(64), doneAt: new Date(),
      } as never);
      const r = await req('GET', '/approvals/REQ-2099-0200/snapshot/items', { who: 'tother' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ items: [], total: 0, baseVer: null });
      expect((await req('GET', '/approvals/REQ-2099-0100/snapshot/items', { who: 'tda' })).status).toBe(404);
      expect((await req('GET', '/approvals/NOPE-1/snapshot/items', { who: 'tda' })).status).toBe(404);
    });

    it('[TP2602-04] 재검사 사전 조회 SQL 실패(권한 회수) → 최종 승인 409 detail.recheck std · 이력 recheck_fail · 감사 · 단계 · rev · 버전 그대로', async () => {
      const a = await mkArea('수정1-재검사');
      await edit(a, 1, goodModel(a, 1));
      const s = await submit('tmod', a, 1, await body(a));
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const id = s.body.docId as string;
      expect((await req('POST', `/approvals/${id}/approve`, { who: 'tda', ifMatch: 1, body: {} })).status).toBe(200);
      const hook = api.interleave('before', /from dict\.words w left join dict\.domain_classes/i, () => pg.owner.pool.query('revoke select on dict.domain_classes from neodb_app'));
      let no: Reply;
      try {
        no = await req('POST', `/approvals/${id}/approve`, { who: 'town', ifMatch: 2, body: {} });
      } finally {
        hook.off();
        await pg.owner.pool.query('grant select on dict.domain_classes to neodb_app');
      }
      expect(hook.fired).toBe(true);
      expect(no.status, JSON.stringify(no.body)).toBe(409);
      expect(no.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'std' }] } });
      expect((await pg.db.select({ act: H.act }).from(H).where(eq(H.docId, id)).orderBy(H.id)).map((h) => h.act)).toEqual(['submit', 'approve', 'recheck_fail']);
      expect((await pg.db.select({ act: AE.act }).from(AE).where(and(eq(AE.act, '재검사 실패'), sql`${AE.target} like ${`%(${id})`}`))).length).toBe(1);
      expect((await pg.db.select({ step: D.step, rev: D.rev }).from(D).where(eq(D.id, id)))[0]).toMatchObject({ step: 'final', rev: 2 });
      expect(await verRow(a)).toMatchObject({ state: 'review' });
    });

    it('[MD-55] 연결 용어 id 없는 ok 표시(REG_DT)는 무효 — 비대상 규칙으로 분모 제외, 결재 기록 = 산출물(TPG6F29-R1-03)', async () => {
      const a = await mkArea('수정2-무효표시');
      await edit(a, 1, (doc) => {
        initDoc(doc, { systemCode: 'ERP', area: a, ver: 1 });
        addEntity(doc, { id: 'e1', name: '사원정보', phys: 'TB_EMP', desc: '사원의 기본 정보를 담는 엔터티', attrs: [
          { id: 'a1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시', s: 'ok' },
          { id: 'a2', name: '수정일시', phys: 'MDFCN_DT', type: 'D', desc: '행을 수정한 일시' },
        ] });
      });
      const s = await submit('tmod', a, 1, await body(a));
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const id = s.body.docId as string;
      // worker stdJudge는 이 ok를 무효로 보고 X-NA-RULE — 결재 기록 표시용 준수율도 같은 기준: 엔터티 1(미준수)만 분모 → 0% · 미준수 1
      const r = await req('GET', `/approvals/${id}`, { who: 'tda' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ rate: 0, bad: 1 });
      const c = await req('GET', `/areas/${a}/compliance?snap=${id}`, { who: 'tda' });
      expect(c.status).toBe(200);
      expect(c.body).toMatchObject({ rate: 0, bad: 1, tot: 1, na: 2 });
    });
  });

  describe('수정 1 — 고정 소유권 · 리비전 재검사 · 타입 규칙 판(TP2602-01 · 02 · 06)', () => {
    it('[TP2602-01] 고정 기록 직전 다른 신청이 접수 · 회수됨(rev 바뀜) → 409 STALE · 사본 · 결재 0 · unfreeze cancelled', async () => {
      const a = await mkArea('수정1-회수');
      await edit(a, 1, goodModel(a, 1));
      const b = await body(a);
      const hook = api.interleave('before', /update "model"\."model_versions" set "frozen_seq"/i,
        () => pg.owner.db.update(MV).set({ rev: sql`${MV.rev} + 2` }).where(and(eq(MV.areaId, a), eq(MV.ver, 1))));
      const r = await submit('tmod', a, 1, b);
      hook.off();
      expect(hook.fired).toBe(true);
      expect(r.status, JSON.stringify(r.body)).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      expect([await snapCount(a), await docCount(a)]).toEqual([0, 0]);
      expect(unfreezes(a)).toEqual(['cancelled']);
      expect(await verRow(a)).toMatchObject({ state: 'edit', frozenSeq: null, freezeKey: null });
    });

    it('[TP2602-01] 커밋 직전 고정 만료 · 리비전 바뀜 · 고정 순번 · 해시 바뀜 → 409 · 사본 · 결재 0 · 고정 풀림(commit_failed)', async () => {
      const a = await mkArea('수정1-커밋');
      await edit(a, 1, goodModel(a, 1));
      const cases: Array<[string, Record<string, unknown>, string]> = [
        ['만료', { frozenAt: new Date(Date.now() - 2_000), freezeExpiresAt: new Date(Date.now() - 1_000) }, 'CONFLICT_FROZEN'], // model_versions_freeze_ck — 만료 > 고정 시각
        ['리비전', { rev: sql`${MV.rev} + 2` }, 'CONFLICT_STALE_REVISION'],
        ['순번', { frozenSeq: sql`${MV.frozenSeq} - 1` }, 'CONFLICT_FROZEN'],
        ['해시', { frozenHash: 'f'.repeat(64) }, 'CONFLICT_FROZEN'],
      ];
      for (const [name, set, code] of cases) {
        const b = await body(a);
        const hook = api.interleave('before', /from "model"\."model_versions".*for update/i, () => pg.owner.db.update(MV).set(set).where(and(eq(MV.areaId, a), eq(MV.ver, 1))));
        const r = await submit('tmod', a, 1, b);
        hook.off();
        expect(hook.fired, name).toBe(true);
        expect(r.status, `${name} ${JSON.stringify(r.body)}`).toBe(409);
        expect(r.body, name).toMatchObject({ code });
        expect([await snapCount(a), await docCount(a)], name).toEqual([0, 0]);
        expect(await verRow(a), name).toMatchObject({ state: 'edit', frozenSeq: null, freezeKey: null });
      }
      expect(unfreezes(a)).toEqual(['commit_failed', 'commit_failed', 'commit_failed', 'commit_failed']);
    });

    it('[TP2602-02] 두 사용자가 같은 Idempotency-Key로 같은 버전에 동시 신청 — 한쪽(낡은 expectedSeq) 실패가 다른 쪽 고정을 풀지 않는다', async () => {
      const a = await mkArea('수정1-같은키');
      await edit(a, 1, goodModel(a, 1));
      const key = `k-${randomUUID()}`;
      const b1 = await body(a);
      const b2 = { ...b1, expectedSeq: b1.expectedSeq - 1, title: '다른 사람 신청' };
      let r2: Reply | undefined;
      // tmod의 커밋 트랜잭션이 버전 행을 잠그기 직전에 tmod2가 같은 키로 신청한다
      const hook = api.interleave('before', /from "model"\."model_versions".*for update/i, async () => { r2 = await submit('tmod2', a, 1, b2, key); });
      const r1 = await submit('tmod', a, 1, b1, key);
      hook.off();
      expect(hook.fired).toBe(true);
      expect(r2!.status, JSON.stringify(r2!.body)).toBe(409);
      expect(r2!.body).toMatchObject({ code: 'CONFLICT_FROZEN' });
      expect(r1.status, JSON.stringify(r1.body)).toBe(201);
      expect(unfreezes(a)).toEqual([]);
      expect(await snapCount(a)).toBe(1);
      expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null });
      // 내부 고정 키는 HTTP 키 원문이 아니다(사용자 + 신청 시도)
      const fz = calls.filter((c) => c.area === a && c.op === 'freeze');
      expect(fz.length).toBe(1);
      expect(fz[0]!.key).not.toBe(key);
    });

    it('[TP2602-R1-01] 고정 기록 직후 중단된 신청 → 같은 사용자 · 같은 키 재시도가 고정을 이어받아 201 / 다른 사용자 · 다른 키는 409 FROZEN', async () => {
      const a = await mkArea('수정2-이어받기');
      await edit(a, 1, goodModel(a, 1));
      const key = `k-${randomUUID()}`;
      // 중단된 이전 시도가 남긴 상태 — DB 고정 칸 + collab 메모리 고정(이전 시도 키)
      const old = freezeKeyOf('tmod', key, 'dead-attempt');
      const seq = await maxSeq(a, 1);
      const hash = snapshotHash(toSnapshot(await replay(a, 1, seq)));
      const at = new Date();
      await pg.owner.db.update(MV).set({ frozenSeq: seq, frozenHash: hash, frozenAt: at, frozenBy: 'tmod', freezeKey: old, freezeExpiresAt: new Date(at.getTime() + 600_000) })
        .where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      frozen.set(`${a}:1`, { key: old, seq, at: at.toISOString(), hash });
      const b = await body(a);
      const n = calls.length;
      expect((await submit('tmod2', a, 1, b, key)).body).toMatchObject({ code: 'CONFLICT_FROZEN' });
      expect((await submit('tmod', a, 1, b)).body).toMatchObject({ code: 'CONFLICT_FROZEN' });
      expect(calls.length).toBe(n);
      const r = await submit('tmod', a, 1, b, key);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const mine = calls.slice(n).filter((c) => c.area === a);
      // F-548 — 칸을 비우지 않고 freeze_key만 새 키로 바꾼 뒤 새 키로 freeze 한 번(602c: DB 칸이 같은 key면 그 값) → 같은 순번 · 해시를 이어받음
      expect(mine.map((c) => [c.op, c.key === old, c.reason ?? null])).toEqual([['freeze', false, null]]);
      expect(mine[0]!.key.startsWith(freezeOwnerOf('tmod', key))).toBe(true);
      expect(mine[0]!.key.length).toBeLessThanOrEqual(128);
      expect(r.body).toMatchObject({ frozenSeq: seq, snapshotHash: `sha256:${hash}` });
      expect((await pg.db.select({ act: AE.act }).from(AE).where(and(eq(AE.act, '확정 신청 고정 이어받기'), eq(AE.target, `수정2-이어받기 v1`)))).length).toBe(1);
      expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null });
      expect([await snapCount(a), await docCount(a)]).toEqual([1, 1]);
    });

    it('[TP2602-R1-01] 살아 있는 이전 시도 — 재시도가 이어받은 뒤 이전 시도의 늦은 커밋은 409 · 늦은 해제는 새 고정을 풀지 못한다', async () => {
      const a = await mkArea('수정2-늦은커밋');
      await edit(a, 1, goodModel(a, 1));
      const key = `k-${randomUUID()}`;
      const b = await body(a);
      let gate!: () => void;
      const gated = new Promise<void>((res) => { gate = res; });
      let reached!: () => void;
      const atCommit = new Promise<void>((res) => { reached = res; });
      let rB: Promise<Reply> | undefined;
      let hookB: { off(): void } | undefined;
      // A가 커밋 트랜잭션에서 버전 행을 잠그기 직전: 멱등 행을 중단된 요청처럼(하트비트 끊김) 만들고, 같은 사용자 · 같은 키로 B를 보낸다.
      // B는 고정을 이어받고 자기 커밋 직전에서 멈춘다 → A가 계속해 늦은 커밋 · 해제를 시도한다
      const hookA = api.interleave('before', /from "model"\."model_versions".*for update/i, async () => {
        await pg.owner.pool.query("update api.idempotency_keys set claimed_at = now() - interval '1 hour' where user_id = 'tmod' and key = $1", [key]);
        hookB = api.interleave('before', /from "model"\."model_versions".*for update/i, async () => { reached(); await gated; });
        rB = submit('tmod', a, 1, b, key);
        await Promise.race([atCommit, rB]);
      });
      const rA = await submit('tmod', a, 1, b, key);
      hookA.off();
      expect(hookA.fired).toBe(true);
      expect(rA.status, JSON.stringify(rA.body)).toBe(409);
      expect(rA.body).toMatchObject({ code: 'CONFLICT_FROZEN' });
      const fz = calls.filter((c) => c.area === a);
      const keyA = fz[0]!.key;
      // A의 늦은 해제 뒤에도 DB · collab 고정은 B 것
      const v = await verRow(a);
      expect(v.freezeKey).not.toBeNull();
      expect(v.freezeKey).not.toBe(keyA);
      expect(v.freezeKey!.startsWith(freezeOwnerOf('tmod', key))).toBe(true);
      expect(frozen.get(`${a}:1`)?.key).toBe(v.freezeKey);
      gate();
      const r = await rB!;
      hookB?.off();
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect([await snapCount(a), await docCount(a)]).toEqual([1, 1]);
      expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null });
      // freeze(A) → B 이어받기(키 교체) → freeze(B — 같은 고정) · A의 늦은 해제는 칸이 B 것이라('taken') collab unfreeze를 보내지 않음
      expect(fz.map((c) => [c.op, c.key === keyA, c.reason ?? null])).toEqual([['freeze', true, null], ['freeze', false, null]]);
    });

    it('[F-548] 이어받기 키 교체 직후(새 고정 기록 전) 다른 사용자 · 다른 키 요청 → 409 FROZEN · RPC 안 부름 / 재시도는 201', async () => {
      const a = await mkArea('수정3-끼워넣기');
      await edit(a, 1, goodModel(a, 1));
      const key = `k-${randomUUID()}`;
      const old = freezeKeyOf('tmod', key, 'dead-attempt');
      const seq = await maxSeq(a, 1);
      const hash = snapshotHash(toSnapshot(await replay(a, 1, seq)));
      const at = new Date();
      await pg.owner.db.update(MV).set({ frozenSeq: seq, frozenHash: hash, frozenAt: at, frozenBy: 'tmod', freezeKey: old, freezeExpiresAt: new Date(at.getTime() + 600_000) })
        .where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      frozen.set(`${a}:1`, { key: old, seq, at: at.toISOString(), hash });
      const b = await body(a);
      const others: Reply[] = [];
      let between = 0;
      // 재시도의 첫 버전 행 UPDATE(이어받기 — 커밋됨) 뒤 · 둘째 UPDATE(새 고정 기록) 직전 = 이어받기와 새 고정 기록 사이(freeze RPC 포함)에 다른 두 요청을 끼워 넣는다
      const upd = /update "model"[.]"model_versions" set/i;
      let inner: { fired: boolean; off(): void } | undefined;
      const hook = api.interleave('after', upd, async () => {
        inner = api.interleave('before', upd, async () => {
          const n = calls.length;
          others.push(await submit('tmod2', a, 1, b, key), await submit('tmod', a, 1, b));
          between = calls.length - n;
        });
      });
      const r = await submit('tmod', a, 1, b, key);
      hook.off();
      inner?.off();
      expect(hook.fired).toBe(true);
      expect(inner?.fired).toBe(true);
      expect(others.map((x) => [x.status, x.body.code])).toEqual([[409, 'CONFLICT_FROZEN'], [409, 'CONFLICT_FROZEN']]);
      expect(between).toBe(0);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ frozenSeq: seq });
      expect([await snapCount(a), await docCount(a)]).toEqual([1, 1]);
    });

    it('[F-565] 이어받은 고정은 DB 만료를 그대로 — 이전 시도 때 TTL(120초)로 정한 만료가 재시도의 현재 TTL(600초)로 다시 계산되지 않는다', async () => {
      const a = await mkArea('F565-이어받기만료');
      await edit(a, 1, goodModel(a, 1));
      const key = `k-${randomUUID()}`;
      const old = freezeKeyOf('tmod', key, 'dead-attempt');
      const seq = await maxSeq(a, 1);
      const hash = snapshotHash(toSnapshot(await replay(a, 1, seq)));
      const at = new Date(Date.now() - 1000);
      const expires = new Date(at.getTime() + 120_000);
      await pg.owner.db.update(MV).set({ frozenSeq: seq, frozenHash: hash, frozenAt: at, frozenBy: 'tmod', freezeKey: old, freezeExpiresAt: expires })
        .where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      frozen.set(`${a}:1`, { key: old, seq, at: at.toISOString(), hash });
      const b = await body(a);
      // 고정 기록(③) 뒤 · 커밋 트랜잭션이 버전 행을 잠그기 직전 — DB 고정 칸을 읽는다
      let seen: { key: string | null; exp: Date | null } | undefined;
      const hook = api.interleave('before', /from "model"\."model_versions".*for update/i, async () => {
        const v = await verRow(a);
        seen = { key: v.freezeKey, exp: v.freezeExpiresAt };
      });
      const r = await submit('tmod', a, 1, b, key);
      hook.off();
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(seen?.key?.startsWith(freezeOwnerOf('tmod', key))).toBe(true);
      expect(seen?.key).not.toBe(old);
      expect(seen?.exp?.getTime()).toBe(expires.getTime());
    });

    it('[F-566] 만료된 다른 키 고정이 남은 버전 — collab(602c)이 만료 정리(rev +1) 뒤 새로 고정 → 옛 rev 신청은 409 STALE_REVISION · 새 rev로 다시 신청하면 201', async () => {
      const a = await mkArea('F566-만료고정');
      await edit(a, 1, goodModel(a, 1));
      const seq = await maxSeq(a, 1);
      const hash = snapshotHash(toSnapshot(await replay(a, 1, seq)));
      const at = new Date(Date.now() - 700_000);
      await pg.owner.db.update(MV).set({ frozenSeq: seq, frozenHash: hash, frozenAt: at, frozenBy: 'tmod2', freezeKey: freezeKeyOf('tmod2', `k-${randomUUID()}`, 'gone'), freezeExpiresAt: new Date(at.getTime() + 600_000) })
        .where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      const b = await body(a);
      const r1 = await submit('tmod', a, 1, b);
      expect(r1.status, JSON.stringify(r1.body)).toBe(409);
      expect(r1.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { rev: b.expectedRev + 1 } });
      const r2 = await submit('tmod', a, 1, await body(a));
      expect(r2.status, JSON.stringify(r2.body)).toBe(201);
      expect(await verRow(a)).toMatchObject({ state: 'review', freezeKey: null });
    });

    it('[F-746][BH-ddl-027] 미리 검사 뒤 · 사본 저장 전에 시스템 스키마가 바뀌어 커밋됨 — 사본 schema_name은 저장 트랜잭션 시점 이름', async () => {
      const a = await mkArea('F746-스키마');
      await edit(a, 1, goodModel(a, 1));
      const [before] = await pg.owner.pool.query<{ schema_name: string }>("select schema_name from catalog.systems where code = 'ERP'").then((x) => x.rows);
      // 고정 기록(③) 뒤 · 커밋 트랜잭션이 시스템 행을 읽기(첫 잠금 — TP3016-01) 직전에 다른 트랜잭션이 스키마를 바꿔 커밋
      const hook = api.interleave('before', /from "catalog"\."systems".*for share/i, async () => {
        await pg.owner.pool.query("update catalog.systems set schema_name = 'erp_f746' where code = 'ERP'");
      });
      try {
        const r = await submit('tmod', a, 1, await body(a));
        expect(hook.fired).toBe(true);
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        const [s] = await pg.db.select({ schemaName: SNAP.schemaName }).from(SNAP).where(eq(SNAP.id, r.body.snapshotId as string));
        expect(s!.schemaName).toBe('erp_f746');
      } finally {
        hook.off();
        await pg.owner.pool.query('update catalog.systems set schema_name = $1 where code = $2', [before!.schema_name, 'ERP']);
      }
    });

    it('[F-1167] 미리 검사(③ 검사) 뒤 · 저장 트랜잭션 전에 검수 기준이 막는 쪽으로 바뀌어 커밋됨 — 옛 기준으로 접수하지 않고 422 VALIDATION_MODEL_CHECK · 사본 · 결재 0', async () => {
      const a = await mkArea('F1167-기준');
      await edit(a, 1, goodModel(a, 1));
      const savePol = (physMax: number) => pg.owner.db.transaction(async (tx) => {
        const pb = defaultPolicyBody();
        const ver = (await readRulePolicy(tx))?.ver ?? 3;
        const r = await saveRulePolicy(tx, { expectVer: ver, body: { ...pb, model: { ...pb.model, entity: { ...pb.model.entity, phys: { ...pb.model.entity.phys, max: physMax } } } } as unknown as Record<string, unknown>, changes: [{ k: 'model', f: 'entity.phys', label: '엔터티 물리명', from: '30', to: String(physMax) }], what: '시험', why: 'F-1167 시험', by: 'tadm', byName: 'tadm' });
        expect(r.ok).toBe(true);
      });
      // 검사(트랜잭션 밖)는 지금 기준(물리명 30자)으로 통과 — 커밋 트랜잭션의 첫 잠금 직전에 다른 트랜잭션이 기준(물리명 3자 — TB_EMP 막음)을 저장해 커밋
      const hook = api.interleave('before', /from "catalog"\."systems".*for share/i, async () => { await savePol(3); });
      try {
        const r = await submit('tmod', a, 1, await body(a));
        expect(hook.fired).toBe(true);
        expect(r.status, JSON.stringify(r.body)).toBe(422);
        expect(r.body).toMatchObject({ code: 'VALIDATION_MODEL_CHECK' });
        expect(await snapCount(a)).toBe(0);
        expect(await docCount(a)).toBe(0);
        expect((await verRow(a)).state).toBe('edit');
      } finally {
        hook.off();
        await savePol(30); // 기준을 기본 값으로 되돌린다(판은 지우지 않는다 — fixed_row)
      }
    });

    it('[TP3016-01][F-746] 제출 커밋 트랜잭션이 업무 잠금을 잡은 사이 같은 버전 가져오기 취소가 들어옴 — 잠금 순서(시스템 → 버전)가 같아 교착 없이 취소가 기다렸다 409 LOCK_HELD · 제출 201', async () => {
      const a = await mkArea('TP3016-교착');
      await edit(a, 1, goodModel(a, 1));
      const own = pg.owner.db;
      const cb = randomUUID(), bid = randomUUID();
      await own.insert(schema.changeBatches).values({ id: cb, areaId: a, ver: 1, kind: 'import_excel', by: 'tmod', seqFrom: 1, seqTo: 1, createdIds: [] } as never);
      await own.insert(schema.intakeBatches).values({
        id: bid, kind: 'model_def', systemCode: 'ERP', target: 'existing_area', areaId: a, status: 'applied', by: 'tmod', changeBatchId: cb, appliedAt: new Date(),
        fileName: 'def.xlsx', fileKey: `uploads/2026/12/${bid}.xlsx`, fileSha256: 'a'.repeat(64), fileBytes: 1, baseVer: 1, baseSeq: 0,
      } as never);
      const [{ rev }] = await own.select({ rev: schema.intakeBatches.rev }).from(schema.intakeBatches).where(eq(schema.intakeBatches.id, bid)) as [{ rev: number }];
      const deadlocks = async () => {
        await pg.owner.pool.query('select pg_stat_clear_snapshot()');
        return Number((await pg.owner.pool.query<{ n: string }>('select deadlocks as n from pg_stat_database where datname = current_database()')).rows[0]!.n);
      };
      const dl0 = await deadlocks();
      let undo: Promise<Reply> | null = null;
      // 제출 트랜잭션이 첫 업무 잠금을 잡은 뒤(신청번호 권고 잠금 직전) 취소를 보내고, 취소가 잠금 대기에 들어간 것을 확인한 뒤 제출을 계속한다
      const hook = api.interleave('before', /pg_advisory_xact_lock\(hashtextextended/i, async () => {
        undo = req('POST', `/model-imports/${bid}/undo`, { who: 'tmod', key: `k-${randomUUID()}`, ifMatch: Number(rev), body: { dryRun: false, seq: 1 } });
        await until(async () => (await pg.owner.pool.query<{ n: number }>(
          // pg_locks는 다른 계정(앱 계정) 연결의 대기도 보인다 — 허가되지 않은 잠금 + 막는 연결이 있음 = 잠금 대기
          'select count(*)::int as n from pg_locks where not granted and cardinality(pg_blocking_pids(pid)) > 0',
        )).rows[0]!.n > 0, '가져오기 취소가 잠금 대기', 10_000);
      });
      try {
        const r = await submit('tmod', a, 1, await body(a));
        expect(hook.fired).toBe(true);
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        const u = await undo!;
        expect(await deadlocks(), '교착 0건').toBe(dl0);
        expect(u.status, JSON.stringify(u.body)).toBe(409);
        expect(u.body).toMatchObject({ code: 'LOCK_HELD', detail: { reason: 'review' } });
        expect((await pg.db.select({ status: schema.intakeBatches.status }).from(schema.intakeBatches).where(eq(schema.intakeBatches.id, bid)))[0]!.status).toBe('applied');
      } finally {
        hook.off();
      }
    });

    it('[TPG6F10-03][BH-model-358] 미리 검사를 함께 통과한 동시 신청 두 건 — 늦은 쪽이 collab not_edit를 받아도 CONFLICT_DUPLICATE(번호는 볼 수 있을 때만) · 한 건 201 · 문서 1건 · 늦은 쪽 unfreeze 없음', async () => {
      for (const [late, sees] of [['tmod', true], ['tmod2', false]] as const) {
        const a = await mkArea(`수정1-동시-${late}`);
        await edit(a, 1, goodModel(a, 1));
        const b0 = await body(a);
        const kA = `k-${randomUUID()}`, kB = `k-${randomUUID()}`;
        let bArrived!: () => void;
        const bIn = new Promise<void>((r) => { bArrived = r; });
        let aDone!: () => void;
        const aOut = new Promise<void>((r) => { aDone = r; });
        // A의 고정은 B가 미리 검사를 지나 freeze에 닿은 뒤에, B의 freeze 답은 A가 커밋(201)한 뒤에
        freezeGate = async (key) => {
          if (key.startsWith(freezeOwnerOf('tmod', kA))) await bIn;
          else if (key.startsWith(freezeOwnerOf(late, kB))) { bArrived(); await aOut; }
        };
        try {
          const pa = submit('tmod', a, 1, b0, kA).then((r) => { aDone(); return r; });
          const pb = submit(late, a, 1, b0, kB);
          const [ra, rb] = await Promise.all([pa, pb]);
          expect(ra.status, JSON.stringify(ra.body)).toBe(201);
          expect(rb.status, JSON.stringify(rb.body)).toBe(409);
          const id = ra.body.docId as string;
          if (sees) expect(rb.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', message: `이미 진행 중인 확정 신청 ${id}이 있습니다`, detail: { reason: 'in_review', docId: id, state: 'review' } });
          else {
            expect(rb.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', message: '이미 진행 중인 확정 신청이 있습니다', detail: { reason: 'in_review', state: 'review' } });
            expect(JSON.stringify(rb.body)).not.toContain(id);
          }
          expect(await docCount(a)).toBe(1);
          expect(calls.filter((c) => c.op === 'unfreeze' && c.key.startsWith(freezeOwnerOf(late, kB)))).toHaveLength(0);
        } finally {
          freezeGate = null;
        }
      }
    });

    it('[BH-system-014] 영역 만들기 201 noEditor — 편집할 수 있는 활성 계정이 없는 시스템 true · 있으면 false · 한 건 조회에는 칸 없음', async () => {
      const sys = await req('POST', '/systems', { who: 'tadm', body: { code: 'NOED', name: '편집자 없음', dbms: 'Oracle', dbmsVersion: '1', schema: 'noed' } });
      expect(sys.status, JSON.stringify(sys.body)).toBe(201);
      const r = await req('POST', '/systems/NOED/areas', { who: 'tadm', body: { name: '빈 영역' } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.noEditor).toBe(true);
      expect((await req('GET', `/areas/${r.body.id as string}`, { who: 'tadm' })).body).not.toHaveProperty('noEditor');
      const e = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name: '편집자 있음' } });
      expect(e.status).toBe(201);
      expect(e.body.noEditor).toBe(false);
      // 사용 중지 · 기한 지남은 세지 않는다 — 유일한 편집자를 사용 중지하면 true
      await pg.owner.db.insert(schema.userSystems).values({ userId: 'tother', systemCode: 'NOED' });
      const r2 = await req('POST', '/systems/NOED/areas', { who: 'tadm', body: { name: '모델러 있음' } });
      expect(r2.body.noEditor).toBe(false);
      await pg.owner.db.update(schema.users).set({ until: '2000-01-01' }).where(eq(schema.users.id, 'tother'));
      try {
        const r3 = await req('POST', '/systems/NOED/areas', { who: 'tadm', body: { name: '기한 지남' } });
        expect(r3.body.noEditor).toBe(true);
      } finally {
        await pg.owner.db.update(schema.users).set({ until: '2099-12-31' }).where(eq(schema.users.id, 'tother'));
        await pg.owner.db.delete(schema.userSystems).where(and(eq(schema.userSystems.userId, 'tother'), eq(schema.userSystems.systemCode, 'NOED')));
      }
    });

    it('[TP2602-06] 시스템 사용자 지정 타입 매핑(rev 4)이어도 사본 type_rules_ver = 기관의 타입 규칙 판(T-P3-402 · D-110)', async () => {
      const TM = schema.typeMaps;
      const [prev] = await pg.owner.db.select().from(TM).where(eq(TM.systemCode, 'ERP'));
      await pg.owner.db.insert(TM).values({ systemCode: 'ERP', rules: {}, rev: 4 }).onConflictDoUpdate({ target: TM.systemCode, set: { rev: 4 } });
      try {
        const now = await readTypeRuleVer(pg.db);
        const want = await pg.owner.db.transaction((tx) => appendTypeLog(tx, { act: 'map', abs: ['V'], systemCode: 'ERP', target: 'ERP · V', why: '전 → 후', who: 'tda', whoName: '시험' }));
        expect(want).toBe(now + 1);
        const a = await mkArea('수정1-타입');
        await edit(a, 1, goodModel(a, 1));
        const r = await submit('tmod', a, 1, await body(a));
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        const [s] = await pg.db.select({ typeRulesVer: SNAP.typeRulesVer }).from(SNAP).where(eq(SNAP.id, r.body.snapshotId as string));
        expect(s!.typeRulesVer).toBe(want);
      } finally {
        if (prev) await pg.owner.db.update(TM).set({ rev: prev.rev, rules: prev.rules }).where(eq(TM.systemCode, 'ERP'));
        else await pg.owner.db.delete(TM).where(eq(TM.systemCode, 'ERP'));
      }
    });
  });

  describe('표준 표시 → 판정 입력(F-572 · T-P2-602s)', () => {
    it('[F-572][ARCH-13.1][ARCH-13.3] 표시 없는 미준수 속성 → 422 · 같은 속성에 예외(ex) · 연결 신청(req) 표시 → 201 · 신청 기록 exList · linkedReqs · 승인 재검사 통과 → 확정', async () => {
      const a = await mkArea('표준표시');
      await pg.owner.db.insert(D).values([
        { id: 'REQ-2099-0300', type: 'dict', step: 'da', line: ['da', 'final'], req: 'tda', key: 'dict:b-300', title: '용어 신청', why: '용어' },
        { id: 'REQ-2099-0301', type: 'dict', step: 'da', line: ['da', 'final'], req: 'tda', key: 'dict:b-301', title: '다른 용어 신청', why: '용어' },
      ] as never);
      // 0300 = 같은 이름 용어 항목(연결 인정) · 0301 = 다른 이름 항목만(잘못된 연결 — TP2602s-01)
      await pg.owner.db.insert(DI).values([
        { docId: 'REQ-2099-0300', key: 'k1', seq: 1, kind: 'term', op: 'add', name: '고객구분명', abbr: 'CUST_SE_NM' },
        { docId: 'REQ-2099-0301', key: 'k1', seq: 1, kind: 'term', op: 'add', name: '고객유형명', abbr: 'CUST_TY_NM' },
      ] as never);
      await edit(a, 1, (doc) => {
        goodModel(a, 1)(doc);
        addEntity(doc, { id: 'e2', name: '고객정보', phys: 'TB_CUST', desc: '고객의 기본 정보를 담는 엔터티', attrs: [
          { id: 'c1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'c2', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, desc: '고객을 구분하는 번호' },
          { id: 'c3', name: '고객구분명', phys: 'CUST_SE_NM', type: 'V', len: 50, desc: '고객 구분의 이름' },
        ] });
      });
      const no = await submit('tmod', a, 1, await body(a));
      expect(no.status, JSON.stringify(no.body)).toBe(422);
      const blocks = (no.body.detail as { items: Array<{ grp: string; code: string; lvl: string }> }).items.filter((i) => i.lvl === 'block');
      expect(blocks.map((i) => [i.grp, i.code])).toEqual([['std', 'attrStd'], ['std', 'attrStd']]);
      expect([await snapCount(a), await docCount(a)]).toEqual([0, 0]);
      // 잘못된 연결(다른 이름 항목만 있는 신청 · 없는 문서) · 공백 예외 사유 → 표시를 인정하지 않아 그대로 422(TP2602s-01 · 02)
      for (const [m2, m3] of [[{ s: 'ex', exReason: '   ' }, { s: 'req', reqDoc: 'REQ-2099-0301' }], [{ s: 'ex', exReason: '외부 연계 칸' }, { s: 'req', reqDoc: 'NOPE-1' }]] as const) {
        await edit(a, 1, (doc) => { setAttrStd(doc, 'e2', 'c2', m2); setAttrStd(doc, 'e2', 'c3', m3); });
        const bad = await submit('tmod', a, 1, await body(a));
        expect(bad.status, JSON.stringify(bad.body)).toBe(422);
        expect([await snapCount(a), await docCount(a)]).toEqual([0, 0]);
      }
      await edit(a, 1, (doc) => {
        setAttrStd(doc, 'e2', 'c2', { s: 'ex', exReason: '외부 연계 칸' });
        setAttrStd(doc, 'e2', 'c3', { s: 'req', reqDoc: 'REQ-2099-0300' });
      });
      const ok = await submit('tmod', a, 1, await body(a));
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
      const docId = ok.body.docId as string;
      const [d] = await pg.db.select().from(D).where(eq(D.id, docId));
      expect(d!.submitMeta).toMatchObject({
        check: { block: 0 }, exList: [{ at: '고객정보', item: '고객번호', why: '외부 연계 칸' }],
        linkedReqs: [{ item: '고객정보.고객구분명', entityId: 'e2', attrId: 'c3', docId: 'REQ-2099-0300' }],
      });
      expect(await verRow(a)).toMatchObject({ state: 'review', snapshotId: ok.body.snapshotId });
      // 승인 재검사(§13.3) — 제출 사본 본문의 표시로 다시 판정해 통과 → 확정
      const who: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };
      for (let i = 0; i < 4; i++) {
        const [cur] = await pg.db.select({ step: D.step, rev: D.rev }).from(D).where(eq(D.id, docId));
        if (!(cur!.step in who)) break;
        const r = await req('POST', `/approvals/${docId}/approve`, { who: who[cur!.step]!, ifMatch: Number(cur!.rev), body: {} });
        expect(r.status, `${cur!.step} ${JSON.stringify(r.body)}`).toBe(200);
      }
      expect((await pg.db.select({ act: H.act }).from(H).where(eq(H.docId, docId))).map((h) => h.act)).not.toContain('recheck_fail');
      expect(await verRow(a)).toMatchObject({ state: 'confirmed' });
    });

    it('[TP2602s-R1-01] 연결 항목 이름은 사전 항목 변환과 같게(after.name 우선 · trim) · 반려는 그 항목의 상태로 — after.name ≠ name 반려 항목 → 422, 탭으로 둘러싼 after.name의 완료 신청 → 201', async () => {
      const a = await mkArea('연결이름');
      const TAB = String.fromCharCode(9);
      await pg.owner.db.insert(D).values([
        { id: 'REQ-2099-0310', type: 'dict', step: 'da', line: ['da', 'final'], req: 'tda', key: 'dict:b-310', title: '반려 항목', why: '용어' },
        { id: 'REQ-2099-0311', type: 'dict', step: 'done', line: ['da', 'final'], req: 'tda', key: 'dict:b-311', title: '완료 신청', why: '용어', doneAt: new Date() },
      ] as never);
      await pg.owner.db.insert(DI).values([
        { docId: 'REQ-2099-0310', key: 'k1', seq: 1, kind: 'term', op: 'add', name: '옛이름', abbr: 'OLD_NM', after: { name: '고객구분명' }, status: 'rejected', rejectWhy: '반려', rejectedBy: 'tda', rejectedAt: new Date() },
        { docId: 'REQ-2099-0311', key: 'k1', seq: 1, kind: 'term', op: 'add', name: '옛이름', abbr: 'OLD_NM', after: { name: TAB + '고객구분명' + TAB } },
      ] as never);
      await edit(a, 1, (doc) => {
        goodModel(a, 1)(doc);
        addEntity(doc, { id: 'e2', name: '고객정보', phys: 'TB_CUST', desc: '고객의 기본 정보를 담는 엔터티', attrs: [
          { id: 'c1', name: '등록일시', phys: 'REG_DT', type: 'D', pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'c3', name: '고객구분명', phys: 'CUST_SE_NM', type: 'V', len: 50, desc: '고객 구분의 이름' },
        ] });
        setAttrStd(doc, 'e2', 'c3', { s: 'req', reqDoc: 'REQ-2099-0310' });
      });
      const no = await submit('tmod', a, 1, await body(a));
      expect(no.status, JSON.stringify(no.body)).toBe(422);
      expect((no.body.detail as { items: Array<{ code: string; lvl: string; ai?: string }> }).items.filter((i) => i.lvl === 'block').map((i) => [i.code, i.ai])).toEqual([['attrStd', 'c3']]);
      await edit(a, 1, (doc) => setAttrStd(doc, 'e2', 'c3', { s: 'req', reqDoc: 'REQ-2099-0311' }));
      const ok = await submit('tmod', a, 1, await body(a));
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    });

    it('[TP2602s-R1-02][F-594] 같은 속성 id가 두 엔터티에(앞 미등록 · 뒤 비대상 + 반려 신청 req 표시) → 앞 속성 attrStd 막음 유지 · 신청 422 · 본문 extra 표시로도 승인 재검사 409', async () => {
      const a = await mkArea('같은속성id');
      await pg.owner.db.insert(D).values({ id: 'REQ-2099-0320', type: 'dict', step: 'rejected', line: ['da', 'final'], req: 'tda', key: 'dict:b-320', title: '반려 신청', why: '용어', doneAt: new Date() } as never);
      await pg.owner.db.insert(DI).values({ docId: 'REQ-2099-0320', key: 'k1', seq: 1, kind: 'term', op: 'add', name: '수정일시', abbr: 'MDFCN_DT', status: 'rejected', rejectWhy: '반려', rejectedBy: 'tda', rejectedAt: new Date() } as never);
      const ents = [
        { id: 'e5', name: '고객정보', phys: 'TB_CUST', desc: '고객의 기본 정보를 담는 엔터티', attrs: [
          { id: 'z0', name: '등록일시', phys: 'REG_DT', type: 'D' as const, pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'd1', name: '고객알수없음', phys: 'CUST_UNK', type: 'V' as const, len: 10, desc: '알 수 없는 고객 칸' },
        ] },
        { id: 'e6', name: '주문정보', phys: 'TB_ORD', desc: '주문의 기본 정보를 담는 엔터티', attrs: [
          { id: 'z9', name: '등록일시', phys: 'REG_DT', type: 'D' as const, pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'd1', name: '수정일시', phys: 'MDFCN_DT', type: 'D' as const, desc: '행을 수정한 일시' },
        ] },
      ];
      await edit(a, 1, (doc) => {
        goodModel(a, 1)(doc);
        for (const e of ents) addEntity(doc, e);
        setAttrStd(doc, 'e6', 'd1', { s: 'req', reqDoc: 'REQ-2099-0320' });
      });
      const no = await submit('tmod', a, 1, await body(a));
      expect(no.status, JSON.stringify(no.body)).toBe(422);
      expect((no.body.detail as { items: Array<{ code: string; lvl: string; e: string; ai?: string }> }).items.filter((i) => i.lvl === 'block').map((i) => [i.e, i.ai, i.code])).toEqual([['e5', 'd1', 'attrStd']]);
      // 승인 재검사(§13.3) — 제출 사본 본문 extra에 같은 id 표시(비대상)가 있어도 앞 속성에 쓰지 않는다
      const bodyJson = {
        schemaVer: 1, meta: { systemCode: 'ERP', area: a, ver: 1 }, relations: [], views: [], memos: [],
        entities: ents.map((e) => ({ ...e, ref: null, attrs: e.attrs.map((x) => ({ len: null, scale: null, pk: false, nn: false, dom: null, ...x })) })),
        extra: { attrs: { d1: { s: 'na' } } },
      };
      const hash = createHash('sha256').update('recheck-602s-r1-02').digest('hex');
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: a, ver: 1, hash, body: bodyJson, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver }).returning({ id: SNAP.id });
      await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      const meta = { v: 1, check: { block: 0, warn: 0, rulesVer: 3 }, rate: 100, bad: 0, exList: [], linkedReqs: [], diffCount: null };
      await pg.owner.db.insert(D).values({
        id: 'REQ-2099-0321', type: 'model', step: 'final', line: ['da', 'final'], systemCode: 'ERP', req: 'tmod', key: `model:${a}`, area: a, modelVer: 1,
        title: '같은 id 확정', why: '확정 신청', snapshotId: s!.id, snapshotHash: hash, submitMeta: meta, rev: 2,
      } as never);
      await pg.owner.db.insert(H).values([{ docId: 'REQ-2099-0321', step: 'da', act: 'submit', who: 'tmod', why: '확정 신청' }, { docId: 'REQ-2099-0321', step: 'da', act: 'approve', who: 'tda', why: '' }]);
      const r = await req('POST', '/approvals/REQ-2099-0321/approve', { who: 'town', ifMatch: 2, body: {} });
      expect(r.status, JSON.stringify(r.body)).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: '고객정보.고객알수없음' }] } });
      expect(await verRow(a)).toMatchObject({ state: 'review' });
    });

    it('[TP2602s-R2-01] 엔터티 id __proto__ · constructor · toString(같은 속성 id d1) → 앞 엔터티 attrStd 막음 유지 · 신청 422 · 서버 Object.prototype 그대로', async () => {
      const a = await mkArea('상속속성id');
      const ents = [
        { id: '__proto__', name: '고객정보', phys: 'TB_CUST', desc: '고객의 기본 정보를 담는 엔터티', attrs: [
          { id: 'z0', name: '등록일시', phys: 'REG_DT', type: 'D' as const, pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'd1', name: '고객알수없음', phys: 'CUST_UNK', type: 'V' as const, len: 10, desc: '알 수 없는 고객 칸' },
        ] },
        ...['constructor', 'toString'].map((id, i) => ({ id, name: i ? '부서정보' : '주문정보', phys: i ? 'TB_DEPT' : 'TB_ORD', desc: '기본 정보를 담는 엔터티입니다', attrs: [
          { id: `z${i + 1}`, name: '등록일시', phys: 'REG_DT', type: 'D' as const, pk: true, nn: true, desc: '행을 등록한 일시' },
          { id: 'd1', name: '수정일시', phys: 'MDFCN_DT', type: 'D' as const, desc: '행을 수정한 일시' },
        ] })),
      ];
      await edit(a, 1, (doc) => {
        goodModel(a, 1)(doc);
        for (const e of ents) addEntity(doc, e);
      });
      const no = await submit('tmod', a, 1, await body(a));
      expect(Object.getOwnPropertyNames(Object.prototype).filter((k) => ['d1', 'z0', 'z1', 'z2', 'req'].includes(k))).toEqual([]);
      expect(no.status, JSON.stringify(no.body)).toBe(422);
      expect((no.body.detail as { items: Array<{ code: string; lvl: string; e: string; ai?: string }> }).items.filter((i) => i.lvl === 'block').map((i) => [i.e, i.ai, i.code])).toEqual([['__proto__', 'd1', 'attrStd']]);
    });
  });

  describe('개인정보 보호조치 검증(T-P3-804 · D-111)', () => {
    /** 검수 기준의 ‘고유식별 · 민감인데 암호화 없음’ 등급을 새 판으로 저장 */
    const setEnc = (lvl: 'block' | 'warn' | 'off') => pg.owner.db.transaction(async (tx) => {
      const body = defaultPolicyBody();
      const ver = (await readRulePolicy(tx))?.ver ?? 3;
      const r = await saveRulePolicy(tx, { expectVer: ver, body: { ...body, modelInput: { ...body.modelInput, privacyEnc: lvl } } as unknown as Record<string, unknown>, changes: [{ k: 'input', f: 'privacyEnc', label: '암호화 없음', from: '-', to: lvl }], what: '시험', why: '시험 변경', by: 'tadm', byName: 'tadm' });
      expect(r.ok).toBe(true);
    });
    const dom = (id: string, name: string, o: object) => pg.owner.db.insert(schema.domains).values({ id, src: 'org', name, chosung: '', dataType: 'DATETIME', ...o } as never).onConflictDoNothing();
    const privModel = (a: string, d: string) => edit(a, 1, (doc) => {
      goodModel(a, 1)(doc);
      attrsOf(doc, 'e1')!.get('a2')!.set('dom', d);
    });
    type Row = { code: string; lvl: string; ai: string | null };
    const priv = (xs: Row[]) => xs.filter((i) => i.code.startsWith('priv')).map((i) => [i.code, i.lvl, i.ai]);
    const recheck = async (doc: string) => {
      const r = await req('GET', `/approvals/${doc}`, { who: 'tda' });
      return priv((r.body.recheck as { model: { rows: Row[] } }).model.rows);
    };
    const approve = async (doc: string) => {
      const who: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };
      for (let i = 0; i < 4; i++) {
        const [cur] = await pg.db.select({ step: D.step, rev: D.rev }).from(D).where(eq(D.id, doc));
        if (!(cur!.step in who)) return null;
        const r = await req('POST', `/approvals/${doc}/approve`, { who: who[cur!.step]!, ifMatch: Number(cur!.rev), body: {} });
        if (r.status !== 200) return r;
      }
      return null;
    };
    beforeAll(async () => {
      await dom('D-P1', '고유식별시험', { privacyKind: 'unique' });
      await dom('D-P2', '남의시스템', { privacyKind: 'unique', scope: 'system', targetSystem: 'RQMS' });
      await dom('D-P3', '우리시스템', { privacyKind: 'unique', scope: 'system', targetSystem: 'ERP' });
    });

    it('정책 막음 · 경고 · 끔 — 확정 신청 · 결재 조회 재검사 · 승인 재검사가 같은 결과(화면용 검증 수는 std-align 시험)', async () => {
      const a = await mkArea('개인정보검증');
      await privModel(a, '고유식별시험');
      const codes = async () => priv(((await submit('tmod', a, 1, await body(a))).body.detail as { items: Row[] }).items);
      await setEnc('block');
      expect(await codes()).toEqual([['privEnc', 'block', 'a2']]);
      await setEnc('warn');
      const ok = await submit('tmod', a, 1, await body(a));
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
      const doc = ok.body.docId as string;
      expect(await recheck(doc)).toEqual([['privEnc', 'warn', 'a2']]);
      // 승인 전에 기준이 막음으로 바뀌면 마지막 승인 재검사가 막는다
      await setEnc('block');
      expect(await recheck(doc)).toEqual([['privEnc', 'block', 'a2']]);
      const no = await approve(doc);
      expect(no?.status, JSON.stringify(no?.body)).toBe(409);
      expect(no!.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: '사원정보.수정일시', message: '고유식별정보인데 암호화가 없음' }] } });
      expect(await verRow(a)).toMatchObject({ state: 'review' });
      await setEnc('off');
      expect(await recheck(doc)).toEqual([]);
      expect(await approve(doc)).toBeNull();
      expect(await verRow(a)).toMatchObject({ state: 'confirmed' });
    });

    it('제출 사본의 속성 직접 지정(sec)에 사유가 없으면 조회 · 승인 재검사가 막는다(privDirect) — 사본에 sec 칸을 싣는 것은 T-P3-802', async () => {
      await setEnc('warn');
      const a = await mkArea('개인정보사유');
      await edit(a, 1, goodModel(a, 1));
      const snap = toSnapshot(await replay(a, 1)) as unknown as { entities: Array<{ attrs: Array<Record<string, unknown>> }> };
      snap.entities[0]!.attrs[1]!.sec = { kind: 'general', enc: null, basis: null, why: '' };
      const hash = createHash('sha256').update('priv-804').digest('hex');
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: a, ver: 1, hash, body: snap as unknown as Record<string, unknown>, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver }).returning({ id: SNAP.id });
      await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      await pg.owner.db.insert(D).values({ id: 'REQ-2099-0804', type: 'model', step: 'final', line: ['da', 'final'], systemCode: 'ERP', req: 'tmod', key: `model:${a}`, area: a, modelVer: 1, title: '확정', why: '확정 신청', snapshotId: s!.id, snapshotHash: hash, rev: 2 } as never);
      await pg.owner.db.insert(H).values([{ docId: 'REQ-2099-0804', step: 'da', act: 'submit', who: 'tmod', why: '확정 신청' }, { docId: 'REQ-2099-0804', step: 'da', act: 'approve', who: 'tda', why: '' }]);
      expect(await recheck('REQ-2099-0804')).toEqual([['privDirect', 'block', 'a2']]);
      const no = await approve('REQ-2099-0804');
      expect([no?.status, (no?.body.detail as { recheck: Array<{ key: string }> }).recheck.map((x) => x.key)]).toEqual([409, ['사원정보.수정일시']]);
    });

    it('[R-28] 남의 시스템 전용 도메인의 보안 값은 새지 않는다 · 이 시스템 전용 도메인은 본다', async () => {
      await setEnc('block');
      const run = async (d: string) => {
        const a = await mkArea(`개인정보범위${d}`);
        await privModel(a, d);
        const r = await submit('tmod', a, 1, await body(a));
        return [r.status, r.status === 422 ? priv((r.body.detail as { items: Row[] }).items) : []];
      };
      expect(await run('D-P2')).toEqual([201, []]);
      expect(await run('남의시스템')).toEqual([201, []]);
      expect(await run('D-P3')).toEqual([422, [['privEnc', 'block', 'a2']]]);
      await setEnc('warn');
    });

    it('[MD-32][R-28] 컬럼 코드 그룹(T-P3-902) — 조회 · 승인 재검사가 도메인 다름(codeDom) · 사용 중지 · 남의 시스템 전용(codeGone, 이름 없이)을 같이 본다. 작업본 → 사본에 codeId를 싣는 것은 T-P3-802', async () => {
      const O = pg.owner.db;
      const mk = async (n: number, codeId: string) => {
        const a = await mkArea(`코드그룹${codeId}`);
        await edit(a, 1, goodModel(a, 1));
        const snap = toSnapshot(await replay(a, 1)) as unknown as { entities: Array<{ attrs: Array<Record<string, unknown>> }> };
        Object.assign(snap.entities[0]!.attrs[1]!, { dom: 'D-C1', codeId });
        const hash = createHash('sha256').update(`code-902-${codeId}`).digest('hex');
        const [s] = await O.insert(SNAP).values({ areaId: a, ver: 1, hash, body: snap as unknown as Record<string, unknown>, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver }).returning({ id: SNAP.id });
        await O.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
        const id = `REQ-2099-09${n}`;
        await O.insert(D).values({ id, type: 'model', step: 'final', line: ['da', 'final'], systemCode: 'ERP', req: 'tmod', key: `model:${a}`, area: a, modelVer: 1, title: '확정', why: '확정 신청', snapshotId: s!.id, snapshotHash: hash, rev: 2 } as never);
        await O.insert(H).values([{ docId: id, step: 'da', act: 'submit', who: 'tmod', why: '확정 신청' }, { docId: id, step: 'da', act: 'approve', who: 'tda', why: '' }]);
        return id;
      };
      const rows = async (id: string) => ((await req('GET', `/approvals/${id}`, { who: 'tda' })).body.recheck as { model: { rows: Array<Row & { msg: string }> } }).model.rows.filter((i) => i.code.startsWith('code'));
      await dom('D-C1', '컬럼도메인', {});
      await dom('D-C2', '코드도메인', {});
      const code = (id: string, name: string, o: object) => O.insert(schema.codes).values({ id, src: 'org', name, abbr: id.replace('-', '_'), chosung: '', ...o } as never);
      await code('C-901', '다른도메인코드', { domainId: 'D-C2' });
      await code('C-902', '같은도메인코드', { domainId: 'D-C1' });
      await code('C-903', '멈춘코드', { domainId: 'D-C1', status: 'retired' });
      await code('C-904', '남의비밀코드', { domainId: 'D-C1', scope: 'system', targetSystem: 'RQMS' });
      const got: Record<string, unknown> = {};
      const raws: Record<string, string> = {};
      const ids: Record<string, string> = {};
      for (const [i, c] of ['C-901', 'C-902', 'C-903', 'C-904'].entries()) {
        ids[c] = await mk(i, c);
        const r = await rows(ids[c]!);
        got[c] = r.map((x) => [x.code, x.ai]);
        raws[c] = JSON.stringify(r);
      }
      expect(got).toEqual({ 'C-901': [['codeDom', 'a2']], 'C-902': [], 'C-903': [['codeGone', 'a2']], 'C-904': [['codeGone', 'a2']] });
      expect(raws['C-904']).not.toContain('남의비밀코드');
      // 영구 삭제의 남은 참조 — 투영이 없는(원본 재계산) 길도 컬럼에 직접 연결한 코드를 센다
      expect((await countRefs(pg.db, 'code', 'C-901', '다른도메인코드')).models).toBe(1);
      expect((await countRefs(pg.db, 'code', 'C-999', '없는코드')).models).toBe(0);
      // 기준이 막음이면 마지막 승인이 막힌다(경고면 통과 — 기본 등급)
      await pg.owner.db.transaction(async (tx) => {
        const pb = defaultPolicyBody();
        const ver = (await readRulePolicy(tx))!.ver;
        const r = await saveRulePolicy(tx, { expectVer: ver, body: { ...pb, modelInput: { ...pb.modelInput, codeGroup: 'block' } } as unknown as Record<string, unknown>, changes: [{ k: 'input', f: 'codeGroup', label: '코드 그룹', from: 'warn', to: 'block' }], what: '시험', why: '시험 변경', by: 'tadm', byName: 'tadm' });
        expect(r.ok).toBe(true);
      });
      const no = await approve(ids['C-901']!);
      expect([no?.status, (no?.body.detail as { recheck: Array<{ key: string; message: string }> }).recheck]).toEqual([409, [{ key: '사원정보.수정일시', message: expect.stringContaining('도메인이 다름'), grp: 'std' }]]);
      expect(await approve(ids['C-902']!)).toBeNull();
      await setEnc('warn'); // 기준을 기본 등급(codeGroup 경고)으로 되돌린다
      expect(await approve(ids['C-901']!)).toBeNull();
    });
  });
});
