import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { DDL_LIMITS, defaultCheckPolicy, type Actor, type Role } from '@neodb/domain';
import { addEntity, addRelation, createDoc, liveItems, SCHEMA_VER, toSnapshot, type BatchFailure } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { DdlUploadService } from '../../src/model-imports/ddl-upload.service.js';
import { CrossAreaService } from '../../src/model-cross-area/cross-area.service.js';
import { moveIdemScope, moveRequestKey, moveTargetRequestKey, type EntityMoveOutcome, type EntityMoveRequestToCollab, type ModelMovePort } from '../../src/model-cross-area/move-port.js';
import { loadDoc } from '../../src/model-imports/plan-context.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-102 통합 — DDL 가져오기(올리기 → 미리보기 · 문제 · 적용 · 이력 · 취소, 엑셀과 같은 경로) · 엔터티 영역 이동(계획 · 판정 · 잠금 뒤 재검사 · 경합) ·
// 참조 가져오기 후보를 실제 DB(Testcontainers · 앱 계정 neodb_app)로.

const B = schema.intakeBatches, AREA = schema.areas, CB = schema.changeBatches, CP = schema.ydocCheckpoints, AE = schema.auditEvents;
const US = schema.userSystems, MV = schema.modelVersions, SYS = schema.systems, SNAP = schema.snapshots;

interface MkUser { roles?: Role[]; systems?: string[]; kind?: 'in' | 'out' }
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  // 외주 모델러(HR만) — 조회 범위도 담당 시스템만(model.view scope view)
  thr: { roles: ['modeler'], systems: ['HR'], kind: 'out' },
};

/** Oracle DDL — 정상 2 테이블(사원 → 부서 FK) · PK 없는 테이블 1 · 모르는 문장(경고) · 문법 오류 줄 */
const DDL = [
  'CREATE TABLE TB_DEPT (',
  '  DEPT_CD VARCHAR2(5) PRIMARY KEY,',
  '  DEPT_NM VARCHAR2(100) NOT NULL',
  ');',
  'CREATE TABLE TB_EMP (',
  '  EMP_NO VARCHAR2(10) PRIMARY KEY,',
  '  DEPT_CD VARCHAR2(5) REFERENCES TB_DEPT (DEPT_CD)',
  ');',
  'COMMENT ON TABLE TB_EMP IS \'사원\';',
  'CREATE TABLE TB_LOG (MSG VARCHAR2(200));',
  'GRANT SELECT ON TB_EMP TO PUBLIC;',
  'CREATE TABLE ( broken;',
].join('\n');

