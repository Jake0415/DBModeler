// T-P5-209 통합 — DB 카탈로그 C3 서버를 실제 DB(Testcontainers · 앱 계정)로: DDL 파일 판(미리보기 · 판 저장 method/fmt ddl · 막음 422 · CSV와 섞기 422)
// → 표시 판정(perms.import · archive) → DB에만 있는 테이블 가져오기(미리보기 · 실행 — 권한 · 범위 · 소속 · 최신 판 · 결재 중 · 서명/rev 409 · 감사 실패 되돌림)
// → 삭제한 시스템 보관 조회(권한을 원천 조회보다 먼저 · 살아 있는 시스템 404) · 보관 원천이 걸린 코드 [예약 풀기] 409(F-1646 서버 몫).
// collab은 HTTP 가짜(model-imports.collab.test와 같은 방식 — 계약 @neodb/model-doc batch-protocol로 요청을 검사하고 collab 트랜잭션이 쓰는 행을 같은 모양으로 쓴다).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import * as Y from 'yjs';
import { insertAudit, schema } from '@neodb/db';
import { DBCAT_ARCHIVE_WHY, DBCAT_IMPORT_WHY, defaultCheckPolicy, type Role } from '@neodb/domain';
import {
  buildImport, createDoc, createImportView, addEntity, itemKeysOfTransaction, liveItems, parseBatchRequest, SCHEMA_VER, type BatchRequest, type ImportDbcatPayload, type ImportExcelPayload,
} from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { loadDoc } from '../../src/model-imports/plan-context.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

type J = Record<string, unknown>;
const B = schema.intakeBatches, CB = schema.changeBatches, CP = schema.ydocCheckpoints, US = schema.userSystems, MV = schema.modelVersions;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; kind?: 'aud' | 'out' }> = {
  toutm: { roles: ['modeler'], systems: ['ERP'], kind: 'out' }, // T-P5-214 — 외주 계정(조회 범위 = 담당 시스템 ERP만)
  tadm: { roles: ['admin'], systems: [] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tmodh: { roles: ['modeler'], systems: ['HRM'] },
  town: { roles: ['owner'], systems: [] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
};
const SECRET = 'api-collab-secret-209';
const SRC = 'SRC-ERP-OP';
/** 원천 스키마 ERP · HR(앞이 먼저). 스키마 없는 이름은 ERP. 이름 없는 제약 · 인덱스 · 읽지 않은 문장 경고 */
const DDL = [
  '-- ERP 카탈로그',
  'create table dept_m (dept_cd varchar2(5) not null, dept_nm varchar2(100), constraint dept_m_pk primary key (dept_cd));',
  "comment on table dept_m is '부서';",
  'create table emp_d (emp_no varchar2(10) primary key, dept_cd varchar2(5) not null references dept_m (dept_cd), grd_cd varchar2(3), sal number(12,2) default 0,',
  '  constraint emp_d_fk2 foreign key (grd_cd) references grd_m (grd_cd));',
  'create table hr.dept_m (dept_cd varchar2(5));',
  'create table grd_m (grd_cd varchar2(3) primary key);',
  'create index emp_d_ix on emp_d (dept_cd);',
  'create view v_emp as select * from emp_d;',
].join('\n');

function multipart(files: Array<{ name: string; data: string }>): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const f of files) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(f.data), Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}

