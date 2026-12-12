import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { and, eq, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { appendTypeLog, createDb, schema } from '@neodb/db';
import { defaultCheckPolicy, SNAP_HASH_LABEL_RE, type Role } from '@neodb/domain';
import { addEntity, attrsOf, createDoc, docFromBase, physSnapshotOf, reflectToPhys, SCHEMA_VER, setAttrStd, setEntityKeys } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { runTableDefQueue, TABLE_DEF_LEASE_CLASS, withJobConnection } from '../../../worker/src/outputs/table-def.js';
import { startExportWake } from '../../../worker/src/outputs/table-def-wake.js';
import { insertExport, ExportMismatchError } from '../../src/outputs/outputs.sql.js';
import { PW, addUser, appUrl, interleave, startApi, until, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-702 통합 — outputs BE를 실제 DB(Testcontainers · 앱 계정 neodb_app)로. 시드 확정본이 없어(0009 legacy만) 시험 안에서
// model.snapshots(origin submit) · model_versions · appr.documents 행을 넣어 확정본 · 결재 중 · 회수 사본을 만든다.

const TM = schema.typeMaps;
// 0011 — origin submit 사본은 검수 기준 판(check_ver) 필수: 신청 때 판 = 기본 검수 기준 판
const CHECK_VER = defaultCheckPolicy().ver;
const X = schema.outputExports, AE = schema.auditEvents, US = schema.userSystems, MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents, CP = schema.ydocCheckpoints;

interface Acc { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud' }
// 시험 계정(domain test-accounts와 같은 역할 · 소속) + 같은 시스템의 다른 모델러(tmod2)
const ACCOUNTS: Record<string, Acc> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
  tview: { roles: [], systems: [] },
  tmulti: { roles: ['modeler', 'da'], systems: ['ERP'] },
};

// 이름 = 기본 검수 기준(T-P2-602a defaultCheckPolicy model.entity · attr 이름 규칙 — 한글 · 영문 · 숫자만)을 지킨다: 준수율은 판정(extra)만으로 갈린다
const attr = (id: string, phys: string, o: Partial<{ type: string; len: number; pk: boolean; nn: boolean; dom: string | null }> = {}) =>
  ({ id, name: phys.replace(/_/g, ''), phys, type: o.type ?? 'V', len: o.len ?? 10, scale: null, pk: !!o.pk, nn: !!o.nn || !!o.pk, dom: o.dom ?? null, desc: '', imp: null });
const ent = (id: string, phys: string, attrs: unknown[]) => ({ id, name: `${phys}표`, phys, desc: '', ref: null, imp: null, attrs });
const body = (entities: unknown[], extra?: unknown) => ({ schemaVer: SCHEMA_VER, meta: {}, entities, relations: [], views: [], memos: [], ...(extra ? { extra } : {}) });
const M_OK = body([ent('e1', 'EMP', [attr('a1', 'EMP_NO', { type: 'N', pk: true }), attr('a2', 'EMP_NM')]), ent('e2', 'DEPT', [attr('b1', 'DEPT_NO', { type: 'N', pk: true })])], { attrs: { a1: { s: 'ok', term: 't1' }, a2: { s: 'unreg' } } }); // ok는 연결 용어 id가 있어야 유효(TPG6F29-R1-03)
const M_REVIEW = body([ent('e1', 'EMP', [attr('a1', 'EMP_NO', { type: 'N', pk: true }), attr('a3', 'EMP_TEL')])]);
const M_BLOCK = body([ent('e9', '', [attr('z1', 'NO', { type: 'N', pk: true })])]);
const M_PII = body([ent('p1', 'CUST', [attr('c1', 'CUST_NO', { type: 'N', pk: true }), attr('c2', 'RRN', { dom: 'DOM_PII' })])]);

describe('통합: outputs BE(T-P2-702)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};
  const A: Record<string, string> = {};
  const HASH: Record<string, string> = {};

  async function req(method: 'GET' | 'POST', url: string, o: { who: string; body?: unknown; idem?: string } = { who: 'tmod' }) {
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers: o.idem ? { 'idempotency-key': o.idem } : {}, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who]! } });
    let b: Record<string, unknown> = {};
    try { b = res.json(); } catch { b = {}; }
    return { status: res.statusCode, body: b, headers: res.headers as Record<string, string>, raw: res.rawPayload };
  }
  async function area(code: string, name: string) {
    const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name }, idem: `a-${randomUUID()}` });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }
  /** 스냅샷 행(불변) — 해시는 본문 + 난수 sha256(실제 계산은 601 몫 — 여기서는 값만) */
  async function snap(areaId: string, ver: number, b: unknown, base: { ver: number; hash: string } | null = null) {
    const hash = createHash('sha256').update(JSON.stringify(b) + randomUUID()).digest('hex');
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId, ver, hash, body: b as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', baseVer: base?.ver ?? null, baseHash: base?.hash ?? null }).returning();
    return s!;
  }
  async function version(areaId: string, ver: number, state: 'edit' | 'review' | 'confirmed', b: unknown | null): Promise<{ id: string; hash: string } | null> {
    await pg.owner.db.insert(MV).values({ areaId, ver, state: 'edit' }).onConflictDoNothing(); // 영역을 만들면 v1 작업 버전이 생긴다
    if (state === 'edit' || !b) return null;
    const s = await snap(areaId, ver, b);
    await pg.owner.db.update(MV).set({ state, snapshotId: s.id }).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
    return { id: s.id, hash: s.hash };
  }
  async function doc(id: string, areaId: string, ver: number, s: { id: string; hash: string }, step: 'da' | 'done' | 'withdrawn' | 'rejected', req0 = 'tmod') {
    await pg.owner.db.insert(D).values({
      id, type: 'model', step, line: ['da'], systemCode: 'ERP', req: req0, key: `model:${areaId}:${id}`, area: areaId, modelVer: ver, why: '확정 신청',
      doneAt: step === 'da' ? null : new Date(), snapshotId: s.id, snapshotHash: s.hash,
    });
  }
  const audits = async (target: string) => (await pg.db.select({ act: AE.act, why: AE.why, actor: AE.actorId }).from(AE).where(eq(AE.target, target)));
  const dl = (who: string, areaId: string, b: Record<string, unknown>) => req('POST', `/areas/${areaId}/ddl/download`, { who, body: { preset: 'create', scope: 'area', ...b } });

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-out-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: o.roles, ...(o.kind && o.kind !== 'in' ? { until: '2099-12-31' } : {}) });
      if (o.kind) await pg.db.update(schema.users).set({ kind: o.kind }).where(eq(schema.users.id, id));
      for (const s of o.systems) await pg.db.insert(US).values({ userId: id, systemCode: s });
    }
    for (const id of Object.keys(ACCOUNTS)) { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; }
    for (const [code, dbms] of [['ERP', 'Oracle'], ['HR', 'MySQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '19c', schema: code }, idem: `s-${code}` });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    await pg.owner.db.insert(schema.domains).values({ id: 'DOM_PII', src: 'org', name: '주민등록번호', chosung: 'ㅈㅁㄷㄹㅂㅎ', dataType: 'VARCHAR', length: 13, personal: true });
    // A: v1 확정본(완료 문서 AP-A1) · v2 결재 중(RQ-A2) + 같은 v2의 회수 사본(RQ-A0)
    A.a = await area('ERP', '주문관리');
    const a1 = (await version(A.a, 1, 'confirmed', M_OK))!;
    HASH.a1 = a1.hash;
    await doc('AP-A1', A.a, 1, a1, 'done');
    const a2 = (await version(A.a, 2, 'review', M_REVIEW))!;
    HASH.a2 = a2.hash;
    await doc('RQ-A2', A.a, 2, a2, 'da');
    const a0 = await snap(A.a, 2, M_REVIEW);
    await doc('RQ-A0', A.a, 2, { id: a0.id, hash: a0.hash }, 'withdrawn');
    // C: 차단 있는 확정본(결재 문서 없음) · P: 개인정보 확정본 · E: 결재 중만 · W: 작업본만 · H: HR 확정본
    A.c = await area('ERP', '차단');
    HASH.c = (await version(A.c, 1, 'confirmed', M_BLOCK))!.hash;
    A.p = await area('ERP', '고객');
    HASH.p = (await version(A.p, 1, 'confirmed', M_PII))!.hash;
    A.e = await area('ERP', '검토중');
    const e1 = (await version(A.e, 1, 'review', M_OK))!;
    HASH.e = e1.hash;
    await doc('RQ-E1', A.e, 1, e1, 'da');
    A.w = await area('ERP', '작업');
    await version(A.w, 1, 'edit', null);
    const d = createDoc({ systemCode: 'ERP', area: A.w, ver: 1 });
    addEntity(d, { name: '작업표', phys: 'WORK_T', attrs: [{ name: '번호', phys: 'NO', type: 'N', len: 4, pk: true, nn: true }] });
    await pg.owner.db.insert(CP).values({ areaId: A.w, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(d)), schemaVer: SCHEMA_VER });
    A.h = await area('HR', '급여');
    HASH.h = (await version(A.h, 1, 'confirmed', M_OK))!.hash;
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  it('[OUT-R04][R-14][BH-ddl-032][BH-ddl-023] ① 확정본 미리보기 → 내려받기 200(BOM · 파일 이름 · exports done 한 행 · 감사 한 행)', async () => {
    const v = await req('GET', `/areas/${A.a}/ddl`, { who: 'tmod' });
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    expect(v.body.basis).toEqual({ kind: 'confirmed', ver: 1, docId: 'AP-A1', snapshotHash: `sha256:${HASH.a1}`, official: true });
    expect(v.body.basis).toHaveProperty('snapshotHash', expect.stringMatching(SNAP_HASH_LABEL_RE));
    // typeRulesVer = 실제 적용한 판(TP2702-06 · T-P3-402) — 아무것도 바꾸지 않은 타입 규칙 판은 1(사본 행 type_rules_ver 0과 다름)
    expect(v.body.provenance).toEqual({ snapshotHash: `sha256:${HASH.a1}`, typeRulesVer: 1, namingTemplate: { id: 'default', ver: 1 }, rendererVer: 2 });
    expect(v.body.fileName).toBe('ERP_주문관리_v1.sql');
    const sqlText = v.body.sql as string;
    expect(sqlText).toContain(`-- 공식 DDL · 기준 v1 확정본 · 결재 AP-A1 · 스냅숏 sha256:${HASH.a1}`);
    expect(v.body.lineCount).toBe(sqlText.split('\n').length);
    expect((v.body.lineEntity as unknown[]).length).toBe(v.body.lineCount);
    expect(v.body.tables).toEqual([{ id: 'e2', phys: 'DEPT', name: 'DEPT표' }, { id: 'e1', phys: 'EMP', name: 'EMP표' }]);
    expect(v.body.piiCount).toBe(0);
    expect(v.body).not.toHaveProperty('syncPending');
    const g = await req('GET', `/areas/${A.a}/ddl/gate`, { who: 'tmod' });
    expect(g.body).toEqual({ basis: v.body.basis, gate: v.body.gate });

    const r = await dl('tmod', A.a, { expectedHash: `sha256:${HASH.a1}` });
    expect(r.status, r.raw.toString()).toBe(200);
    expect([...r.raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(r.raw.subarray(3).toString('utf8')).toBe(sqlText);
    expect(r.headers['content-type']).toBe('application/sql; charset=utf-8');
    expect(r.headers['content-disposition']).toBe(`attachment; filename="ERP______v1.sql"; filename*=UTF-8''${encodeURIComponent('ERP_주문관리_v1.sql')}`);
    const rows = await pg.db.select().from(X).where(eq(X.id, r.headers['x-export-id']!));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'ddl', status: 'done', fileKey: null, basisKind: 'confirmed', docId: 'AP-A1', ver: 1, snapshotHash: HASH.a1, preset: 'create', lineCount: v.body.lineCount, bytes: r.raw.length, piiCols: [], fileName: 'ERP_주문관리_v1.sql' });
    expect(rows[0]!.fileSha256).toBe(createHash('sha256').update(r.raw).digest('hex'));
    expect(await audits('ERP_주문관리_v1.sql')).toEqual([{ act: '내려받기 — DDL', actor: 'tmod', why: `ERP 시스템 · ${v.body.lineCount}줄 · 결재 AP-A1 · 스냅숏 sha256:${HASH.a1}` }]);
  });

  it('[R-14] ① 감사를 남기지 못하면 산출물 행도 없다(같은 트랜잭션) — 500', async () => {
    const before = (await pg.db.select().from(X)).length;
    await pg.owner.db.execute(sql`revoke insert on ${AE} from neodb_app`);
    try {
      const r = await dl('tmod', A.a, { expectedHash: `sha256:${HASH.a1}` });
      expect(r.status).toBe(500);
      expect(r.body.code).toBe('SERVER_INTERNAL');
    } finally {
      await pg.owner.db.execute(sql`grant insert on ${AE} to neodb_app`);
    }
    expect((await pg.db.select().from(X)).length).toBe(before);
  });

  it('[BH-ddl-034][BH-ddl-038] ② 작업본 · 회수 사본은 미리보기만 — 내려받기 409 CONFLICT_STATE(+ step)', async () => {
    const w = await req('GET', `/areas/${A.w}/ddl`, { who: 'tmod' });
    expect(w.body.basis).toEqual({ kind: 'work', ver: 1, docId: null, snapshotHash: null, official: false });
    expect(w.body.sql).toContain('WORK_T');
    const r1 = await dl('tmod', A.w, { basis: 'work', expectedHash: `sha256:${'0'.repeat(64)}` });
    expect([r1.status, r1.body.code]).toEqual([409, 'CONFLICT_STATE']);
    const e = await req('GET', `/areas/${A.a}/ddl?snap=RQ-A0`, { who: 'tmod' });
    expect(e.body.basis).toEqual({ kind: 'ended', ver: 2, docId: 'RQ-A0', snapshotHash: expect.stringMatching(SNAP_HASH_LABEL_RE), official: false, step: 'withdrawn' });
    expect(e.body.sql).toContain('-- 회수됨 제출 사본 RQ-A0');
    const r2 = await dl('tmod', A.a, { snap: 'RQ-A0', expectedHash: (e.body.basis as { snapshotHash: string }).snapshotHash });
    expect([r2.status, r2.body.code, (r2.body.detail as { step?: string }).step]).toEqual([409, 'CONFLICT_STATE', 'withdrawn']);
  });

  it('[BH-ddl-039] ③ expectedHash가 지금 사본과 다르거나 기준 종류가 바뀌면 409 CONFLICT_STALE_REVISION', async () => {
    const r = await dl('tmod', A.a, { expectedHash: `sha256:${'f'.repeat(64)}` });
    expect([r.status, r.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
    const r2 = await dl('tmod', A.a, { basis: 'review', snap: 'AP-A1', expectedHash: `sha256:${HASH.a1}` });
    expect([r2.status, r2.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
  });

  it('[BH-ddl-022][OUT-R02] ④ 서버가 다시 만든 게이트 B에 차단 → 409 CONFLICT_GATE_BLOCKED(detail.block) · 결재 문서 없는 확정본 문구', async () => {
    const v = await req('GET', `/areas/${A.c}/ddl`, { who: 'tmod' });
    expect(v.body.basis).toMatchObject({ kind: 'confirmed', docId: null });
    expect(v.body.sql).toContain('결재 문서 기록 없음');
    expect((v.body.gate as { block: Array<{ id: string }> }).block.map((b) => b.id)).toContain('GB-TBL-PHYS');
    const r = await dl('tmod', A.c, { expectedHash: `sha256:${HASH.c}` });
    expect([r.status, r.body.code]).toEqual([409, 'CONFLICT_GATE_BLOCKED']);
    expect((r.body.detail as { block: number }).block).toBeGreaterThan(0);
    const s = await req('GET', `/areas/${A.a}/ddl/gate?scope=sys`, { who: 'tmod' });
    expect((s.body.gate as { block: Array<{ id: string }> }).block.map((b) => b.id)).toEqual(['GB-SCOPE-SYS']);
    const p = await req('GET', `/areas/${A.a}/ddl/gate?scope=pick`, { who: 'tmod' });
    expect((p.body.gate as { block: Array<{ id: string }> }).block.map((b) => b.id)).toEqual(['GB-EMPTY']);
  });

  it('[R-14] ⑤ 개인정보 컬럼 · 사유 없음 400 VALIDATION_REQUIRED_INPUT(field reason) → 사유 있으면 200(pii_cols · reason · 감사 사유)', async () => {
    const v = await req('GET', `/areas/${A.p}/ddl`, { who: 'tmod' });
    expect(v.body.piiCount).toBe(1);
    const r = await dl('tmod', A.p, { expectedHash: `sha256:${HASH.p}` });
    expect([r.status, r.body.code, r.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'reason']);
    const ok = await dl('tmod', A.p, { expectedHash: `sha256:${HASH.p}`, reason: '감리 제출' });
    expect(ok.status).toBe(200);
    const [row] = await pg.db.select().from(X).where(eq(X.id, ok.headers['x-export-id']!));
    expect(row).toMatchObject({ piiCols: ['CUST.RRN'], reason: '감리 제출' });
    expect((await audits('ERP_고객_v1.sql'))[0]!.why).toMatch(/ · 개인정보 1개 · 사유 감리 제출$/);
  });

  it('[BH-ddl-027] 사본 기준 DDL = 제출 당시 스키마(snapshots.schema_name) · 옛 사본(null)은 지금 시스템 스키마 · 작업본은 지금 스키마', async () => {
    // 제출 당시 스키마 OLD_SCH가 남은 사본(사본은 불변 — 새 영역에 넣는다) · 지금 시스템 스키마는 ERP
    const s27 = await area('ERP', '스키마시험');
    await pg.owner.db.insert(MV).values({ areaId: s27, ver: 1, state: 'edit' }).onConflictDoNothing();
    const hash = createHash('sha256').update(`s27-${randomUUID()}`).digest('hex');
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId: s27, ver: 1, hash, body: M_OK as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod', schemaName: 'OLD_SCH' }).returning();
    await pg.owner.db.update(MV).set({ state: 'confirmed', snapshotId: s!.id }).where(and(eq(MV.areaId, s27), eq(MV.ver, 1)));
    await doc('AP-S27', s27, 1, { id: s!.id, hash }, 'done');
    for (const url of [`/areas/${s27}/ddl?snap=AP-S27`, `/areas/${s27}/ddl`]) {
      const v = await req('GET', url, { who: 'tmod' });
      expect(v.status, `${url} ${JSON.stringify(v.body)}`).toBe(200);
      expect(v.body.sql as string, url).toContain('OLD_SCH.EMP');
      // TPG6F10-R1-05: 파일 이름도 본문과 같은 사본 스키마(목업 ddl.html 334 — 본문 · 파일 이름 같은 SCH)
      expect(v.body.fileName as string, url).toMatch(/^OLD_SCH_/);
    }
    // 옛 사본(schema_name null — AP-A1)은 지금 시스템 스키마
    const old = await req('GET', `/areas/${A.a}/ddl?snap=AP-A1`, { who: 'tmod' });
    expect(old.status).toBe(200);
    expect(old.body.sql as string).not.toContain('OLD_SCH');
    expect(old.body.sql as string).toContain('ERP.EMP');
    expect(old.body.fileName as string).toMatch(/^ERP_/);
  });

  it('[BH-ddl-005][BH-ddl-035] ⑥ 결재 중 제출 사본 — 신청자 · 결재선 200(파일 _REVIEW · 검토용 감사) · 다른 모델러 403 FORBIDDEN', async () => {
    const v = await req('GET', `/areas/${A.a}/ddl?snap=RQ-A2`, { who: 'tmod' });
    expect(v.body.basis).toEqual({ kind: 'review', ver: 2, docId: 'RQ-A2', snapshotHash: `sha256:${HASH.a2}`, official: false });
    expect(v.body.fileName).toBe('ERP_주문관리_v2_REVIEW.sql');
    expect((await req('GET', `/areas/${A.a}/ddl?snap=RQ-A2`, { who: 'tda' })).status).toBe(200);
    const no = await req('GET', `/areas/${A.a}/ddl?snap=RQ-A2`, { who: 'tmod2' });
    expect([no.status, no.body.code]).toEqual([403, 'FORBIDDEN']);
    const r = await dl('tmod', A.a, { snap: 'RQ-A2', basis: 'review', expectedHash: `sha256:${HASH.a2}` });
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toContain(encodeURIComponent('ERP_주문관리_v2_REVIEW.sql'));
    expect((await audits('ERP_주문관리_v2_REVIEW.sql')).map((a) => a.act)).toEqual(['내려받기 — DDL (검토용)']);
    expect((await dl('tmod2', A.a, { snap: 'RQ-A2', expectedHash: `sha256:${HASH.a2}` })).status).toBe(403);
    // 기본값: 결재 중만 있는 영역 — 볼 수 있으면 제출 사본, 아니면 작업본도 403(§13.2 — 결정 ③)
    expect(((await req('GET', `/areas/${A.e}/ddl`, { who: 'tmod' })).body.basis as { kind: string }).kind).toBe('review');
    expect((await req('GET', `/areas/${A.e}/ddl`, { who: 'tmod2' })).status).toBe(403);
    expect((await req('GET', `/areas/${A.e}/ddl?basis=work`, { who: 'tmod2' })).status).toBe(403);
    expect(((await req('GET', `/areas/${A.e}/ddl?basis=work`, { who: 'tmod' })).body.basis as { kind: string }).kind).toBe('work');
    // 확정본 docId(F-449) — 그 결재 문서를 볼 수 없으면 null(확정본은 그대로 연다)
    const c = await req('GET', `/areas/${A.a}/ddl?basis=confirmed&ver=1`, { who: 'tmod2' });
    expect(c.status).toBe(200);
    expect(c.body.basis).toMatchObject({ kind: 'confirmed', docId: null });
    expect((await req('GET', `/areas/${A.a}/ddl?basis=confirmed`, { who: 'tmod' })).body.code).toBe('VALIDATION_FORMAT');
    expect((await req('GET', `/areas/${A.a}/ddl?basis=confirmed&ver=9`, { who: 'tmod' })).status).toBe(404);
    expect((await req('GET', `/areas/${A.a}/ddl?snap=NOPE`, { who: 'tmod' })).status).toBe(404);
    expect((await req('GET', `/areas/${A.c}/ddl?snap=RQ-A2`, { who: 'tmod' })).status).toBe(404);
  });

  it('[ST-R08][MD-55][BH-ddl-005] ⑦ 준수율 ?snap= 열람 판정 = DDL 조회와 같다 · 판정 출처 = 사본 extra', async () => {
    const c = await req('GET', `/areas/${A.a}/compliance`, { who: 'tmod' });
    expect(c.status).toBe(200);
    // 엔터티 2(엔터티 용어 미지정 — MD-54 · D-089 미준수) + 속성 3: a1 ok · a2 unreg(미준수) · b1 판정 없음(미준수) → 준수 1 / 5
    expect(c.body).toMatchObject({ basis: { kind: 'confirmed', ver: 1 }, tot: 5, bad: 4, rate: 20 });
    expect((c.body.entities as Array<{ entityId: string; bad: number }>).find((e) => e.entityId === 'e1')).toMatchObject({ tot: 2, bad: 1, violations: [{ entityId: 'e1', attrId: 'a2' }] });
    for (const who of ['tmod', 'tda', 'tmod2', 'town']) {
      const d = await req('GET', `/areas/${A.a}/ddl?snap=RQ-A2`, { who });
      const k = await req('GET', `/areas/${A.a}/compliance?snap=RQ-A2`, { who });
      expect([k.status, k.body.code], who).toEqual([d.status, d.body.code]);
    }
  });

  it('[BH-model-108] 영역 목록 ?bad=true — 영역마다 미준수 수 = 준수율 조회와 같은 값, 결재 중 제출본을 못 보면 확정본 값, 묻지 않으면 칸 없음', async () => {
    const list = async (who: string, qs = '?bad=true') => {
      const r = await req('GET', `/systems/ERP/areas${qs}`, { who });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return new Map((r.body.items as Array<{ id: string; bad?: number }>).map((x) => [x.id, x.bad]));
    };
    const badOf = async (id: string, who: string, qs: string) => (await req('GET', `/areas/${id}/compliance?${qs}`, { who })).body.bad as number;
    const mine = await list('tmod');
    // A.a = v1 확정 · v2 결재 중(tmod가 신청) / A.c = 확정 / A.e = 결재 중만 / A.w = 작업본
    expect(mine.get(A.a!)).toBe(await badOf(A.a!, 'tmod', 'basis=review'));
    expect(mine.get(A.c!)).toBe(await badOf(A.c!, 'tmod', 'basis=confirmed&ver=1'));
    expect(mine.get(A.e!)).toBe(await badOf(A.e!, 'tmod', 'basis=review'));
    expect(mine.get(A.w!)).toBe(await badOf(A.w!, 'tmod', 'basis=work'));
    for (const id of [A.a!, A.c!, A.w!]) expect(mine.get(id)).toEqual(expect.any(Number));
    // 남의 결재 중 제출본을 볼 수 없는 사람 — 확정본 값, 확정본이 없으면 칸이 없다
    const other = await list('tmod2');
    expect(other.get(A.a!)).toBe(4);
    expect(other.get(A.e!)).toBeUndefined();
    expect([...(await list('tmod', '')).values()].every((x) => x === undefined)).toBe(true);
    expect((await req('GET', '/systems/ERP/areas?bad=1', { who: 'tmod' })).body.code).toBe('VALIDATION_MALFORMED');
  });

  it('[TP3052-03 · BH-model-108] 확정본에서 새 작업 버전을 열기 전 — 영역 목록의 tables · bad와 준수율(basis=work)이 같은 판(기준 확정본)을 읽는다', async () => {
    const a = await area('ERP', '새버전열기전');
    await version(a, 1, 'confirmed', M_OK);
    await pg.owner.db.insert(MV).values({ areaId: a, ver: 2, state: 'edit', baseVer: 1 });
    const listed = ((await req('GET', '/systems/ERP/areas?bad=true&limit=200', { who: 'tmod' })).body.items as Array<{ id: string; tables: number; bad?: number }>).find((x) => x.id === a)!;
    const c = await req('GET', `/areas/${a}/compliance?basis=work`, { who: 'tmod' });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    expect(c.body.basis).toMatchObject({ kind: 'work', ver: 2 });
    // M_OK — 엔터티 2 · 미준수는 공동 편집이 처음 열었을 때와 같은 수(빈 본문이면 엔터티 0)
    expect([listed.tables, listed.bad]).toEqual([2, c.body.bad]);
    await openLikeCollab(a, 2, M_OK);
    const opened = await req('GET', `/areas/${a}/compliance?basis=work`, { who: 'tmod' });
    expect([opened.body.tot, opened.body.bad]).toEqual([c.body.tot, c.body.bad]);
    expect(c.body.tot).toBeGreaterThan(0);
  });

  /** 공동 편집이 새 작업 버전을 처음 열 때처럼 seq 0 체크포인트를 남긴다(apps/collab doc-ctl — 같은 docFromBase) */
  async function openLikeCollab(areaId: string, ver: number, b: Record<string, unknown>) {
    const d = docFromBase(b, { systemCode: 'ERP', area: areaId, ver });
    await pg.owner.db.insert(CP).values({ areaId, ver, seq: 0, kind: 'periodic', state: Buffer.from(Y.encodeStateAsUpdate(d)), schemaVer: SCHEMA_VER });
    d.destroy();
  }

  it('[TP3052-03 · BH-ddl-042] 확정본에만 있는 칸(extra — 기본값 · UK)은 작업본에 없다 — 새 작업 버전을 열기 전 · 연 뒤 DDL · 준수율이 같다', async () => {
    const a = await area('ERP', '열기전DDL');
    const old = body([ent('e1', 'OLD_T', [attr('a1', 'OLD_NO', { type: 'N', pk: true }), attr('a2', 'OLD_CD')])],
      { attrs: { a2: { def: "'X'", s: 'ok', term: 't1' } }, entities: { e1: { uks: [['a2']] } } });
    await version(a, 1, 'confirmed', old);
    await pg.owner.db.insert(MV).values({ areaId: a, ver: 2, state: 'edit', baseVer: 1 });
    const get = (p: string) => req('GET', `/areas/${a}/${p}basis=work`, { who: 'tmod' });
    const before = await get('ddl?'), cBefore = await get('compliance?');
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(before.body.sql).toContain('OLD_T');
    await openLikeCollab(a, 2, old);
    const after = await get('ddl?'), cAfter = await get('compliance?');
    expect(after.body.sql).toBe(before.body.sql);
    expect([cAfter.body.tot, cAfter.body.bad]).toEqual([cBefore.body.tot, cBefore.body.bad]);
    expect(before.body.sql).not.toMatch(/DEFAULT 'X'|UNIQUE/);
    // 확정본 조회는 저장된 본문 그대로(extra 포함)
    expect((await req('GET', `/areas/${a}/ddl?basis=confirmed&ver=1`, { who: 'tmod' })).body.sql).toMatch(/DEFAULT 'X'/);
  });

  it('[F-809][F-788][BH-ddl-042] 작업본 — 삭제된 용어는 준수율에서 연결 끊김 미준수(확정본은 그대로) · DDL은 마지막 [물리에 반영] 기준 + syncPending', async () => {
    const a = await area('ERP', '물리미반영');
    const d = createDoc({ systemCode: 'ERP', area: a, ver: 1 });
    addEntity(d, { id: 'e1', name: '작업표', phys: 'WORK_T', attrs: [{ id: 'a1', name: '번호', phys: 'NO', type: 'N', len: 4, pk: true, nn: true }, { id: 'a2', name: '삭제용어', phys: 'GONE_C', type: 'V', len: 4 }] });
    setAttrStd(d, 'e1', 'a2', { s: 'ok', term: 'T14B' });
    attrsOf(d, 'e1')!.get('a2')!.set('defaultValue', "'X'");
    setEntityKeys(d, 'e1', { uks: [['a2']] });
    const put = () => pg.owner.db.insert(CP).values({ areaId: a, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(d)), schemaVer: SCHEMA_VER })
      .onConflictDoNothing().then(() => pg.owner.db.update(CP).set({ state: Buffer.from(Y.encodeStateAsUpdate(d)) }).where(eq(CP.areaId, a)));
    await version(a, 1, 'edit', null);
    await put();
    const get = (p: string) => req('GET', `/areas/${a}/${p}basis=work`, { who: 'tmod' });
    expect((await get('compliance?')).body).toMatchObject({ tot: 3, bad: 2, gone: 0 });
    // 반영한 적이 없으면 건수 칸이 없다(띠 숨김)
    const first = (await get('ddl?')).body;
    expect(first).not.toHaveProperty('syncPending');
    const DEF = /GONE_C\s+\S+ DEFAULT 'X'/, UK = 'CONSTRAINT WORK_T_UK1 UNIQUE (GONE_C)';
    expect(first.sql).toMatch(DEF);
    expect(first.sql).toContain(UK);
    const snap = physSnapshotOf(d), hash = createHash('sha256').update(JSON.stringify(snap)).digest('hex');
    await pg.owner.db.insert(schema.physBases).values({ areaId: a, ver: 1, hash, body: JSON.parse(JSON.stringify(snap)) as Record<string, unknown>, by: 'tmod' });
    reflectToPhys(d, { hash, by: 'tmod' });
    await put();
    expect((await get('ddl?')).body.syncPending).toBe(0);
    attrsOf(d, 'e1')!.get('a1')!.set('phys', 'NEW_NO');
    // 반영 뒤 바꾼 기본값 · UK는 반영 전까지 물리에 나가지 않는다
    attrsOf(d, 'e1')!.get('a2')!.set('defaultValue', "'Y'");
    setEntityKeys(d, 'e1', { uks: null });
    addEntity(d, { id: 'e2', name: '새표', phys: 'NEW_T', attrs: [{ id: 'n1', name: '번호', phys: 'NO', type: 'N', len: 4, pk: true, nn: true }] });
    await put();
    const v = await get('ddl?');
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    expect(v.body.syncPending).toBe(5); // 컬럼명 1 + 기본값 1 + UK 1 + 새 엔터티 1 + 새 속성 1
    const text = v.body.sql as string;
    expect(text).toContain('-- 논리 변경 5건이 물리에 반영되지 않았습니다 — 이 DDL에는 빠져 있습니다(마지막 [물리에 반영] 기준)');
    expect(text).not.toContain('NEW_T');
    expect(text).toMatch(DEF);
    expect(text).not.toContain("DEFAULT 'Y'");
    expect(text).toContain(UK);
    expect(text).not.toContain('NEW_NO');
    expect(v.body.lineCount).toBe(text.split('\n').length);
    expect((v.body.lineEntity as unknown[]).length).toBe(v.body.lineCount);
    expect((v.body.tables as Array<{ phys: string }>).map((t) => t.phys)).toEqual(['WORK_T']);
    expect((await get('ddl/gate?')).body.gate).toEqual(v.body.gate);
    // 삭제 승인(사전에는 폐기로 남음) → 작업본 준수율은 연결 끊김
    await pg.owner.db.insert(schema.terms).values({ id: 'T14B', src: 'org', name: '삭제용어', abbr: 'GONE_C', chosung: '', domainId: 'DOM_PII', status: 'retired' } as never);
    await pg.owner.db.insert(D).values({ id: 'REQ-14B', type: 'dict', step: 'done', line: ['da'], req: 'tmod', key: 'dict:14b', why: '삭제', doneAt: new Date() });
    await pg.owner.db.insert(schema.docItems).values({ docId: 'REQ-14B', key: 'k', seq: 1, kind: 'term', op: 'delete', itemId: 'T14B', itemVer: 1, name: '삭제용어', status: 'applied' } as never);
    const work = (await get('compliance?')).body;
    expect(work).toMatchObject({ gone: 1 });
    expect((work.entities as Array<{ entityId: string; violations: unknown[] }>).find((e) => e.entityId === 'e1')!.violations).toContainEqual({ entityId: 'e1', attrId: 'a2' });
    const b = JSON.parse(JSON.stringify(snap)) as Record<string, unknown>;
    const conf = await area('ERP', '끊김확정');
    await version(conf, 1, 'confirmed', b);
    expect((await req('GET', `/areas/${conf}/compliance`, { who: 'tmod' })).body).toMatchObject({ tot: 3, bad: 2, gone: 0 });
    // 확정본 DDL에도 기본값 · UK
    const cd = (await req('GET', `/areas/${conf}/ddl`, { who: 'tmod' })).body;
    expect((cd.basis as { kind: string }).kind).toBe('confirmed');
    expect(cd.sql).toMatch(DEF);
    expect(cd.sql).toContain(UK);
  });

  it('[OUT-R04][R-14] ⑧ 테이블 정의서 만들기 202 → worker → done → 파일 받기 200 + 감사 · queued 받기 409 · 같은 키 재시도 같은 행', async () => {
    const c = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-1' });
    expect(c.status, JSON.stringify(c.body)).toBe(202);
    expect(c.body).toMatchObject({ kind: 'table_def', status: 'queued', basisKind: 'confirmed', ver: 1, docId: 'AP-A1', preset: null, piiCols: 0, byName: '시험 tmod', fileName: '주문관리_테이블 정의서_v1.xlsx', snapshotHash: `sha256:${HASH.a1}` });
    const id = c.body.id as string;
    expect((await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-1' })).body.id).toBe(id);
    expect((await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def', basis: 'confirmed', ver: 1 }, idem: 'td-1' })).body.code).toBe('CONFLICT_DUPLICATE');
    const q = await req('GET', `/exports/${id}/file`, { who: 'tmod' });
    expect([q.status, q.body.code]).toEqual([409, 'CONFLICT_STATE']);
    expect(await runTableDefQueue({ db: pg.db, filesDir: files })).toMatchObject({ done: 1, failed: 0 });
    const g = await req('GET', `/exports/${id}`, { who: 'tmod' });
    expect(g.body).toMatchObject({ status: 'done', bytes: expect.any(Number), fileSha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const f = await req('GET', `/exports/${id}/file`, { who: 'tmod' });
    expect(f.status).toBe(200);
    expect(f.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(createHash('sha256').update(f.raw).digest('hex')).toBe(g.body.fileSha256);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(f.raw);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['목록', 'DEPT DEPT표', 'EMP EMP표']);
    await req('GET', `/exports/${id}/file`, { who: 'tmod' });
    expect((await audits('주문관리_테이블 정의서_v1.xlsx')).map((a) => a.act)).toEqual(['산출물 만들기 — 테이블 정의서', '내려받기 — 테이블 정의서', '내려받기 — 테이블 정의서']); // T-P3-502 — 만들기도 감사(R-14)
    // 결재 중 기준 행 — 다른 모델러 목록 · 상세에서 빠진다
    const rv = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def', snap: 'RQ-A2' }, idem: 'td-2' });
    expect(rv.body).toMatchObject({ basisKind: 'review', docId: 'RQ-A2', fileName: '주문관리_테이블 정의서_v2_검토용.xlsx' });
    expect(((await req('GET', `/areas/${A.a}/exports`, { who: 'tmod' })).body.items as Array<{ id: string }>).map((x) => x.id)).toContain(rv.body.id);
    const l2 = await req('GET', `/areas/${A.a}/exports?limit=1`, { who: 'tmod2' });
    expect((l2.body.items as Array<{ id: string; basisKind: string; docId: string | null }>).every((x) => x.basisKind === 'confirmed' && x.docId === null)).toBe(true);
    expect((await req('GET', `/exports/${rv.body.id}`, { who: 'tmod2' })).status).toBe(404);
    // 작업본 · 회수 · 개인정보 사유
    expect((await req('POST', `/areas/${A.w}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-3' })).body.code).toBe('CONFLICT_STATE');
    expect((await req('POST', `/areas/${A.p}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-4' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
  });

  it('[OUT-R04] ⑧ 깨우기 — 만들기 트랜잭션의 pg_notify(EXPORT_QUEUE_CHANNEL)를 worker LISTEN이 받는다(커밋될 때만)', async () => {
    let woke = 0;
    const w = startExportWake({ url: appUrl(pg), onWake: () => { woke++; }, debounceMs: 10 });
    try {
      await until(() => woke >= 1, '붙자마자 한 번');
      const n = woke;
      const c = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-wake' });
      expect(c.status).toBe(202);
      await until(() => woke > n, '알림');
      const m = woke;
      // 롤백된 만들기(개인정보 사유 없음 400)는 알림이 없다
      expect((await req('POST', `/areas/${A.p}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-wake2' })).status).toBe(400);
      await new Promise((r) => setTimeout(r, 300));
      expect(woke).toBe(m);
    } finally { await w.stop(); }
    // 앞 사례의 검토용 행(td-2)도 아직 queued — 둘 다 만든다
    expect(await runTableDefQueue({ db: pg.db, filesDir: files })).toEqual({ done: 2, failed: 0, stale: 0 });
  });

  it('[OUT-R04] ⑧ worker가 파일을 못 쓰면 failed(파일 없음) → 파일 받기 409 CONFLICT_STATE', async () => {
    const c = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-fail' });
    const notDir = path.join(files, 'not-a-dir');
    fs.writeFileSync(notDir, 'x');
    expect(await runTableDefQueue({ db: pg.db, filesDir: notDir })).toMatchObject({ done: 0, failed: 1 });
    expect((await req('GET', `/exports/${c.body.id}`, { who: 'tmod' })).body).toMatchObject({ status: 'failed', fileSha256: null, bytes: null });
    const f = await req('GET', `/exports/${c.body.id}/file`, { who: 'tmod' });
    expect([f.status, f.body.code, (f.body.detail as { status: string }).status]).toEqual([409, 'CONFLICT_STATE', 'failed']);
  });

  it('[OUT-R04][BH-ddl-038] ⑧ 검토용 정의서 — 그 결재 문서가 회수되면 파일 받기 409 CONFLICT_STATE(step)', async () => {
    const c = await req('POST', `/areas/${A.e}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-e' });
    expect(c.body).toMatchObject({ basisKind: 'review', docId: 'RQ-E1' });
    expect(await runTableDefQueue({ db: pg.db, filesDir: files })).toMatchObject({ done: 1 });
    expect((await req('GET', `/exports/${c.body.id}/file`, { who: 'tda' })).status).toBe(200);
    await pg.owner.db.update(D).set({ step: 'withdrawn', doneAt: new Date() }).where(eq(D.id, 'RQ-E1'));
    const f = await req('GET', `/exports/${c.body.id}/file`, { who: 'tmod' });
    expect([f.status, f.body.code, (f.body.detail as { step: string }).step]).toEqual([409, 'CONFLICT_STATE', 'withdrawn']);
    expect((await audits('검토중_테이블 정의서_v1_검토용.xlsx')).map((x) => [x.act, x.actor])).toEqual([['산출물 만들기 — 테이블 정의서 (검토용)', 'tmod'], ['내려받기 — 테이블 정의서 (검토용)', 'tda']]);
  });

  it('[OUT-R04] ⑧ 목록 cursor — 최근 순 · 다음 페이지 · 끝이면 null', async () => {
    const p1 = await req('GET', `/areas/${A.a}/exports?limit=2`, { who: 'tmod' });
    const items1 = p1.body.items as Array<{ id: string; at: string }>;
    expect(items1).toHaveLength(2);
    expect(items1[0]!.at >= items1[1]!.at).toBe(true);
    const p2 = await req('GET', `/areas/${A.a}/exports?limit=200&cursor=${encodeURIComponent(p1.body.nextCursor as string)}`, { who: 'tmod' });
    expect((p2.body.items as Array<{ id: string }>).map((x) => x.id)).not.toContain(items1[0]!.id);
    expect(p2.body.nextCursor).toBeNull();
    expect((await req('GET', `/areas/${A.a}/exports?cursor=xx`, { who: 'tmod' })).body.code).toBe('VALIDATION_MALFORMED');
  });

  it('[OUT-R04] ⑨ F-440 — 산출물의 영역 · 버전 · 문서가 스냅샷과 어긋나면 행을 넣지 않는다(500 버그)', async () => {
    const [s] = await pg.db.select().from(SNAP).where(and(eq(SNAP.areaId, A.a), eq(SNAP.ver, 1)));
    const sys = { code: 'ERP', name: 'ERP', dbms: 'Oracle' as const, dbmsVersion: '', schemaName: 'ERP', namingTemplateId: 'default', namingTemplateVer: 1 };
    const basis = { kind: 'confirmed' as const, ver: 1, docId: null, snapshotId: s!.id, snapshotHex: s!.hash, snapshotHash: `sha256:${s!.hash}`, official: true, model: { entities: [], relations: [] }, typeRulesVer: 0, namingTemplate: { id: 'default', ver: 1 }, origin: 'submit' as const, base: null, doc: null, versionState: 'confirmed' as const };
    const row = { kind: 'ddl' as const, system: sys, preset: 'create' as const, options: {}, fileName: 'x.sql', fileSha256: 'a'.repeat(64), bytes: 1, lineCount: 1, piiCols: [], reason: null, by: 'tmod', status: 'done' as const, rendererVer: 1 };
    const before = (await pg.db.select().from(X)).length;
    for (const bad of [
      { areaId: A.c, basis },
      { areaId: A.a, basis: { ...basis, ver: 2 } },
      { areaId: A.a, basis: { ...basis, kind: 'review' as const, docId: 'RQ-A2' } },
    ]) await expect(pg.db.transaction((tx) => insertExport(tx, { ...row, ...bad }))).rejects.toBeInstanceOf(ExportMismatchError);
    expect((await pg.db.select().from(X)).length).toBe(before);
  });

  it('[R-14] ⑩ 트랜잭션 중 담당 회수 → 403 FORBIDDEN_STALE_PERMISSION(행 · 감사 없음)', async () => {
    const before = (await pg.db.select().from(X)).length;
    const hook = interleave(api.pool, 'before', /for share/i, () => pg.db.delete(US).where(and(eq(US.userId, 'tmodin'), eq(US.systemCode, 'ERP'))));
    const r = await dl('tmodin', A.a, { expectedHash: `sha256:${HASH.a1}` });
    hook.off();
    expect(hook.fired).toBe(true);
    expect([r.status, r.body.code]).toEqual([403, 'FORBIDDEN_STALE_PERMISSION']);
    expect((await pg.db.select().from(X)).length).toBe(before);
    await pg.db.insert(US).values({ userId: 'tmodin', systemCode: 'ERP' });
  });

  it('[BH-ddl-005] 수정 1 TP2702-01 — 작업본 조회 중 제출이 커밋돼도 한 DB 시점에서 읽어 결재 중 내용이 결재선 밖으로 나가지 않는다', async () => {
    const r = await area('ERP', '경합');
    await version(r, 1, 'edit', null);
    const d0 = createDoc({ systemCode: 'ERP', area: r, ver: 1 });
    addEntity(d0, { name: '공개표', phys: 'PUBLIC_T', attrs: [{ name: '번호', phys: 'NO', type: 'N', len: 4, pk: true, nn: true }] });
    await pg.owner.db.insert(CP).values({ areaId: r, ver: 1, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(d0)), schemaVer: SCHEMA_VER });
    // 끼어드는 제출 — 상태(edit)를 읽은 직후 다른 연결에서 커밋: 제출 사본 · review · 결재 문서 + 그 순간의 본문(새 체크포인트)
    const submit = async () => {
      addEntity(d0, { name: '제출표', phys: 'SECRET_T', attrs: [{ name: '번호', phys: 'NO', type: 'N', len: 4, pk: true, nn: true }] });
      await pg.owner.db.transaction(async (tx) => {
        const hash = createHash('sha256').update(randomUUID()).digest('hex');
        const [s] = await tx.insert(SNAP).values({ areaId: r, ver: 1, hash, body: M_REVIEW as unknown as Record<string, unknown>, seq: 1, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod' }).returning();
        await tx.update(MV).set({ state: 'review', snapshotId: s!.id }).where(and(eq(MV.areaId, r), eq(MV.ver, 1)));
        await tx.insert(CP).values({ areaId: r, ver: 1, seq: 1, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(d0)), schemaVer: SCHEMA_VER });
        await tx.insert(D).values({ id: 'RQ-R1', type: 'model', step: 'da', line: ['da'], systemCode: 'ERP', req: 'tmod', key: `model:${r}:RQ-R1`, area: r, modelVer: 1, why: '확정 신청', snapshotId: s!.id, snapshotHash: hash });
      });
    };
    const hook = interleave(api.pool, 'after', /"model_versions"."state" <> /, submit);
    const v = await req('GET', `/areas/${r}/ddl?basis=work`, { who: 'tmod2' });
    hook.off();
    expect(hook.fired).toBe(true);
    expect(v.status, JSON.stringify(v.body)).toBe(200);
    expect(v.body.sql).toContain('PUBLIC_T');
    expect(v.body.sql).not.toContain('SECRET_T');
    // 커밋 뒤 조회는 결재 중 — 결재선 밖은 403, 신청자는 제출 사본
    expect((await req('GET', `/areas/${r}/ddl?basis=work`, { who: 'tmod2' })).status).toBe(403);
    expect((await req('GET', `/areas/${r}/compliance?basis=work`, { who: 'tmod2' })).status).toBe(403);
    expect(((await req('GET', `/areas/${r}/ddl`, { who: 'tmod' })).body.basis as { kind: string }).kind).toBe('review');
  });

  it('[BH-ddl-027] 수정 1 TP2702-02 — snap 문서의 연결 사본이 다른 영역이면 404(본문을 쓰지 않음)', async () => {
    const [cs] = await pg.db.select().from(SNAP).where(eq(SNAP.areaId, A.c));
    await doc('RQ-X', A.a, 1, { id: cs!.id, hash: cs!.hash }, 'da');
    const r = await req('GET', `/areas/${A.a}/ddl?snap=RQ-X`, { who: 'tmod' });
    expect([r.status, r.body.code]).toEqual([404, 'NOT_FOUND']);
    expect((await req('GET', `/areas/${A.a}/compliance?snap=RQ-X`, { who: 'tmod' })).status).toBe(404);
    expect((await dl('tmod', A.a, { snap: 'RQ-X', expectedHash: `sha256:${cs!.hash}` })).status).toBe(404);
    await pg.owner.db.update(D).set({ step: 'withdrawn', doneAt: new Date() }).where(eq(D.id, 'RQ-X'));
  });

  it('[BH-ddl-032] 수정 1 TP2702-03 — 완료 문서로 골라도 F-449: docId = 같은 사본의 열람 가능한 가장 최근 완료 문서, 못 보면 null', async () => {
    const f = await area('ERP', '여러문서');
    const s = (await version(f, 1, 'confirmed', M_OK))!;
    await pg.owner.db.insert(D).values([
      { id: 'AP-F1', type: 'model', step: 'done', line: ['da'], systemCode: 'ERP', req: 'tmod', key: `model:${f}:1`, area: f, modelVer: 1, why: 'x', createdAt: new Date('2026-01-01T00:00:00Z'), doneAt: new Date(), snapshotId: s.id, snapshotHash: s.hash },
      { id: 'AP-F2', type: 'model', step: 'done', line: ['da'], systemCode: 'ERP', req: 'tmod', key: `model:${f}:2`, area: f, modelVer: 1, why: 'x', createdAt: new Date('2026-02-01T00:00:00Z'), doneAt: new Date(), snapshotId: s.id, snapshotHash: s.hash },
    ]);
    const a1 = await req('GET', `/areas/${f}/ddl?snap=AP-F1`, { who: 'tmod' });
    expect(a1.body.basis).toEqual({ kind: 'confirmed', ver: 1, docId: 'AP-F2', snapshotHash: `sha256:${s.hash}`, official: true });
    expect(a1.body.sql).toContain('결재 AP-F2');
    const other = await req('GET', `/areas/${f}/ddl?snap=AP-F1`, { who: 'tmod2' });
    expect([other.status, (other.body.basis as { docId: unknown }).docId]).toEqual([200, null]);
    const k = await req('GET', `/areas/${f}/compliance?snap=AP-F1`, { who: 'tmod2' });
    expect(k.body.basis).toMatchObject({ kind: 'confirmed', docId: null });
  });

  it('[OUT-R04] 수정 1 TP2702-06 — 실제 적용한 타입 규칙 판(기관의 판 — 시스템 매핑 rev가 아님, D-110 3)을 응답 · 산출물 행에 기록, worker는 그사이 판이 바뀌면 failed', async () => {
    // 타입만 고쳐도(매핑 rev 그대로) 판이 오른다
    const bump = () => pg.owner.db.transaction((tx) => appendTypeLog(tx, { act: 'edit', abs: ['V'], systemCode: null, target: 'V · 문자(가변)', why: '시험', who: 'tda', whoName: '시험' }));
    await pg.owner.db.insert(TM).values({ systemCode: 'ERP', rules: {}, rev: 5 }).onConflictDoUpdate({ target: TM.systemCode, set: { rev: 5 } });
    try {
      const ver = await bump();
      expect(ver).not.toBe(5);
      const run = () => runTableDefQueue({ db: pg.db, filesDir: files });
      const v = await req('GET', `/areas/${A.a}/ddl`, { who: 'tmod' });
      expect((v.body.provenance as { typeRulesVer: number }).typeRulesVer).toBe(ver);
      const r = await dl('tmod', A.a, { expectedHash: `sha256:${HASH.a1}` });
      expect(r.status).toBe(200);
      expect((await pg.db.select({ t: X.typeRulesVer }).from(X).where(eq(X.id, r.headers['x-export-id']!)))[0]!.t).toBe(ver);
      // 판이 그대로면 만든다 — api가 적은 판과 worker가 견주는 판이 같다
      const same = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-tr0' });
      expect(same.body.typeRulesVer).toBe(ver);
      expect(await run()).toMatchObject({ done: 1, failed: 0 });
      const c = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-tr' });
      expect(c.body.typeRulesVer).toBe(ver);
      await bump();
      expect(await run()).toMatchObject({ done: 0, failed: 1 });
      expect((await req('GET', `/exports/${c.body.id}`, { who: 'tmod' })).body.status).toBe('failed');
    } finally {
      await pg.owner.db.update(TM).set({ rev: 1 }).where(eq(TM.systemCode, 'ERP'));
    }
  });

  it('[OUT-R04] 수정 1 TP2702-07 — 오래 대기한 뒤 막 시작한 running 행은 쥔 worker가 있으면 회수하지 않고, 쥔 쪽이 사라지면 회수한다', async () => {
    const [src] = await pg.db.select().from(X).where(eq(X.kind, 'table_def')).limit(1);
    const id = randomUUID();
    const rest: Record<string, unknown> = { ...src! };
    for (const k of ['id', 'at', 'status', 'fileKey', 'fileSha256', 'bytes']) delete rest[k];
    await pg.owner.db.insert(X).values({ ...(rest as typeof src & object), id, status: 'running', fileKey: null, fileSha256: null, bytes: null, at: new Date(Date.now() - 3 * 3600_000) });
    const holder = await pg.pool.connect();
    try {
      await holder.query('select pg_advisory_lock($1, hashtext($2::text))', [TABLE_DEF_LEASE_CLASS, id]);
      expect(await runTableDefQueue({ db: pg.db, filesDir: files })).toMatchObject({ stale: 0 });
      expect((await pg.db.select({ s: X.status }).from(X).where(eq(X.id, id)))[0]!.s).toBe('running');
    } finally {
      holder.release(true); // worker가 죽은 것처럼 — 연결이 끊기면 세션 잠금이 풀린다
    }
    let stale = 0;
    await until(async () => { stale += (await runTableDefQueue({ db: pg.db, filesDir: files })).stale; return stale > 0; }, '연결이 끊긴 뒤 회수', 10_000);
    expect(stale).toBe(1);
    expect((await pg.db.select({ s: X.status }).from(X).where(eq(X.id, id)))[0]!.s).toBe('failed');
  });

  it('[OUT-R04] 수정 2 TP2702R1-01 — 동시 작업 3건 · 풀 연결 3(동시 실행 수 = 풀 크기 경계)이 서로 기다려 막히지 않고 모두 끝난다', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: `td-conc-${i}` })).body.id as string);
    const w = createDb(appUrl(pg), 3);
    try {
      const deps = { db: w.db, filesDir: files };
      const all = Promise.all([0, 1, 2].map(() => runTableDefQueue(deps, { max: 1 })));
      const timeout = new Promise<'막힘'>((r) => setTimeout(() => r('막힘'), 20_000));
      const got = await Promise.race([all, timeout]);
      expect(got).not.toBe('막힘');
      const res = got as Array<{ done: number; failed: number }>;
      expect(res.reduce((n, r) => n + r.done, 0)).toBe(3);
      const st = await pg.db.select({ id: X.id, s: X.status }).from(X).where(sql`${X.id} in (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)})`);
      expect(st.map((r) => r.s)).toEqual(['done', 'done', 'done']);
      expect([w.pool.waitingCount, w.pool.totalCount - w.pool.idleCount]).toEqual([0, 0]);
    } finally {
      await w.pool.end();
    }
  }, 60_000);

  it('[OUT-R04] 수정 2 TP2702R1-02 — 작업 연결 오류 이벤트(서버가 끊음) · 조회 실패 뒤에도 프로세스가 죽지 않고 풀 연결이 원상(크기 1 풀을 다시 빌릴 수 있다)', async () => {
    const w = createDb(appUrl(pg), 1);
    const warns: string[] = [];
    const deps = { db: w.db, filesDir: files, log: { info: () => {}, warn: (m: string) => { warns.push(m); } } };
    try {
      // ① 연결이 끊김 — error 이벤트를 받고, 다음 조회가 실패하면 그 작업만 멈춘다
      await expect(withJobConnection(deps, async (_db, c) => {
        await pg.pool.query('select pg_terminate_backend($1)', [(c as unknown as { processID: number }).processID]);
        await new Promise((r) => setTimeout(r, 300));
        await c.query('select 1');
      })).rejects.toThrow();
      expect(warns.some((m) => m.includes('연결이 끊겼습니다'))).toBe(true);
      // ② 조회 실패(없는 표) — 연결을 한 번만 돌려준다(버림)
      await expect(withJobConnection(deps, (_db, c) => c.query('select * from outputs.no_such_table'))).rejects.toThrow();
      expect([w.pool.waitingCount, w.pool.totalCount - w.pool.idleCount]).toEqual([0, 0]);
      // ③ 같은 크기 1 풀에서 다시 빌려 일한다 — 새거나 막혔으면 여기서 멈춘다
      const ok = await Promise.race([withJobConnection(deps, async (db) => (await db.select({ id: X.id }).from(X).limit(1)).length), new Promise<string>((r) => setTimeout(() => r('막힘'), 10_000))]);
      expect(ok).toBe(1);
    } finally {
      await w.pool.end();
    }
  });

  it('[OUT-R04] 수정 2 TP2702R1-04 — 이름을 바꾼 .xlsx까지 쓰고 done 전에 죽은 행을 회수하면 .part · .xlsx 둘 다 지운다', async () => {
    const [src] = await pg.db.select().from(X).where(eq(X.kind, 'table_def')).limit(1);
    const id = randomUUID();
    const rest: Record<string, unknown> = { ...src! };
    for (const k of ['id', 'at', 'status', 'fileKey', 'fileSha256', 'bytes']) delete rest[k];
    await pg.owner.db.insert(X).values({ ...(rest as typeof src & object), id, status: 'running', fileKey: null, fileSha256: null, bytes: null });
    fs.mkdirSync(path.join(files, 'exports'), { recursive: true });
    for (const f of [`${id}.xlsx`, `${id}.xlsx.part`]) fs.writeFileSync(path.join(files, 'exports', f), 'x');
    expect(await runTableDefQueue({ db: pg.db, filesDir: files })).toMatchObject({ stale: 1 });
    expect([fs.existsSync(path.join(files, 'exports', `${id}.xlsx`)), fs.existsSync(path.join(files, 'exports', `${id}.xlsx.part`))]).toEqual([false, false]);
    expect((await pg.db.select({ s: X.status }).from(X).where(eq(X.id, id)))[0]!.s).toBe('failed');
  });

  it('[OUT-R04] F-477 — XLSX 작성 단계에 들어선 뒤 작업 연결이 끊기면(큐 진입점) 해시 · 이름 바꾸기 없이 멈추고, 다음 큐 실행이 임대를 회수해 failed(.part · .xlsx 없음)', async () => {
    // 이 시험이 쓸 행은 직접 만든다(단독 실행 — TP2F479-03). 남은 queued 행은 먼저 비워 다음 잡기가 이 행이 되게 한다
    await runTableDefQueue({ db: pg.db, filesDir: files });
    const c = await req('POST', `/areas/${A.a}/exports`, { who: 'tmod', body: { kind: 'table_def' }, idem: 'td-f477' });
    expect(c.status, JSON.stringify(c.body)).toBe(202);
    const id = c.body.id as string;
    const tmp = path.join(files, 'exports', `${id}.xlsx.part`), out = path.join(files, 'exports', `${id}.xlsx`);
    // 작업 연결을 꺼내 주는 풀 — 그 연결을 서버에서 끊는다(pg_terminate_backend). 오류 이벤트는 pg가 직접 낸다
    const real = (pg.db as unknown as { $client: import('pg').Pool }).$client;
    let job: import('pg').PoolClient | undefined;
    const pool = { connect: async () => (job = await real.connect()) } as unknown as import('pg').Pool;
    // 끊는 시점 = 마지막 DB 조회가 끝나고 XLSX를 쓰기 직전(쓸 폴더를 만들 때) — 그 뒤의 쓰기 · 검사는 끊긴 상태에서 진행된다
    const realMkdir = fsp.mkdir.bind(fsp);
    const mkdir = vi.spyOn(fsp, 'mkdir').mockImplementation((async (p: fs.PathLike, o?: fs.MakeDirectoryOptions) => {
      if (String(p).endsWith('exports') && job) {
        const lost = new Promise((r) => job!.once('error', r));
        await pg.pool.query('select pg_terminate_backend($1)', [(job as unknown as { processID: number }).processID]);
        await lost;
      }
      return realMkdir(p, o);
    }) as typeof fsp.mkdir);
    const stat = vi.spyOn(fsp, 'stat');
    const rename = vi.spyOn(fsp, 'rename');
    const touched = (s: { mock: { calls: unknown[][] } }) => s.mock.calls.some((a) => a.some((x) => String(x).includes(id)));
    try {
      await expect(runTableDefQueue({ db: pg.db, filesDir: files, pool, log: { info: () => {}, warn: () => {} } }, { max: 1 })).rejects.toThrow();
      expect(mkdir).toHaveBeenCalled();
      // 작성 직후 검사에서 멈췄다 — 해시와 같은 단계의 stat · 이름 바꾸기가 이 행에 대해 한 번도 불리지 않았다
      expect([touched(stat), touched(rename)]).toEqual([false, false]);
    } finally {
      mkdir.mockRestore(); stat.mockRestore(); rename.mockRestore();
    }
    expect([fs.existsSync(out), fs.existsSync(tmp)]).toEqual([false, false]);
    // 끊긴 연결로는 행을 갱신하지 못해 running — 임대(세션 잠금)는 연결과 함께 풀렸다
    expect((await pg.db.select({ s: X.status }).from(X).where(eq(X.id, id)))[0]!.s).toBe('running');
    const r = await runTableDefQueue({ db: pg.db, filesDir: files });
    expect(r).toMatchObject({ stale: 1, done: 0 });
    const [after] = await pg.db.select({ s: X.status, key: X.fileKey, sha: X.fileSha256 }).from(X).where(eq(X.id, id));
    expect(after).toEqual({ s: 'failed', key: null, sha: null });
    expect([fs.existsSync(out), fs.existsSync(tmp)]).toEqual([false, false]);
  });

  it('[R-14][BH-ddl-001][BH-ddl-024][BH-ddl-025] 권한 — 9계정 조회 · 내려받기 · 범위 밖 시스템 403 FORBIDDEN_SCOPE', async () => {
    const view = async (who: string, a: string) => (await req('GET', `/areas/${a}/ddl`, { who })).status;
    const down = async (who: string, a: string, h: string) => { const r = await dl(who, a, { expectedHash: `sha256:${h}` }); return r.status === 200 ? 200 : `${r.status} ${r.body.code}`; };
    const table: Record<string, [number, number | string]> = {};
    for (const who of Object.keys(ACCOUNTS)) if (who !== 'tmod2') table[who] = [await view(who, A.a), await down(who, A.a, HASH.a1)];
    expect(table).toEqual({
      tmod: [200, 200], tmodin: [200, 200], tbiz: [200, '403 FORBIDDEN'], tda: [200, 200], town: [200, 200], taud: [200, 200],
      tview: [200, '403 FORBIDDEN'], tadm: [200, '403 FORBIDDEN'], tmulti: [200, 200],
    });
    // 담당 밖 시스템(HR): 내부 모델러 조회 200 · 내려받기 403, 외주 모델러(조회 범위 = 담당 시스템)는 조회부터 403 FORBIDDEN_SCOPE
    expect(await view('tmodin', A.h)).toBe(200);
    expect(await down('tmodin', A.h, HASH.h)).toMatch(/^403 FORBIDDEN/);
    const out = await req('GET', `/areas/${A.h}/ddl`, { who: 'tmod' });
    expect([out.status, out.body.code]).toEqual([403, 'FORBIDDEN_SCOPE']);
    expect((await req('GET', `/areas/${A.h}/compliance`, { who: 'tmod' })).body.code).toBe('FORBIDDEN_SCOPE');
    expect((await req('GET', `/areas/${A.h}/exports`, { who: 'tmod' })).body.code).toBe('FORBIDDEN_SCOPE');
    // 없는 영역 — 내부 사용자 404, 외주(조회 범위 = 담당 시스템)는 존재를 드러내지 않고 403 FORBIDDEN_SCOPE(lookupDenyCode 규칙)
    expect((await req('GET', `/areas/00000000-0000-4000-8000-000000000000/ddl`, { who: 'tmodin' })).status).toBe(404);
    expect((await req('GET', `/areas/00000000-0000-4000-8000-000000000000/ddl`, { who: 'tmod' })).body.code).toBe('FORBIDDEN_SCOPE');
    expect((await req('GET', `/exports/00000000-0000-4000-8000-000000000000`, { who: 'tmod' })).status).toBe(404);
  });
});
