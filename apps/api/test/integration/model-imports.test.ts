import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema } from '@neodb/db';
import { MODEL_DEF_HEADER_SPEC, defaultCheckPolicy, type Role } from '@neodb/domain';
import { addEntity, createDoc, importStdKey, liveItems, SCHEMA_VER } from '@neodb/model-doc';
// 운영 시드(기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 판) — catalog.test.ts와 같이 파일에서 바로
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { runReadModelDef } from '../../../worker/src/intake/read-model-def.js';
import { AREA_DOC_PORT, type AreaDocPortRef } from '../../src/area-life/area-doc.port.js';
import { uploadLimits } from '../../src/model-imports/upload.service.js';
import { loadImportStd, loadStdEst } from '../../src/model-imports/std-est.js';
import { loadStdMark } from '../../src/model-imports/ddl-upload.service.js';
import { PW, addUser, appUrl, interleave, startApi, until, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-302 통합 — 엑셀 정의서 가져오기 BE를 실제 DB(Testcontainers · 앱 계정 neodb_app)로:
// 올리기(multipart · 해시 · 불변 키 · outbox) → worker 읽기 작업(runReadModelDef) → ready · 문제 · 계획 → 적용(새 영역 ㉠) → 작업본 재적재 · imp · change_batches · before_import →
// 가져오기 취소(영역째 30일 보관). 기존 영역 ‘추가만’ 계획 · 적용 직전 바뀜 409 · 권한 · 상한 · rev · 멱등 · 시스템 테이블명 유일.

const B = schema.intakeBatches, I = schema.intakeBatchIssues, D = schema.intakeModelDrafts, AREA = schema.areas, CB = schema.changeBatches;
const IC = schema.itemChanges, CP = schema.ydocCheckpoints, YU = schema.ydocUpdates, AE = schema.auditEvents, OB = schema.outboxEvents, US = schema.userSystems;
const HEAD = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
const FILE = [
  ['EMP_M', '사원', '사원 기본', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
  ['EMP_M', '사원', '사원 기본', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', 'Y', '', '', 'DEPT_M', 'DEPT_CD'],
  ['DEPT_M', '부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
  ['DEPT_M', '부서', '', 'DEPT_NM', '부서명', 'VARCHAR2', '100', '', '', 'Y'],
];

async function xlsx(rows: string[][] = FILE, head = HEAD): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('테이블 설계');
  ws.addRow(head);
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** multipart 본문 — 파일 하나 + 필드 */
function multipart(fields: Record<string, string>, file: { name: string; data: Buffer } | null): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  if (file) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}

interface MkUser { roles?: Role[]; systems?: string[] }
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  tmod3: { roles: ['modeler'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  thr: { roles: ['modeler'], systems: ['HR'] },
  tview: { roles: [], systems: [] },
};

describe('통합: 엑셀 정의서 가져오기 BE(T-P2-302)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; idem?: string | false } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  async function upload(who: string, fields: Record<string, string>, file: { name: string; data: Buffer } | null, o: { code?: string; idem?: string } = {}): Promise<Reply> {
    const m = multipart(fields, file);
    const res = await api.app.inject({
      method: 'POST', url: `/api/v1/systems/${o.code ?? 'ERP'}/model-imports`, payload: m.payload,
      headers: { ...m.headers, 'idempotency-key': o.idem ?? `k-${Math.random()}` }, cookies: { neodb_sid: ck[who]! },
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const read = (id: string) => runReadModelDef({ db: pg.db, filesDir: files }, id);
  async function uploadReady(who: string, fields: Record<string, string>, rows = FILE): Promise<{ id: string; rev: number }> {
    const u = await upload(who, fields, { name: '정의서.xlsx', data: await xlsx(rows) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    expect(await read(id)).toBe('ready');
    const g = await req('GET', `/model-imports/${id}`, { who });
    return { id, rev: (g.body.batch as { rev: number }).rev };
  }
  async function createArea(name: string): Promise<string> {
    const r = await req('POST', '/systems/ERP/areas', { who: 'tadm', body: { name }, idem: `a-${Math.random()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }
  /** 영역 작업본에 엔터티를 넣는다(collab이 쓴 것처럼 seq 0 체크포인트) */
  async function seedDoc(areaId: string, ents: Array<{ phys: string; name: string; cols: Array<[string, boolean]> }>) {
    const doc = createDoc({ systemCode: 'ERP', area: areaId, ver: 1 });
    for (const e of ents) addEntity(doc, { name: e.name, phys: e.phys, attrs: e.cols.map(([p, pk]) => ({ name: p, phys: p, type: 'VARCHAR2', len: 5, pk, nn: pk })) });
    await pg.db.insert(CP).values({ areaId, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
  }
  const issues = async (id: string) => (await req('GET', `/model-imports/${id}/issues?limit=200`, { who: 'tmod' })).body.items as Array<{ code: string; lv: string; whole: boolean; msg: string }>;

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-files-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles ?? [] });
      for (const s of o.systems ?? []) await pg.db.insert(US).values({ userId: id, systemCode: s });
    }
    for (const id of Object.keys(ACCOUNTS)) { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; }
    for (const [code, dbms] of [['ERP', 'Oracle'], ['HR', 'MySQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '19c', schema: code.toLowerCase() }, idem: `s-${code}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  it('[RV-R02][BH-import-excel-068][T-P2-302c][F-465][TP2302c-01][F-421] ① 올리기 → 읽기 작업 → ready · 계획 → 적용(새 영역) → 작업본에 엔터티 · imp · change_batches · before_import → 취소(영역째 30일 보관)', async () => {
    const data = await xlsx();
    const u = await upload('tmod', { areaName: '인사 신규' }, { name: '../정의서.xlsx', data });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    expect(u.body).toMatchObject({ status: 'reading', target: 'new_area', areaName: '인사 신규', fileName: '정의서.xlsx', fileBytes: data.length, rev: 1, choices: { skipBlocked: false, asReference: [], revive: {} } });
    const id = u.body.id as string;
    const [row] = await pg.db.select().from(B).where(eq(B.id, id));
    expect(row!.fileKey).toMatch(/^uploads\/\d{4}\/\d{2}\/[0-9a-f]{64}\.xlsx$/);
    expect(fs.existsSync(path.join(files, row!.fileKey))).toBe(true);
    expect(fs.readdirSync(path.join(files, 'tmp'))).toEqual([]);
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `intake:${id}:read`)))[0]).toMatchObject({ topic: 'intake.read', payload: { batchId: id } });
    expect((await pg.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%${id}%`))).map((a) => a.act)).toEqual(['모델 엑셀 올리기']);
    // 계획은 읽기 전이면 409
    expect((await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' })).body.code).toBe('CONFLICT_STATE');
    expect(await read(id)).toBe('ready');
    expect(await read(id)).toBe('skipped'); // 멱등 — 같은 작업을 다시 받아도 그대로
    const g = await req('GET', `/model-imports/${id}`, { who: 'tmod' });
    expect(g.status).toBe(200);
    expect(g.body.batch).toMatchObject({ status: 'ready', progress: 100, rev: 2 });
    expect(g.body.summary).toMatchObject({ tables: 2, ok: 2, excluded: 0, blocking: 0 });
    expect((g.body.sheets as unknown[]).length).toBe(1);
    const p = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ planSeq: 0, commitGate: 'ok' });
    expect((p.body.plan as { relations: unknown[] }).relations).toHaveLength(1);
    // 적용 — rev 다름 409 → 맞는 rev 200
    expect((await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: 1, idem: 'c1' })).body.code).toBe('CONFLICT_STALE_REVISION');
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: 2, idem: 'c2' });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body).toMatchObject({ ver: 1, created: { area: true, tables: 2, columns: 4, relations: 1, revived: 0 } });
    const areaId = c.body.areaId as string;
    // 같은 멱등 키 재전송 = 같은 결과
    const again = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: 2, idem: 'c2' });
    expect(again.body).toEqual(c.body);
    // [BH-import-excel-068][T-P2-302c] 새 영역 설명 = 엑셀 ‘<올린 파일 이름>’에서 가져옴(목업 import-excel.html 633줄)
    const ag = await req('GET', `/areas/${areaId}`, { who: 'tmod' });
    expect(ag.status).toBe(200);
    expect(ag.body.description).toBe('엑셀 ‘정의서.xlsx’에서 가져옴');
    const [cb] = await pg.db.select().from(CB).where(eq(CB.id, c.body.changeBatchId as string));
    expect(cb).toMatchObject({ areaId, ver: 1, kind: 'import_excel', seqFrom: 1, seqTo: 1, fileHash: row!.fileSha256 });
    const [cp] = await pg.db.select().from(CP).where(and(eq(CP.areaId, areaId), eq(CP.kind, 'before_import')));
    expect(cp!.seq).toBe(0);
    // 작업본 재적재(체크포인트 + 갱신)
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(cp!.state));
    for (const up of await pg.db.select().from(YU).where(eq(YU.areaId, areaId))) Y.applyUpdate(doc, new Uint8Array(up.update));
    const live = liveItems(doc);
    expect(live.entities.map((e) => e.phys).sort()).toEqual(['DEPT_M', 'EMP_M']);
    expect(live.entities.every((e) => e.imp === id)).toBe(true);
    expect(cb!.createdIds).toEqual(expect.arrayContaining(live.entities.map((e) => e.id)));
    expect((await pg.db.select().from(B).where(eq(B.id, id)))[0]).toMatchObject({ status: 'applied', areaId, changeBatchId: cb!.id });
    expect((await pg.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%${areaId}%`))).map((a) => a.act).sort()).toEqual(['모델 엑셀 가져오기', '업무 영역 만들기']);
    // F-465(TP2302c-01): ‘업무 영역 만들기’ 감사의 after.description = 만든 영역 설명
    const [mk] = await pg.db.select({ after: AE.after }).from(AE).where(and(like(AE.target, `%${areaId}%`), eq(AE.act, '업무 영역 만들기')));
    expect(mk!.after).toMatchObject({ description: '엑셀 ‘정의서.xlsx’에서 가져옴' });
    // 이력
    const h = await req('GET', `/areas/${areaId}/model-imports`, { who: 'tview' });
    expect(h.status).toBe(200);
    expect(h.body.items).toEqual([expect.objectContaining({ id, status: 'applied', tables: 2, undoable: true })]);
    // 취소 — 미리 보기 → 실행(영역째 삭제됨 30일)
    const dry = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: 3, idem: 'u1' });
    expect(dry.status, JSON.stringify(dry.body)).toBe(200);
    // F-648: 지울 것 = 엔터티 수 · 함께 지워지는 관계 = 지우는 엔터티에 닿은 관계(가져온 관계 포함)
    expect(dry.body).toMatchObject({ dryRun: true, seq: 1, areaDeleted: true, remove: 2, relations: 1, edited: [] });
    expect((await req('POST', `/model-imports/${id}/undo`, { who: 'tmod', body: { dryRun: false, seq: 0 }, ifMatch: 3, idem: 'u2' })).body.code).toBe('IMPORT_PLAN_CHANGED');
    const un = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod', body: { dryRun: false, seq: 1 }, ifMatch: 3, idem: 'u3' });
    expect(un.status, JSON.stringify(un.body)).toBe(200);
    expect(un.body).toMatchObject({ dryRun: false, areaDeleted: true });
    const [ar] = await pg.db.select().from(AREA).where(eq(AREA.id, areaId));
    expect(ar!.deletedAt).not.toBeNull();
    expect(ar!.purgeAt!.getTime() - ar!.deletedAt!.getTime()).toBeGreaterThan(29 * 86400_000);
    expect((await pg.db.select().from(B).where(eq(B.id, id)))[0]!.status).toBe('undone');
    // [F-421] 영역째 취소도 restore 묶음을 남긴다 — 원래 묶음 undone_by = 응답 changeBatchId(restore · 같은 영역 · 버전 · 실행자)
    expect(un.body.changeBatchId).toEqual(expect.any(String));
    const [orig] = await pg.db.select().from(CB).where(eq(CB.id, (await pg.db.select().from(B).where(eq(B.id, id)))[0]!.changeBatchId!));
    expect(orig!.undoneBy).toBe(un.body.changeBatchId);
    const [rs] = await pg.db.select().from(CB).where(eq(CB.id, un.body.changeBatchId as string));
    expect(rs).toMatchObject({ kind: 'restore', areaId, ver: 1, by: 'tmod', seqFrom: 1, seqTo: 1 });
    // [TP3016-02] 멱등 응답 캐시가 없어도(만료 · 지움) 같은 키 · 같은 If-Match 재요청 = 최초 응답 그대로(areaDeleted true · 같은 restore 묶음 id) · 쓰기 0
    const writes = async () => ({
      cb: (await pg.db.select({ id: CB.id }).from(CB).where(eq(CB.areaId, areaId))).length,
      audit: (await pg.owner.db.select({ n: sql<number>`count(*)::int` }).from(AE))[0]!.n,
      batch: (await pg.db.select({ rev: B.rev, status: B.status }).from(B).where(eq(B.id, id)))[0],
      area: (await pg.db.select({ rev: AREA.rev }).from(AREA).where(eq(AREA.id, areaId)))[0],
    });
    const w0 = await writes();
    expect((await pg.owner.pool.query("delete from api.idempotency_keys where key = 'u3'")).rowCount).toBe(1);
    const re = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod', body: { dryRun: false, seq: 1 }, ifMatch: 3, idem: 'u3' });
    expect(re.status, JSON.stringify(re.body)).toBe(200);
    expect(re.body).toEqual(un.body);
    expect(re.body).toMatchObject({ areaDeleted: true, changeBatchId: un.body.changeBatchId });
    expect(await writes()).toEqual(w0);
  });

  it('[F-590][RV-R02] 가져오기 이력 행 ver · undoableHere — 같은 편집 중 버전만 true(취소됨 · 결재 중 · 확정본 · 다른 버전 false) · 범위 밖 403 유지', async () => {
    const areaId = await createArea(`이력 버전 ${Math.random().toString(16).slice(2, 8)}`);
    const own = pg.owner.db;
    const batch = async (ver: number, status: 'applied' | 'undone', at: string) => {
      const cb = randomUUID(), id = randomUUID();
      await own.insert(CB).values({ id: cb, areaId, ver, kind: 'import_excel', by: 'tmod', seqFrom: 1, seqTo: 1, createdIds: [] } as never);
      await own.insert(B).values({
        id, kind: 'model_def', systemCode: 'ERP', target: 'existing_area', areaId, status, by: 'tmod', changeBatchId: cb, appliedAt: new Date(at),
        fileName: 'def.xlsx', fileKey: `uploads/2026/12/${id}.xlsx`, fileSha256: 'a'.repeat(64), fileBytes: 1, baseVer: ver, baseSeq: 0,
      } as never);
      return id;
    };
    const hist = async (who = 'tview') => {
      const h = await req('GET', `/areas/${areaId}/model-imports`, { who });
      expect(h.status, JSON.stringify(h.body)).toBe(200);
      return Object.fromEntries((h.body.items as Array<{ id: string; ver: number | null; undoableHere: boolean }>).map((x) => [x.id, [x.ver, x.undoableHere]]));
    };
    const snap = async (ver: number) => {
      const [s] = await own.insert(schema.snapshots).values({ areaId, ver, hash: randomUUID().replace(/-/g, '').padEnd(64, '0'), body: {}, seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id });
      return s!.id;
    };
    const setVer = async (ver: number, state: 'edit' | 'review' | 'confirmed') =>
      own.update(schema.modelVersions).set({ state, snapshotId: state === 'edit' ? null : await snap(ver) } as never).where(and(eq(schema.modelVersions.areaId, areaId), eq(schema.modelVersions.ver, ver)));
    const a1 = await batch(1, 'applied', '2026-12-01T00:00:00Z');
    const u1 = await batch(1, 'undone', '2026-12-02T00:00:00Z');
    // 편집 중 v1 — 적용된 것만 true, 취소된 것은 false
    expect(await hist()).toEqual({ [a1]: [1, true], [u1]: [1, false] });
    // 결재 중 v1 — false
    await setVer(1, 'review');
    expect((await hist())[a1]).toEqual([1, false]);
    // 확정본 v1 + 새 작업 버전 v2(편집 중) — v1 가져오기는 다른 버전이라 false, v2 가져오기는 true
    await setVer(1, 'confirmed');
    expect((await hist())[a1]).toEqual([1, false]);
    await own.insert(schema.modelVersions).values({ areaId, ver: 2, state: 'edit', baseVer: 1 } as never);
    const a2 = await batch(2, 'applied', '2026-12-03T00:00:00Z');
    expect(await hist()).toEqual({ [a1]: [1, false], [u1]: [1, false], [a2]: [2, true] });
    // 범위 밖(외주 조회 계정 — 다른 시스템만 담당) 403 FORBIDDEN_SCOPE — 새 칸으로 다른 버전 정보가 새지 않는다
    if (!ck.toutx) {
      await addUser(pg.db, { id: 'toutx', roles: [] });
      await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' } as never).where(eq(schema.users.id, 'toutx'));
      await pg.db.insert(US).values({ userId: 'toutx', systemCode: 'HR' });
      ck.toutx = (await api.login('toutx', PW)).cookie!;
    }
    const out = await req('GET', `/areas/${areaId}/model-imports`, { who: 'toutx' });
    expect(out.status).toBe(403);
    expect(out.body.code).toBe('FORBIDDEN_SCOPE');
  });

  it('[RV-R02] ② 기존 영역 ‘추가만’ — 같은 물리명은 건너뜀(EXISTING_SKIPPED), 적용은 403b 전이라 409 CONFLICT_STATE', async () => {
    const areaId = await createArea('기존 영역');
    await seedDoc(areaId, [{ phys: 'EMP_M', name: '사원', cols: [['EMP_NO', true]] }]);
    const { id, rev } = await uploadReady('tbiz', { target: 'existing_area', areaId });
    const [row] = await pg.db.select().from(B).where(eq(B.id, id));
    expect(row).toMatchObject({ baseVer: 1, baseSeq: 0 });
    const p = await req('GET', `/model-imports/${id}/plan`, { who: 'tbiz' });
    const tables = (p.body.plan as { tables: Array<{ phys: string; action: string; fileDiff: { items: string[] } | null }> }).tables;
    expect(Object.fromEntries(tables.map((t) => [t.phys, t.action]))).toEqual({ EMP_M: 'skip', DEPT_M: 'add' });
    expect(tables.find((t) => t.phys === 'EMP_M')!.fileDiff!.items).toContain('컬럼 추가 DEPT_CD(부서코드) — 파일에만 있음');
    const sk = (await issues(id)).find((x) => x.code === 'EXISTING_SKIPPED')!;
    expect(sk).toMatchObject({ lv: 'skip' });
    expect(sk.msg).toBe('EMP_M(사원) — 이미 있음 · 건너뜀: 기존 영역 › 사원 EMP_M(물리명 일치 · 논리명 일치)');
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tbiz', body: { planSeq: 0 }, ifMatch: rev, idem: 'e1' });
    expect(c.status).toBe(409);
    expect(c.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'collab_apply_pending' } });
    // 선택 바꾸기 → 재계획(rev + 1) · rev 다름 409
    expect((await req('PUT', `/model-imports/${id}/choices`, { who: 'tbiz', body: { choices: { skipBlocked: false, asReference: [], revive: {} } }, ifMatch: rev + 5 })).body.code).toBe('CONFLICT_STALE_REVISION');
    const ch = await req('PUT', `/model-imports/${id}/choices`, { who: 'tbiz', body: { choices: { skipBlocked: true, asReference: [], revive: {} } }, ifMatch: rev });
    expect(ch.status, JSON.stringify(ch.body)).toBe(200);
    expect(ch.body.batch).toMatchObject({ rev: rev + 1, choices: { skipBlocked: true } });
    // 버리기
    const d = await req('POST', `/model-imports/${id}/discard`, { who: 'tbiz', ifMatch: rev + 1 });
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ status: 'discarded' });
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(1); // 초안은 남는다
  });

  it('[TP4XLSP-01][R2-01][F-1407] 건너뜀 근거(matches · where · msg)는 지금 조회자의 영역별 열람 권한으로 — 올릴 때 X를 봤어도 지금 못 보면 X의 영역명 · 엔터티명 · 물리명이 응답 어디에도 없다', async () => {
    // model.view는 시스템 범위라 묶음을 볼 수 있는 다른 사람은 같은 시스템 영역을 모두 본다 — 권한이 달라지는 경로 = 올린 외부 사용자(담당 시스템만)의 담당이 회수된 뒤 본인 조회(묶음 조회는 올린 사람이면 통과)
    await addUser(pg.db, { id: 'txout', roles: ['modeler'] });
    await pg.db.update(schema.users).set({ kind: 'out' }).where(eq(schema.users.id, 'txout'));
    await pg.db.insert(US).values({ userId: 'txout', systemCode: 'ERP' });
    ck.txout = (await api.login('txout', PW)).cookie!;
    const tgt = await createArea('XLSP 대상 영역');
    const sec = await createArea('XLSP 비밀 영역');
    await seedDoc(tgt, [{ phys: 'XLSP_DEPT_M', name: 'XLSP부서', cols: [['DEPT_CD', true]] }]);
    await seedDoc(sec, [{ phys: 'XLSP_EMP_M', name: 'XLSP비밀사원', cols: [['EMP_NO', true]] }, { phys: 'XLSP_SEC_HID', name: 'XLSP비밀직원', cols: [['STF_NO', true]] }]);
    const rows = [
      ['XLSP_EMP_M', 'XLSP사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['XLSP_DEPT_M', 'XLSP부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
      // TP4XLSP-R102 — 논리명만 일치하고 물리명은 다른 경우(가린 응답에 대상 물리명 XLSP_SEC_HID가 없는지 따로 확인)
      ['XLSP_STAFF_X', 'XLSP비밀직원', '', 'STF_NO', '직원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
    ];
    const { id } = await uploadReady('txout', { target: 'existing_area', areaId: tgt }, rows);
    type Row = { code: string; msg: string; params: { table: string; where: string; matches: Array<Record<string, unknown>> } };
    const get = async (who: string) => {
      const r = await req('GET', `/model-imports/${id}/issues?limit=200`, { who });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const sk = (r.body.items as Row[]).filter((x) => x.code === 'EXISTING_SKIPPED');
      return { raw: r.raw, emp: sk.find((x) => x.params.table === 'XLSP_EMP_M')!, dept: sk.find((x) => x.params.table === 'XLSP_DEPT_M')!, stf: sk.find((x) => x.params.table === 'XLSP_STAFF_X')! };
    };
    const NAMES = ['XLSP 비밀 영역', 'XLSP비밀사원', sec];
    // 올린 사람(지금도 ERP 담당) — 이름 그대로
    const own = await get('txout');
    expect(own.emp.msg).toBe('XLSP_EMP_M(XLSP사원) — 이미 있음 · 건너뜀: XLSP 비밀 영역 › XLSP비밀사원 XLSP_EMP_M(물리명 일치)');
    expect(own.emp.params.matches).toEqual([{ areaId: sec, area: 'XLSP 비밀 영역', entity: 'XLSP비밀사원', table: 'XLSP_EMP_M', why: '물리명 일치', hidden: false }]);
    expect(own.stf.params.matches).toEqual([{ areaId: sec, area: 'XLSP 비밀 영역', entity: 'XLSP비밀직원', table: 'XLSP_SEC_HID', why: '논리명 일치', hidden: false }]);
    // 둘 다 볼 수 있는 다른 조회자(내부 모델러) — 그대로
    const both = await get('tmod');
    expect(both.emp.msg).toBe(own.emp.msg);
    expect(both.emp.params).toEqual(own.emp.params);
    expect(both.dept.msg).toBe(own.dept.msg);
    // 담당 회수 뒤 올린 사람 본인 — 어디에도 이름이 없다(숨김 안내만)
    await pg.db.delete(US).where(and(eq(US.userId, 'txout'), eq(US.systemCode, 'ERP')));
    const cut = await get('txout');
    const H = '열람 권한 밖의 업무 영역에 같은 이름이 있습니다';
    expect(cut.emp.params.matches).toEqual([{ areaId: '', area: '', entity: '', table: '', why: '', hidden: true }]);
    expect(cut.emp.params.where).toBe(H);
    expect(cut.emp.msg).toBe(`XLSP_EMP_M(XLSP사원) — 이미 있음 · 건너뜀: ${H}`);
    expect(cut.dept.msg).toBe(`XLSP_DEPT_M(XLSP부서) — 이미 있음 · 건너뜀: ${H}`);
    expect(cut.stf.params.matches).toEqual([{ areaId: '', area: '', entity: '', table: '', why: '', hidden: true }]);
    expect(cut.stf.msg).toBe(`XLSP_STAFF_X(XLSP비밀직원) — 이미 있음 · 건너뜀: ${H}`);
    for (const s of [...NAMES, 'XLSP_SEC_HID', 'XLSP 대상 영역', tgt]) expect(cut.raw, s).not.toContain(s); // 응답 본문 전체 문자열
    // 저장 원본은 그대로(응답에서만 가림)
    const [st] = await pg.db.select({ msg: I.msg }).from(I).where(and(eq(I.batchId, id), eq(I.code, 'EXISTING_SKIPPED'), like(I.msg, 'XLSP_EMP_M%')));
    expect(st!.msg).toBe(own.emp.msg);
    // 다른 조회자는 여전히 그대로
    expect((await get('tmod')).emp.msg).toBe(own.emp.msg);
  });

  it('[TP4XLSR-02][R2-01][F-1480] 다른 영역 물리명 · 엔터티명(where) · 다른 영역 부모 참조(why · 부모 구조)도 지금 조회자 권한으로 — 못 보면 영역명 · 엔터티명 · 부모 컬럼 이름이 응답 어디에도 없다', async () => {
    await addUser(pg.db, { id: 'txout2', roles: ['modeler'] });
    await pg.db.update(schema.users).set({ kind: 'out' }).where(eq(schema.users.id, 'txout2'));
    await pg.db.insert(US).values({ userId: 'txout2', systemCode: 'ERP' });
    ck.txout2 = (await api.login('txout2', PW)).cookie!;
    const sec = await createArea('XLSR 비밀 영역');
    await seedDoc(sec, [
      { phys: 'XLSR_DEPT_M', name: 'XLSR비밀부서', cols: [['DEPT_CD', true]] },
      { phys: 'XLSR_SCODE_M', name: 'XLSR비밀코드', cols: [['SCD', true]] },
      { phys: 'XLSR_PAR_M', name: 'XLSR비밀부모', cols: [['SECRET_K', true], ['XLSR_NONPK', false]] },
      { phys: 'XLSR_PAR2_M', name: 'XLSR비밀부모2', cols: [['XLSR_P2A', true], ['XLSR_HIDDEN_K2', true]] },
    ]);
    const rows = [
      ['XLSR_DEPT_M', 'XLSR부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['XLSR_CD_X', 'XLSR비밀코드', '', 'CD', '코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['XLSR_EMP_M', 'XLSR사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['XLSR_EMP_M', 'XLSR사원', '', 'P_CD', '부모코드', 'VARCHAR2', '5', '', '', '', '', '', 'XLSR_PAR_M', 'SECRET_K'],
      ['XLSR_EMP_M', 'XLSR사원', '', 'P_NP', '부모비키', 'VARCHAR2', '5', '', '', '', '', '', 'XLSR_PAR_M', 'XLSR_NONPK'],
      ['XLSR_EMP_M', 'XLSR사원', '', 'P2_A', '부모2', 'VARCHAR2', '5', '', '', '', '', '', 'XLSR_PAR2_M', 'XLSR_P2A'],
    ];
    const { id } = await uploadReady('txout2', { areaName: 'XLSR 새 영역' }, rows);
    type Row = { n: number; code: string; lv: string; msg: string; params: Record<string, unknown> };
    const get = async (who: string) => {
      const r = await req('GET', `/model-imports/${id}/issues?limit=200`, { who });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const items = r.body.items as Row[];
      return { raw: r.raw, items, byN: new Map(items.map((x) => [x.n, x])) };
    };
    // 올린 사람(지금 ERP 담당) — 다른 영역 이름 · 구조화 값 그대로
    const own = await get('txout2');
    const codes = own.items.map((x) => x.code);
    for (const c of ['SYSTEM_TABLE_TAKEN', 'ENTITY_NAME_OTHER_AREA', 'REF_OTHER_UNAVAILABLE', 'REF_NOT_PK', 'REF_PARTIAL_PK']) expect(codes, c).toContain(c);
    const one = (code: string) => own.items.find((x) => x.code === code)!;
    expect(one('SYSTEM_TABLE_TAKEN').params).toMatchObject({ table: 'XLSR_DEPT_M', where: 'XLSR 비밀 영역 › XLSR비밀부서', matches: [{ areaId: sec, area: 'XLSR 비밀 영역', entity: 'XLSR비밀부서', table: 'XLSR_DEPT_M', why: '', hidden: false }] });
    expect(one('ENTITY_NAME_OTHER_AREA').params).toEqual({ name: 'XLSR비밀코드', where: 'XLSR 비밀 영역 › XLSR비밀코드', matches: [{ areaId: sec, area: 'XLSR 비밀 영역', entity: 'XLSR비밀코드', table: 'XLSR_SCODE_M', why: '', hidden: false }] });
    expect(one('REF_OTHER_UNAVAILABLE').params).toEqual({ why: 'XLSR 비밀 영역에 확정본이 없어 참조할 수 없습니다', refTable: 'XLSR_PAR_M', matches: [{ areaId: sec, area: 'XLSR 비밀 영역', entity: 'XLSR비밀부모', table: 'XLSR_PAR_M', why: '', hidden: false }] });
    expect(one('REF_PARTIAL_PK').msg).toContain('XLSR_HIDDEN_K2');
    // 같은 시스템을 모두 보는 다른 조회자(내부 모델러) — 그대로
    const both = await get('tmod');
    expect(both.items).toEqual(own.items);
    // 담당 회수 뒤 올린 사람 본인 — 다른 영역 이름 · 부모 구조가 어디에도 없다
    await pg.db.delete(US).where(and(eq(US.userId, 'txout2'), eq(US.systemCode, 'ERP')));
    const cut = await get('txout2');
    expect(cut.items.map((x) => x.n)).toEqual(own.items.map((x) => x.n));
    const HA = '열람 권한 밖의 업무 영역';
    const B = { areaId: '', area: '', entity: '', table: '', why: '', hidden: true };
    const cOf = (code: string) => cut.byN.get(one(code).n)!;
    expect(cOf('SYSTEM_TABLE_TAKEN').params).toMatchObject({ table: 'XLSR_DEPT_M', where: HA, matches: [B] });
    expect(cOf('SYSTEM_TABLE_TAKEN').msg).toBe(`‘XLSR_DEPT_M’은 같은 시스템 다른 업무 영역(${HA})에 있습니다. 물리명은 시스템 안에서 유일해야 합니다`);
    expect(cOf('ENTITY_NAME_OTHER_AREA').params).toEqual({ name: 'XLSR비밀코드', where: HA, matches: [B] });
    for (const code of ['REF_OTHER_UNAVAILABLE', 'REF_NOT_PK', 'REF_PARTIAL_PK']) {
      const c = cOf(code), o = one(code);
      expect(c.code, code).toBe('REF_OTHER_UNAVAILABLE');
      expect(c.lv).toBe(o.lv);
      expect(c.params.matches).toEqual([B]);
      expect(String(c.params.why)).toMatch(/^참조 테이블 ‘XLSR_PAR2?_M’은 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다$/);
    }
    // 응답 본문 전체 문자열 — 다른 영역 이름 · id · 엔터티명 · 파일에 없는 물리명 · 부모 키 이름
    for (const s of ['XLSR 비밀 영역', sec, 'XLSR비밀부서', 'XLSR_SCODE_M', 'XLSR비밀부모', 'XLSR_HIDDEN_K2']) expect(cut.raw, s).not.toContain(s);
    // 저장 원본은 그대로(응답에서만 가림) · 볼 수 있는 조회자는 여전히 원문
    const [st] = await pg.db.select({ msg: I.msg }).from(I).where(and(eq(I.batchId, id), eq(I.code, 'SYSTEM_TABLE_TAKEN')));
    expect(st!.msg).toBe(one('SYSTEM_TABLE_TAKEN').msg);
    expect((await get('tmod')).items).toEqual(own.items);
  });

  it('[TP4XLSR-02][F-1480] 확정본 부모의 REF_OTHER_NOT_TAKEN · REF_COLUMN_NOT_FOUND · REF_TYPE_MISMATCH · REF_TYPE_UNKNOWN도 — 볼 수 있으면 원문, 담당 회수 뒤에는 영역 이름 · id · 부모 타입이 응답 어디에도 없다(lv 유지)', async () => {
    await addUser(pg.db, { id: 'txout3', roles: ['modeler'] });
    await pg.db.update(schema.users).set({ kind: 'out' }).where(eq(schema.users.id, 'txout3'));
    await pg.db.insert(US).values({ userId: 'txout3', systemCode: 'ERP' });
    ck.txout3 = (await api.login('txout3', PW)).cookie!;
    const SEC = 'XLSR3 비밀 확정 영역';
    const sec = await createArea(SEC);
    const k = (p: string, type: string, len: number | null) => [{ p, type, len, pk: true }];
    await seedVer1(sec, [
      { phys: 'XLSR3_NT_M', cols: k('NK', 'VARCHAR2', 5) },
      { phys: 'XLSR3_COL_M', cols: k('CK', 'VARCHAR2', 5) },
      { phys: 'XLSR3_TM_M', cols: k('TK', 'NUMBER', 9) },
      { phys: 'XLSR3_TU_M', cols: k('UK', 'XLSRSECRETBLOB', null) },
    ], true);
    const C = (c: string, nm: string, rt: string, rc: string) => ['XLSR3_EMP_M', 'XLSR3사원', '', c, nm, 'VARCHAR2', '5', '', '', '', '', '', rt, rc];
    const rows = [
      ['XLSR3_EMP_M', 'XLSR3사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '5', '', 'Y', 'Y'],
      C('F_NT', '안가져옴', 'XLSR3_NT_M', 'NK'),
      C('F_COL', '없는컬럼', 'XLSR3_COL_M', 'ZZ'),
      C('F_TM', '타입다름', 'XLSR3_TM_M', 'TK'),
      C('F_TU', '타입모름', 'XLSR3_TU_M', 'UK'),
    ];
    const { id } = await uploadReady('txout3', { areaName: 'XLSR3 새 영역' }, rows);
    type Row = { n: number; code: string; lv: string; msg: string; params: Record<string, unknown> };
    const get = async (who: string) => {
      const r = await req('GET', `/model-imports/${id}/issues?limit=200`, { who });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const items = r.body.items as Row[];
      return { raw: r.raw, items, byN: new Map(items.map((x) => [x.n, x])) };
    };
    const CODES = ['REF_OTHER_NOT_TAKEN', 'REF_COLUMN_NOT_FOUND', 'REF_TYPE_MISMATCH', 'REF_TYPE_UNKNOWN'] as const;
    const own = await get('txout3');
    const one = (code: string) => own.items.find((x) => x.code === code)!;
    for (const c of CODES) expect(own.items.map((x) => x.code), c).toContain(c);
    const m = (table: string) => ({ refTable: table, matches: [{ areaId: sec, area: SEC, entity: table, table, why: '', hidden: false }] });
    // 볼 수 있는 조회자 = 원문(영역 이름 · 부모 타입)
    expect(one('REF_OTHER_NOT_TAKEN').params).toEqual({ area: SEC, parent: 'XLSR3_NT_M', ...m('XLSR3_NT_M') });
    expect(one('REF_OTHER_NOT_TAKEN').msg).toContain(`${SEC} › XLSR3_NT_M`);
    expect(one('REF_COLUMN_NOT_FOUND').params).toMatchObject({ parent: 'XLSR3_COL_M', ...m('XLSR3_COL_M') });
    expect(one('REF_TYPE_MISMATCH').params).toMatchObject(m('XLSR3_TM_M'));
    expect(String(one('REF_TYPE_MISMATCH').params.parentType)).toContain('NUMBER');
    expect(one('REF_TYPE_UNKNOWN').params).toMatchObject(m('XLSR3_TU_M'));
    expect(String(one('REF_TYPE_UNKNOWN').params.parentType)).toContain('XLSRSECRETBLOB');
    // F-1490: 원문 msg 전체를 코드마다 직접(부분 포함 검사로는 ZZ · 타입이 남거나 바뀌어도 통과한다)
    const NOREL = '관계 없이 컬럼만 가져옵니다(모델 검증에서 ‘관계 없는 FK 후보’로 다시 봅니다)';
    expect(Object.fromEntries(CODES.map((c) => [c, one(c).msg])), '원문 msg — 코드별').toEqual({
      REF_OTHER_NOT_TAKEN: `${SEC} › XLSR3_NT_M을(를) 참조로 가져오지 않습니다 — ${NOREL}`,
      REF_COLUMN_NOT_FOUND: `참조 컬럼 ‘ZZ’가 ‘XLSR3_COL_M’에 없습니다 — ${NOREL}`,
      REF_TYPE_MISMATCH: `참조 컬럼과 타입이 맞지 않습니다(VARCHAR2(5) / NUMBER(9)) — ${NOREL}`,
      REF_TYPE_UNKNOWN: `참조 컬럼과 타입 계열을 판정할 수 없습니다(VARCHAR2(5) / XLSRSECRETBLOB) — ${NOREL}`,
    });
    expect((await get('tmod')).items).toEqual(own.items);
    // 담당 회수 뒤 올린 사람 본인 — 코드마다 숨김 문구 · lv 그대로 · 영역 이름 · id · 부모 타입이 응답 어디에도 없다
    await pg.db.delete(US).where(and(eq(US.userId, 'txout3'), eq(US.systemCode, 'ERP')));
    const cut = await get('txout3');
    expect(cut.items.map((x) => x.n)).toEqual(own.items.map((x) => x.n));
    const B = { areaId: '', area: '', entity: '', table: '', why: '', hidden: true };
    for (const code of CODES) {
      const o = one(code), c = cut.byN.get(o.n)!;
      const t = String(o.params.refTable);
      const why = `참조 테이블 ‘${t}’은 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다`;
      expect(c, code).toMatchObject({ code: 'REF_OTHER_UNAVAILABLE', lv: o.lv });
      expect(c.params, code).toEqual({ why, refTable: t, matches: [B] });
      // F-1490: 회수 뒤 msg 전체 = 가림 문구 + 관계 없음 안내(코드마다 직접 — 원문의 ZZ · 영역 · 타입이 남으면 실패)
      expect(c.msg, `${code} 회수 뒤 msg`).toBe(`${why} — ${NOREL}`);
      for (const s of [SEC, sec, 'NUMBER', 'XLSRSECRETBLOB']) expect(JSON.stringify(c), `${code} ${s}`).not.toContain(s);
    }
    for (const s of [SEC, sec, 'NUMBER', 'XLSRSECRETBLOB']) expect(cut.raw, s).not.toContain(s);
    // 볼 수 있는 조회자는 여전히 원문
    expect((await get('tmod')).items).toEqual(own.items);
  });

  it('[RV-R02] ③ 적용 직전 작업본이 바뀌면 409 IMPORT_PLAN_CHANGED(새 계획 저장 · ready 그대로)', async () => {
    const { id, rev } = await uploadReady('tmod', { areaName: '바뀜 영역' }, [['CHG_M', '바뀜', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y']]);
    const other = await createArea('끼어든 영역');
    await seedDoc(other, [{ phys: 'CHG_M', name: '다른', cols: [['K', true]] }]);
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: rev, idem: 'p1' });
    expect(c.status).toBe(409);
    expect(c.body.code).toBe('IMPORT_PLAN_CHANGED');
    expect((c.body.detail as { changes: Array<{ table: string }> }).changes).toEqual([expect.objectContaining({ table: 'CHG_M', before: '추가', after: '제외' })]);
    const [b] = await pg.db.select().from(B).where(eq(B.id, id));
    expect(b).toMatchObject({ status: 'ready', rev: rev + 1 });
    expect((await issues(id)).some((x) => x.code === 'SYSTEM_TABLE_TAKEN')).toBe(true);
    // ⑥ 다시 적용 → 시스템 테이블명 유일 = 전체 막음 409 IMPORT_BLOCKED
    const c2 = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: rev + 1, idem: 'p2' });
    expect(c2.status).toBe(409);
    expect(c2.body).toMatchObject({ code: 'IMPORT_BLOCKED', detail: { gate: 'blocked' } });
  });

  it('[RV-R02] ⑥ 처음 올릴 때부터 다른 영역 물리명 = SYSTEM_TABLE_TAKEN 전체 막음(F-013) · 막힌 테이블 선택 없음 = needChoice', async () => {
    const other = await createArea('선점 영역');
    await seedDoc(other, [{ phys: 'TAKEN_M', name: '선점', cols: [['K', true]] }]);
    const { id, rev } = await uploadReady('tmod', { areaName: '충돌 영역' }, [['TAKEN_M', '선점', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y']]);
    const iss = await issues(id);
    expect(iss.find((x) => x.code === 'SYSTEM_TABLE_TAKEN')).toMatchObject({ lv: 'err', whole: true });
    expect(iss.find((x) => x.code === 'SYSTEM_TABLE_TAKEN')!.msg).toContain('선점 영역 › 선점');
    expect((await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: rev, idem: 't1' })).body.code).toBe('IMPORT_BLOCKED');
    const b = await uploadReady('tmod', { areaName: '막힌 영역' }, [...FILE.map((r) => r.map((x) => x.replace('EMP_M', 'EMP2_M').replace('DEPT_M', 'DEPT2_M'))), ['BAD_M', '나쁨', '', 'C', '', 'VARCHAR2', '1', '', 'Y']]);
    const c = await req('POST', `/model-imports/${b.id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: b.rev, idem: 't2' });
    expect(c.body).toMatchObject({ code: 'IMPORT_BLOCKED', detail: { gate: 'needChoice', need: 'skipBlocked', tables: ['BAD_M'] } });
  });

  it('[RV-R02] ④ 권한 — model.edit 없음 403 · 새 영역인데 area.create 없음 403 · 범위 밖 403 FORBIDDEN_SCOPE · model.view만 = 조회 200 · 쓰기 403', async () => {
    const f = { name: 'a.xlsx', data: await xlsx() };
    expect((await upload('tda', { areaName: 'x1' }, f)).body).toMatchObject({ code: 'FORBIDDEN', detail: { perm: 'model.edit' } });
    expect((await upload('tbiz', { areaName: 'x2' }, f)).body).toMatchObject({ code: 'FORBIDDEN', detail: { perm: 'area.create' } });
    expect((await upload('thr', { areaName: 'x3' }, f)).body.code).toBe('FORBIDDEN_SCOPE');
    expect((await upload('tview', { areaName: 'x4' }, f)).status).toBe(403);
    const { id, rev } = await uploadReady('tmod', { areaName: '조회 영역' });
    expect((await req('GET', `/model-imports/${id}`, { who: 'tview' })).status).toBe(200);
    expect((await req('GET', `/model-imports/${id}/plan`, { who: 'tview' })).status).toBe(200);
    expect((await req('GET', `/model-imports/${id}/issues`, { who: 'tview' })).status).toBe(200);
    expect((await req('POST', `/model-imports/${id}/discard`, { who: 'tview', ifMatch: rev })).status).toBe(403);
    expect((await req('GET', `/model-imports/${id}`, { who: 'thr' })).status).toBe(200); // 내부 사용자 조회 범위 = 기관 전체
    expect((await req('GET', '/model-imports/00000000-0000-4000-8000-000000000000', { who: 'tmod' })).status).toBe(404);
  });

  it('[RV-R02] ④ 트랜잭션 중 담당 회수 → 403 FORBIDDEN_STALE_PERMISSION(묶음 · 감사 남지 않음)', async () => {
    const before = (await pg.db.select().from(B)).length;
    const hook = interleave(api.pool, 'before', /for share/i, () => pg.db.delete(US).where(and(eq(US.userId, 'tmod2'), eq(US.systemCode, 'ERP'))));
    const r = await upload('tmod2', { areaName: '회수 영역' }, { name: 'a.xlsx', data: await xlsx() });
    hook.off();
    expect(hook.fired).toBe(true);
    expect(r.body.code).toBe('FORBIDDEN_STALE_PERMISSION');
    expect((await pg.db.select().from(B)).length).toBe(before);
  });

  it('[RV-R02][TP2302-03] 성공한 적용 · 취소 미리 보기 뒤 담당을 회수하면 같은 멱등 키로 다시 보내도 저장된 성공을 재생하지 않고 403', async () => {
    const { id, rev } = await uploadReady('tmod3', { areaName: '회수 뒤 재생' }, [['RPL_M', '재생', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y']]);
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod3', body: { planSeq: 0 }, ifMatch: rev, idem: 'rp-c' });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const d = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod3', body: { dryRun: true }, ifMatch: rev + 1, idem: 'rp-u' });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    await pg.db.delete(US).where(and(eq(US.userId, 'tmod3'), eq(US.systemCode, 'ERP')));
    const c2 = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod3', body: { planSeq: 0 }, ifMatch: rev, idem: 'rp-c' });
    expect(c2.status).toBe(403);
    expect(c2.body.code).toBe('FORBIDDEN_SCOPE');
    const d2 = await req('POST', `/model-imports/${id}/undo`, { who: 'tmod3', body: { dryRun: true }, ifMatch: rev + 1, idem: 'rp-u' });
    expect(d2.status).toBe(403);
  });

  /** 새 영역 적용까지 — 묶음 id · rev · 영역 · 변경 묶음 */
  async function applied(name: string, rows: string[][]) {
    const { id, rev } = await uploadReady('tmod', { areaName: name }, rows);
    const c = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: 0 }, ifMatch: rev, idem: `ap-${Math.random()}` });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const [cb] = await pg.db.select().from(CB).where(eq(CB.id, c.body.changeBatchId as string));
    return { id, rev: rev + 1, areaId: c.body.areaId as string, cb: cb! };
  }

  it('[RV-R02][TP2302-07] 취소 미리 보기 — 가져온 뒤 고친 항목은 기본 남김(삭제 수 · 관계 수에서 뺌), 고친 시각은 마지막 변경 저장 시각(date-time)', async () => {
    const a = await applied('고친 뒤 취소', FILE.map((r) => r.map((x) => x.replace('EMP_M', 'ED_EMP_M').replace('DEPT_M', 'ED_DEPT_M'))));
    const doc = new Y.Doc();
    const at = new Date('2026-12-08T03:04:05.000Z');
    // 다른 사람이 seq 2에서 DEPT_M(부모 엔터티)을 고침 — 갱신 내용은 비어 있어도 색인으로 가린다
    await pg.db.insert(YU).values({ areaId: a.areaId, ver: 1, seq: 2, userId: 'tbiz', at, update: Buffer.from(Y.encodeStateAsUpdate(doc)) });
    const live = await (async () => { const d = new Y.Doc(); const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, a.areaId)); Y.applyUpdate(d, new Uint8Array(cp!.state)); for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, a.areaId))) Y.applyUpdate(d, new Uint8Array(u.update)); return liveItems(d); })();
    const dept = live.entities.find((e) => e.phys === 'ED_DEPT_M')!;
    await pg.db.insert(IC).values({ areaId: a.areaId, ver: 1, itemKey: dept.id, seq: 2, userId: 'tbiz' });
    const r = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: 'ed-1' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const rels = live.relations.length; // EMP_M → DEPT_M 관계(가져온 것) — 남는 DEPT_M에 이어져 있어도 가져온 관계는 지운다
    // F-648: 지울 것 = 엔터티 1(EMP_M — 고친 DEPT_M은 남김) · 함께 지워지는 관계 1(EMP_M → DEPT_M)
    expect(r.body).toMatchObject({ dryRun: true, seq: 2, areaDeleted: false, remove: 1, relations: 1 });
    expect(rels).toBe(1);
    // F-742(T-P2-G6F23) — 엔터티 행의 entityId = 자기
    expect(r.body.edited).toEqual([{ itemId: dept.id, entityId: dept.id, entityName: '부서', name: '부서', by: 'tbiz', byName: '시험 tbiz', at: at.toISOString(), removed: false }]);
    // 함께 지우기를 고르면 삭제 수에 다시 들어간다
    const r2 = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: false, seq: 1, alsoRemove: [dept.id] }, ifMatch: a.rev, idem: 'ed-2' });
    // T-P2-403b 할 일 6: 미리 보기 뒤 순번이 달라도 api는 막지 않고 판정은 collab이 한다(관련 없는 편집은 적용) — 포트 없는 환경은 409 collab_apply_pending
    expect(r2.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'collab_apply_pending' } });
  });

  it('[R-26] 엑셀 ERD 가져오기 취소 — 미리 보기 뒤 결재 중(편집 잠금)이 되면 실행은 409 LOCK_HELD, 담당 역할을 회수하면 403 — 취소하는 순간 권한 · 잠금을 다시 본다(묶음 · 영역 그대로)', async () => {
    const a = await applied('취소 재확인', FILE.map((r) => r.map((x) => x.replace('EMP_M', 'R26_EMP_M').replace('DEPT_M', 'R26_DEPT_M'))));
    const d = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: `r26-d-${randomUUID()}` });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(d.body).toMatchObject({ dryRun: true, areaDeleted: true });
    const MV = schema.modelVersions;
    // ① 미리 보기 뒤 확정 신청으로 결재 중(편집 잠금) — 제출 스냅샷을 붙여 review로
    const [snap] = await pg.owner.db.insert(schema.snapshots).values({ areaId: a.areaId, ver: a.cb.ver, hash: 'a'.repeat(64), body: {}, seq: 0, by: 'tmod', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: schema.snapshots.id });
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: snap!.id }).where(and(eq(MV.areaId, a.areaId), eq(MV.ver, a.cb.ver)));
    const locked = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: false, seq: d.body.seq }, ifMatch: a.rev, idem: `r26-l-${randomUUID()}` });
    expect(locked.status, JSON.stringify(locked.body)).toBe(409);
    expect(locked.body).toMatchObject({ code: 'LOCK_HELD', detail: { reason: 'review' } });
    await pg.owner.db.update(MV).set({ state: 'edit', snapshotId: null }).where(and(eq(MV.areaId, a.areaId), eq(MV.ver, a.cb.ver)));
    // ② 미리 보기 뒤 모델러 역할 회수 — 실행은 403
    await pg.owner.db.delete(schema.userRoles).where(and(eq(schema.userRoles.userId, 'tmod'), eq(schema.userRoles.role, 'modeler')));
    try {
      const denied = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: false, seq: d.body.seq }, ifMatch: a.rev, idem: `r26-f-${randomUUID()}` });
      expect(denied.status, JSON.stringify(denied.body)).toBe(403);
    } finally {
      await pg.owner.db.insert(schema.userRoles).values({ userId: 'tmod', role: 'modeler' }).onConflictDoNothing();
    }
    const [b] = await pg.db.select({ status: B.status, rev: B.rev }).from(B).where(eq(B.id, a.id));
    expect(b).toMatchObject({ status: 'applied', rev: a.rev });
    expect((await pg.db.select({ d: AREA.deletedAt }).from(AREA).where(eq(AREA.id, a.areaId)))[0]!.d).toBeNull();
    // ③ 둘 다 풀리면 그대로 취소된다(영역째 30일 보관)
    const ok = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: false, seq: d.body.seq }, ifMatch: a.rev, idem: `r26-o-${randomUUID()}` });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ dryRun: false, areaDeleted: true });
  });

  it('[TP6202-RR1-01] 잠금 순서 — 가져오기 취소가 버전 행을 잠근 직후 같은 영역의 업무 영역 정리(영역 행 → 버전 행)가 겹쳐도 교착(40P01) 없이 한쪽이 기다렸다가 둘 다 정상 응답', async () => {
    const a = await applied('잠금순서', FILE.map((r) => r.map((x) => x.replace('EMP_M', 'LK_EMP_M').replace('DEPT_M', 'LK_DEPT_M'))));
    const areaRev = (await pg.db.select({ rev: AREA.rev }).from(AREA).where(eq(AREA.id, a.areaId)))[0]!.rev;
    let cl: Promise<Reply> | null = null;
    let waited = false;
    // 취소 트랜잭션이 버전 행(새 영역 — FOR UPDATE)을 잡은 직후, 다른 요청으로 같은 영역을 정리한다 — 정리가 어느 잠금에서든 기다리게 될 때까지 둔다
    const hook = interleave(api.pool, 'after', /"model_versions".*for update/i, async () => {
      cl = req('POST', `/areas/${a.areaId}/cleanup`, { who: 'tadm', ifMatch: areaRev, body: { kind: 'delete', why: '' }, idem: false });
      for (let i = 0; i < 50 && !waited; i++) {
        await new Promise((r) => setTimeout(r, 100));
        waited = Number((await pg.owner.pool.query<{ n: string }>("select count(*) n from pg_locks where not granted and locktype in ('transactionid', 'tuple')")).rows[0]!.n) > 0;
      }
    });
    let un: Reply;
    try {
      un = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: `lk-${randomUUID()}` });
    } finally {
      hook.off();
    }
    expect(hook.fired, '취소가 버전 행을 FOR UPDATE로 잠갔다').toBe(true);
    expect(waited, '정리가 취소의 잠금을 기다렸다').toBe(true);
    const c = await cl!;
    // 교착이면 한쪽이 40P01(500)로 끝난다 — 둘 다 업무 응답이어야 한다
    expect([un.status, un.body.code ?? null], un.raw).toEqual([200, null]);
    expect(un.body).toMatchObject({ dryRun: true, areaDeleted: true });
    expect([c.status, c.body.code ?? null], c.raw).toEqual([200, null]);
    expect((await pg.db.select({ d: AREA.deletedAt }).from(AREA).where(eq(AREA.id, a.areaId)))[0]!.d).not.toBeNull();
  });

  it('[TP6202-RR2-01] 옮긴 확정본을 원래 시스템으로 복제하는 동안 가져오기 취소는 교착 없이 409, 복제는 201', async () => {
    const a = await applied('복제경합', FILE.map((r) => r.map((x) => x.replace('EMP_M', 'CL_EMP_M').replace('DEPT_M', 'CL_DEPT_M'))));
    const mv = schema.modelVersions;
    const [area] = await pg.owner.db.update(AREA).set({ systemCode: 'HR', rev: 2 }).where(eq(AREA.id, a.areaId)).returning({ rev: AREA.rev });
    const [snap] = await pg.owner.db.insert(schema.snapshots).values({ areaId: a.areaId, ver: a.cb.ver, hash: 'a'.repeat(64), body: {}, seq: 0, by: 'thr', origin: 'submit', checkVer: defaultCheckPolicy().ver } as never).returning({ id: schema.snapshots.id });
    await pg.owner.db.update(mv).set({ state: 'review', snapshotId: snap!.id }).where(eq(mv.areaId, a.areaId));
    await pg.owner.db.update(mv).set({ state: 'confirmed' }).where(eq(mv.areaId, a.areaId));
    const undo = () => req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: false, seq: a.cb.seqTo }, ifMatch: a.rev, idem: randomUUID() });
    const docs = api.app.get<AreaDocPortRef>(AREA_DOC_PORT, { strict: false });
    docs.port = {
      // D-186 포트 — 막기 · 되돌림(이 시험은 쓰지 않음)
      hold: async () => undefined,
      retype: async () => ({ converted: 0, relinked: 0 }),
      cloneDoc: async () => ({ converted: 0, relinked: 0, dropped: 0 }),
      revert: async () => ({ restored: 0 }),
    };
    let clone: Promise<Reply> | null = null;
    let areaFree = false;
    // 취소가 ERP를 잡은 채 복제를 시작한다. 복제는 영역을 선점하지 않고 ERP에서 기다려야 한다.
    const hook = api.interleave('after', /"systems".*for no key update/i, async () => {
      clone = req('POST', `/areas/${a.areaId}/clone`, { who: 'tadm', ifMatch: area!.rev, idem: randomUUID(), body: { target: 'ERP', name: '경합복제본' } });
      await until(async () => (await pg.owner.pool.query('select 1 from pg_locks where not granted and cardinality(pg_blocking_pids(pid)) > 0')).rows.length > 0, '복제가 시스템 잠금 대기', 10_000);
      areaFree = (await pg.owner.pool.query('select 1 from catalog.areas where id = $1 for update skip locked', [a.areaId])).rowCount === 1;
    });
    try {
      const u = await undo();
      const c = await clone!;
      expect(hook.fired).toBe(true);
      expect(u, u.raw).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'confirmed' } } });
      expect(c.status, c.raw).toBe(201);
      expect(areaFree).toBe(true);
      expect((await pg.db.select().from(AREA).where(eq(AREA.id, c.body.cloneId as string)))[0]).toMatchObject({ systemCode: 'ERP', copiedFrom: a.areaId });
    } finally {
      hook.off();
      docs.port = null;
    }
    // 다른 트랜잭션이 영역을 쥐고 있어도 확정본 거절은 잠금 해제보다 앞선다.
    await pg.owner.db.transaction(async (tx) => {
      await tx.select().from(AREA).where(eq(AREA.id, a.areaId)).for('update');
      const early = await Promise.race([undo(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))]);
      expect(early).toMatchObject({ status: 409, body: { code: 'CONFLICT_STATE', detail: { reason: 'confirmed' } } });
    });
  });

  it('[F-648][T-P2-707g] 테이블 2 · 관계 2 가져오기 → 취소 미리 보기 요약 = 지울 것 2 · 고친 0 · 함께 지워지는 관계 2(26 §8-1 · 목업 import-excel 733줄) — 고친 테이블은 남기고 함께 지우기를 고르면 다시 2', async () => {
    const a = await applied('요약 숫자', [
      ['SUM_EMP_M', '사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['SUM_EMP_M', '사원', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', 'Y', '', '', 'SUM_DEPT_M', 'DEPT_CD'],
      ['SUM_EMP_M', '사원', '', 'OLD_DEPT_CD', '이전부서코드', 'VARCHAR2', '5', '', '', '', '', '', 'SUM_DEPT_M', 'DEPT_CD'],
      ['SUM_DEPT_M', '부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
    ]);
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, a.areaId));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, a.areaId))) Y.applyUpdate(d, new Uint8Array(u.update));
    const live = liveItems(d);
    expect([live.entities.length, live.relations.length]).toEqual([2, 2]);
    const r = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: `sum-${Math.random()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ dryRun: true, remove: 2, relations: 2, edited: [] });
    // 동료가 부서(부모)를 고침 → 지울 것 1(사원) · 고친 1(남김) · 관계 2(둘 다 사원에 닿음)
    await pg.db.insert(YU).values({ areaId: a.areaId, ver: 1, seq: 2, userId: 'tbiz', update: Buffer.from(Y.encodeStateAsUpdate(new Y.Doc())) });
    const dept = live.entities.find((e) => e.phys === 'SUM_DEPT_M')!;
    await pg.db.insert(IC).values({ areaId: a.areaId, ver: 1, itemKey: dept.id, seq: 2, userId: 'tbiz' });
    const r2 = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: `sum-${Math.random()}` });
    expect(r2.body).toMatchObject({ dryRun: true, remove: 1, relations: 2 });
    expect((r2.body.edited as Array<{ itemId: string; removed: boolean }>).map((x) => [x.itemId, x.removed])).toEqual([[dept.id, false]]);
    const r3 = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true, alsoRemove: [dept.id] }, ifMatch: a.rev, idem: `sum-${Math.random()}` });
    expect(r3.body).toMatchObject({ dryRun: true, remove: 2, relations: 2 });
    expect((r3.body.edited as Array<{ itemId: string; removed: boolean }>).map((x) => [x.itemId, x.removed])).toEqual([[dept.id, true]]);
  });

  it('[F-762][F-742] 가져온 관계를 고친 뒤 취소 미리 보기 — 관계 행은 entityId · entityName 키가 없다(엔터티 · 속성 행만 엔터티 열쇠)', async () => {
    const a = await applied('관계 고침', [
      ['REL_EMP_M', '사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['REL_EMP_M', '사원', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', 'Y', '', '', 'REL_DEPT_M', 'DEPT_CD'],
      ['REL_DEPT_M', '부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
    ]);
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, a.areaId));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, a.areaId))) Y.applyUpdate(d, new Uint8Array(u.update));
    const live = liveItems(d);
    expect(live.relations.length).toBe(1);
    const rel = live.relations[0]!;
    const emp = live.entities.find((e) => e.phys === 'REL_EMP_M')!;
    // 동료가 seq 2에서 관계와 사원 속성 하나를 고침
    await pg.db.insert(YU).values({ areaId: a.areaId, ver: 1, seq: 2, userId: 'tbiz', update: Buffer.from(Y.encodeStateAsUpdate(new Y.Doc())) });
    await pg.db.insert(IC).values([{ areaId: a.areaId, ver: 1, itemKey: rel.id, seq: 2, userId: 'tbiz' }, { areaId: a.areaId, ver: 1, itemKey: emp.attrs[0]!.id, seq: 2, userId: 'tbiz' }]);
    const r = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: `rel-${Math.random()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const rows = Object.fromEntries((r.body.edited as Array<Record<string, unknown>>).map((x) => [x.itemId as string, x]));
    expect(Object.keys(rows).sort()).toEqual([rel.id, emp.attrs[0]!.id].sort());
    expect(rows[rel.id]).not.toHaveProperty('entityId');
    expect(rows[rel.id]).not.toHaveProperty('entityName');
    expect(rows[rel.id]).toMatchObject({ itemId: rel.id, by: 'tbiz', removed: false });
    expect(rows[emp.attrs[0]!.id]).toMatchObject({ entityId: emp.id, entityName: '사원' });
  });

  it('[RV-R02][TP2302-R1-03] 같은 엔터티의 속성 둘을 고치고 하나만 함께 지우기 — 미리 보기의 삭제 수 · 항목별 removed가 최종 삭제 집합과 같다', async () => {
    const a = await applied('둘 고침', [['TWO_M', '둘', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y'], ['TWO_M', '둘', '', 'X1', '하나', 'VARCHAR2', '5'], ['TWO_M', '둘', '', 'X2', '둘째', 'VARCHAR2', '5']]);
    await pg.db.insert(YU).values({ areaId: a.areaId, ver: 1, seq: 2, userId: 'tbiz', update: Buffer.from(Y.encodeStateAsUpdate(new Y.Doc())) });
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, a.areaId));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, a.areaId))) Y.applyUpdate(d, new Uint8Array(u.update));
    const e = liveItems(d).entities.find((x) => x.phys === 'TWO_M')!;
    const [x1, x2] = [e.attrs.find((t) => t.phys === 'X1')!, e.attrs.find((t) => t.phys === 'X2')!];
    await pg.db.insert(IC).values([{ areaId: a.areaId, ver: 1, itemKey: x1.id, seq: 2, userId: 'tbiz' }, { areaId: a.areaId, ver: 1, itemKey: x2.id, seq: 2, userId: 'tbiz' }]);
    const r = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true, alsoRemove: [x1.id] }, ifMatch: a.rev, idem: `two-${Math.random()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const edited = Object.fromEntries((r.body.edited as Array<{ itemId: string; removed: boolean }>).map((x) => [x.itemId, x.removed]));
    expect(edited).toEqual({ [x1.id]: true, [x2.id]: false });
    // [F-742] 속성 행의 entityId = 그 속성의 엔터티(화면이 엔터티 단위로 묶는 열쇠 — 목업 import-excel 734)
    expect((r.body.edited as Array<{ itemId: string; entityId?: string }>).map((x) => [x.itemId, x.entityId]).sort()).toEqual([[x1.id, e.id], [x2.id, e.id]].sort());
    // 남는 것 = TWO_M 엔터티 · X2 · 고치지 않은 K(엔터티가 남으면 그 속성도 남는다) → 지우는 것 = X1 하나(속성) — 요약의 지울 것은 엔터티 수라 0(F-648)
    expect(r.body).toMatchObject({ remove: 0, relations: 0 });
  });

  it('[TPG6F25-R1-02][D-088] 고객 · 고객.이력을 가져온 뒤 고객의 속성 ‘이력.주소’만 고침 — edited 항목의 entityName = 고객(이름 ‘고객.이력.주소’를 잘라 추측하지 않게)', async () => {
    const a = await applied('마침표 엔터티', [
      ['DOT_CUST_M', '고객', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['DOT_CUST_M', '고객', '', 'HIST_ADDR', '이력.주소', 'VARCHAR2', '50'],
      ['DOT_CUST_H_M', '고객.이력', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['DOT_CUST_H_M', '고객.이력', '', 'ADDR', '주소', 'VARCHAR2', '50'],
    ]);
    await pg.db.insert(YU).values({ areaId: a.areaId, ver: 1, seq: 2, userId: 'tbiz', update: Buffer.from(Y.encodeStateAsUpdate(new Y.Doc())) });
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, a.areaId));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, a.areaId))) Y.applyUpdate(d, new Uint8Array(u.update));
    const cust = liveItems(d).entities.find((x) => x.phys === 'DOT_CUST_M')!;
    const attr = cust.attrs.find((t) => t.phys === 'HIST_ADDR')!;
    await pg.db.insert(IC).values({ areaId: a.areaId, ver: 1, itemKey: attr.id, seq: 2, userId: 'tbiz' });
    const r = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: `dot-${Math.random()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((r.body.edited as Array<Record<string, unknown>>).map((x) => [x.itemId, x.entityId, x.entityName, x.name])).toEqual([[attr.id, cust.id, '고객', '고객.이력.주소']]);
  });

  it('[RV-R02][TP2302-05] 만든 항목 id가 7만 개인 묶음도 취소 미리 보기가 된다(바인드 인자 한도 65,535)', async () => {
    const a = await applied('큰 묶음', [['BIG_M', '큰', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y']]);
    const many = [...a.cb.createdIds, ...Array.from({ length: 70_000 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`)];
    await pg.db.update(CB).set({ createdIds: many }).where(eq(CB.id, a.cb.id));
    const r = await req('POST', `/model-imports/${a.id}/undo`, { who: 'tmod', body: { dryRun: true }, ifMatch: a.rev, idem: 'big-1' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ dryRun: true, remove: 1, edited: [] }); // F-648: 엔터티 수(BIG_M) — 없는 id 7만 개는 세지 않는다
  });

  it('[RV-R02] ⑤ 상한 · 형식 — 크기 초과 413 · .xlsx 아님 · zip 아님 400 · 이름 중복 409 · 멱등 재생 · 다른 파일 같은 키 409', async () => {
    const keep = uploadLimits.fileBytes;
    uploadLimits.fileBytes = 2_000;
    try {
      const big = await upload('tmod', { areaName: '큰 파일' }, { name: 'big.xlsx', data: Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(5_000)]) });
      expect(big.status, big.raw).toBe(413);
      expect(big.body.code).toBe('VALIDATION_FILE_TOO_LARGE');
    } finally { uploadLimits.fileBytes = keep; }
    expect(fs.readdirSync(path.join(files, 'tmp'))).toEqual([]);
    expect((await upload('tmod', { areaName: 'csv' }, { name: 'a.csv', data: await xlsx() })).body.code).toBe('VALIDATION_FILE_TYPE');
    expect((await upload('tmod', { areaName: 'zip아님' }, { name: 'a.xlsx', data: Buffer.from('hello world, not a zip') })).body.code).toBe('VALIDATION_FILE_TYPE');
    expect((await upload('tmod', { areaName: '파일 없음' }, null)).status).toBe(400);
    await createArea('이미 있는 이름');
    expect((await upload('tmod', { areaName: '이미 있는 이름' }, { name: 'a.xlsx', data: await xlsx() })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'areaName' });
    const data = await xlsx();
    const a = await upload('tmod', { areaName: '멱등' }, { name: 'a.xlsx', data }, { idem: 'same-key' });
    const b = await upload('tmod', { areaName: '멱등' }, { name: 'a.xlsx', data }, { idem: 'same-key' });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(b.body.id).toBe(a.body.id);
    const c = await upload('tmod', { areaName: '멱등' }, { name: 'a.xlsx', data: await xlsx([['Z_M', '지', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y']]) }, { idem: 'same-key' });
    expect(c.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_key_reused' } });
  });

  it('[RV-R02] 읽기 실패 — 필수 열 없음은 ready + 전체 막음 문제, zip 상한 초과는 failed + 문제 1행 · 버리기 가능', async () => {
    const u = await uploadReady('tmod', { areaName: '머리글 없음' }, []);
    expect((await issues(u.id)).map((x) => [x.code, x.whole])).toEqual([['NO_DATA', true]]);
    const r = await upload('tmod', { areaName: '깨진 파일' }, { name: 'b.xlsx', data: Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(100)]) });
    expect(r.status).toBe(202);
    expect(await read(r.body.id as string)).toBe('failed');
    const [b] = await pg.db.select().from(B).where(eq(B.id, r.body.id as string));
    expect(b).toMatchObject({ status: 'failed', errorCode: 'FILE_UNREADABLE' });
    expect((await pg.db.select().from(I).where(eq(I.batchId, b!.id))).map((x) => [x.code, x.whole])).toEqual([['FILE_UNREADABLE', true]]);
    expect((await req('GET', `/model-imports/${b!.id}/plan`, { who: 'tmod' })).body.code).toBe('CONFLICT_STATE');
    expect((await req('POST', `/model-imports/${b!.id}/discard`, { who: 'tmod', ifMatch: b!.rev })).status).toBe(200);
  });

  it('[BH-import-excel-090][F-735] 계획 응답 plan.summary.stdEst — 반영할 테이블 컬럼 · 사용 용어 · 단어 분해 · 미등록 단어 · 볼 수 있는 결재 중 단어/용어 추가 문서만 pend', async () => {
    const W = schema.words, T = schema.terms, DM = schema.domains;
    await pg.owner.db.insert(DM).values({ id: 'D-G19', src: 'org', name: '명V100', chosung: '', dataType: 'V', length: 100 } as never).onConflictDoNothing();
    for (const [id, name, abbr] of [['W-G19A', '고객', 'CUST'], ['W-G19B', '명', 'NM'], ['W-G19C', '부서', 'DEPT'], ['W-G19D', '코드', 'CD']] as const)
      await pg.owner.db.insert(W).values({ id, src: 'org', name, abbr, chosung: '' } as never).onConflictDoNothing();
    await pg.owner.db.insert(T).values({ id: 'T-G19A', src: 'org', name: '고객명', abbr: 'CUST_NM', chosung: '', domainId: 'D-G19' } as never).onConflictDoNothing();
    await pg.owner.db.insert(T).values({ id: 'T-G19B', src: 'org', name: '부서명', abbr: 'DEPT_NM', chosung: '', domainId: 'D-G19', status: 'retired' } as never).onConflictDoNothing();
    const rows = [
      ['G19_A_M', '예상', '', 'CUST_NM', '고객명', 'VARCHAR2', '100', '', 'Y', 'Y'],
      ['G19_A_M', '예상', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '10'],
      ['G19_A_M', '예상', '', 'BG_CD', '빙글코드', 'VARCHAR2', '10'],
      ['G19_A_M', '예상', '', 'DEPT_NM', '부서명', 'VARCHAR2', '10'],
    ];
    const { id } = await uploadReady('tmod', { areaName: 'G19 예상' }, rows);
    const est = async (who: string) => {
      const r = await req('GET', `/model-imports/${id}/plan`, { who });
      expect(r.status, r.raw).toBe(200);
      return (r.body.plan as { summary: { stdEst?: Record<string, unknown> } }).summary.stdEst;
    };
    // 부서명 = 사용 아님(retired) 용어 → term이 아니라 단어 분해(부서 + 명)로 comb
    expect(await est('tmod')).toEqual({ cols: 4, term: 1, comb: 2, unreg: 1, unregWords: ['빙글'], pend: 0 });
    await pg.db.insert(schema.userRoles).values({ userId: 'tmod3', role: 'owner' }).onConflictDoNothing(); // 최종 승인 담당(결재선 공백 없음)
    // 결재 중 사전 신청(단어 추가) 하나 — 사전 문서는 기관 전체가 볼 수 있다(canUserSeeDoc) → pend 1. 모델 문서 · 끝난 문서는 세지 않는다
    const sub = await req('POST', '/approvals', { who: 'tmod', body: { type: 'dict', basket: 'g19-est', title: '빙글 신청', why: '단어 추가', items: [{ key: 'w1', kind: 'word', op: 'add', name: '빙글', abbr: 'BG', after: { eng: 'Bingle', description: '빙글 설명' } }] }, idem: 'g19-est' });
    expect(sub.status, sub.raw).toBe(201);
    const e2 = await est('tmod');
    expect(e2).toMatchObject({ pend: 1, comb: 2, unreg: 0, unregWords: [] }); // 결재 중 단어로만 나뉘면 comb도 미등록도 아님(목업 decompose)
    // 문서를 볼 수 없는 계정(외부 · 결재선 밖) — 같은 계획을 볼 수는 있어도 pend는 그 계정 기준
    await pg.db.insert(US).values({ userId: 'tmod2', systemCode: 'ERP' }).onConflictDoNothing(); // 앞 시험이 담당을 회수했을 수 있다 — 계획은 볼 수 있게
    await pg.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tmod2'));
    try {
      expect(await est('tmod2')).toMatchObject({ pend: 0 });
    } finally {
      await pg.db.update(schema.users).set({ kind: 'in', until: null }).where(eq(schema.users.id, 'tmod2'));
    }
  });
  it('[BH-import-excel-090][TPG6F19-02] stdEst — 고유 컬럼 논리명이 PostgreSQL 바인드 매개변수 한도(65,535)를 넘어도 사용 용어 조회가 실패하지 않는다(엑셀 100,000행 한도 안)', async () => {
    const N = 70_000;
    const names = Array.from({ length: N }, (_, i) => `한도이름${i}`);
    names[0] = '고객명'; // 앞 시험의 사용 용어 — 큰 배열 안에서도 찾는다
    const draft = { tables: [{ phys: 'BIG', columns: names.map((logical) => ({ logical })) }] } as never;
    const plan = { tables: [{ phys: 'BIG', action: 'add' }], summary: { blocking: 0 } } as never;
    const [me] = await pg.db.select().from(schema.users).where(eq(schema.users.id, 'tmod'));
    const r = await loadStdEst(pg.db as never, { id: me!.id } as never, draft, plan);
    expect([r.cols, r.term]).toEqual([N, 1]);
  }, 120_000);
  it('[BH-import-021][TP5G6F6-02] 가져온 속성의 표준 상태 = 기관 공통 + 대상 시스템 전용 사전만(사전 목업 dictionary.html 241줄 범위) — 다른 시스템 전용 용어 · 단어로 ok · comb가 되지 않는다. DDL 리버스 점검도 같은 로더', async () => {
    const W = schema.words, T = schema.terms, DM = schema.domains;
    await pg.owner.db.insert(DM).values({ id: 'D-F6', src: 'org', name: '수량N10', chosung: '', dataType: 'N', length: 10 } as never).onConflictDoNothing();
    await pg.owner.db.insert(W).values({ id: 'W-F6A', src: 'org', name: '빙과', abbr: 'ICE', chosung: '', scope: 'system', targetSystem: 'HR' } as never).onConflictDoNothing();
    await pg.owner.db.insert(W).values({ id: 'W-F6B', src: 'org', name: '수량', abbr: 'QTY', chosung: '' } as never).onConflictDoNothing();
    await pg.owner.db.insert(W).values({ id: 'W-F6C', src: 'org', name: '창고', abbr: 'WH', chosung: '' } as never).onConflictDoNothing();
    await pg.owner.db.insert(T).values({ id: 'T-F6A', src: 'org', name: '빙과수량', abbr: 'ICE_QTY', chosung: '', domainId: 'D-F6', scope: 'system', targetSystem: 'HR' } as never).onConflictDoNothing();
    await pg.owner.db.insert(T).values({ id: 'T-F6B', src: 'org', name: '창고수량', abbr: 'WH_QTY', chosung: '', domainId: 'D-F6' } as never).onConflictDoNothing();
    const names = ['빙과수량', '창고수량', '수량창고'];
    const cols = [['빙과수량', 'ICE_QTY'], ['창고수량', 'WH_QTY'], ['수량창고', 'QTY_WH']] as const;
    const draft = { tables: [{ phys: 'F6_M', columns: cols.map(([logical, phys]) => ({ logical, phys })) }] } as never;
    const plan = { tables: [{ phys: 'F6_M', action: 'add' }], summary: { blocking: 0 } } as never;
    const k = (n: string, p: string) => importStdKey(n, p);
    // ERP: HR 전용 용어 · 단어는 없는 것 — 빙과수량 = 미등록(빙과 모름) · 공통 용어 창고수량 = ok(+ 용어 id, D-181) · 공통 단어로 나뉨 = comb
    expect(await loadImportStd(pg.db as never, draft, plan, 'ERP')).toEqual({ [k('빙과수량', 'ICE_QTY')]: { s: 'unreg' }, [k('창고수량', 'WH_QTY')]: { s: 'ok', term: 'T-F6B' }, [k('수량창고', 'QTY_WH')]: { s: 'comb' } });
    // HR: 그 시스템 전용이므로 ok
    expect(await loadImportStd(pg.db as never, draft, plan, 'HR')).toEqual({ [k('빙과수량', 'ICE_QTY')]: { s: 'ok', term: 'T-F6A' }, [k('창고수량', 'WH_QTY')]: { s: 'ok', term: 'T-F6B' }, [k('수량창고', 'QTY_WH')]: { s: 'comb' } });
    // DDL 리버스 점검 로더(같은 함수)
    const mark = await loadStdMark(pg.db as never, names, 'ERP');
    expect(cols.map(([n, p]) => mark(n, p))).toEqual(['unreg', 'ok', 'comb']);
    // F-1732 — 계획 응답 미리 보기(stdEst)도 같은 대상 시스템 사전으로: ERP에서 HR 전용 용어 · 단어는 섞이지 않는다(빙과 = 미등록 단어)
    const tmodActor = { id: 'tmod' } as never;
    expect(await loadStdEst(pg.db as never, tmodActor, draft, plan, 'ERP')).toMatchObject({ cols: 3, term: 1, comb: 1, unreg: 1, unregWords: ['빙과'] });
    expect(await loadStdEst(pg.db as never, tmodActor, draft, plan, 'HR')).toMatchObject({ cols: 3, term: 2, comb: 1, unreg: 0, unregWords: [] });
  });
  it('[BH-import-excel-056][F-740] 다른 영역 참조 — 부모가 확정본에 있어야 참조로 가져온다(목업 import-excel 371 ~ 372 Z-06): 작업본에만 있으면 asReference를 저장해도 take false · 확정되면 다시 계획해 take(만들 관계 +1) · 빼면 해제', async () => {
    const par = await createArea('G19 부모 영역');
    await seedDoc(par, [{ phys: 'G19P_DEPT_M', name: '부모부서', cols: [['DEPT_CD', true]] }]);
    const rows = [
      ['G19C_EMP_M', '자식사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['G19C_EMP_M', '자식사원', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', 'Y', '', '', 'G19P_DEPT_M', 'DEPT_CD'],
    ];
    const { id, rev } = await uploadReady('tmod', { areaName: 'G19 자식 영역' }, rows);
    type P = { relations: Array<{ parentKind: string; parentPhys: string; status: string; take: boolean }>; summary: { relations: number } };
    const plan = async () => (await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' })).body.plan as P;
    const relOf = (p: P) => p.relations.find((r) => r.parentPhys === 'G19P_DEPT_M');
    const choose = async (asReference: string[], ifMatch: number) => {
      const r = await req('PUT', `/model-imports/${id}/choices`, { who: 'tmod', body: { choices: { skipBlocked: false, asReference, revive: {} } }, ifMatch });
      expect(r.status, r.raw).toBe(200);
      expect(r.body.batch).toMatchObject({ choices: { asReference } });
    };
    const p0 = await plan();
    expect(relOf(p0), JSON.stringify(p0.relations)).toMatchObject({ parentKind: 'other', status: 'new', take: false });
    await choose(['G19P_DEPT_M'], rev);
    expect(relOf(await plan())).toMatchObject({ take: false }); // 확정본 없음 — 참조할 수 없음
    // 부모 영역 v1 확정(사본 연결) → 같은 선택으로 다시 계획하면 take
    const [sn] = await pg.owner.db.insert(schema.snapshots).values({ areaId: par, ver: 1, hash: randomUUID().replace(/-/g, '').padEnd(64, '0'), body: {}, seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id });
    await pg.owner.db.update(schema.modelVersions).set({ state: 'confirmed', snapshotId: sn!.id } as never).where(and(eq(schema.modelVersions.areaId, par), eq(schema.modelVersions.ver, 1)));
    await choose(['G19P_DEPT_M'], rev + 1);
    const p1 = await plan();
    expect(relOf(p1)).toMatchObject({ parentKind: 'other', take: true });
    expect(p1.summary.relations).toBe(p0.summary.relations + 1);
    await choose([], rev + 2);
    expect(relOf(await plan())).toMatchObject({ take: false });
  });

  it('[D-181][D-182][F-1759] 가져오기 확정 뒤 문서 속성 — 이름 · 물리명이 사전 용어와 같으면 s ok + term = 그 용어 id(같은 이름이 여럿이면 물리명 일치 > 대상 시스템 전용 > 기관 공통), 이름만 같고 물리명이 다르면 comb · term 없음', async () => {
    const T = schema.terms, DM = schema.domains;
    await pg.owner.db.insert(DM).values({ id: 'D-R05', src: 'org', name: '번호R05', chosung: '', dataType: 'V', length: 10 } as never).onConflictDoNothing();
    // 같은 이름 ‘알오오번호’ — 기관 공통(물리명 같음) · ERP 전용(물리명 같음) · HR 전용(다른 시스템 — 범위 밖) · 공통(물리명 다름)
    await pg.owner.db.insert(T).values([
      { id: 'T-R05A', src: 'org', name: '알오오번호', abbr: 'R05_NO', chosung: '', domainId: 'D-R05' },
      { id: 'T-R05B', src: 'org', name: '알오오번호', abbr: 'r05_no', chosung: '', domainId: 'D-R05', scope: 'system', targetSystem: 'ERP' },
      { id: 'T-R05C', src: 'org', name: '알오오번호', abbr: 'R05_NO', chosung: '', domainId: 'D-R05', scope: 'system', targetSystem: 'HR' },
      { id: 'T-R05D', src: 'org', name: '알오오번호', abbr: 'R05_NUM', chosung: '', domainId: 'D-R05' },
      { id: 'T-R05E', src: 'org', name: '알오오일자', abbr: 'R05_YMD', chosung: '', domainId: 'D-R05' },
      { id: 'T-R05F', src: 'org', name: '알오오비고', abbr: '', chosung: '', domainId: 'D-R05' },
    ] as never).onConflictDoNothing();
    const rows = [
      ['R05_ORD_M', '알오오주문', '', 'R05_NO', '알오오번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['R05_ORD_M', '알오오주문', '', 'R05_DT', '알오오일자', 'VARCHAR2', '8', '', '', ''],
      ['R05_ORD_M', '알오오주문', '', 'R05_RMK', '알오오비고', 'VARCHAR2', '100', '', '', ''],
    ];
    const { id, rev } = await uploadReady('tmod', { areaName: 'R05 용어 연결 영역' }, rows);
    const g = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    const cm = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: g.body.planSeq }, ifMatch: rev, idem: `r05-${randomUUID()}` });
    expect(cm.status, JSON.stringify(cm.body)).toBe(200);
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, cm.body.areaId as string));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, cm.body.areaId as string))) Y.applyUpdate(d, new Uint8Array(u.update));
    const ent = liveItems(d).entities.find((e) => e.phys === 'R05_ORD_M')!;
    expect(ent.attrs.map((a) => [a.phys, a.s, a.term])).toEqual([
      ['R05_NO', 'ok', 'T-R05B'], // 물리명 일치(대소문자 무시) 중 ERP 전용이 기관 공통보다 먼저 · HR 전용 · 물리명 다른 공통은 후보 아님
      ['R05_DT', 'comb', undefined], // 이름만 같음(사전 R05_YMD) → 표준 맞추기 ‘사전에 있음’
      ['R05_RMK', 'ok', 'T-R05F'], // 용어에 물리명이 없으면 이름만으로 ok
    ]);
    // F-1773: 파일의 물리 타입(VARCHAR2)은 그대로 둔다(목업 attrOf t: c.tn) — 같은 파일을 그 영역에 다시 가져오면 ‘파일과 다른 점’이 없다
    expect(ent.attrs.map((a) => [a.phys, a.type, a.len])).toEqual([['R05_NO', 'VARCHAR2', 10], ['R05_DT', 'VARCHAR2', 8], ['R05_RMK', 'VARCHAR2', 100]]);
    const again = await uploadReady('tmod', { target: 'existing_area', areaId: cm.body.areaId as string }, rows);
    const p2 = (await req('GET', `/model-imports/${again.id}/plan`, { who: 'tmod' })).body.plan as { tables: Array<{ phys: string; action: string; fileDiff: { items: string[] } | null }> };
    const t2 = p2.tables.find((t) => t.phys === 'R05_ORD_M');
    expect(t2, JSON.stringify(p2.tables)).toBeDefined();
    expect(t2!.fileDiff?.items ?? [], JSON.stringify(t2)).toEqual([]);
  });

  /** 영역 v1 문서 — 속성 타입을 그대로(표준 적용 뒤처럼 논리 타입 축약 'V' 등). confirmed면 사본을 연결해 확정본으로 */
  async function seedVer1(areaId: string, ents: Array<{ phys: string; cols: Array<{ p: string; type: string; len: number | null; pk: boolean }> }>, confirmed: boolean) {
    const doc = createDoc({ systemCode: 'ERP', area: areaId, ver: 1 });
    for (const e of ents) addEntity(doc, { name: e.phys, phys: e.phys, attrs: e.cols.map((c) => ({ name: c.p, phys: c.p, type: c.type, len: c.len, pk: c.pk, nn: c.pk })) });
    await pg.db.insert(CP).values({ areaId, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(doc)), schemaVer: SCHEMA_VER });
    if (!confirmed) return;
    const [sn] = await pg.owner.db.insert(schema.snapshots).values({ areaId, ver: 1, hash: randomUUID().replace(/-/g, '').padEnd(64, '0'), body: {}, seq: 1, by: 'tmod', checkVer: 3 } as never).returning({ id: schema.snapshots.id });
    await pg.owner.db.update(schema.modelVersions).set({ state: 'confirmed', snapshotId: sn!.id } as never).where(and(eq(schema.modelVersions.areaId, areaId), eq(schema.modelVersions.ver, 1)));
  }
  type Rel = { parentKind: string; parentPhys: string; parentAreaId: string | null; status: string; take: boolean };

  it('[BH-import-excel-050][F-752] 확정본만 있는(작업 버전 없음) 다른 영역의 테이블을 부모로 찾는다 — 확정본 속성 타입이 논리 타입 축약(V)이어도 물리 타입으로 맞춰 관계 후보(parentKind other · ok) · 참조로 가져오기 고르면 take', async () => {
    const par = await createArea('G21 부모 확정');
    await seedVer1(par, [{ phys: 'G21P_CUST_M', cols: [{ p: 'CUST_NO', type: 'V', len: 10, pk: true }] }], true);
    const rows = [
      ['G21C_ORD_M', '자식주문', '', 'ORD_NO', '주문번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['G21C_ORD_M', '자식주문', '', 'CUST_NO', '고객번호', 'VARCHAR2', '10', '', '', 'Y', '', '', 'G21P_CUST_M', 'CUST_NO'],
    ];
    const { id, rev } = await uploadReady('tmod', { areaName: 'G21 자식 영역' }, rows);
    const plan = async () => (await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' })).body.plan as { relations: Rel[] };
    const p0 = await plan();
    const r0 = p0.relations.find((r) => r.parentPhys === 'G21P_CUST_M');
    expect(r0, JSON.stringify(p0.relations)).toMatchObject({ parentKind: 'other', parentAreaId: par, status: 'new', take: false });
    expect((await issues(id)).map((x) => x.code)).toContain('REF_OTHER_NOT_TAKEN');
    expect((await issues(id)).map((x) => x.code)).not.toContain('REF_TYPE_UNKNOWN');
    const c = await req('PUT', `/model-imports/${id}/choices`, { who: 'tmod', body: { choices: { skipBlocked: false, asReference: ['G21P_CUST_M'], revive: {} } }, ifMatch: rev });
    expect(c.status, c.raw).toBe(200);
    expect((await plan()).relations.find((r) => r.parentPhys === 'G21P_CUST_M')).toMatchObject({ parentKind: 'other', take: true });
    // TPG6F21-01: 적용 · 참조 복사는 원본 속성 그대로(목업 import-excel 582) — 물리 타입 변환은 관계 타입 판정에만
    const g = await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' });
    const cm = await req('POST', `/model-imports/${id}/commit`, { who: 'tmod', body: { planSeq: g.body.planSeq }, ifMatch: c.body.batch.rev, idem: `g21-${randomUUID()}` });
    expect(cm.status, JSON.stringify(cm.body)).toBe(200);
    const d = new Y.Doc();
    const [cp] = await pg.db.select().from(CP).where(eq(CP.areaId, cm.body.areaId as string));
    Y.applyUpdate(d, new Uint8Array(cp!.state));
    for (const u of await pg.db.select().from(YU).where(eq(YU.areaId, cm.body.areaId as string))) Y.applyUpdate(d, new Uint8Array(u.update));
    const ents = liveItems(d).entities, refEnt = ents.find((e) => e.phys === 'G21P_CUST_M');
    expect(refEnt?.attrs.map((a) => [a.phys, a.type, a.len]), JSON.stringify(ents)).toEqual([['CUST_NO', 'V', 10]]);
  });

  it('[BH-import-excel-050][F-752] 기존 영역의 같은 테이블 — 다른 점(fileDiff)은 원본 타입으로: 모델 V(10) ↔ 파일 VARCHAR2(10)은 타입 차이 · 길이까지 달라도 타입 차이(목업 import-excel 296)', async () => {
    const areaId = await createArea('G21 다른 점 영역');
    await seedVer1(areaId, [{ phys: 'G21X_EMP_M', cols: [{ p: 'EMP_NO', type: 'V', len: 10, pk: true }, { p: 'EMP_NM', type: 'V', len: 10, pk: false }] }], false);
    const rows = [
      ['G21X_EMP_M', 'G21X_EMP_M', '', 'EMP_NO', 'EMP_NO', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['G21X_EMP_M', 'G21X_EMP_M', '', 'EMP_NM', 'EMP_NM', 'VARCHAR2', '20', '', '', ''],
    ];
    const { id, rev } = await uploadReady('tmod', { target: 'existing_area', areaId }, rows);
    type T = { tables: Array<{ phys: string; fileDiff: { items: string[] } | null }> };
    const diffOf = async () => ((await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' })).body.plan as T).tables.find((t) => t.phys === 'G21X_EMP_M')?.fileDiff?.items ?? [];
    const want = (items: string[]) => {
      expect(items, JSON.stringify(items)).toContain('EMP_NO 타입 V(10) → 파일 VARCHAR2(10)');
      expect(items, JSON.stringify(items)).toContain('EMP_NM 타입 V(10) → 파일 VARCHAR2(20)');
      expect(items.some((x) => x.startsWith('EMP_NM 길이'))).toBe(false);
    };
    want(await diffOf()); // worker 첫 계획
    const c = await req('PUT', `/model-imports/${id}/choices`, { who: 'tmod', body: { choices: { skipBlocked: true, asReference: [], revive: {} } }, ifMatch: rev });
    expect(c.status, c.raw).toBe(200);
    want(await diffOf()); // api 재계획
  });

  it('[BH-import-excel-056][F-752] 부모 영역에 확정본이 없으면(작업본만, 타입 V) — 관계는 나오되 ok false · Z-06 이유 문구(목업 import-excel 394 · 475)', async () => {
    const par = await createArea('G21 부모 초안');
    await seedVer1(par, [{ phys: 'G21R_DEPT_M', cols: [{ p: 'DEPT_CD', type: 'V', len: 10, pk: true }] }], false);
    const rows = [
      ['G21D_EMP_M', '자식사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['G21D_EMP_M', '자식사원', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '10', '', '', 'Y', '', '', 'G21R_DEPT_M', 'DEPT_CD'],
    ];
    const { id, rev } = await uploadReady('tmod', { areaName: 'G21 자식 영역2' }, rows);
    const p = (await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' })).body.plan as { relations: Rel[] };
    expect(p.relations.find((r) => r.parentPhys === 'G21R_DEPT_M'), JSON.stringify(p.relations)).toMatchObject({ parentKind: 'other', take: false });
    const iss = await issues(id);
    expect(iss.find((x) => x.code === 'REF_OTHER_UNAVAILABLE')?.msg).toContain('G21 부모 초안에 확정본이 없어 참조할 수 없습니다');
    // TPG6F21-03: 참조로 가져오기를 골라 다시 계획해도 채택 안 됨 · 같은 경고(목업 import-excel 393 ~ 394)
    const c = await req('PUT', `/model-imports/${id}/choices`, { who: 'tmod', body: { choices: { skipBlocked: false, asReference: ['G21R_DEPT_M'], revive: {} } }, ifMatch: rev });
    expect(c.status, c.raw).toBe(200);
    expect(c.body.batch).toMatchObject({ choices: { asReference: ['G21R_DEPT_M'] } });
    const p2 = (await req('GET', `/model-imports/${id}/plan`, { who: 'tmod' })).body.plan as { relations: Rel[] };
    expect(p2.relations.find((r) => r.parentPhys === 'G21R_DEPT_M'), JSON.stringify(p2.relations)).toMatchObject({ parentKind: 'other', take: false });
    expect((await issues(id)).map((x) => x.code)).toContain('REF_OTHER_UNAVAILABLE');
  });

  it('[F-752] 볼 수 없는 영역(다른 시스템 — model.view 범위 밖)의 확정본 테이블은 부모 후보가 아니다 — 관계 없음 · 영역 이름을 문구에 넣지 않음', async () => {
    const par = await createArea('G21 비밀 부모');
    await seedVer1(par, [{ phys: 'G21S_CUST_M', cols: [{ p: 'CUST_NO', type: 'V', len: 10, pk: true }] }], true);
    const rows = [
      ['G21H_EMP_M', '인사사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['G21H_EMP_M', '인사사원', '', 'CUST_NO', '고객번호', 'VARCHAR2', '10', '', '', 'Y', '', '', 'G21S_CUST_M', 'CUST_NO'],
    ];
    const u = await upload('thr', { areaName: 'G21 인사 영역' }, { name: '정의서.xlsx', data: await xlsx(rows) }, { code: 'HR' });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    expect(await read(id)).toBe('ready');
    const p = (await req('GET', `/model-imports/${id}/plan`, { who: 'thr' })).body.plan as { relations: Rel[] };
    expect(p.relations).toEqual([]);
    const msgs = (await req('GET', `/model-imports/${id}/issues?limit=200`, { who: 'thr' })).body.items as Array<{ code: string; msg: string }>;
    expect(msgs.map((x) => x.code)).toContain('REF_TABLE_NOT_FOUND');
    expect(msgs.some((x) => x.msg.includes('G21 비밀 부모'))).toBe(false);
  });
});