describe('통합: DB 카탈로그 C3 서버(T-P5-209)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  let fake: Server;
  /** hold = gate가 풀릴 때까지 응답 · 적용을 미룸 · late = 묶음 행을 잠근 채 503(결과 불명)을 먼저 보내고 잠시 뒤 실제로 적용(응답 유실 — TP5209-05) */
  /** lostHold = 묶음 행을 잠근 채 503(결과 불명)을 먼저 보내고 gate가 풀릴 때까지 커밋을 미룸(응답 유실 뒤 지연된 collab — TP5209-04) */
  let mode: 'apply' | 'audit_failed' | 'auditFailDeadlock' | 'hold' | 'late' | 'lostHold' = 'apply';
  /** auditFailDeadlock — api 적용 트랜잭션이 교착 희생으로 되돌려졌다(가짜 collab이 원천 잠금을 얻음) */
  let deadlockApi = false;
  let gate: Promise<void> = Promise.resolve();
  const calls: Array<{ areaId: string; ver: number; body: BatchRequest; valid: boolean }> = [];
  const ck: Record<string, string> = {};
  const A: Record<string, string> = {};
  let snap1 = '';

  const req = (method: 'GET' | 'POST' | 'DELETE', url: string, who: string, o: { body?: unknown; ifMatch?: string | number; idem?: string } = {}): Promise<Reply> => {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    if (method !== 'GET') headers['x-neodb-actor'] = who;
    return api.call(method, `/api/v1${url}`, { cookie: ck[who], body: o.body, headers });
  };
  const ok = (r: Reply, status = 200) => { expect(r.status, JSON.stringify(r.body).slice(0, 800)).toBe(status); return r.body; };
  const code = (r: Reply) => (r.body as { code?: string }).code;
  const upload = async (who: string, src: string, fs2: Array<{ name: string; data: string }>) => {
    const m = multipart(fs2);
    const r = await api.app.inject({ method: 'POST', url: `/api/v1/dbcat/sources/${src}/previews`, payload: m.payload, headers: { ...m.headers, 'idempotency-key': `up-${randomUUID()}`, 'x-neodb-actor': who }, cookies: { neodb_sid: ck[who]! } });
    return { status: r.statusCode, body: r.json() as J };
  };
  const saveDdl = async (who: string, src: string, data: string) => {
    const p = await upload(who, src, [{ name: 'catalog.sql', data }]);
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    return ok(await req('POST', `/dbcat/sources/${src}/snapshots`, who, { body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: `sv-${randomUUID()}` }), 201);
  };
  const auditsOf = async (act: string) => pg.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.act, act));
  const sysRev = async (c: string) => Number((await pg.owner.pool.query('select rev from catalog.systems where code = $1', [c])).rows[0]!.rev);

  /** collab 묶음 트랜잭션이 쓰는 것을 같은 모양으로(갱신 · change_batches · 항목 변경 · 업무 상태 · 감사) */
  async function emulate(areaId: string, ver: number, r: BatchRequest, locked?: () => Promise<void>) {
    const cur = await loadDoc(pg.db, areaId, ver);
    const doc = new Y.Doc();
    if (cur) Y.applyUpdate(doc, Y.encodeStateAsUpdate(cur.doc));
    const sv = Y.encodeStateVector(doc);
    const keys = new Set<string>();
    doc.on('afterTransaction', (tr: Y.Transaction) => { for (const k of itemKeysOfTransaction(tr)) keys.add(k); });
    const p = r.payload as ImportDbcatPayload;
    const had = new Set(liveItems(doc).entities.map((e) => e.id));
    const b = buildImport(doc, { batchId: p.batchId, draft: p.draft, plan: p.plan, otherEntities: p.otherEntities, reviveEntities: p.reviveEntities });
    // collab import_dbcat처럼 같은 묶음 안에서 가져온 테이블 보기(T-P5-214) — 실제 collab 처리는 apps/collab batch.import 통합 시험이 본다
    if (r.kind === 'import_dbcat') createImportView(doc, { name: p.view.name, imp: p.batchId, entityIds: liveItems(doc).entities.filter((e) => !had.has(e.id) && !e.ref).map((e) => e.id) });
    const cbId = randomUUID();
    const seq = (cur?.seq ?? 0) + 1;
    await pg.db.transaction(async (tx) => {
      // collab 묶음 트랜잭션처럼 업무 상태 행을 먼저 잠근다
      await tx.select().from(B).where(eq(B.id, r.expect.importBatchId!)).for('update');
      if (locked) await locked();
      await tx.insert(CB).values({ id: cbId, areaId, ver, kind: r.kind as 'import_dbcat', by: r.actor.id, seqFrom: seq, seqTo: seq, createdIds: b.createdIds, linkedRelIds: b.linkedRelIds });
      await tx.insert(schema.ydocUpdates).values({ areaId, ver, seq, userId: r.actor.id, batchId: cbId, update: Buffer.from(Y.encodeStateAsUpdate(doc, sv)) });
      if (keys.size) await tx.insert(schema.itemChanges).values([...keys].map((itemKey) => ({ areaId, ver, itemKey, seq, userId: r.actor.id, batchId: cbId })));
      await tx.update(B).set({ status: 'applied', appliedAt: new Date(), changeBatchId: cbId, rev: r.expect.importBatchRev! + 1 }).where(eq(B.id, r.expect.importBatchId!));
      await insertAudit(tx, { actor: { id: r.actor.id, name: r.actor.name }, kind: 'work', act: r.audit.act, target: r.audit.target, why: r.audit.why, sysCode: r.audit.sysCode, after: { ...(r.audit.after ?? {}), changeBatchId: cbId } });
    });
    return { seqFrom: seq, seqTo: seq, changeBatchId: cbId, createdIds: b.createdIds, linkedRelIds: b.linkedRelIds, replayed: false };
  }

  async function area(name: string, c = 'ERP', ents: Array<{ phys: string }> = []) {
    const id = ok(await req('POST', `/systems/${c}/areas`, 'tadm', { body: { name }, idem: `a-${randomUUID()}` }), 201).id as string;
    const doc = createDoc({ systemCode: c, area: id, ver: 1 });
    for (const e of ents) addEntity(doc, { id: randomUUID(), name: e.phys, phys: e.phys, attrs: [{ id: randomUUID(), name: '코드', phys: `${e.phys}_CD`, type: 'VARCHAR2', len: 5, pk: true, nn: true }] });
    await pg.db.insert(CP).values({ areaId: id, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
    return id;
  }
  const preview = (who: string, snap: string, areaId: string, tables: string[]) => req('POST', `/dbcat/snapshots/${snap}/import-preview`, who, { body: { areaId, tables } });
  const run = (who: string, snap: string, body: J) => req('POST', `/dbcat/snapshots/${snap}/import`, who, { body, idem: `im-${randomUUID()}` });

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat3-'));
    const secretFile = path.join(files, 'collab-secret');
    fs.writeFileSync(secretFile, `${SECRET}\n`);
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    fake = createServer((rq, rs) => {
      const chunks: Buffer[] = [];
      rq.on('data', (c: Buffer) => chunks.push(c));
      rq.on('end', () => void (async () => {
        const m = /\/internal\/v1\/areas\/([^/]+)\/versions\/(\d+)\/batches$/.exec(rq.url ?? '');
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as BatchRequest;
        calls.push({ areaId: m![1]!, ver: Number(m![2]), body, valid: parseBatchRequest(body) !== null });
        const send = (status: number, b: unknown) => { rs.writeHead(status, { 'content-type': 'application/json' }); rs.end(JSON.stringify(b)); };
        if (mode === 'audit_failed') return send(500, { code: 'audit_failed' });
        if (mode === 'auditFailDeadlock') {
          // [F-1662] collab 감사 실패(확정된 오류)를 보낸 뒤 api 적용 트랜잭션의 묶음 확정(묶음 행 FOR UPDATE)을 교착으로 실패시킨다 —
          // 묶음 행을 먼저 잠근 채 응답 → api가 그 행을 기다리기 시작한 뒤 api가 쥔 원천 행(FOR SHARE)을 FOR UPDATE로 요청 → api 쪽이 먼저 기다렸으므로 api 문장이 교착 희생(40P01).
          // api는 트랜잭션 밖에서 다시 버리기(settle)가 성공한다. 이쪽이 원천 잠금을 얻었다 = api 트랜잭션이 되돌려졌다
          const c = await pg.owner.pool.connect();
          try {
            await c.query('begin');
            await c.query('select 1 from intake.batches where id = $1 for update', [body.expect.importBatchId]);
            const me = (await c.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid;
            send(500, { code: 'audit_failed' });
            // [F-1675] 시간(300ms)에 기대지 않는다 — api 백엔드가 이 연결이 쥔 묶음 행을 실제로 기다리기 시작한 것(pg_locks not granted · pg_blocking_pids에 이 연결)을 본 뒤 교착을 만든다
            for (let i = 0; ; i++) {
              const { rows } = await c.query<{ n: string }>(
                "select count(*) n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and a.pid <> $1 and $1 = any(pg_blocking_pids(l.pid))", [me]);
              if (Number(rows[0]!.n) > 0) break;
              if (i > 600) throw new Error('api가 묶음 행 잠금을 기다리지 않습니다(30초)');
              await new Promise((r) => setTimeout(r, 50));
            }
            await c.query('select 1 from dbcat.sources where id = $1 for update', [SRC]);
            deadlockApi = true;
          } finally {
            await c.query('rollback').catch(() => undefined);
            c.release();
          }
          return;
        }
        if (mode === 'late') {
          await emulate(m![1]!, Number(m![2]), body, async () => { send(503, { code: 'unavailable' }); await new Promise((r) => setTimeout(r, 400)); });
          return;
        }
        if (mode === 'lostHold') {
          const g = gate;
          await emulate(m![1]!, Number(m![2]), body, async () => { send(503, { code: 'unavailable' }); await g; });
          return;
        }
        if (mode === 'hold') await gate;
        send(200, await emulate(m![1]!, Number(m![2]), body));
      })().catch((e) => { rs.writeHead(500); rs.end(String(e)); }));
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    process.env.FILES_DIR = files;
    process.env.COLLAB_RPC_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    process.env.COLLAB_RPC_SECRET_FILE = secretFile;
    api = await startApi(appUrl(pg));
    for (const [id, a] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: a.roles });
      if (a.kind) await pg.owner.db.update(schema.users).set({ kind: a.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const s of a.systems) await pg.owner.db.insert(US).values({ userId: id, systemCode: s });
      const r = await api.login(id, PW);
      expect(r.status, `${id} ${JSON.stringify(r.body)}`).toBe(200);
      ck[id] = r.cookie!;
    }
    for (const [c, n] of [['ERP', 'ERP 시스템'], ['HRM', '인사 시스템'], ['OLDS', '구 민원관리']] as const) {
      ok(await req('POST', '/systems', 'tadm', { body: { code: c, name: n, dbms: 'Oracle', dbmsVersion: '19c', schema: c }, idem: `s-${c}` }), 201);
    }
    ok(await req('POST', '/systems/ERP/dbcat/sources', 'tadm', { body: { env: '운영', schemas: ['ERP', 'HR'] }, idem: 'src-erp' }), 201);
    ok(await req('POST', '/systems/OLDS/dbcat/sources', 'tadm', { body: { env: '운영', schemas: ['OLDS'] }, idem: 'src-old' }), 201);
    A.work = await area('인사 작업', 'ERP', [{ phys: 'GRD_M' }]);
    A.other = await area('공통', 'ERP', [{ phys: 'CD_M' }]);
    A.hrm = await area('인사(HRM)', 'HRM');
  }, 300_000);
  afterAll(async () => {
    await api?.close(); await pg?.stop(); fake?.close();
    fs.rmSync(files, { recursive: true, force: true });
    delete process.env.FILES_DIR; delete process.env.COLLAB_RPC_URL; delete process.env.COLLAB_RPC_SECRET_FILE;
  });

  describe('DDL 파일 판(C3 §2)', () => {
    it('[BH-db-catalog-056][BH-db-catalog-058][BH-db-catalog-060] .sql 올리기 → 201 ready · method ddl · 원천 첫 스키마 · 경고 → 판 저장 method ddl · fmt ddl · 감사 ‘DDL 파일’', async () => {
      const p = await upload('tmod', SRC, [{ name: 'catalog.sql', data: DDL }]);
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      expect(p.body).toMatchObject({ status: 'ready', ok: true, method: 'ddl', kinds: { ddl: 'catalog.sql' }, counts: { t: 4 } });
      const warns = (p.body.warns as J[]).map((w) => String(w.k)).join(' | ');
      expect(warns).toContain('스키마');
      const g = ok(await req('GET', `/dbcat/previews/${p.body.id}`, 'tmod'));
      expect(g.method).toBe('ddl');
      const s = ok(await req('POST', `/dbcat/sources/${SRC}/snapshots`, 'tmod', { body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 'sv-ddl-1' }), 201);
      expect(s.snapshot).toMatchObject({ method: 'ddl', fmt: 'ddl', files: [{ name: 'catalog.sql' }] });
      snap1 = (s.snapshot as J).id as string;
      const [row] = await pg.db.select().from(schema.dbcatSnapshots).where(eq(schema.dbcatSnapshots.id, snap1));
      expect([row!.method, row!.fmt]).toEqual(['ddl', 'ddl']);
      expect((await auditsOf('DB 카탈로그 판 저장')).some((a) => a.target.startsWith(snap1) && a.why.startsWith('DDL 파일 · 테이블 4'))).toBe(true);
      const list = ok(await req('GET', `/dbcat/sources/${SRC}/snapshots`, 'tmod'));
      expect((list.items as J[])[0]).toMatchObject({ id: snap1, method: 'ddl', fmt: 'ddl' });
      const t = ok(await req('GET', `/dbcat/snapshots/${snap1}/tables`, 'tmod'));
      expect((t.items as J[]).map((x) => `${x.s}.${x.t}`)).toEqual(['ERP.DEPT_M', 'ERP.EMP_D', 'ERP.GRD_M', 'HR.DEPT_M']);
    });

    it('[BH-db-catalog-059] 깨진 DDL(같은 테이블 두 번 · 닫히지 않은 따옴표)은 미리보기 ok=false + 파일 · 줄 — 판 저장 422 DBCAT_DDL_INVALID(detail.blocks)', async () => {
      const p = await upload('tmod', SRC, [{ name: 'bad.sql', data: "create table a (x number);\ncreate table a (y number);\ncomment on table a is 'oops;" }]);
      expect(p.status).toBe(201);
      expect(p.body.ok).toBe(false);
      expect((p.body.blocks as string[]).join('\n')).toMatch(/bad\.sql \d+행/);
      const r = await req('POST', `/dbcat/sources/${SRC}/snapshots`, 'tmod', { body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 'sv-bad' });
      expect(r.status).toBe(422);
      expect(code(r)).toBe('DBCAT_DDL_INVALID');
      expect(((r.body.detail as J).blocks as string[]).length).toBeGreaterThan(0);
    });

    it('[BH-db-catalog-057] CSV와 DDL을 함께 고르면 422 DBCAT_MIXED_FORMAT — 읽지 않음(미리보기 행 없음)', async () => {
      const before = (await pg.db.select().from(schema.dbcatPreviews)).length;
      const p = await upload('tmod', SRC, [{ name: 't.csv', data: 'SCHEMA_NAME,TABLE_NAME\nERP,X\n' }, { name: 'a.sql', data: 'create table x (a number);' }]);
      expect(p.status).toBe(422);
      expect(p.body.code).toBe('DBCAT_MIXED_FORMAT');
      expect((await pg.db.select().from(schema.dbcatPreviews)).length).toBe(before);
    });
  });

  describe('표시 판정(perms.import · archive — C3 §1)', () => {
    it('[BH-db-catalog-063] 모델러 · 업무 담당자 = 가져올 수 있음, 기관 담당자 = 역할 없음(숨김), [삭제한 시스템 보관]은 Admin · 감리만', async () => {
      expect((ok(await req('GET', '/systems/ERP/dbcat/sources', 'tmod')).perms as J)).toMatchObject({ import: { role: true, why: null }, archive: false });
      expect((ok(await req('GET', '/systems/ERP/dbcat/sources', 'tbiz')).perms as J)).toMatchObject({ import: { role: true, why: null }, archive: false });
      expect((ok(await req('GET', '/systems/ERP/dbcat/sources', 'town')).perms as J)).toMatchObject({ import: { role: false, why: DBCAT_IMPORT_WHY.role }, archive: false });
      expect((ok(await req('GET', '/systems/ERP/dbcat/sources', 'tadm')).perms as J)).toMatchObject({ import: { role: false }, archive: true });
      expect((ok(await req('GET', '/systems/ERP/dbcat/sources', 'taud')).perms as J)).toMatchObject({ archive: true });
    });
  });

  describe('DB에만 있는 테이블 가져오기(C3 §3)', () => {
    const ALL = ['ERP.DEPT_M', 'ERP.EMP_D', 'ERP.GRD_M', 'HR.DEPT_M'];

    it('[BH-db-catalog-064][BH-db-catalog-065] 미리보기 — 추가 · 건너뜀(그 영역 같은 물리명 · 앞 스키마 같은 이름) · 관계(함께 가져오는 테이블 · 기존 엔터티) · 서명 · rev', async () => {
      const p = ok(await preview('tmod', snap1, A.work!, ALL));
      expect(p).toMatchObject({ snapshotId: snap1, sourceId: SRC, systemCode: 'ERP', areaId: A.work, areaName: '인사 작업', ver: 1, rev: 0 });
      const v = Object.fromEntries((p.tables as J[]).map((t) => [t.key, t.verdict]));
      expect(v).toEqual({ 'ERP.DEPT_M': 'add', 'ERP.EMP_D': 'add', 'ERP.GRD_M': 'skip', 'HR.DEPT_M': 'skip' });
      expect((p.tables as J[]).find((t) => t.key === 'ERP.GRD_M')!.why).toBe('같은 물리명이 업무 영역 ‘인사 작업’에 있습니다');
      // EMP_D.GRD_CD → GRD_M: 그 영역 GRD_M 엔터티에 GRD_CD 속성이 없어(GRD_M_CD) 관계로 이을 수 없다 → FK 후보만(TP5209-02 — 미리보기 건수 = 실제 반영)
      expect((p.rels as J[]).map((r) => [r.child, (r.parent as J).kind])).toEqual([['ERP.EMP_D', 'table']]);
      expect(p.counts).toEqual({ add: 2, skip: 2, out: 0, rels: 1, fkOnly: 1 });
      expect(String(p.sig)).toMatch(/^[0-9a-f]{64}$/);
      // 업무 담당자도 담당 시스템 안이면 할당 밖 영역에 가져온다(15-rbac §2 model.edit)
      expect(ok(await preview('tbiz', snap1, A.other!, ['ERP.DEPT_M'])).counts).toMatchObject({ add: 1 });
    });

    it('[BH-db-catalog-066] 거부 — 역할 없음 · 담당 밖 403 DBCAT_IMPORT_FORBIDDEN · 다른 시스템 영역 422 · 고른 것 없음 422 · 없는 판 404', async () => {
      const town = await preview('town', snap1, A.work!, ALL);
      expect([town.status, code(town)]).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN']);
      const taud = await run('taud', snap1, { areaId: A.work, tables: ALL, sig: 'a'.repeat(64), rev: 0 });
      expect([taud.status, code(taud)]).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN']);
      const out = await preview('tmodh', snap1, A.work!, ALL);
      expect([out.status, code(out), (out.body.detail as J).why]).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN', DBCAT_IMPORT_WHY.scope]);
      const mis = await preview('tmod', snap1, A.hrm!, ALL);
      expect([mis.status, code(mis)]).toEqual([422, 'DBCAT_AREA_MISMATCH']);
      const empty = await preview('tmod', snap1, A.work!, []);
      expect([empty.status, code(empty)]).toEqual([422, 'DBCAT_IMPORT_EMPTY']);
      const allSkip = await preview('tmod', snap1, A.work!, ['ERP.GRD_M']);
      expect([allSkip.status, code(allSkip)]).toEqual([422, 'DBCAT_IMPORT_EMPTY']);
      const nf = await preview('tmod', 'CAT-ERP-OP-999', A.work!, ALL);
      expect(nf.status).toBe(404);
    });

    it('[BH-db-catalog-067][BH-db-catalog-068] 실행 — model-imports 이력(kind dbcat) · 묶음 id · 감사 ‘DB 카탈로그에서 모델로 가져오기’ · 다시 미리보기하면 건너뜀', async () => {
      const p = ok(await preview('tmod', snap1, A.work!, ALL));
      calls.length = 0;
      const r = ok(await run('tmod', snap1, { areaId: A.work, tables: ALL, sig: p.sig, rev: p.rev }), 201);
      expect(r).toMatchObject({ areaId: A.work, ver: 1, viewName: `가져온 테이블 (DB 카탈로그 ${snap1})`, counts: p.counts });
      // collab 묶음 요청 — 종류 import_dbcat · 요청 키 import_dbcat:{묶음}:{rev} · 가져온 테이블 보기 이름(T-P5-214 · F-1650 · TP5209-01)
      expect(calls).toHaveLength(1);
      expect(calls[0]!.valid).toBe(true);
      expect(calls[0]!.body.kind).toBe('import_dbcat');
      expect(calls[0]!.body.requestKey).toBe(`import_dbcat:${r.importId}:1`);
      expect((calls[0]!.body.payload as ImportDbcatPayload).view).toEqual({ name: `가져온 테이블 (DB 카탈로그 ${snap1})` });
      expect(calls[0]!.body.audit).toMatchObject({ act: 'DB 카탈로그에서 모델로 가져오기', target: `인사 작업 (${A.work})`, why: `${snap1}(${SRC}) → 인사 작업 v1 작업 중 · 테이블 2 · 건너뜀 2 · 뺌 0 · 관계 1` });
      // [TP5209-02] 미리보기 건수 = 보낸 계획 = 실제 모델 반영 = 감사 건수(GRD_CD FK — 실행 때 다른 계획기로 관계를 다시 판정하지 않음)
      const sent = calls[0]!.body.payload as ImportExcelPayload;
      expect(sent.plan.tables.map((t) => [t.phys, t.action])).toEqual([['DEPT_M', 'add'], ['EMP_D', 'add']]);
      expect(sent.plan.relations.map((x) => [x.child, x.parentKind, x.parentPhys])).toEqual([['EMP_D', 'file', 'DEPT_M']]);
      expect(sent.plan.relations.length).toBe((p.counts as J).rels);
      const relsLive = liveItems((await loadDoc(pg.db, A.work!, 1))!.doc).relations;
      expect(relsLive.length).toBe((p.counts as J).rels);
      expect((await auditsOf('DB 카탈로그에서 모델로 가져오기'))[0]!.after).toMatchObject({ tables: 2, skip: 2, out: 0, relations: 1, fkOnly: 1 });
      const [b] = await pg.db.select().from(B).where(eq(B.id, r.importId as string));
      expect(b).toMatchObject({ kind: 'dbcat', status: 'applied', target: 'existing_area', areaId: A.work, fileName: `DB 카탈로그 ${snap1}`, fileKey: `dbcat-snapshot/${snap1}`, fileSha256: p.sig, changeBatchId: r.changeBatchId });
      expect(b!.basis).toMatchObject({ snapshotId: snap1, sourceId: SRC });
      const [cb] = await pg.db.select().from(CB).where(eq(CB.id, r.changeBatchId as string));
      expect(cb!.kind).toBe('import_dbcat');
      expect((await auditsOf('DB 카탈로그에서 모델로 가져오기')).length).toBe(1);
      const live = liveItems((await loadDoc(pg.db, A.work!, 1))!.doc);
      expect(live.entities.map((e) => e.phys).sort()).toEqual(['DEPT_M', 'EMP_D', 'GRD_M']);
      // 가져온 테이블 보기 — 응답 viewName과 같은 이름 · 가져온 엔터티만(기존 GRD_M 제외) · imp = 가져오기 묶음 id
      const view = live.views.find((v) => v.name === r.viewName)!;
      expect(view.imp).toBe(r.importId);
      expect(view.pos.map((x) => live.entities.find((e) => e.id === x.entity)!.phys).sort()).toEqual(['DEPT_M', 'EMP_D']);
      // 가져오기 이력(model-imports)에 kind dbcat으로 보인다 · 응답 근거는 계약 ImportBasis 칸만
      const h = ok(await req('GET', `/areas/${A.work}/model-imports`, 'tmod'));
      expect((h.items as J[]).map((x) => x.kind)).toContain('dbcat');
      const g = ok(await req('GET', `/model-imports/${r.importId}`, 'tmod'));
      expect(Object.keys((g.batch as J).basis as J).sort()).toEqual(['dictRev', 'editionVer', 'namingTemplateId', 'namingTemplateVer', 'rulesVer', 'typeMapRev']);
      // 같은 테이블 다시 = 건너뜀만 → 422
      const again = await preview('tmod', snap1, A.work!, ['ERP.DEPT_M', 'ERP.EMP_D']);
      expect([again.status, code(again)]).toEqual([422, 'DBCAT_IMPORT_EMPTY']);
    });

    it('[BH-db-catalog-069] 서명 · rev가 미리보기와 다르면 409 DBCAT_IMPORT_STALE — 쓰지 않음', async () => {
      const a = await area('스테일', 'ERP');
      const s = ((await saveDdl('tmod', SRC, 'create table stale_t (a number);')).snapshot as J).id as string;
      const p = ok(await preview('tmod', s, a, ['ERP.STALE_T']));
      const n = calls.length;
      const bad = await run('tmod', s, { areaId: a, tables: ['ERP.STALE_T'], sig: 'f'.repeat(64), rev: p.rev });
      expect([bad.status, code(bad)]).toEqual([409, 'DBCAT_IMPORT_STALE']);
      const rev = await run('tmod', s, { areaId: a, tables: ['ERP.STALE_T'], sig: p.sig, rev: Number(p.rev) + 1 });
      expect([rev.status, code(rev)]).toEqual([409, 'DBCAT_IMPORT_STALE']);
      // [TP5209-03] 미리보기 뒤 그 테이블이 다른 영역에 생겨 가져올 것이 0이 됐어도 — 변경(서명) 판정이 먼저: 422 EMPTY가 아니라 409 STALE
      await area('스테일 선점', 'ERP', [{ phys: 'STALE_T' }]);
      const gone = await run('tmod', s, { areaId: a, tables: ['ERP.STALE_T'], sig: p.sig, rev: p.rev });
      expect([gone.status, code(gone)]).toEqual([409, 'DBCAT_IMPORT_STALE']);
      expect(calls.length).toBe(n);
      expect((await pg.db.select().from(B).where(and(eq(B.kind, 'dbcat'), eq(B.areaId, a)))).length).toBe(0);
    });

    it('[BH-db-catalog-069] 감사(collab 묶음) 실패면 500 SERVER_AUDIT_FAILED — 모델 · 이력이 남지 않음(묶음 discarded)', async () => {
      const a = await area('감사실패', 'ERP');
      const s = ((await saveDdl('tmod', SRC, 'create table audit_t (a number);')).snapshot as J).id as string;
      const p = ok(await preview('tmod', s, a, ['ERP.AUDIT_T']));
      mode = 'audit_failed';
      try {
        const r = await run('tmod', s, { areaId: a, tables: ['ERP.AUDIT_T'], sig: p.sig, rev: p.rev });
        expect([r.status, code(r)]).toEqual([500, 'SERVER_AUDIT_FAILED']);
      } finally { mode = 'apply'; }
      const rows = await pg.db.select().from(B).where(and(eq(B.kind, 'dbcat'), eq(B.areaId, a)));
      expect(rows.map((x) => x.status)).toEqual(['discarded']);
      expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).entities).toEqual([]);
      const h = ok(await req('GET', `/areas/${a}/model-imports`, 'tmod'));
      expect(h.items).toEqual([]);
    });

    it('[F-1662][BH-db-catalog-069] collab 감사 실패 뒤 로컬 묶음 확정 · 커밋이 실패해도 — 다시 버리기가 성공하면 확정된 오류 그대로 500 SERVER_AUDIT_FAILED(409 collab_unavailable 아님)', async () => {
      const a = await area('감사실패 커밋실패', 'ERP');
      const s = ((await saveDdl('tmod', SRC, 'create table audit_k (a number);')).snapshot as J).id as string;
      const p = ok(await preview('tmod', s, a, ['ERP.AUDIT_K']));
      mode = 'auditFailDeadlock';
      try {
        const r = await run('tmod', s, { areaId: a, tables: ['ERP.AUDIT_K'], sig: p.sig, rev: p.rev });
        expect(deadlockApi, 'api 적용 트랜잭션이 되돌려졌다(로컬 확정 실패)').toBe(true);
        expect([r.status, code(r)], JSON.stringify(r.body)).toEqual([500, 'SERVER_AUDIT_FAILED']);
      } finally { mode = 'apply'; }
      const rows = await pg.db.select().from(B).where(and(eq(B.kind, 'dbcat'), eq(B.areaId, a)));
      expect(rows.map((x) => x.status)).toEqual(['discarded']);
      expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).entities).toEqual([]);
    });

    it('[BH-db-catalog-066] 결재 중 영역 409 LOCK_HELD · 최신 판이 아니면 409 DBCAT_SNAPSHOT_NOT_LATEST · 시스템 사용 중지 409 DBCAT_WRITE_LOCKED', async () => {
      const s2 = await saveDdl('tmod', SRC, 'create table new_t (a number);');
      const snap2 = (s2.snapshot as J).id as string;
      const a = await area('결재중', 'ERP');
      const body = { schemaVer: SCHEMA_VER, meta: {}, entities: [], relations: [], views: [], memos: [] };
      const [ms] = await pg.owner.db.insert(schema.snapshots).values({ areaId: a, ver: 1, hash: randomUUID().replace(/-/g, '').padEnd(64, '0'), body, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: defaultCheckPolicy().ver, by: 'tmod' }).returning();
      await pg.owner.db.update(MV).set({ state: 'review', snapshotId: ms!.id }).where(and(eq(MV.areaId, a), eq(MV.ver, 1)));
      const lock = await preview('tmod', snap2, a, ['ERP.NEW_T']);
      expect([lock.status, code(lock)]).toEqual([409, 'LOCK_HELD']);
      const old = await preview('tmod', snap1, A.other!, ['ERP.DEPT_M']);
      expect([old.status, code(old)]).toEqual([409, 'DBCAT_SNAPSHOT_NOT_LATEST']);
      await pg.owner.pool.query("update catalog.systems set off = true where code = 'ERP'");
      try {
        const off = await preview('tmod', snap2, A.other!, ['ERP.NEW_T']);
        expect([off.status, code(off)]).toEqual([409, 'DBCAT_WRITE_LOCKED']);
      } finally { await pg.owner.pool.query("update catalog.systems set off = false where code = 'ERP'"); }
      expect(ok(await preview('tmod', snap2, A.other!, ['ERP.NEW_T'])).counts).toMatchObject({ add: 1 });
    });

    it('[BH-db-catalog-066] 담당 배정이 회수되면 다음 요청부터 바로 403 DBCAT_IMPORT_FORBIDDEN(세션 계정도 DB에서 다시 읽힌다)', async () => {
      const s2 = ok(await req('GET', `/dbcat/sources/${SRC}/snapshots`, 'tmod'));
      const latest = (s2.items as J[])[0]!.id as string;
      expect(ok(await preview('tbiz', latest, A.other!, ['ERP.NEW_T'])).counts).toMatchObject({ add: 1 });
      await pg.owner.db.delete(US).where(and(eq(US.userId, 'tbiz'), eq(US.systemCode, 'ERP')));
      try {
        const r = await preview('tbiz', latest, A.other!, ['ERP.NEW_T']);
        expect([r.status, code(r), (r.body.detail as J).why]).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN', DBCAT_IMPORT_WHY.scope]);
      } finally { await pg.owner.db.insert(US).values({ userId: 'tbiz', systemCode: 'ERP' }); }
    });

    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const newSnap = async (ddl: string) => ((await saveDdl('tmod', SRC, ddl)).snapshot as J).id as string;
    /**
     * 원천 행(dbcat.sources) 행 잠금을 기다리는 연결 수(pg_locks — 쿼리 본문은 권한상 안 보여 잠금 표로 본다).
     * 기다리는 쪽 = 원천 tuple 잠금을 잡거나 기다리며 허가되지 않은 잠금이 있는 연결, 막는 쪽(pg_blocking_pids) = 원천 테이블 잠금을 쥔 연결(가져오기 트랜잭션).
     * 최대 10초 동안 0이 아니게 될 때까지 다시 본다.
     */
    const sourceLockWaits = async (): Promise<number> => {
      for (let i = 0; i < 200; i++) {
        const { rows } = await pg.owner.pool.query(`select count(distinct w.pid)::int as n from pg_locks w
          where not w.granted
            and exists (select 1 from pg_locks t where t.pid = w.pid and t.locktype = 'tuple' and t.relation = 'dbcat.sources'::regclass)
            and exists (select 1 from pg_locks h where h.pid = any(pg_blocking_pids(w.pid)) and h.locktype = 'relation' and h.relation = 'dbcat.sources'::regclass and h.granted)`);
        if (Number(rows[0]!.n) > 0) return Number(rows[0]!.n);
        await sleep(50);
      }
      return 0;
    };

    it('[TP5209-02] 이름만 다르고 부모 · 연결 컬럼이 같은 FK 두 개는 관계 한 건 — 미리보기 = 보낸 계획 = 모델 = 감사 건수', async () => {
      const a = await area('같은 연결 FK', 'ERP');
      const s = await newSnap([
        'create table dup_p (p_id number(10) primary key);',
        'create table dup_c (c_id number(10) primary key, p_id number(10),',
        '  constraint fk_dup_a foreign key (p_id) references dup_p (p_id),',
        '  constraint fk_dup_b foreign key (p_id) references dup_p (p_id));',
      ].join('\n'));
      const tables = ['ERP.DUP_C', 'ERP.DUP_P'];
      const p = ok(await preview('tmod', s, a, tables));
      expect((p.counts as J).rels).toBe(1);
      expect((p.rels as J[]).length).toBe(1);
      const n = calls.length;
      const r = ok(await run('tmod', s, { areaId: a, tables, sig: p.sig, rev: p.rev }), 201);
      expect(calls.length).toBe(n + 1);
      expect((calls[n]!.body.payload as ImportExcelPayload).plan.relations.length).toBe(1);
      expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).relations.length).toBe(1);
      const au = (await auditsOf('DB 카탈로그에서 모델로 가져오기')).filter((x) => (x.after as J).importId === r.importId);
      expect(au.map((x) => (x.after as J).relations)).toEqual([1]);
      expect(au[0]!.why).toContain('관계 1');
    });

    it('[TP5209-07] 컬럼 짝 A → B>C와 A>B → C는 미리보기 · 모델 · 감사 모두 관계 두 건이다', async () => {
      const a = await area('컬럼 이름에 구분자가 있는 FK', 'ERP');
      const s = await newSnap([
        'create table pair_p ("B>C" number(10) primary key, c number(10) unique);',
        'create table pair_c (id number(10) primary key, a number(10), "A>B" number(10),',
        '  constraint fk_pair_a foreign key (a) references pair_p ("B>C"),',
        '  constraint fk_pair_b foreign key ("A>B") references pair_p (c));',
      ].join('\n'));
      const tables = ['ERP.PAIR_C', 'ERP.PAIR_P'];
      const p = ok(await preview('tmod', s, a, tables));
      expect((p.counts as J).rels).toBe(2);
      expect(p.rels).toHaveLength(2);
      const r = ok(await run('tmod', s, { areaId: a, tables, sig: p.sig, rev: p.rev }), 201);
      expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).relations).toHaveLength(2);
      const au = (await auditsOf('DB 카탈로그에서 모델로 가져오기')).filter((x) => (x.after as J).importId === r.importId);
      expect(au.map((x) => (x.after as J).relations)).toEqual([2]);
      expect(au[0]!.why).toContain('관계 2');
    });

    it('[TP5209-05] collab 응답이 유실(503)됐지만 실제로 적용됐으면 — 묶음 행을 잠그고 확인해 최초 성공 결과(201 · 같은 change batch)를 돌려주고, 같은 멱등 키 재요청도 같은 결과', async () => {
      const a = await area('응답 유실', 'ERP');
      const s = await newSnap('create table lost_t (a number);');
      const p = ok(await preview('tmod', s, a, ['ERP.LOST_T']));
      const body = { areaId: a, tables: ['ERP.LOST_T'], sig: p.sig, rev: p.rev };
      const idem = `im-${randomUUID()}`;
      const n = calls.length;
      mode = 'late';
      let r: Reply | null = null;
      try { r = await req('POST', `/dbcat/snapshots/${s}/import`, 'tmod', { body, idem }); } finally { mode = 'apply'; }
      const out = ok(r!, 201);
      const [b] = await pg.db.select().from(B).where(eq(B.id, out.importId as string));
      expect(b).toMatchObject({ status: 'applied', changeBatchId: out.changeBatchId });
      expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).entities.map((e) => e.phys)).toEqual(['LOST_T']);
      expect(calls.length).toBe(n + 1);
      const again = ok(await req('POST', `/dbcat/snapshots/${s}/import`, 'tmod', { body, idem }), 201);
      expect([again.importId, again.changeBatchId]).toEqual([out.importId, out.changeBatchId]);
      expect(calls.length).toBe(n + 1);
    });

    it('[TP5209-04] 적용 중(collab 응답 전)에는 같은 원천의 판 저장이 기다린다 — 가져오기와 판 저장이 직렬화', async () => {
      const a = await area('직렬화', 'ERP');
      const s = await newSnap('create table ser_t (a number);');
      const p = ok(await preview('tmod', s, a, ['ERP.SER_T']));
      let release: () => void = () => {};
      gate = new Promise<void>((r) => { release = r; });
      mode = 'hold';
      const n = calls.length;
      try {
        const running = run('tmod', s, { areaId: a, tables: ['ERP.SER_T'], sig: p.sig, rev: p.rev });
        for (let i = 0; i < 200 && calls.length === n; i++) await sleep(50);
        expect(calls.length).toBe(n + 1);
        let saved = false;
        const saving = newSnap('create table ser_t2 (a number);').then((x) => { saved = true; return x; });
        // 판 저장(원천 FOR UPDATE)이 가져오기 트랜잭션(원천 FOR SHARE · collab 응답 대기)에 막혀 실제로 잠금을 기다린다(시간 경과만으로 판정하지 않음)
        expect(await sourceLockWaits()).toBeGreaterThan(0);
        expect(saved).toBe(false);
        release();
        expect((await running).status).toBe(201);
        await saving;
        expect(saved).toBe(true);
      } finally { mode = 'apply'; release(); }
    });

    it('[TP5209-04] 응답 유실(503) 뒤 묶음 결과가 확정될 때까지 원천 잠금을 쥔다 — 그사이 판 저장이 끼어들지 못하고, 지연된 collab 적용이 끝난 뒤에야 저장', async () => {
      const a = await area('유실 직렬화', 'ERP');
      const s = await newSnap('create table lh_t (a number);');
      const p = ok(await preview('tmod', s, a, ['ERP.LH_T']));
      let release: () => void = () => {};
      gate = new Promise<void>((r) => { release = r; });
      mode = 'lostHold';
      const n = calls.length;
      try {
        const running = run('tmod', s, { areaId: a, tables: ['ERP.LH_T'], sig: p.sig, rev: p.rev });
        for (let i = 0; i < 200 && calls.length === n; i++) await sleep(50);
        expect(calls.length).toBe(n + 1);
        // collab은 묶음 행을 잠근 채 503을 보냈다 — API는 결과를 모르는 상태로 묶음 확정을 기다린다
        let saved = false;
        let batchAtSave: string | null = null;
        const saving = newSnap('create table lh_t2 (a number);').then(async (x) => {
          saved = true;
          batchAtSave = (await pg.db.select({ st: B.status }).from(B).where(and(eq(B.kind, 'dbcat'), eq(B.areaId, a))))[0]?.st ?? null;
          return x;
        });
        expect(await sourceLockWaits()).toBeGreaterThan(0);
        expect(saved).toBe(false);
        release();
        const out = ok(await running, 201);
        await saving;
        expect(saved).toBe(true);
        // 판 저장은 묶음이 확정(applied)된 뒤에만 — 결과 불명 상태(ready)에서 끼어들지 않았다
        expect(batchAtSave).toBe('applied');
        const [b] = await pg.db.select().from(B).where(eq(B.id, out.importId as string));
        expect(b).toMatchObject({ status: 'applied', changeBatchId: out.changeBatchId });
        expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).entities.map((e) => e.phys)).toEqual(['LH_T']);
      } finally { mode = 'apply'; release(); }
    });

    it('[TP5209-04] 준비와 적용 사이에 새 판이 저장되면 409 DBCAT_IMPORT_STALE(최신 판 아님) — collab에 보내지 않고 묶음 discarded', async () => {
      const a = await area('판 사이', 'ERP');
      const s = await newSnap('create table gap_t (a number);');
      const p = ok(await preview('tmod', s, a, ['ERP.GAP_T']));
      // 준비 트랜잭션(묶음 행 쓰기)과 함께 커밋되는 새 판 — 준비 커밋과 적용 사이에 판 저장이 낀 것과 같은 상태
      await pg.owner.pool.query(`create function test_gap_snap() returns trigger language plpgsql security definer as $$ begin
        insert into dbcat.snapshots (id, source_id, seq, fingerprint, files, counts)
          values ('CAT-GAP-1', '${SRC}', (select coalesce(max(seq), 0) + 1 from dbcat.snapshots where source_id = '${SRC}'), 'gap', '[]', '{}');
        return new; end $$`);
      await pg.owner.pool.query(`create trigger test_gap after insert on intake.batches for each row when (new.area_id::text = '${a}') execute function test_gap_snap()`);
      const n = calls.length;
      try {
        const r = await run('tmod', s, { areaId: a, tables: ['ERP.GAP_T'], sig: p.sig, rev: p.rev });
        expect([r.status, code(r), (r.body.detail as J | undefined)?.why]).toEqual([409, 'DBCAT_IMPORT_STALE', DBCAT_IMPORT_WHY.notLatest]);
      } finally {
        await pg.owner.pool.query('drop trigger test_gap on intake.batches; drop function test_gap_snap()');
      }
      expect(calls.length).toBe(n);
      expect((await pg.db.select().from(B).where(and(eq(B.kind, 'dbcat'), eq(B.areaId, a)))).map((x) => x.status)).toEqual(['discarded']);
      expect(liveItems((await loadDoc(pg.db, a, 1))!.doc).entities).toEqual([]);
    });
  });

  describe('삭제한 시스템 보관(C3 §4 · F-036 · CAT-9)', () => {
    let oldSnap = '';
    beforeAll(async () => {
      oldSnap = ((await saveDdl('tadm', 'SRC-OLDS-OP', "create table cv_m (cv_no number(10) primary key);\ncomment on table cv_m is '민원';")).snapshot as J).id as string;
    });

    it('[BH-db-catalog-071] 권한 없음은 원천 조회보다 먼저 403 DBCAT_ARCHIVE_FORBIDDEN(없는 원천도 같은 답) · 살아 있는 시스템 원천은 404', async () => {
      for (const url of ['/dbcat/archive/sources', '/dbcat/archive/sources/SRC-OLDS-OP/snapshots', '/dbcat/archive/sources/SRC-NOPE-OP/snapshots', `/dbcat/archive/snapshots/${oldSnap}/tables`]) {
        const r = await req('GET', url, 'tmod');
        expect([r.status, code(r)], url).toEqual([403, 'DBCAT_ARCHIVE_FORBIDDEN']);
        expect((r.body as J).message).toBe(DBCAT_ARCHIVE_WHY.deny);
      }
      expect(ok(await req('GET', '/dbcat/archive/sources', 'tadm')).items).toEqual([]);
      expect((await req('GET', '/dbcat/archive/sources/SRC-OLDS-OP/snapshots', 'tadm')).status).toBe(404);
      expect((await req('GET', `/dbcat/archive/snapshots/${snap1}/tables`, 'taud')).status).toBe(404);
    });

    it('[BH-db-catalog-070][BH-settings-154] 영구 삭제 → 보관 목록(이름 사본 · 영구 삭제일) · 판 · 테이블 · 상세 · 비교(Admin · 감리), 원래 화면은 404, [예약 풀기]는 409 DBCAT_CODE_HELD', async () => {
      ok(await req('POST', '/systems/OLDS/delete', 'tadm', { ifMatch: await sysRev('OLDS') }));
      ok(await req('POST', '/systems/OLDS/purge', 'tadm', { ifMatch: await sysRev('OLDS'), body: { confirm: true } }));
      const list = ok(await req('GET', '/dbcat/archive/sources', 'taud'));
      expect(list.items).toEqual([expect.objectContaining({ id: 'SRC-OLDS-OP', systemCode: 'OLDS', sysName: '구 민원관리', env: '운영', dbms: 'Oracle', schemas: ['OLDS'], snapCount: 1 })]);
      expect(String((list.items as J[])[0]!.archivedAt)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      const snaps = ok(await req('GET', '/dbcat/archive/sources/SRC-OLDS-OP/snapshots', 'tadm'));
      expect((snaps.items as J[]).map((x) => [x.id, x.method, x.fmt])).toEqual([[oldSnap, 'ddl', 'ddl']]);
      const t = ok(await req('GET', `/dbcat/archive/snapshots/${oldSnap}/tables`, 'taud'));
      expect((t.items as J[]).map((x) => [x.t, x.cm])).toEqual([['CV_M', '민원']]);
      const d = ok(await req('GET', `/dbcat/archive/snapshots/${oldSnap}/table?schema=OLDS&name=CV_M`, 'tadm'));
      expect((d.columns as J[]).map((c) => c.c)).toEqual(['CV_NO']);
      const diff = await req('GET', `/dbcat/archive/snapshots/${oldSnap}/diff?from=${oldSnap}`, 'tadm');
      expect(diff.status).toBe(200);
      // 원래 화면(dbcat.view)에서는 보이지 않는다(TP5203-01)
      expect((await req('GET', `/dbcat/snapshots/${oldSnap}/tables`, 'tadm')).status).toBe(404);
      // CAT-9: 보관 원천이 남은 코드는 예약을 풀 수 없다(F-1646 서버 몫)
      const rel = await req('DELETE', '/system-codes/reserved/OLDS', 'tadm');
      expect([rel.status, code(rel)]).toEqual([409, 'DBCAT_CODE_HELD']);
    });
  });

  describe('가져오기 후보(dbcatListImportCandidates — T-P5-214 · F-1665 · C3 §3-1)', () => {
    let hrmSnap = '';
    it('[F-1665][BH-db-catalog-064] 같은 시스템 모든 영역 기준 — 사용 중지 영역 · 결재 중 작업본에만 있는 테이블도 후보 아님 · 뷰 뺌 · 앞 스키마 하나만(dup) · 영역 이름 · id 없음', async () => {
      ok(await req('POST', '/systems/HRM/dbcat/sources', 'tadm', { body: { env: '운영', schemas: ['HRM', 'HR2'] }, idem: 'src-hrm' }), 201);
      const off = await area('후보 사용중지 영역', 'HRM', [{ phys: 'CAND_OFF' }]);
      await pg.owner.db.update(schema.areas).set({ off: true, offAt: new Date() }).where(eq(schema.areas.id, off));
      const rv = await area('후보 결재중 영역', 'HRM', [{ phys: 'CAND_REV' }]);
      const body = { schemaVer: SCHEMA_VER, meta: {}, entities: [], relations: [], views: [], memos: [] };
      const [ms] = await pg.owner.db.insert(schema.snapshots).values({ areaId: rv, ver: 1, hash: randomUUID().replace(/-/g, '').padEnd(64, '0'), body, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: defaultCheckPolicy().ver, by: 'tmodh' }).returning({ id: schema.snapshots.id });
      await pg.owner.db.update(MV).set({ state: 'review', snapshotId: ms!.id }).where(and(eq(MV.areaId, rv), eq(MV.ver, 1)));
      const ddl = [
        'create table cand_a (a_cd varchar2(5) primary key, a_nm varchar2(10));',
        "comment on table cand_a is '후보 가';",
        'create table hr2.cand_a (a_cd varchar2(5));',
        'create table cand_off (x number);',
        'create table cand_rev (x number);',
        'create view v_cand as select * from cand_a;',
      ].join('\n');
      const snap = ((await saveDdl('tadm', 'SRC-HRM-OP', ddl)).snapshot as J).id as string;
      hrmSnap = snap;
      const r = await req('GET', `/dbcat/snapshots/${snap}/import-candidates`, 'tmodh');
      const got = ok(r);
      expect(got).toEqual({
        snapshotId: snap,
        items: [
          { key: 'HRM.CAND_A', s: 'HRM', t: 'CAND_A', cm: '후보 가', total: 2, dup: '' },
          { key: 'HR2.CAND_A', s: 'HR2', t: 'CAND_A', cm: '', total: 1, dup: '같은 이름이 앞 스키마 HRM에 있어 그 테이블만 가져옵니다' },
        ],
      });
      // 열람 권한 밖 영역 이름 · id를 싣지 않는다 — 응답 어디에도 영역 이름 · id가 없다
      const text = JSON.stringify(got);
      for (const s of [off, rv, '후보 사용중지 영역', '후보 결재중 영역']) expect(text).not.toContain(s);
      // 가져오기 미리보기 판정과 같은 기준 — 결재 중 · 사용 중지 영역에만 있는 테이블은 건너뜀
      const p = ok(await preview('tmodh', snap, A.hrm!, ['HRM.CAND_A', 'HRM.CAND_OFF', 'HRM.CAND_REV']));
      expect((p.tables as J[]).map((t) => [t.t, t.verdict])).toEqual([['CAND_A', 'add'], ['CAND_OFF', 'skip'], ['CAND_REV', 'skip']]);
    });

    it('[F-1665] 권한 — 조회 범위 안(내부 계정 · 가져오기 역할 없는 기관 담당자 포함)은 200, 범위 밖 외주 · 감리 계정은 403 FORBIDDEN_SCOPE · 없는 판 404', async () => {
      const snap = hrmSnap;
      expect(snap).toMatch(/^CAT-HRM-OP-/);
      for (const who of ['tmodh', 'tmod', 'tadm', 'town']) expect((await req('GET', `/dbcat/snapshots/${snap}/import-candidates`, who)).status, who).toBe(200);
      const out = await req('GET', `/dbcat/snapshots/${snap}/import-candidates`, 'toutm');
      expect([out.status, code(out)]).toEqual([403, 'FORBIDDEN_SCOPE']);
      const aud = await req('GET', `/dbcat/snapshots/${snap}/import-candidates`, 'taud');
      expect([aud.status, code(aud)]).toEqual([403, 'FORBIDDEN_SCOPE']);
      const none = await req('GET', '/dbcat/snapshots/CAT-HRM-OP-99/import-candidates', 'tmodh');
      expect([none.status, code(none)]).toEqual([404, 'NOT_FOUND']);
    });
  });
});