describe('통합: DDL 가져오기 · 엔터티 영역 이동 · 참조 후보 서버(T-P5-102)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; idem?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const ddl = (who: string, body: Record<string, unknown>, o: { code?: string; idem?: string } = {}) =>
    req('POST', `/systems/${o.code ?? 'ERP'}/model-imports/ddl`, { who, body, idem: o.idem ?? `d-${randomUUID()}` });
  async function createArea(name: string, code = 'ERP'): Promise<string> {
    const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }
  /** 영역 버전 문서(collab이 쓴 것처럼 체크포인트) — 엔터티 · 관계를 넣고 id를 돌려준다 */
  async function seedDoc(areaId: string, build: (doc: Y.Doc) => void, o: { ver?: number; seq?: number; code?: string } = {}) {
    const doc = createDoc({ systemCode: o.code ?? 'ERP', area: areaId, ver: o.ver ?? 1 });
    build(doc);
    await pg.db.insert(CP).values({ areaId, ver: o.ver ?? 1, seq: o.seq ?? 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
  }
  /** 영역 지금 버전을 결재 중 · 확정본으로(제출 스냅샷을 붙여) */
  async function setState(areaId: string, state: 'review' | 'confirmed') {
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId, ver: 1, hash: 'a'.repeat(64), body: {}, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, areaId), eq(MV.ver, 1)));
    if (state === 'confirmed') await pg.owner.db.update(MV).set({ state: 'confirmed' }).where(and(eq(MV.areaId, areaId), eq(MV.ver, 1)));
  }
  const err = (r: Reply) => [r.status, r.body.code, (r.body.detail as { reason?: string } | undefined)?.reason];

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-files-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles ?? [] });
      if (o.kind) await pg.db.update(schema.users).set({ kind: o.kind }).where(eq(schema.users.id, id));
      for (const s of o.systems ?? []) await pg.db.insert(US).values({ userId: id, systemCode: s });
    }
    for (const id of Object.keys(ACCOUNTS)) { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; }
    for (const [code, dbms] of [['ERP', 'Oracle'], ['HR', 'MySQL'], ['OLD', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '19c', schema: code.toLowerCase() }, idem: `s-${code}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    await pg.db.insert(US).values({ userId: 'tmod', systemCode: 'OLD' });
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  // ---- DDL 가져오기

  it('DDL 올리기(새 영역) → 경고 · 오류 줄 번호 · 리버스 점검 → 문제(시트 DDL · 줄 번호) · 미리보기 → 가져오기(import_ddl · DDL 가져오기 전 시점 · 감사) → 이력(kind ddl) → 취소', async () => {
    const u = await ddl('tmod', { sql: DDL, fileName: 'hr.sql', areaName: 'DDL 인사' });
    expect(u.status, JSON.stringify(u.body)).toBe(201);
    const batch = u.body.batch as Record<string, unknown>;
    expect(batch).toMatchObject({ kind: 'ddl', status: 'ready', target: 'new_area', areaName: 'DDL 인사', fileName: 'hr.sql', rev: 1, progress: 100, errorCode: null });
    const read = u.body.ddl as { dialect: string; notes: Array<{ line: number; code: string; lv: string }>; stats: Record<string, number>; reverse: { counts: Record<string, number>; items: Array<{ kind: string; table: string; line: number }> } };
    expect(read.dialect).toBe('Oracle'); // 생략 = 시스템 DBMS
    expect(read.notes.map((n) => `${n.line}:${n.code}:${n.lv}`)).toEqual(['11:DDL_UNKNOWN_STATEMENT:warn', '12:DDL_SYNTAX:err']);
    expect(read.stats).toMatchObject({ tables: 3, warnings: 1, errors: 1 });
    expect(read.reverse.counts.no_pk).toBe(1);
    expect(read.reverse.items.find((x) => x.kind === 'no_pk')).toMatchObject({ table: 'TB_LOG', line: 10 });
    const id = batch.id as string;
    const [row] = await pg.db.select().from(B).where(eq(B.id, id));
    expect(row).toMatchObject({ kind: 'ddl', dbms: 'Oracle', fileBytes: Buffer.byteLength(DDL, 'utf8') });
    expect(row!.fileKey).toMatch(/^uploads\/\d{4}\/\d{2}\/[0-9a-f]{64}\.sql$/);
    expect(fs.readFileSync(path.join(files, row!.fileKey), 'utf8')).toBe(DDL);
    expect((await pg.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%${id}%`))).map((a) => a.act)).toEqual(['모델 DDL 올리기']);
    const g = await req('GET', `/model-imports/${id}`, { who: 'tmod' });
    expect(g.status).toBe(200);
    expect(g.body).toMatchObject({ batch: { kind: 'ddl', status: 'ready' }, sheets: [], summary: { tables: 3 } });
    const iss = await req('GET', `/model-imports/${id}/issues?limit=200`, { who: 'tmod' });
    expect(iss.status).toBe(200);
    for (const x of iss.body.items as Array<{ sheet: string }>) expect(x.sheet).toBe('DDL');
    const plan = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    expect((plan.body.plan as { tables: Array<{ phys: string; action: string }> }).tables.map((t) => `${t.phys}:${t.action}`).sort()).toEqual(['TB_DEPT:add', 'TB_EMP:add', 'TB_LOG:add']);
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: plan.body.planSeq }, ifMatch: 1, idem: `c-${randomUUID()}` });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const areaId = c.body.areaId as string;
    const [cb] = await pg.db.select().from(CB).where(eq(CB.id, c.body.changeBatchId as string));
    expect(cb).toMatchObject({ kind: 'import_ddl', areaId, fileHash: row!.fileSha256 });
    const [cp] = await pg.db.select().from(CP).where(and(eq(CP.areaId, areaId), eq(CP.kind, 'before_import')));
    expect(cp!.label).toBe('DDL 가져오기 전 — hr.sql');
    const [area] = await pg.db.select().from(AREA).where(eq(AREA.id, areaId));
    expect(area!.description).toBe('DDL ‘hr.sql’에서 가져옴');
    expect((await pg.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%${areaId}%`))).map((a) => a.act).sort()).toEqual(['모델 DDL 가져오기', '업무 영역 만들기']);
    const h = await req('GET', `/areas/${areaId}/model-imports`, { who: 'tmod' });
    expect(h.status).toBe(200);
    expect(h.body.items).toMatchObject([{ id, kind: 'ddl', fileName: 'hr.sql', status: 'applied', tables: 3, undoable: true }]);
    const b2 = (await req('GET', `/model-imports/${id}`, { who: 'tmod' })).body.batch as { rev: number };
    const d = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: b2.rev, idem: `u-${randomUUID()}` });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    const un = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod', body: { dryRun: false, seq: d.body.seq }, ifMatch: b2.rev, idem: `u-${randomUUID()}` });
    expect(un.status, JSON.stringify(un.body)).toBe(200);
    expect(un.body).toMatchObject({ areaDeleted: true });
    expect((await pg.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%${areaId}%`))).map((a) => a.act)).toContain('모델 DDL 가져오기 취소');
  });

  it('[D-182][D-181][TP6R05-02] DDL 리버스 점검은 컬럼 물리명을 판정에 넘긴다 — 같은 논리명 · 다른 물리명이면 올리기 응답 std_unmapped comb, 확정 문서도 s comb(term 없음) · 물리명 같은 컬럼은 ok + 용어 id', async () => {
    await pg.owner.db.insert(schema.domains).values({ id: 'D-R05D', src: 'org', name: '번호R05D', chosung: '', dataType: 'V', length: 10 } as never).onConflictDoNothing();
    await pg.owner.db.insert(schema.terms).values({ id: 'T-R05D1', src: 'org', name: '알디번호', abbr: 'RD_NO', chosung: '', domainId: 'D-R05D' } as never).onConflictDoNothing();
    const sql = [
      'CREATE TABLE TB_RD_A (RD_NO VARCHAR2(10) PRIMARY KEY);',
      'CREATE TABLE TB_RD_B (RD_NUM VARCHAR2(10) PRIMARY KEY);',
      "COMMENT ON COLUMN TB_RD_A.RD_NO IS '알디번호';",
      "COMMENT ON COLUMN TB_RD_B.RD_NUM IS '알디번호';",
    ].join('\n');
    const u = await ddl('tmod', { sql, fileName: 'rd.sql', areaName: 'R05 DDL 판정' });
    expect(u.status, JSON.stringify(u.body)).toBe(201);
    const rev = (u.body.ddl as { reverse: { items: Array<{ kind: string; table: string; column?: string; logical?: string; std?: string }> } }).reverse;
    // 논리명만 넘기면 두 컬럼 모두 ok(항목 없음) — 물리명까지 넘겨야 RD_NUM이 comb로 잡힌다
    expect(rev.items.filter((x) => x.kind === 'std_unmapped')).toEqual([expect.objectContaining({ kind: 'std_unmapped', table: 'TB_RD_B', column: 'RD_NUM', logical: '알디번호', std: 'comb' })]);
    const id = (u.body.batch as { id: string }).id;
    const plan = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: plan.body.planSeq }, ifMatch: 1, idem: `c-${randomUUID()}` });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const areaId = c.body.areaId as string;
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, areaId));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const x of await pg.db.select().from(schema.ydocUpdates).where(eq(schema.ydocUpdates.areaId, areaId))) Y.applyUpdate(d, new Uint8Array(x.update));
    const attrs = liveItems(d).entities.flatMap((e) => e.attrs.map((a) => [e.phys, a.phys, a.s, a.term]));
    expect(attrs.sort()).toEqual([['TB_RD_A', 'RD_NO', 'ok', 'T-R05D1'], ['TB_RD_B', 'RD_NUM', 'comb', undefined]]);
  });

  it('테이블이 없는 DDL은 failed(DDL_NO_TABLE) — 문제 1행 전체 막음 · 미리보기 409, 방언을 주면 그 방언으로 읽는다', async () => {
    const u = await ddl('tmod', { sql: 'GRANT SELECT ON X TO Y;', areaName: '빈 DDL', dialect: 'MySQL' });
    expect(u.status, JSON.stringify(u.body)).toBe(201);
    expect(u.body.batch).toMatchObject({ status: 'failed', errorCode: 'DDL_NO_TABLE', fileName: 'DDL 붙여넣기.sql' });
    expect(u.body.ddl).toMatchObject({ dialect: 'MySQL', stats: { tables: 0 } });
    const id = (u.body.batch as { id: string }).id;
    const iss = await req('GET', `/model-imports/${id}/issues`, { who: 'tmod' });
    expect(iss.body.items).toMatchObject([{ code: 'DDL_NO_TABLE', lv: 'err', whole: true, sheet: 'DDL', row: 1 }]);
    expect(err(await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' }))).toEqual([409, 'CONFLICT_STATE', 'failed']);
  });

  it('대상 시스템 막음 · 권한 · 범위 · 크기 — 사용 중지 409 · 범위 밖 403 FORBIDDEN_SCOPE(systemCode 그대로) · 모델러 아님 403 · 5MB 넘음 413 · 기존 영역 결재 중 409 LOCK_HELD', async () => {
    await pg.owner.db.update(SYS).set({ off: true }).where(eq(SYS.code, 'OLD'));
    expect(err(await ddl('tmod', { sql: DDL, areaName: '중지' }, { code: 'OLD' }))).toEqual([409, 'CONFLICT_STATE', 'system_off']);
    const scope = await ddl('thr', { sql: DDL, areaName: '남의 것' });
    expect([scope.status, scope.body.code, (scope.body.detail as { systemCode?: string }).systemCode]).toEqual([403, 'FORBIDDEN_SCOPE', 'ERP']);
    expect((await ddl('tbiz', { sql: DDL, areaName: '현업' })).status).toBe(403);
    expect(err(await ddl('tmod', { sql: 'a'.repeat(5_242_881), areaName: '큼' }))).toEqual([413, 'VALIDATION_FILE_TOO_LARGE', undefined]);
    expect((await ddl('tmod', { areaName: '빈' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'sql' });
    const busy = await createArea('결재 중 영역');
    await setState(busy, 'review');
    expect(err(await ddl('tmod', { sql: DDL, target: 'existing_area', areaId: busy }))).toEqual([409, 'LOCK_HELD', 'review']);
    expect(await pg.db.select().from(B).where(eq(B.systemCode, 'OLD'))).toEqual([]);
  });

  it('올리기 뒤 시스템이 사용 중지 · 삭제(보관)되면 적용은 잠근 시스템 행을 다시 보고 409(system_off · system_deleted) — 새 영역 · 변경 묶음을 만들지 않는다', async () => {
    const u = await ddl('tmod', { sql: DDL, areaName: 'DDL 중지 경합' });
    expect(u.status, JSON.stringify(u.body)).toBe(201);
    const id = (u.body.batch as { id: string }).id;
    const plan = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    expect(plan.status).toBe(200);
    const commit = () => req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: plan.body.planSeq }, ifMatch: 1, idem: `c-${randomUUID()}` });
    try {
      await pg.owner.db.update(SYS).set({ off: true }).where(eq(SYS.code, 'ERP'));
      expect(err(await commit())).toEqual([409, 'CONFLICT_STATE', 'system_off']);
      await pg.owner.db.update(SYS).set({ off: true, deletedAt: new Date() }).where(eq(SYS.code, 'ERP'));
      expect(err(await commit())).toEqual([409, 'CONFLICT_STATE', 'system_deleted']);
    } finally {
      await pg.owner.db.update(SYS).set({ off: false, deletedAt: null }).where(eq(SYS.code, 'ERP'));
    }
    expect(await pg.db.select().from(AREA).where(eq(AREA.name, 'DDL 중지 경합'))).toEqual([]);
    const [row] = await pg.db.select({ status: B.status, rev: B.rev }).from(B).where(eq(B.id, id));
    expect(row).toEqual({ status: 'ready', rev: 1 });
  });

  it('본문 한도 경계 — 이스케이프가 많은(제어 문자) 5 MiB 이하 sql은 통과, 본문 한도를 넘으면 413 VALIDATION_FILE_TOO_LARGE(field sql)', async () => {
    const ctl = String.fromCharCode(1);
    const sql = `-- ${ctl.repeat(2_000_000)}\n${DDL}`;
    expect(Buffer.byteLength(sql, 'utf8')).toBeLessThanOrEqual(DDL_LIMITS.maxBytes);
    expect(JSON.stringify({ sql }).length).toBeGreaterThan(DDL_LIMITS.maxBytes * 2 + 1024 * 1024); // 예전 한도(2배 + 1 MiB)를 넘는 본문
    const ok = await ddl('tmod', { sql, areaName: 'DDL 이스케이프' });
    expect([ok.status, ok.body.code]).toEqual([201, undefined]);
    const over = await ddl('tmod', { sql: ctl.repeat(5_600_000), areaName: 'DDL 본문 넘음' });
    expect([over.status, over.body.code, over.body.field]).toEqual([413, 'VALIDATION_FILE_TOO_LARGE', 'sql']);
  });

  it('서비스 재검사 — 가드를 지나도 서비스가 실행자의 model.edit · area.create를 다시 본다(403)', async () => {
    const svc = api.app.get(DdlUploadService, { strict: false });
    const biz: Actor = { id: 'tbiz', name: 'tbiz', roles: ['biz'], systems: ['ERP'], status: 'active', kind: 'internal' } as Actor;
    await expect(svc.upload(biz, 'ERP', { sql: DDL, areaName: '직접' }, { ip: null, rev: 1 })).rejects.toMatchObject({ response: { code: 'FORBIDDEN' } });
  });

  it('멱등 — 같은 키 · 같은 지문(파일 이름만 다름)은 같은 묶음(201 재생), 같은 키 · 다른 sql은 409 CONFLICT_DUPLICATE', async () => {
    const key = `idem-${randomUUID()}`;
    const a = await ddl('tmod', { sql: DDL, fileName: 'a.sql', areaName: '멱등' }, { idem: key });
    const b = await ddl('tmod', { sql: DDL, fileName: 'b.sql', areaName: ' 멱등 ' }, { idem: key });
    expect([a.status, b.status]).toEqual([201, 201]);
    expect((b.body.batch as { id: string }).id).toBe((a.body.batch as { id: string }).id);
    const c = await ddl('tmod', { sql: `${DDL}\n-- 다름`, areaName: '멱등' }, { idem: key });
    expect([c.status, c.body.code, (c.body.detail as { reason: string }).reason]).toEqual([409, 'CONFLICT_DUPLICATE', 'idempotency_key_reused']);
  });

  it('기존 영역 DDL 가져오기 — 계획은 추가만, 적용은 collab 경로(포트 없음 409 collab_apply_pending — 엑셀과 같다)', async () => {
    const a = await createArea('DDL 기존');
    await seedDoc(a, (doc) => { addEntity(doc, { name: '부서', phys: 'TB_DEPT', attrs: [{ name: '부서코드', phys: 'DEPT_CD', type: 'VARCHAR2', len: 5, pk: true, nn: true }] }); });
    const u = await ddl('tmod', { sql: DDL, target: 'existing_area', areaId: a });
    expect(u.status, JSON.stringify(u.body)).toBe(201);
    const id = (u.body.batch as { id: string }).id;
    const plan = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    expect((plan.body.plan as { tables: Array<{ phys: string; action: string }> }).tables.find((t) => t.phys === 'TB_DEPT')!.action).toBe('skip');
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: plan.body.planSeq }, ifMatch: 1, idem: `c-${randomUUID()}` });
    expect(err(c)).toEqual([409, 'CONFLICT_STATE', 'collab_apply_pending']);
  });

  // ---- 엔터티 영역 이동

  describe('엔터티 다른 영역으로 옮기기', () => {
    let SRC = '', TGT = '', CONF = '', REV = '', DONE = '', REFA = '', HRA = '';
    let E = '', D = '', H = '', R = '';

    beforeAll(async () => {
      SRC = await createArea('이동 원본');
      TGT = await createArea('이동 대상');
      CONF = await createArea('이동 확정본');
      REV = await createArea('이동 결재 중');
      DONE = await createArea('이동 작업 완료');
      REFA = await createArea('이동 참조 영역');
      HRA = await createArea('HR 영역', 'HR');
      await seedDoc(SRC, (doc) => {
        D = addEntity(doc, { name: '부서', phys: 'DEPT', attrs: [{ name: '부서코드', phys: 'DEPT_CD', type: 'VARCHAR2', len: 5, pk: true, nn: true }] });
        E = addEntity(doc, { name: '사원', phys: 'EMP', attrs: [{ name: '사번', phys: 'EMP_NO', type: 'VARCHAR2', len: 5, pk: true, nn: true }] });
        H = addEntity(doc, { name: '사원이력', phys: 'EMP_H', attrs: [] });
        R = addEntity(doc, { name: '공통코드(참조)', phys: 'CMM', ref: { area: CONF, id: 'C1', ver: 1 }, attrs: [] });
        addRelation(doc, { from: D, to: E, kind: 'nonid' });
        addRelation(doc, { from: E, to: H, kind: 'nonid' });
      });
      await seedDoc(TGT, (doc) => { addEntity(doc, { id: 'T_REF', name: '사원', phys: 'EMP', ref: { area: SRC, id: E, ver: 1 }, attrs: [] }); });
      await seedDoc(REFA, (doc) => { addEntity(doc, { name: '사원', phys: 'EMP', ref: { area: SRC, id: E, ver: 1 }, attrs: [] }); });
      await setState(CONF, 'confirmed');
      await setState(REV, 'review');
      const at = new Date();
      await pg.owner.db.update(MV).set({ workSt: 'done', workRev: 1, workStartAt: at, workDoneAt: at, workDoneBy: 'tmod' }).where(and(eq(MV.areaId, DONE), eq(MV.ver, 1)));
    });

    it('옮기기 계획 — 같은 시스템 다른 영역마다 판정(확정본 · 결재 중 · 작업 완료는 불가 + 이유), to를 주면 영향 목록 · baseSeq', async () => {
      const p = await req('GET', `/areas/${SRC}/entities/${E}/move-plan?to=${TGT}`, { who: 'tmod' });
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      expect(p.body.entity).toEqual({ id: E, name: '사원', phys: 'EMP', attrs: 1 });
      expect(p.body.baseSeq).toBe(0);
      const t = Object.fromEntries((p.body.targets as Array<{ areaId: string; ok: boolean; reason: string | null }>).map((x) => [x.areaId, x.ok ? 'ok' : x.reason]));
      expect(t).toMatchObject({ [TGT]: 'ok', [CONF]: 'confirmed', [REV]: 'review', [DONE]: 'work_done', [REFA]: 'ok' });
      expect(t[HRA]).toBeUndefined(); // 다른 시스템은 후보에 없다
      expect(t[SRC]).toBeUndefined();
      expect(p.body.impact).toMatchObject({
        to: TGT, attrs: 1, selfRelations: 0, targetRef: { entityId: 'T_REF' },
        refsFollow: [{ areaId: REFA, name: '이동 참조 영역' }], refsLater: [],
      });
      expect((p.body.impact as { cutRelations: unknown[] }).cutRelations).toHaveLength(2);
      const ref = await req('GET', `/areas/${SRC}/entities/${R}/move-plan`, { who: 'tmod' });
      expect((ref.body.targets as Array<{ reason: string }>).every((x) => x.reason === 'ref_entity')).toBe(true);
      expect(ref.body.impact).toBeNull();
    });

    it('옮기기 계획 — 엔터티 없음 404 · 범위 밖 403 FORBIDDEN_SCOPE · 모델러 아님 403 · to 꼴 · 다른 시스템 400', async () => {
      expect((await req('GET', `/areas/${SRC}/entities/nope/move-plan`, { who: 'tmod' })).status).toBe(404);
      expect((await req('GET', `/areas/${SRC}/entities/${E}/move-plan`, { who: 'thr' })).body.code).toBe('FORBIDDEN_SCOPE');
      expect((await req('GET', `/areas/${SRC}/entities/${E}/move-plan`, { who: 'tda' })).body.code).toBe('FORBIDDEN');
      expect((await req('GET', `/areas/${SRC}/entities/${E}/move-plan?to=x`, { who: 'tmod' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'to' });
      expect((await req('GET', `/areas/${SRC}/entities/${E}/move-plan?to=${HRA}`, { who: 'tmod' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'to' });
    });

    it('옮기기 — 실행 직전 판정(원본 저장 확인 · 확정본 · 결재 중 · 작업 완료 · 참조 엔터티 · 다른 시스템 · 같은 영역 · 대상 범위 밖), 판정을 지나면 collab 포트 없음 409', async () => {
      const mv = (body: unknown, who = 'tmod', entity = E) => req('POST', `/areas/${SRC}/entities/${entity}/move`, { who, body, idem: `m-${randomUUID()}` });
      expect(err(await mv({ to: TGT, baseSeq: 5 }))).toEqual([409, 'CONFLICT_STALE_REVISION', 'source_unsaved']);
      expect(err(await mv({ to: CONF, baseSeq: 0 }))).toEqual([409, 'CONFLICT_STATE', 'confirmed']);
      expect(err(await mv({ to: REV, baseSeq: 0 }))).toEqual([409, 'LOCK_HELD', 'review']);
      expect(err(await mv({ to: DONE, baseSeq: 0 }))).toEqual([409, 'CONFLICT_STATE', 'work_done']);
      expect(err(await mv({ to: TGT, baseSeq: 0 }, 'tmod', R))).toEqual([409, 'CONFLICT_STATE', 'ref_entity']);
      expect(err(await mv({ to: HRA, baseSeq: 0 }))).toEqual([400, 'VALIDATION_FORMAT', 'other_system']);
      expect(err(await mv({ to: SRC, baseSeq: 0 }))).toEqual([400, 'VALIDATION_FORMAT', 'same_area']);
      expect(err(await mv({ to: randomUUID(), baseSeq: 0 }))).toEqual([404, 'NOT_FOUND', 'not_found']);
      expect((await mv({ to: TGT, baseSeq: 0 }, 'thr')).body.code).toBe('FORBIDDEN_SCOPE');
      expect((await mv({ to: TGT, baseSeq: 0 }, 'tda')).body.code).toBe('FORBIDDEN');
      expect((await mv({ baseSeq: 0 })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'to' });
      expect(err(await mv({ to: TGT, baseSeq: 0 }))).toEqual([409, 'CONFLICT_STATE', 'collab_apply_pending']);
      expect(await pg.db.select().from(CB).where(eq(CB.kind, 'move'))).toEqual([]);
    });

    describe('collab 포트(가짜 — collab 순서 계약: 원본 순번이 같을 때만 반영하고 순번을 올린다)', () => {
      const calls: EntityMoveRequestToCollab[] = [];
      let gate: Promise<void> = Promise.resolve();
      /** collab이 한 번 반영한 키 → 그 결과(같은 키를 다시 받으면 반영 없이 같은 결과) · 반영 뒤 응답을 잃는 횟수 · 다음 한 번의 실패 응답 */
      const applied = new Map<string, EntityMoveOutcome & { kind: 'ok' }>();
      let lose = 0;
      let failNext: EntityMoveOutcome | null = null;
      const fake: ModelMovePort = {
        async move(r) {
          calls.push(r);
          if (failNext) { const f = failNext; failNext = null; return f; }
          const seen = applied.get(r.requestKey);
          if (seen) return seen;
          // collab은 영역 문서마다 한 줄로 처리한다 — 앞 요청이 끝난 뒤 순번을 본다
          const prev = gate;
          let release!: () => void;
          gate = new Promise((res) => { release = res; });
          await prev;
          try {
            const cur = await loadDoc(pg.db, r.from.areaId, r.from.ver);
            if ((cur?.seq ?? 0) !== r.from.baseSeq) return { kind: 'failed', status: 409, failure: { code: 'stale' } } satisfies EntityMoveOutcome;
            const ids = { source: randomUUID(), target: randomUUID() };
            const seq = r.from.baseSeq + 1;
            await pg.db.insert(CB).values([
              { id: ids.source, areaId: r.from.areaId, ver: r.from.ver, kind: 'move', by: r.actor.id, seqFrom: seq, seqTo: seq, requestKey: `${r.requestKey}:out` },
              { id: ids.target, areaId: r.to.areaId, ver: r.to.ver, kind: 'move', by: r.actor.id, seqFrom: 1, seqTo: 1, requestKey: moveTargetRequestKey(r.requestKey) },
            ]);
            await pg.db.insert(CP).values({ areaId: r.from.areaId, ver: r.from.ver, seq, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(cur!.doc)), schemaVer: SCHEMA_VER });
            const out = { kind: 'ok', reply: { newEntityId: 'T_REF', cut: 2, fkToPlain: 1, refsFollowed: [{ areaId: REFA, name: '이동 참조 영역' }], refsLater: [], batches: ids } } satisfies EntityMoveOutcome;
            applied.set(r.requestKey, out);
            if (lose > 0) { lose--; return { kind: 'unknown', why: 'timeout' } satisfies EntityMoveOutcome; } // 커밋 뒤 응답 유실
            return out;
          } finally { release(); }
        },
      };
      beforeAll(() => { (api.app.get(CrossAreaService, { strict: false }) as unknown as { port: ModelMovePort }).port = fake; });
      afterAll(() => { (api.app.get(CrossAreaService, { strict: false }) as unknown as { port: ModelMovePort | null }).port = null; });

      it('동시 이동 두 건(같은 원본 순번) — 하나만 200, 다른 하나는 409 CONFLICT_STALE_REVISION(source_unsaved). collab 요청 모양은 D-161, 같은 키 재시도는 같은 결과', async () => {
        const sent = [{ to: TGT, idem: `mv-${randomUUID()}` }, { to: REFA, idem: `mv-${randomUUID()}` }];
        const [a, b] = await Promise.all(sent.map((s) => req('POST', `/areas/${SRC}/entities/${E}/move`, { who: 'tmod', body: { to: s.to, baseSeq: 0 }, idem: s.idem })));
        const ok = [a, b].filter((x) => x.status === 200);
        const no = [a, b].filter((x) => x.status !== 200);
        expect(ok, JSON.stringify([a.status, a.body, b.status, b.body])).toHaveLength(1);
        expect(no.map(err)).toEqual([[409, 'CONFLICT_STALE_REVISION', 'source_unsaved']]);
        expect(ok[0]!.body).toMatchObject({ fromAreaId: SRC, entityId: E, newEntityId: 'T_REF', cut: 2, fkToPlain: 1, batches: { source: expect.any(String), target: expect.any(String) } });
        expect(calls[0]).toMatchObject({ kind: 'move', from: { areaId: SRC, ver: 1, baseSeq: 0 }, entityId: E, actor: { id: 'tmod' }, audit: { act: '엔터티 영역 이동', sysCode: 'ERP' } });
        // 요청 키 = 처음 요청의 Idempotency-Key(사용자 범위) + 원본 · 엔터티 · 대상 · 원본 순번(TP5102-02)
        const c0 = sent.find((x) => x.to === calls[0]!.to.areaId)!;
        expect(calls[0]!.requestKey).toBe(moveRequestKey(moveIdemScope('tmod', c0.idem), SRC, E, c0.to, 0));
        expect((await pg.db.select().from(CB).where(eq(CB.kind, 'move'))).map((x) => x.areaId).sort()).toHaveLength(2);
        // 이긴 쪽이 어느 것이든 그 요청을 같은 키로 다시 — 같은 결과 · 기록은 그대로
        const win = sent[a.status === 200 ? 0 : 1]!;
        const again = await req('POST', `/areas/${SRC}/entities/${E}/move`, { who: 'tmod', body: { to: win.to, baseSeq: 0 }, idem: win.idem });
        expect([again.status, again.body.batches]).toEqual([200, ok[0]!.body.batches]);
        expect(await pg.db.select().from(CB).where(eq(CB.kind, 'move'))).toHaveLength(2);
      });

      /** 새 원본 · 대상 영역(원본에 엔터티 하나) */
      async function pair(tag: string): Promise<{ s: string; t: string; e: string }> {
        const s = await createArea(`이동 원본 ${tag}`), t = await createArea(`이동 대상 ${tag}`);
        let e = '';
        await seedDoc(s, (doc) => { e = addEntity(doc, { name: `엔터티 ${tag}`, phys: `ENT_${tag}`, attrs: [] }); });
        await seedDoc(t, () => {});
        return { s, t, e };
      }
      const moveRows = (key: string) => pg.db.select().from(CB).where(and(eq(CB.kind, 'move'), like(CB.requestKey, `${key}%`)));

      it('커밋 뒤 응답 유실 — 같은 Idempotency-Key로 다시 보내면(같은 requestKey) 판정 없이 collab에 같은 키로 다시 보내 같은 두 묶음 ID, 기록은 더 남지 않는다. 다른 키는 새 이동(source_unsaved)', async () => {
        const { s, t, e } = await pair('유실');
        const n0 = calls.length;
        const idem = `mv-${randomUUID()}`;
        lose = 1;
        const first = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem });
        expect(err(first)).toEqual([409, 'CONFLICT_STATE', 'collab_unavailable']);
        expect(calls).toHaveLength(n0 + 1);
        const key = calls[n0]!.requestKey;
        const stored = applied.get(key)!.reply.batches;
        expect((await moveRows(key)).map((x) => x.id).sort()).toEqual([stored.source, stored.target].sort());
        // 원본 순번은 이미 1 — 판정을 다시 하면 source_unsaved지만, 같은 키의 반영 기록이 있으니 같은 요청을 다시 보낸다
        const retry = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem });
        expect(retry.status, JSON.stringify(retry.body)).toBe(200);
        expect(retry.body).toMatchObject({ fromAreaId: s, toAreaId: t, entityId: e, batches: stored });
        expect(calls).toHaveLength(n0 + 2);
        expect(calls[n0 + 1]).toMatchObject({ requestKey: key, from: { areaId: s, ver: 1, baseSeq: 0 }, to: { areaId: t, ver: 1 } });
        expect(await moveRows(key)).toHaveLength(2);
        // 다른 Idempotency-Key = 다른 제출 — 이미 반영된 이동으로 보지 않고 판정(원본 순번이 움직임 → source_unsaved), collab은 부르지 않는다
        expect(err(await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem: `mv-${randomUUID()}` }))).toEqual([409, 'CONFLICT_STALE_REVISION', 'source_unsaved']);
        expect(calls).toHaveLength(n0 + 2);
      });

      it('[F-1754 · TP6205-02] 결과 불명(응답 유실)은 409 collab_unavailable · retry same_key(화면이 같은 키로 다시) · 확인된 되돌림(collab 503 reverted)은 계약 X-01대로 500 SERVER_INTERNAL(결과 불명 아님)', async () => {
        const a = await pair('불명');
        lose = 1;
        const lost = await req('POST', `/areas/${a.s}/entities/${a.e}/move`, { who: 'tmod', body: { to: a.t, baseSeq: 0 }, idem: `mv-${randomUUID()}` });
        expect([lost.status, lost.body.code, lost.body.detail]).toEqual([409, 'CONFLICT_STATE', { reason: 'collab_unavailable', retry: 'same_key' }]);
        const b = await pair('되돌림');
        failNext = { kind: 'unknown', why: 'reverted' };
        const rv = await req('POST', `/areas/${b.s}/entities/${b.e}/move`, { who: 'tmod', body: { to: b.t, baseSeq: 0 }, idem: `mv-${randomUUID()}` });
        expect([rv.status, rv.body.code, rv.body.detail]).toEqual([500, 'SERVER_INTERNAL', { reason: 'move_reverted', reverted: true }]);
        expect(JSON.stringify(rv.body)).not.toMatch(/collab_unavailable|same_key/);      });

      it('[TP5102-02] 커밋 뒤 응답 유실 → 그사이 대상 · 원본 판이 바뀜(다른 사용자 확정 · 새 작업 판) → 같은 Idempotency-Key 재시도는 처음 잠근 판으로 같은 두 묶음 ID, 기록은 더 남지 않는다. 같은 키 · 다른 본문은 409 CONFLICT_DUPLICATE', async () => {
        const { s, t, e } = await pair('판바뀜');
        const n0 = calls.length;
        const idem = `mv-${randomUUID()}`;
        lose = 1;
        const first = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem });
        expect(err(first)).toEqual([409, 'CONFLICT_STATE', 'collab_unavailable']);
        const key = calls[n0]!.requestKey;
        const stored = applied.get(key)!.reply.batches;
        // 다른 사용자가 대상 v1 · 원본 v1을 확정하고 새 작업 판 v2를 연다(지금 판 = v2)
        for (const a of [t, s]) {
          await setState(a, 'confirmed');
          await pg.owner.db.insert(MV).values({ areaId: a, ver: 2, state: 'edit', baseVer: 1 });
        }
        // 같은 키 · 다른 본문(원본 순번) — 처음 응답이 실패라 멱등 행은 풀렸어도, 같은 키의 반영 기록과 본문이 다르니 기존 규칙대로 409 CONFLICT_DUPLICATE(idempotency_key_reused). collab은 부르지 않는다
        const reuse = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 1 }, idem });
        expect(err(reuse)).toEqual([409, 'CONFLICT_DUPLICATE', 'idempotency_key_reused']);
        expect(calls).toHaveLength(n0 + 1);
        const retry = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem });
        expect(retry.status, JSON.stringify(retry.body)).toBe(200);
        expect(retry.body).toMatchObject({ fromAreaId: s, toAreaId: t, entityId: e, batches: stored });
        expect(calls).toHaveLength(n0 + 2);
        expect(calls[n0 + 1]).toMatchObject({ requestKey: key, from: { areaId: s, ver: 1, baseSeq: 0 }, to: { areaId: t, ver: 1 } });
        expect(await moveRows(key)).toHaveLength(2);
        expect(await pg.db.select().from(CB).where(and(eq(CB.kind, 'move'), eq(CB.areaId, t)))).toHaveLength(1);
      });

      it('이동 키는 두 영역의 판을 구분 — 같은 원본 순번이라도 다른 판의 이동은 이전 이동으로 보지 않고, 완료 기록은 그 판으로만 재응답', async () => {
        const { s, t, e } = await pair('판');
        const n0 = calls.length;
        const r1 = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem: `mv-${randomUUID()}` });
        expect(r1.status, JSON.stringify(r1.body)).toBe(200);
        const k1 = calls[n0]!.requestKey;
        // 원본 v1 확정 → v2 작업 판(엔터티가 다시 있고 순번 0) — 같은 baseSeq 0의 이동은 새 이동이다
        await setState(s, 'confirmed');
        await pg.owner.db.insert(MV).values({ areaId: s, ver: 2, state: 'edit', baseVer: 1 });
        await seedDoc(s, (doc) => { addEntity(doc, { id: e, name: '엔터티 판', phys: 'ENT_V2', attrs: [] }); }, { ver: 2 });
        const r2 = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem: `mv-${randomUUID()}` });
        expect(r2.status, JSON.stringify(r2.body)).toBe(200);
        expect(calls).toHaveLength(n0 + 2);
        const k2 = calls[n0 + 1]!.requestKey;
        expect(k2).not.toBe(k1);
        expect(calls[n0 + 1]).toMatchObject({ from: { areaId: s, ver: 2, baseSeq: 0 }, to: { areaId: t, ver: 1 } });
        expect(r2.body.batches).not.toEqual(r1.body.batches);
        expect(await moveRows(k1)).toHaveLength(2);
        expect(await moveRows(k2)).toHaveLength(2);
      });

      it('collab이 같은 requestKey의 다른 본문을 거절(stale · request_key_reused)하면 409 CONFLICT_STATE(request_key_reused) — 원본 미저장으로 바꾸지 않는다', async () => {
        const { s, t, e } = await pair('재사용');
        failNext = { kind: 'failed', status: 409, failure: { code: 'stale', detail: { reason: 'request_key_reused' } } as unknown as BatchFailure };
        const r = await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem: `mv-${randomUUID()}` });
        expect(err(r)).toEqual([409, 'CONFLICT_STATE', 'request_key_reused']);
        failNext = { kind: 'failed', status: 409, failure: { code: 'stale' } };
        expect(err(await req('POST', `/areas/${s}/entities/${e}/move`, { who: 'tmod', body: { to: t, baseSeq: 0 }, idem: `mv-${randomUUID()}` }))).toEqual([409, 'CONFLICT_STALE_REVISION', 'source_unsaved']);
      });

      it('이동 중 대상 영역 상태가 바뀜 — 대상 버전 행을 잠근 결재 신청이 먼저 커밋하면 이동은 잠근 뒤 다시 판정해 409 LOCK_HELD', async () => {
        const T2 = await createArea('이동 대상 경합');
        const [s] = await pg.owner.db.insert(SNAP).values({ areaId: T2, ver: 1, hash: 'b'.repeat(64), body: {}, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
        const cur = (await req('GET', `/areas/${SRC}/entities/${E}/move-plan`, { who: 'tmod' })).body.baseSeq as number;
        // 이동의 버전 행 잠금(FOR UPDATE) 직전에 다른 트랜잭션이 대상을 결재 중으로 바꾸고 커밋 — 이동은 그 커밋 뒤 상태로 판정한다
        const hit = api.interleave('before', /for update/i, () => pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, T2), eq(MV.ver, 1))));
        const r = await req('POST', `/areas/${SRC}/entities/${E}/move`, { who: 'tmod', body: { to: T2, baseSeq: cur }, idem: `mv-${randomUUID()}` });
        expect(hit.fired).toBe(true);
        expect(err(r)).toEqual([409, 'LOCK_HELD', 'review']);
        expect((r.body.detail as { side: string; areaId: string })).toMatchObject({ side: 'target', areaId: T2 });
      });
    });
  });

  // ---- 참조 가져오기 후보

  it('참조 후보 — 같은 시스템 다른 영역의 최신 확정본 엔터티(참조 사본 제외) · 이미 참조 · 확정본 없음 이유 · 겹치는 id는 원본영역_원본ID, 범위 밖 403', async () => {
    const S1 = await createArea('참조 원본 확정');
    const S2 = await createArea('참조 원본 작업 중');
    const HERE = await createArea('참조 가져올 곳');
    await seedDoc(S1, (doc) => {
      addEntity(doc, { id: 'X', name: '고객', phys: 'CUST', attrs: [] });
      addEntity(doc, { id: 'Y', name: '상품', phys: 'PROD', attrs: [] });
      addEntity(doc, { id: 'Z', name: '남의 참조', phys: 'ZZ', ref: { area: S2, id: 'Q', ver: 1 }, attrs: [] });
    });
    await setState(S1, 'confirmed');
    await seedDoc(HERE, (doc) => {
      addEntity(doc, { id: 'Y', name: '내 상품', phys: 'MY_PROD', attrs: [] });
      addEntity(doc, { id: 'X', name: '고객', phys: 'CUST', ref: { area: S1, id: 'X', ver: 1 }, attrs: [] });
    });
    const r = await req('GET', `/areas/${HERE}/ref-candidates`, { who: 'tmod' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.areaId).toBe(HERE);
    const items = r.body.items as Array<{ areaId: string; baseVer: number | null; reason: string | null; entities: Array<{ id: string; ok: boolean; reason: string | null; localId: string | null }> }>;
    const s1 = items.find((x) => x.areaId === S1)!;
    expect(s1.baseVer).toBe(1);
    expect(s1.entities.map((e) => [e.id, e.ok, e.reason, e.localId])).toEqual([['X', false, 'already_ref', null], ['Y', true, null, `${S1}_Y`]]);
    expect(items.find((x) => x.areaId === S2)).toMatchObject({ baseVer: null, reason: 'no_confirmed', entities: [] });
    expect(items.some((x) => x.areaId === HERE)).toBe(false);
    expect((await req('GET', `/areas/${HERE}/ref-candidates`, { who: 'thr' })).body.code).toBe('FORBIDDEN_SCOPE');
    expect((await req('GET', `/areas/${randomUUID()}/ref-candidates`, { who: 'tmod' })).status).toBe(404);
  });

  it('아직 열지 않은 작업 판은 collab 초기화와 같은 직전 확정본을 읽는다 — 이어받은 참조가 이동 영향 targetRef · 참조 후보 already_ref에 들어간다', async () => {
    const SRC7 = await createArea('열기 전 원본');
    const CONF7 = await createArea('열기 전 참조 원본 확정');
    const T7 = await createArea('열기 전 대상');
    let M = '';
    await seedDoc(SRC7, (doc) => { M = addEntity(doc, { name: '계약', phys: 'CONTRACT', attrs: [] }); });
    await seedDoc(CONF7, (doc) => { addEntity(doc, { id: 'K', name: '거래처', phys: 'PARTNER', attrs: [] }); });
    await setState(CONF7, 'confirmed');
    // 대상 v1(확정) 본문 = 참조 사본 둘 — v2(작업 · 체크포인트 없음 = 아직 아무도 열지 않음)가 이어받는다
    const base = createDoc({ systemCode: 'ERP', area: T7, ver: 1 });
    addEntity(base, { id: 'T7_REF', name: '계약', phys: 'CONTRACT', ref: { area: SRC7, id: M, ver: 1 }, attrs: [] });
    addEntity(base, { id: 'T7_K', name: '거래처', phys: 'PARTNER', ref: { area: CONF7, id: 'K', ver: 1 }, attrs: [] });
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId: T7, ver: 1, hash: 'c'.repeat(64), body: toSnapshot(base) as unknown as Record<string, unknown>, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: SNAP.id });
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, T7), eq(MV.ver, 1)));
    await pg.owner.db.update(MV).set({ state: 'confirmed' }).where(and(eq(MV.areaId, T7), eq(MV.ver, 1)));
    await pg.owner.db.insert(MV).values({ areaId: T7, ver: 2, state: 'edit', baseVer: 1 });
    expect(await pg.db.select().from(CP).where(and(eq(CP.areaId, T7), eq(CP.ver, 2)))).toEqual([]);

    const p = await req('GET', `/areas/${SRC7}/entities/${M}/move-plan?to=${T7}`, { who: 'tmod' });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.impact).toMatchObject({ to: T7, targetRef: { entityId: 'T7_REF' } });
    const r = await req('GET', `/areas/${T7}/ref-candidates`, { who: 'tmod' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const c7 = (r.body.items as Array<{ areaId: string; entities: Array<{ id: string; ok: boolean; reason: string | null }> }>).find((x) => x.areaId === CONF7)!;
    expect(c7.entities.map((e) => [e.id, e.ok, e.reason])).toEqual([['K', false, 'already_ref']]);
    expect(await pg.db.select().from(CP).where(and(eq(CP.areaId, T7), eq(CP.ver, 2)))).toEqual([]); // 읽기만 — 체크포인트를 쓰지 않는다
  });
});
