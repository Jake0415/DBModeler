import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import * as Y from 'yjs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { schema } from '@neodb/db';
import { defaultCheckPolicy, type Role } from '@neodb/domain';
import { addEntity, createDoc, SCHEMA_VER } from '@neodb/model-doc';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { DbcatMatchService } from '../../src/dbcat/dbcat-match.service.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-204 통합 — DB 카탈로그 C2 API를 실제 DB(Testcontainers · 앱 계정)로: 모델 비교(확정본 · 작업본 · 결재 중 열람 제한 · 영역 미배정 · 두 영역 같은 테이블 · 실행 재사용)
// → 제외 규칙 저장(Admin · 감사 · If-Match · 시스템 잠금) → ALTER 초안 → 표준 준수(전체 사전 · 그중 공통) → 결과 CSV(BOM · 수식 주입) → 시스템 · 영역 요약 · 산출물
// → F-1602(사용 중지 시스템 원천 목록) · F-1605(허용 판정 reason null). 모델 · 사전 행은 시험 안에서 넣는다(outputs.test와 같은 방식).
type J = Record<string, unknown>;
const CHECK_VER = defaultCheckPolicy().ver;
const MV = schema.modelVersions, SNAP = schema.snapshots, D = schema.documents, CP = schema.ydocCheckpoints, RUN = schema.dbcatMatchRuns;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud' }> = {
  tadm: { roles: ['admin'], systems: [] },
  tda: { roles: ['da'], systems: ['RQMS'] },
  tbiz: { roles: ['biz'], systems: ['RQMS'] },
  tmod: { roles: ['modeler'], systems: ['RQMS'] },
  town: { roles: ['owner'], systems: [] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
  tview: { roles: [], systems: [] },
  trev: { roles: ['da'], systems: ['RQMS'] },
};
const SRC = 'SRC-RQMS-OP';
const T = [
  'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS',
  'RQMS,RQRM_M,TABLE,요구,10', 'RQMS,RQRM_D,TABLE,상세,3', 'RQMS,RQ_HIST,TABLE,이력,1', 'RQMS,RQ_V,VIEW,뷰,', 'RQMS,OLD_T,TABLE,옛,1', 'RQMS,TMP_X,TABLE,임시,1',
].join('\n') + '\n';
const C = [
  'SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,DATA_PRECISION,DATA_SCALE,NULLABLE,COMMENTS',
  'RQMS,RQRM_M,1,RQ_ID,VARCHAR2,20,,,N,요구번호', 'RQMS,RQRM_M,2,RQ_NM,VARCHAR2,100,,,Y,@SUM(1)', 'RQMS,RQRM_M,3,REG_DT,DATE,7,,,Y,등록일',
  'RQMS,RQRM_D,1,RQ_ID,VARCHAR2,20,,,N,', 'RQMS,RQRM_D,2,SEQ_NO,NUMBER,22,5,0,N,',
  'RQMS,RQ_HIST,1,H_ID,NUMBER,22,10,0,N,', 'RQMS,RQ_HIST,2,H_TX,VARCHAR2,200,,,Y,',
  'RQMS,RQ_V,1,RQ_ID,VARCHAR2,20,,,Y,', 'RQMS,OLD_T,1,OLD_C,VARCHAR2,10,,,Y,', 'RQMS,TMP_X,1,X,VARCHAR2,1,,,Y,',
].join('\n') + '\n';
const K = [
  'SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION,R_TABLE_NAME,R_COLUMN_NAME',
  'RQMS,RQRM_M,PK_RQRM_M,P,RQ_ID,1,,', 'RQMS,RQRM_D,PK_RQRM_D,P,RQ_ID,1,,', 'RQMS,RQRM_D,PK_RQRM_D,P,SEQ_NO,2,,', 'RQMS,RQRM_D,FK_RQRM_D,R,RQ_ID,1,RQRM_M,RQ_ID',
  'RQMS,RQ_HIST,PK_RQ_HIST,P,H_ID,1,,',
].join('\n') + '\n';

// 모델 본문(model-doc 스냅샷 모양) — 타입은 논리 타입 축약(V · N), 물리 타입은 서버가 시스템 DBMS로 계산
const attr = (id: string, phys: string, o: Partial<{ type: string; len: number; pk: boolean; nn: boolean }> = {}) =>
  ({ id, name: phys.replace(/[^A-Z]/g, ''), phys, type: o.type ?? 'V', len: o.len ?? 10, scale: null, pk: !!o.pk, nn: !!o.nn || !!o.pk, dom: null, desc: '', imp: null });
const ent = (id: string, phys: string, attrs: unknown[]) => ({ id, name: `${phys}표`, phys, desc: '', ref: null, imp: null, attrs });
const body = (entities: unknown[], relations: unknown[] = []) => ({ schemaVer: SCHEMA_VER, meta: {}, entities, relations, views: [], memos: [] });
const M_REQ = body([
  ent('e1', 'RQRM_M', [attr('a1', 'RQ_ID', { len: 20, pk: true }), attr('a2', 'RQ_NM', { len: 100 }), attr('a3', '=CMD')]),
  ent('e2', 'RQRM_D', [attr('b1', 'RQ_ID', { len: 20, pk: true }), attr('b2', 'SEQ_NO', { type: 'N', len: 5, pk: true })]),
  ent('e3', 'NEW_T', [attr('c1', 'NO', { type: 'N', len: 4, pk: true })]),
], [{ id: 'r1', from: 'e1', to: 'e2', kind: 'id', name: '', card: '', opt: '', onDelete: '', imp: null, fk: [{ child: 'b1', parent: 'a1' }] }]);
const M_HIST1 = body([ent('h1', 'RQ_HIST', [attr('h1a', 'H_ID', { type: 'N', len: 10, pk: true }), attr('h1b', 'H_TX', { len: 200 })])]);
const M_HIST2 = body([ent('h1', 'RQ_HIST', [attr('h1a', 'H_ID', { type: 'N', len: 10, pk: true }), attr('h1b', 'H_TX', { len: 200 }), attr('h1c', 'H_NEW')])]);
const M_DUP = body([ent('d1', 'RQRM_M', [attr('d1a', 'RQ_ID', { len: 20, pk: true })])]);

function multipart(files: Array<{ name: string; data: string }>): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const f of files) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(f.data), Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}

describe('통합: DB 카탈로그 C2 API(T-P5-204)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  let snapId = '';
  const ck: Record<string, string> = {};
  const A: Record<string, string> = {};

  const req = (method: 'GET' | 'POST' | 'PUT', url: string, who: string, o: { body?: unknown; ifMatch?: string | number; idem?: string } = {}): Promise<Reply> => {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    if (method !== 'GET') headers['x-neodb-actor'] = who;
    return api.call(method, `/api/v1${url}`, { cookie: ck[who], body: o.body, headers });
  };
  const ok = (r: Reply, status = 200) => { expect(r.status, JSON.stringify(r.body).slice(0, 600)).toBe(status); return r.body; };
  const O = (q: string, v: unknown[] = []) => pg.owner.pool.query(q, v);
  const audits = async (act: string) => (await pg.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.act, act))).length;
  const runsOf = async (snap: string, kind: 'match' | 'conform') => (await pg.db.select().from(RUN).where(and(eq(RUN.snapshotId, snap), eq(RUN.kind, kind)))).length;
  const runs = (kind: 'match' | 'conform') => runsOf(snapId, kind);
  const srcRev = async (code = 'RQMS', id = SRC) => Number(((await req('GET', `/systems/${code}/dbcat/sources`, 'tadm')).body.items as J[]).find((x) => x.id === id)!.rev);

  async function area(code: string, name: string) {
    return ok(await req('POST', `/systems/${code}/areas`, 'tadm', { body: { name }, idem: `a-${randomUUID()}` }), 201).id as string;
  }
  async function confirmed(areaId: string, ver: number, b: unknown) {
    await pg.owner.db.insert(MV).values({ areaId, ver, state: 'edit' }).onConflictDoNothing();
    const hash = createHash('sha256').update(JSON.stringify(b) + randomUUID()).digest('hex');
    const [s] = await pg.owner.db.insert(SNAP).values({ areaId, ver, hash, body: b as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod' }).returning();
    await pg.owner.db.update(MV).set({ state: 'confirmed', snapshotId: s!.id }).where(and(eq(MV.areaId, areaId), eq(MV.ver, ver)));
    return s!;
  }

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat2-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await seedCatalogDefaults(pg.owner.db);
    for (const [id, a] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: a.roles });
      if (a.kind) await pg.owner.db.update(schema.users).set({ kind: a.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const s of a.systems) await pg.owner.db.insert(schema.userSystems).values({ userId: id, systemCode: s });
      const r = await api.login(id, PW);
      expect(r.status, `${id} ${JSON.stringify(r.body)}`).toBe(200);
      ck[id] = r.cookie!;
    }
    for (const [code, dbms] of [['RQMS', 'Oracle'], ['ERP', 'PostgreSQL'], ['OFFS', 'Oracle']] as const) {
      ok(await req('POST', '/systems', 'tadm', { body: { code, name: code === 'OFFS' ? '중지시스템' : `${code} 시스템`, dbms, dbmsVersion: '19c', schema: code }, idem: `s-${code}` }), 201);
    }
    ok(await req('POST', '/systems/RQMS/dbcat/sources', 'tadm', { body: { env: '운영', schemas: ['RQMS'] }, idem: 'src-1' }), 201);
    ok(await req('POST', '/systems/ERP/dbcat/sources', 'tadm', { body: { env: '운영', schemas: ['erp'] }, idem: 'src-2' }), 201);
    await O("update catalog.systems set off = true where code = 'OFFS'");
    // 판 하나(파일 올리기 → 저장)
    const m = multipart([{ name: 't.csv', data: T }, { name: 'c.csv', data: C }, { name: 'k.csv', data: K }]);
    const up = await api.app.inject({ method: 'POST', url: `/api/v1/dbcat/sources/${SRC}/previews`, payload: m.payload, headers: { ...m.headers, 'idempotency-key': 'up-1', 'x-neodb-actor': 'tda' }, cookies: { neodb_sid: ck.tda! } });
    expect(up.statusCode, up.body).toBe(201);
    const p = up.json() as J;
    expect(p.status).toBe('ready');
    const saved = ok(await req('POST', `/dbcat/sources/${SRC}/snapshots`, 'tda', { body: { previewId: p.id, fingerprint: p.fingerprint }, idem: 'save-1' }), 201);
    snapId = (saved.snapshot as J).id as string;
    // 업무 영역: 요구(v1 확정 · v2 작업본) · 이력(v1 확정 · v2 결재 중 — DA만 열람) · 중복(같은 RQRM_M) · 새영역(확정본 없음 · 열지 않은 작업본)
    A.req = await area('RQMS', '요구');
    await confirmed(A.req, 1, M_REQ);
    await pg.owner.db.insert(MV).values({ areaId: A.req, ver: 2, state: 'edit', baseVer: 1 });
    const d = createDoc({ systemCode: 'RQMS', area: A.req, ver: 2 });
    addEntity(d, { name: '요구표', phys: 'RQRM_M', attrs: [{ name: '번호', phys: 'RQ_ID', type: 'V', len: 30, pk: true, nn: true }, { name: '이름', phys: 'RQ_NM', type: 'V', len: 100 }] });
    await pg.owner.db.insert(CP).values({ areaId: A.req, ver: 2, seq: 0, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(d)), schemaVer: SCHEMA_VER });
    A.hist = await area('RQMS', '이력');
    await confirmed(A.hist, 1, M_HIST1);
    await pg.owner.db.insert(MV).values({ areaId: A.hist, ver: 2, state: 'edit', baseVer: 1 });
    const hash2 = createHash('sha256').update(randomUUID()).digest('hex');
    const [s2] = await pg.owner.db.insert(SNAP).values({ areaId: A.hist, ver: 2, hash: hash2, body: M_HIST2 as Record<string, unknown>, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'tmod' }).returning();
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: s2!.id }).where(and(eq(MV.areaId, A.hist), eq(MV.ver, 2)));
    await pg.owner.db.insert(D).values({ id: 'RQ-H2', type: 'model', step: 'da', line: ['da'], systemCode: 'RQMS', req: 'tmod', key: `model:${A.hist}:RQ-H2`, area: A.hist, modelVer: 2, why: '확정 신청', snapshotId: s2!.id, snapshotHash: hash2 });
    A.dup = await area('RQMS', '중복');
    await confirmed(A.dup, 1, M_DUP);
    A.none = await area('RQMS', '새영역');
    // 사전: 용어 RQ_ID(공통 · 번호V20) · RQ_NM(기관 · 명V100) · SEQ_NO(공통 · 해석 못 하는 도메인) · 단어 RQ · ID · NM · SEQ · NO · H · TX
    await pg.owner.db.insert(schema.commonEditions).values({ ver: '2025.11', round: 8, baseDate: '2025-11-01', words: 0, terms: 2, entityTerms: 0, domains: 2, codes: 0, sourceHash: 'x' } as never);
    await pg.owner.db.insert(schema.domains).values([
      { id: 'DM1', src: 'common', editionVer: '2025.11', name: '번호V20', chosung: '', dataType: 'VARCHAR', length: 20 },
      { id: 'DM2', src: 'org', name: '명V100', chosung: '', dataType: 'VARCHAR', length: 100 },
      { id: 'DM3', src: 'common', editionVer: '2025.11', name: '모름', chosung: '', dataType: 'VARCHAR' },
    ] as never);
    await pg.owner.db.insert(schema.terms).values([
      { id: 'TM1', src: 'common', editionVer: '2025.11', name: '요구번호', abbr: 'RQ_ID', chosung: '', domainId: 'DM1' },
      { id: 'TM2', src: 'org', name: '요구명', abbr: 'RQ_NM', chosung: '', domainId: 'DM2' },
      { id: 'TM3', src: 'common', editionVer: '2025.11', name: '순번', abbr: 'SEQ_NO', chosung: '', domainId: 'DM3' },
      { id: 'TM4', src: 'org', name: '폐기용어', abbr: 'H_ID', chosung: '', domainId: 'DM1', status: 'retired' },
    ] as never);
    for (const [i, w] of ['RQ', 'ID', 'NM', 'SEQ', 'NO', 'H', 'TX'].entries()) await pg.owner.db.insert(schema.words).values({ id: `W${i}`, src: 'org', name: `단어${i}`, abbr: w, chosung: '' } as never);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  describe('모델 비교(dbcatGetMatch)', () => {
    it('[BH-db-catalog-043][BH-db-catalog-044] 확정본 기준 — 일치율 · 영역별 · 영역 미배정 · 두 영역 같은 테이블 · 확정본 없는 영역 · 제외(뷰 · 패턴 · 시스템 컬럼)', async () => {
      const r = ok(await req('GET', `/dbcat/snapshots/${snapId}/match`, 'tda'));
      expect(r).toMatchObject({ snapshotId: snapId, sourceId: SRC, dbms: 'Oracle', basis: 'conf', noConf: ['새영역'], dup: [{ t: 'RQRM_M', keep: '요구', skip: '중복' }] });
      // 제외 3 = RQRM_M.REG_DT(시스템 컬럼) · RQ_V.RQ_ID(뷰) · TMP_X.X(테이블 패턴)
      expect(r.counts).toEqual({ same: 6, diff: 0, model: 2, db: 1, ex: 3 });
      expect(r.sys).toEqual({ same: 6, total: 9, rate: 66.7 });
      expect((r.used as J[]).map((u) => [u.name, u.basis, u.ver, u.seq, u.label])).toEqual([['요구', 'conf', 1, null, 'v1 확정본'], ['이력', 'conf', 1, null, 'v1 확정본'], ['중복', 'conf', 1, null, 'v1 확정본']]);
      const areas = r.areas as J[];
      expect(areas.map((a) => [a.name, a.same, a.total, a.rate])).toEqual([['요구', 4, 6, 66.7], ['이력', 2, 2, 100], ['중복', 0, 0, null], ['영역 미배정', 0, 1, 0]]);
      const rows = r.rows as J[];
      const row = (t: string, c: string) => rows.find((x) => x.t === t && x.c === c)!;
      expect(row('OLD_T', 'OLD_C')).toMatchObject({ area: null, areaName: '영역 미배정', kind: 'db' });
      expect(row('RQRM_M', '=CMD')).toMatchObject({ area: A.req, kind: 'model' });
      expect(row('RQRM_D', 'RQ_ID')).toMatchObject({ kind: 'same' });
      expect(row('RQRM_M', 'REG_DT')).toMatchObject({ kind: 'ex', why: '시스템 컬럼' });
      expect(row('TMP_X', 'X')).toMatchObject({ kind: 'ex', why: '테이블 패턴 TMP_*' });
      expect(r.ex).toMatchObject({ views: ['RQ_V'], tables: ['TMP_X(테이블 패턴 TMP_*)'], cols: 3, isDefault: true });
      // 응답 모양 — 계약에 없는 칸(m · d · mcols)은 내보내지 않는다
      expect(Object.keys(rows[0]!).sort()).toEqual(expect.arrayContaining(['area', 'areaName', 't', 's', 'c', 'kind', 'mt', 'dt', 'items']));
      expect(rows.some((x) => 'm' in x || 'd' in x)).toBe(false);
      expect((r.tables as J[]).some((x) => 'mcols' in x)).toBe(false);
    });

    it('[BH-db-catalog-045][C2X-01] 작업본 기준 — 작업본(seq) · 결재 중 사본은 볼 수 있는 DA만, 못 보는 계정은 확정본으로(이유 글)', async () => {
      const da = ok(await req('GET', `/dbcat/snapshots/${snapId}/match?basis=work`, 'tda'));
      expect(da.basis).toBe('work');
      const used = (x: J) => (x.used as J[]).map((u) => [u.name, u.basis, u.ver, u.seq]);
      expect(used(da)).toEqual([['요구', 'work', 2, 0], ['이력', 'work', 2, 0], ['중복', 'conf', 1, null], ['새영역', 'work', 1, 0]]);
      const rows = da.rows as J[];
      expect(rows.find((x) => x.t === 'RQRM_M' && x.c === 'RQ_ID')).toMatchObject({ kind: 'diff', items: ['길이'] });
      expect(rows.find((x) => x.t === 'RQ_HIST' && x.c === 'H_NEW')).toMatchObject({ kind: 'model', area: A.hist });
      const biz = ok(await req('GET', `/dbcat/snapshots/${snapId}/match?basis=work`, 'tbiz'));
      const hist = (biz.used as J[]).find((u) => u.name === '이력')!;
      expect(hist).toMatchObject({ basis: 'conf', ver: 1, seq: null });
      expect(String(hist.label)).toContain('열람 제한');
      expect((biz.rows as J[]).some((x) => x.c === 'H_NEW')).toBe(false);
      expect(biz.runId).not.toBe(da.runId);
    });

    it('[05-c2 §3] 실행 단위 기록 — 같은 입력은 같은 runId(행 하나) · 작업본을 더 고치면(seq) 새 실행 · 항목 행 = 결과 행', async () => {
      const a = ok(await req('GET', `/dbcat/snapshots/${snapId}/match`, 'tda'));
      const b = ok(await req('GET', `/dbcat/snapshots/${snapId}/match`, 'tadm'));
      expect(b.runId).toBe(a.runId);
      const [items] = (await O('select count(*)::int n from dbcat.match_items where run_id = $1', [a.runId])).rows as Array<{ n: number }>;
      expect(items!.n).toBe((a.rows as J[]).length);
      const [run] = (await O('select basis, summary, input_key from dbcat.match_runs where id = $1', [a.runId])).rows as Array<J>;
      expect(run).toMatchObject({ basis: 'conf', summary: expect.objectContaining({ rate: 66.7 }) });
      const w1 = ok(await req('GET', `/dbcat/snapshots/${snapId}/match?basis=work`, 'tda'));
      const before = await runs('match');
      const d = createDoc({ systemCode: 'RQMS', area: A.req, ver: 2 });
      addEntity(d, { name: '요구표', phys: 'RQRM_M', attrs: [{ name: '번호', phys: 'RQ_ID', type: 'V', len: 20, pk: true, nn: true }, { name: '이름', phys: 'RQ_NM', type: 'V', len: 100 }] });
      await pg.owner.db.insert(CP).values({ areaId: A.req, ver: 2, seq: 3, kind: 'manual', state: Buffer.from(Y.encodeStateAsUpdate(d)), schemaVer: SCHEMA_VER });
      const w2 = ok(await req('GET', `/dbcat/snapshots/${snapId}/match?basis=work`, 'tda'));
      expect(w2.runId).not.toBe(w1.runId);
      expect((w2.used as J[])[0]).toMatchObject({ basis: 'work', ver: 2, seq: 3 });
      expect(await runs('match')).toBe(before + 1);
    });

    it('권한 — 볼 권한 없음 403 FORBIDDEN · 범위 밖 403 FORBIDDEN_SCOPE · 없는 판 404 · 기준 형식 400', async () => {
      expect((await req('GET', `/dbcat/snapshots/${snapId}/match`, 'tview')).body).toMatchObject({ code: 'FORBIDDEN' });
      const aud = await req('GET', `/dbcat/snapshots/${snapId}/match`, 'taud');
      expect(aud.status).toBe(403);
      expect(aud.body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-99/match', 'tda')).status).toBe(404);
      const bad = await req('GET', `/dbcat/snapshots/${snapId}/match?basis=x`, 'tda');
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'basis' });
    });
  });

  describe('결과 내려받기(CSV · ALTER)', () => {
    it('[BH-db-catalog-049][C2X-06] 비교 CSV — BOM · 파일 이름 · 수식으로 읽힐 칸 무력화', async () => {
      const r = await req('GET', `/dbcat/snapshots/${snapId}/match/export?basis=conf`, 'tda');
      expect(r.status).toBe(200);
      expect(String(r.headers['content-type'])).toContain('text/csv');
      expect(String(r.headers['content-disposition'])).toContain(`neodb-model-db-match-${snapId}-conf.csv`);
      expect(r.raw.startsWith('﻿업무 영역,스키마,테이블,컬럼,구분')).toBe(true);
      expect(r.raw).toContain(",'=CMD,");
      expect(r.raw).not.toMatch(/(^|,)=CMD/m);
    });
    it('[BH-db-catalog-050] ALTER 초안 — 모델 기준 · DROP은 주석만 · BOM 없음 · 파일 이름', async () => {
      const r = await req('GET', `/dbcat/snapshots/${snapId}/alter`, 'tda');
      expect(r.status).toBe(200);
      expect(String(r.headers['content-disposition'])).toContain(`neodb-alter-${snapId}.sql`);
      expect(r.raw.charCodeAt(0)).not.toBe(0xfeff);
      expect(r.raw).toContain('CREATE TABLE RQMS.NEW_T (');
      expect(r.raw).toContain('-- DROP TABLE RQMS.OLD_T;');
      expect(r.raw).toContain('ALTER TABLE RQMS.RQRM_M ADD ("=CMD" VARCHAR2(10));');
      expect(r.raw.split('\n').filter((l) => /^\s*DROP\b/i.test(l))).toEqual([]);
      const work = await req('GET', `/dbcat/snapshots/${snapId}/alter?basis=work`, 'tda');
      expect(work.raw).toContain('기준 모델 요구 v2 작업본');
    });
    it('내려받기 권한 재검사 — 범위 밖 403 · 볼 권한 없음 403', async () => {
      expect((await req('GET', `/dbcat/snapshots/${snapId}/match/export`, 'taud')).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', `/dbcat/snapshots/${snapId}/conform/export`, 'tview')).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('GET', `/dbcat/snapshots/${snapId}/alter`, 'taud')).status).toBe(403);
    });
  });

  describe('표준 준수(dbcatGetConform)', () => {
    it('[BH-db-catalog-051][BH-db-catalog-052][C2X-05] 전체 사전 · 그중 공통 두 숫자 · 도메인 타입을 모르면 표준 아님 · 폐기 용어 안 씀 · 실행 재사용', async () => {
      const r = ok(await req('GET', `/dbcat/snapshots/${snapId}/conform`, 'tda'));
      expect(r).toMatchObject({ snapshotId: snapId, sourceId: SRC, judged: 7, okCommon: 2, rate: { org: 42.9, common: 28.6 } });
      expect(r.counts).toEqual({ ok: 3, dom: 1, term: 2, word: 1, ex: 3 });
      const rows = r.rows as J[];
      const row = (t: string, c: string) => rows.find((x) => x.t === t && x.c === c)!;
      expect(row('RQRM_M', 'RQ_ID')).toMatchObject({ st: 'ok', term: { name: '요구번호', abbr: 'RQ_ID', src: 'common' } });
      expect(row('RQRM_M', 'RQ_NM')).toMatchObject({ st: 'ok', term: { src: 'org' } });
      expect(row('RQRM_D', 'SEQ_NO')).toMatchObject({ st: 'dom', nomap: true, termType: '도메인 타입을 알 수 없음' });
      expect(row('RQ_HIST', 'H_ID')).toMatchObject({ st: 'term' });
      expect(row('OLD_T', 'OLD_C')).toMatchObject({ st: 'word', miss: ['OLD', 'C'] });
      expect(typeof r.dictGen).toBe('string');
      const again = ok(await req('GET', `/dbcat/snapshots/${snapId}/conform`, 'tadm'));
      expect(again.runId).toBe(r.runId);
      expect(await runs('conform')).toBe(1);
      const [n] = (await O("select count(*)::int n, count(*) filter (where term_id = 'TM1')::int t1 from dbcat.conform_items where run_id = $1", [r.runId])).rows as Array<{ n: number; t1: number }>;
      expect(n).toEqual({ n: rows.length, t1: 2 });
    });
    it('[BH-db-catalog-053] 준수 CSV — BOM · 파일 이름 · 코멘트의 수식 무력화', async () => {
      const r = await req('GET', `/dbcat/snapshots/${snapId}/conform/export`, 'tda');
      expect(r.status).toBe(200);
      expect(String(r.headers['content-disposition'])).toContain(`neodb-db-conform-${snapId}.csv`);
      expect(r.raw.startsWith('﻿스키마,테이블,컬럼')).toBe(true);
      expect(r.raw).toContain(",'@SUM(1),");
    });
  });

  describe('요약 · 산출물', () => {
    it('[05-c2 §7] 시스템 요약 — 고른 원천 · 최신 판 · 수집 경과일 · 확정본 일치율 · 전체 사전 준수율, 판 없음은 null', async () => {
      const r = ok(await req('GET', '/systems/RQMS/dbcat/summary', 'tda'));
      expect(r).toMatchObject({ source: { id: SRC, env: '운영', status: '사용' }, snapshot: { id: snapId, seq: 1 }, days: 0, stale: false, match: { rate: 66.7, same: 6, total: 9 }, conform: { rate: 42.9, ok: 3, judged: 7 } });
      const erp = ok(await req('GET', '/systems/ERP/dbcat/summary', 'tadm'));
      expect(erp).toEqual({ source: { id: 'SRC-ERP-OP', env: '운영', status: '사용' }, snapshot: null, days: null, stale: false, match: null, conform: null });
      expect((await req('GET', '/systems/RQMS/dbcat/summary', 'taud')).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/systems/RQMS/dbcat/summary', 'tview')).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('GET', '/systems/NOPE/dbcat/summary', 'tda')).status).toBe(404);
    });
    it('[C2U-02][C2X-12] 영역 요약(ddl 패널) — 기본 기준(확정본 있으면 conf) · 작업본 · 확정본 없는 영역 · 원천 고르기 · 같은 실행 재사용', async () => {
      const before = await runs('match');
      const r = ok(await req('GET', `/areas/${A.req}/dbcat/summary`, 'tda'));
      expect(r).toMatchObject({ sourceId: SRC, snapshotId: snapId, basis: 'conf', used: { area: A.req, basis: 'conf', ver: 1, seq: null }, counts: { model: 2, db: 0, diff: 0 }, rate: 66.7 });
      expect((r.rows as J[]).map((x) => [x.t, x.c, x.kind])).toEqual([['NEW_T', 'NO', 'model'], ['RQRM_M', '=CMD', 'model']]);
      expect(await runs('match')).toBe(before);
      const w = ok(await req('GET', `/areas/${A.req}/dbcat/summary?basis=work&sourceId=${SRC}`, 'tda'));
      expect(w).toMatchObject({ basis: 'work', used: { basis: 'work', ver: 2 }, counts: { model: 0, db: 0, diff: 0 } });
      const none = ok(await req('GET', `/areas/${A.none}/dbcat/summary`, 'tda'));
      expect(none).toMatchObject({ basis: 'work', used: { basis: 'work', ver: 1, seq: 0 }, counts: { model: 0, db: 0, diff: 0 }, rate: null, rows: [] });
      const noConf = ok(await req('GET', `/areas/${A.none}/dbcat/summary?basis=conf`, 'tda'));
      expect(noConf).toMatchObject({ basis: 'conf', used: null, counts: null, rate: null, rows: [] });
      expect((await req('GET', `/areas/${A.req}/dbcat/summary?sourceId=bad`, 'tda')).body).toMatchObject({ code: 'VALIDATION_FORMAT' });
      expect((await req('GET', `/areas/${A.req}/dbcat/summary?sourceId=SRC-ERP-OP`, 'tda')).status).toBe(404);
      expect((await req('GET', `/areas/${A.req}/dbcat/summary`, 'taud')).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
    });
    it('[05-c2 §7] 산출물 2종 — 판이 있으면 일치율 · 준수율 요약, 없으면 snapshotId null', async () => {
      const r = ok(await req('GET', '/systems/RQMS/dbcat/outputs', 'tda'));
      const items = r.items as J[];
      expect(items.map((x) => [x.kind, x.title, x.sourceId, x.snapshotId, x.rate])).toEqual([
        ['dbcat-match', '모델-DB 일치 검증 결과', SRC, snapId, 66.7], ['dbcat-conform', 'DB 표준 준수 진단', SRC, snapId, 42.9],
      ]);
      expect(String(items[0]!.summary)).toContain('일치율 66.7%(확정본)');
      expect(String(items[1]!.summary)).toContain('전체 사전(공통 + 기관) 기준 42.9% · 그중 공통표준 28.6%');
      const erp = ok(await req('GET', '/systems/ERP/dbcat/outputs', 'tadm'));
      expect((erp.items as J[]).map((x) => [x.snapshotId, x.rate, x.summary])).toEqual([
        [null, null, '아직 수집한 판이 없습니다 — DB 카탈로그에서 판을 저장하면 만들 수 있습니다'], [null, null, '아직 수집한 판이 없습니다 — DB 카탈로그에서 판을 저장하면 만들 수 있습니다'],
      ]);
      expect((await req('GET', '/systems/RQMS/dbcat/outputs', 'tview')).body).toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  describe('제외 규칙 저장(dbcatSaveExclusions)', () => {
    it('[BH-db-catalog-048][C2X-11] Admin만 · If-Match · 다듬기 · 형식 400 · 감사(이전 → 이후) · 같으면 감사 없음 · 비교 · 준수에 반영(새 실행)', async () => {
      const url = `/dbcat/sources/${SRC}/exclusions`;
      const rules = { tables: [' tmp_* ', 'TMP_*', '*_BAK'], cols: ['reg_dt'], views: false };
      expect((await req('PUT', url, 'tda', { body: rules, ifMatch: 1 })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('PUT', url, 'tadm', { body: rules })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
      const rev = await srcRev();
      const bad = await req('PUT', url, 'tadm', { body: { ...rules, tables: ['가나'] }, ifMatch: rev });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'tables' });
      expect((await req('PUT', url, 'tadm', { body: { tables: [], cols: [] }, ifMatch: rev })).status).toBe(400);
      expect((await req('PUT', url, 'tadm', { body: rules, ifMatch: rev + 5 })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      const before = await audits('DB 카탈로그 비교 제외 규칙 변경');
      const m0 = ok(await req('GET', `/dbcat/snapshots/${snapId}/match`, 'tda'));
      const s = await req('PUT', url, 'tadm', { body: rules, ifMatch: rev });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
      expect(s.body).toMatchObject({ id: SRC, ex: { tables: ['TMP_*', '*_BAK'], cols: ['REG_DT'], views: false }, exIsDefault: false, rev: rev + 1 });
      expect(s.headers.etag).toBe(String(rev + 1));
      expect(await audits('DB 카탈로그 비교 제외 규칙 변경')).toBe(before + 1);
      const same = await req('PUT', url, 'tadm', { body: rules, ifMatch: rev + 1 });
      expect(same.status).toBe(200);
      expect(same.body).toMatchObject({ rev: rev + 1 });
      expect(await audits('DB 카탈로그 비교 제외 규칙 변경')).toBe(before + 1);
      const m1 = ok(await req('GET', `/dbcat/snapshots/${snapId}/match`, 'tda'));
      expect(m1.runId).not.toBe(m0.runId);
      expect(m1.ex).toMatchObject({ views: [], isDefault: false, rules: { tables: ['TMP_*', '*_BAK'], cols: ['REG_DT'], views: false } });
      expect((m1.rows as J[]).find((x) => x.t === 'RQ_V' && x.c === 'RQ_ID')).toMatchObject({ kind: 'db', area: null });
      const c1 = ok(await req('GET', `/dbcat/snapshots/${snapId}/conform`, 'tda'));
      expect(c1.rules).toEqual({ tables: ['TMP_*', '*_BAK'], cols: ['REG_DT'], views: false });
      expect(await runs('conform')).toBe(2);
    });
    it('사용 중지 시스템은 409 DBCAT_WRITE_LOCKED(저장 직전 재검사)', async () => {
      const rev = await srcRev('ERP', 'SRC-ERP-OP');
      await O("update catalog.systems set off = true where code = 'ERP'");
      try {
        const r = await req('PUT', '/dbcat/sources/SRC-ERP-OP/exclusions', 'tadm', { body: { tables: [], cols: [], views: true }, ifMatch: rev });
        expect(r.status).toBe(409);
        expect(r.body).toMatchObject({ code: 'DBCAT_WRITE_LOCKED', detail: { reason: 'sys_off' } });
      } finally {
        await O("update catalog.systems set off = false where code = 'ERP'");
      }
    });
  });

  describe('원천 목록(dbcatListSources) — F-1602 · F-1605', () => {
    it('[F-1602][BH-db-catalog-040] 설정 권한이 없어도 열람 범위 안이면 사용 중지 시스템의 원천 목록 200(시스템 상태와 함께) · 범위 밖은 403', async () => {
      const r = await req('GET', '/systems/OFFS/dbcat/sources', 'town');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ sys: { code: 'OFFS', name: '중지시스템', off: true, deleted: false }, items: [], picked: null, perms: { collect: { ok: false, reason: 'forbidden' }, source: false } });
      expect((await req('GET', '/systems/OFFS/dbcat/sources', 'taud')).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
    });
    it('[F-1605] 수집 판정이 허용이면 reason은 null(계약 DbcatGate)', async () => {
      const r = ok(await req('GET', '/systems/RQMS/dbcat/sources', 'tda'));
      // T-P5-208 계약 · 209: perms에 import(DA는 dbcat.import 역할 없음 — 숨김 + 안내) · archive(Admin · 감리만)가 더해졌다
      expect(r.perms).toEqual({ collect: { ok: true, reason: null, why: null }, source: false, import: { role: false, why: '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다' }, archive: false });
    });
  });

  // 수정 1 — 리뷰 1(TP5204-01 ~ 06). 시스템 QDS = 검증 · 개발 원천(운영 없음) 둘 다 판 · 타입을 모르는 모델 컬럼 — 앞 시험 결과를 바꾸지 않게 따로
  describe('수정 1 — 리뷰 1(TP5204-01 ~ 06)', () => {
    const QS = 'SRC-QDS-QA', DS = 'SRC-QDS-DV';
    const snaps: Record<string, string> = {};
    let qArea = '';
    const svc = () => api.app.get(DbcatMatchService) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const relogin = async (id: string) => { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; };
    const setRoles = async (id: string, roles: Role[]) => {
      await pg.owner.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, id));
      for (const role of roles) await pg.owner.db.insert(schema.userRoles).values({ userId: id, role });
    };
    const save = async (src: string, tag: string) => {
      const m = multipart([{ name: 't.csv', data: T }, { name: 'c.csv', data: C }, { name: 'k.csv', data: K }]);
      const up = await api.app.inject({ method: 'POST', url: `/api/v1/dbcat/sources/${src}/previews`, payload: m.payload, headers: { ...m.headers, 'idempotency-key': `up-${tag}`, 'x-neodb-actor': 'tda' }, cookies: { neodb_sid: ck.tda! } });
      expect(up.statusCode, up.body).toBe(201);
      const p = up.json() as J;
      return ((ok(await req('POST', `/dbcat/sources/${src}/snapshots`, 'tda', { body: { previewId: p.id, fingerprint: p.fingerprint }, idem: `save-${tag}` }), 201)).snapshot as J).id as string;
    };

    beforeAll(async () => {
      ok(await req('POST', '/systems', 'tadm', { body: { code: 'QDS', name: 'QDS 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'QDS' }, idem: 's-QDS' }), 201);
      await pg.owner.db.insert(schema.userSystems).values([{ userId: 'tda', systemCode: 'QDS' }, { userId: 'trev', systemCode: 'QDS' }]);
      // 개발을 먼저 등록(행 순서 · id 순서 모두 개발이 앞) — 고르기는 환경 순서(검증)여야 한다
      ok(await req('POST', '/systems/QDS/dbcat/sources', 'tadm', { body: { env: '개발', schemas: ['RQMS'] }, idem: 'src-qds-dv' }), 201);
      ok(await req('POST', '/systems/QDS/dbcat/sources', 'tadm', { body: { env: '검증', schemas: ['RQMS'] }, idem: 'src-qds-qa' }), 201);
      snaps.dv = await save(DS, 'qds-dv');
      snaps.qa = await save(QS, 'qds-qa');
      qArea = await area('QDS', '타입');
      // UNK_T.U_ID = 시스템에 없는 논리 타입(ZZ) — 물리 타입을 구할 수 없다
      await confirmed(qArea, 1, body([ent('q1', 'RQRM_M', [attr('q1a', 'RQ_ID', { len: 20, pk: true })]), ent('q2', 'UNK_T', [attr('q2a', 'U_ID', { type: 'ZZ', pk: true }), attr('q2b', 'U_NM')])]));
    }, 120_000);

    it('[TP5204-03][C2X-12] 운영 판 없이 검증 · 개발 판이 둘 다 있으면 원천 목록 · 시스템 요약 · 산출물 · 영역 요약이 같은 원천(검증)', async () => {
      const list = ok(await req('GET', '/systems/QDS/dbcat/sources', 'tda'));
      expect(list.picked).toBe(QS);
      expect((list.items as J[]).map((x) => x.id)).toEqual([QS, DS]);
      const sum = ok(await req('GET', '/systems/QDS/dbcat/summary', 'tda'));
      expect(sum).toMatchObject({ source: { id: QS, env: '검증' }, snapshot: { id: snaps.qa } });
      const outs = ok(await req('GET', '/systems/QDS/dbcat/outputs', 'tda'));
      expect((outs.items as J[]).map((x) => [x.sourceId, x.snapshotId])).toEqual([[QS, snaps.qa], [QS, snaps.qa]]);
      const a = ok(await req('GET', `/areas/${qArea}/dbcat/summary`, 'tda'));
      expect(a).toMatchObject({ sourceId: QS, snapshotId: snaps.qa });
    });

    it('[TP5204-05][05-c2 §5] ALTER 초안 — 물리 타입을 못 구한 컬럼이 든 CREATE는 실행문 없이 경고 주석', async () => {
      const r = await req('GET', `/dbcat/snapshots/${snaps.qa}/alter`, 'tda');
      expect(r.status).toBe(200);
      expect(r.raw).toContain('-- 경고: 물리 타입을 알 수 없는 컬럼(U_ID)이 있어 실행문을 만들지 않았습니다 — 타입 매핑을 확인하세요');
      expect(r.raw).toMatch(/^-- CREATE TABLE .*UNK_T \($/m);
      expect(r.raw).not.toMatch(/^CREATE TABLE .*UNK_T/m);
      expect(r.raw.split('\n').filter((l) => !l.startsWith('--') && /U_ID/.test(l))).toEqual([]);
    });

    it('[TP5204-02] 비교 재사용 키 — 타입 매핑 rev · 논리 타입 세대만 바뀌어도 새 runId(같은 판 · 같은 모델)', async () => {
      const m = async () => ok(await req('GET', `/dbcat/snapshots/${snaps.qa}/match`, 'tda')).runId as string;
      const r1 = await m();
      expect(await m()).toBe(r1);
      await O(`insert into types.type_maps (system_code, rules, rev) values ('QDS', '{}'::jsonb, 7) on conflict (system_code) do update set rev = types.type_maps.rev + 1`);
      const r2 = await m();
      expect(r2).not.toBe(r1);
      expect(await m()).toBe(r2);
      await O(`insert into model.judge_gens (kind, gen) values ('type', 2) on conflict (kind) do update set gen = model.judge_gens.gen + 1`);
      const r3 = await m();
      expect(r3).not.toBe(r2);
      const [run] = (await O('select input_key from dbcat.match_runs where id = $1', [r3])).rows as Array<{ input_key: string }>;
      expect(run!.input_key).toMatch(/\|types:t\d+\.m\d+\|/);
    });

    it('[TP5204-06] 시스템 요약 · 산출물 — 기록된 실행 집계를 다시 쓴다(판을 다시 계산하지 않음 · 실행 행 늘지 않음)', async () => {
      const first = ok(await req('GET', '/systems/QDS/dbcat/summary', 'tda'));
      const before = { m: await runsOf(snaps.qa!, 'match'), c: await runsOf(snaps.qa!, 'conform') };
      // 두 번째부터는 계산 경로(runMatch · runConform — 판 전체 읽기)를 타지 않고 기록된 집계와 같은 값
      const spyM = vi.spyOn(svc(), 'runMatch'), spyC = vi.spyOn(svc(), 'runConform');
      try {
        const s = ok(await req('GET', '/systems/QDS/dbcat/summary', 'tda'));
        expect(s).toEqual(first);
        const o = ok(await req('GET', '/systems/QDS/dbcat/outputs', 'tda'));
        expect((o.items as J[]).map((x) => x.rate)).toEqual([(first.match as J).rate, (first.conform as J).rate]);
        expect(spyM).not.toHaveBeenCalled();
        expect(spyC).not.toHaveBeenCalled();
      } finally { spyM.mockRestore(); spyC.mockRestore(); }
      expect({ m: await runsOf(snaps.qa!, 'match'), c: await runsOf(snaps.qa!, 'conform') }).toEqual(before);
    });

    it('[TP5204-01][C2X-01] 내려받기 — 계산 도중 권한이 회수되면 응답 직전 재확인에서 403(CSV · ALTER · 준수 CSV)', async () => {
      const cases: Array<[string, string]> = [[`/dbcat/snapshots/${snapId}/match/export`, 'runMatch'], [`/dbcat/snapshots/${snapId}/alter`, 'runMatch'], [`/dbcat/snapshots/${snapId}/conform/export`, 'runConform']];
      for (const [url, fn] of cases) {
        expect((await req('GET', url, 'trev')).status, url).toBe(200);
        const s = svc(), orig = s[fn]!.bind(s);
        const spy = vi.spyOn(s, fn).mockImplementationOnce(async (...a: unknown[]) => { const r = await orig(...a); await setRoles('trev', []); return r; });
        try {
          const r = await req('GET', url, 'trev');
          expect(r.status, `${url} ${r.raw.slice(0, 200)}`).toBe(403);
          expect(spy).toHaveBeenCalledTimes(1);
        } finally { spy.mockRestore(); await setRoles('trev', ['da']); await relogin('trev'); }
      }
    });

    it('[TP5204-01][C2X-01] 결재 중 사본 열람은 최신 계정으로 판정 — 가드 뒤 DA → 업무 담당으로 바뀌면 ALTER에 결재 중 사본(H_NEW)이 없다', async () => {
      expect((await req('GET', `/dbcat/snapshots/${snapId}/alter?basis=work`, 'trev')).raw).toContain('H_NEW');
      const s = svc(), orig = s.viewSnapshot!.bind(s);
      const spy = vi.spyOn(s, 'viewSnapshot').mockImplementationOnce(async (...a: unknown[]) => { const r = await orig(...a); await setRoles('trev', ['biz']); return r; });
      try {
        const r = await req('GET', `/dbcat/snapshots/${snapId}/alter?basis=work`, 'trev');
        expect(r.status, r.raw.slice(0, 200)).toBe(200);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(r.raw).not.toContain('H_NEW');
      } finally { spy.mockRestore(); await setRoles('trev', ['da']); await relogin('trev'); }
    });
  });

  // 수정 2 — 재리뷰 1(TP5204-01 치명): 계산 도중 결재 사본 열람만 회수(dbcat.view는 남음)
  describe('수정 2 — 재리뷰 1(TP5204-01)', () => {
    const svc = () => api.app.get(DbcatMatchService) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const setRoles = async (id: string, roles: Role[]) => {
      await pg.owner.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, id));
      for (const role of roles) await pg.owner.db.insert(schema.userRoles).values({ userId: id, role });
    };
    const relogin = async (id: string) => { const r = await api.login(id, PW); expect(r.status).toBe(200); ck[id] = r.cookie!; };

    it('[TP5204-01][C2X-01] 계산 도중 결재 사본 열람만 회수(DA → 업무 담당, dbcat.view 남음) — 비교 CSV · ALTER는 403, 본문에 사본 내용(H_NEW) 없음', async () => {
      const urls = [`/dbcat/snapshots/${snapId}/match/export?basis=work`, `/dbcat/snapshots/${snapId}/alter?basis=work`];
      for (const url of urls) {
        expect((await req('GET', url, 'trev')).raw, url).toContain('H_NEW');
        const s = svc(), orig = s.runMatch!.bind(s);
        const spy = vi.spyOn(s, 'runMatch').mockImplementationOnce(async (...a: unknown[]) => { const r = await orig(...a); await setRoles('trev', ['biz']); return r; });
        try {
          const r = await req('GET', url, 'trev');
          expect(r.status, `${url} ${r.raw.slice(0, 200)}`).toBe(403);
          expect(spy).toHaveBeenCalledTimes(1);
          expect(r.raw).not.toContain('H_NEW');
          // 업무 담당은 dbcat.view가 있다 — 새 요청은 200이고 결재 사본 대신 확정본(H_NEW 없음)
          const again = await req('GET', url, 'trev');
          expect(again.status).toBe(200);
          expect(again.raw).not.toContain('H_NEW');
        } finally { spy.mockRestore(); await setRoles('trev', ['da']); await relogin('trev'); }
      }
    });

    it('[TP5204-01][C2X-01] 준수 CSV는 모델 사본을 쓰지 않는다 — 계산 도중 결재 사본 열람만 회수돼도 200, 본문에 사본 내용(H_NEW) 없음', async () => {
      const url = `/dbcat/snapshots/${snapId}/conform/export`;
      const s = svc(), orig = s.runConform!.bind(s);
      const spy = vi.spyOn(s, 'runConform').mockImplementationOnce(async (...a: unknown[]) => { const r = await orig(...a); await setRoles('trev', ['biz']); return r; });
      try {
        const r = await req('GET', url, 'trev');
        expect(r.status, r.raw.slice(0, 200)).toBe(200);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(r.raw).not.toContain('H_NEW');
      } finally { spy.mockRestore(); await setRoles('trev', ['da']); await relogin('trev'); }
    });
  });

  describe('수정 3 — 결재 문서와 제출 사본의 동일성', () => {
    const service = () => api.app.get(DbcatMatchService) as unknown as { runMatch: DbcatMatchService['runMatch'] };
    let previous: Awaited<ReturnType<DbcatMatchService['runMatch']>>;
    beforeAll(async () => {
      const url = `/dbcat/snapshots/${snapId}/match/export?basis=work`;
      const calculation = vi.spyOn(service(), 'runMatch');
      try {
        const allowed = await req('GET', url, 'trev');
        expect(allowed.status).toBe(200);
        expect(allowed.raw).toContain('H_NEW');
        previous = await calculation.mock.results[0]!.value;
        expect(previous.review).toHaveLength(1);
      } finally { calculation.mockRestore(); }

      // 이전 문서의 DA 열람 자격을 회수하고, 같은 계정이 신청자로 열람하는 새 문서를 준비한다.
      await pg.owner.db.update(schema.userRoles).set({ role: 'biz' }).where(eq(schema.userRoles.userId, 'trev'));
      const login = await api.login('trev', PW);
      expect(login.status).toBe(200);
      ck.trev = login.cookie!;
      const hidden = await req('GET', url, 'trev');
      expect(hidden.status).toBe(200);
      expect(hidden.raw).not.toContain('H_NEW');

      const replacement = body([ent('hr', 'RQ_HIST', [attr('hr1', 'H_REPLACED')])]);
      const hash = createHash('sha256').update(JSON.stringify(replacement)).digest('hex');
      await pg.owner.db.transaction(async (tx) => {
        await tx.update(D).set({ step: 'withdrawn', doneAt: new Date() }).where(eq(D.id, 'RQ-H2'));
        const [snap] = await tx.insert(SNAP).values({ areaId: A.hist!, ver: 2, hash, body: replacement, seq: 0, namingTemplateId: 'default', namingTemplateVer: 1, checkVer: CHECK_VER, by: 'trev' }).returning();
        await tx.update(MV).set({ snapshotId: snap!.id }).where(and(eq(MV.areaId, A.hist!), eq(MV.ver, 2)));
        await tx.insert(D).values({ id: 'RQ-H2-NEW', type: 'model', step: 'da', line: ['da'], systemCode: 'RQMS', req: 'trev', key: `model:${A.hist}:RQ-H2-NEW`, area: A.hist!, modelVer: 2, why: '재신청', snapshotId: snap!.id, snapshotHash: hash });
      });
    });

    it.each(['match/export', 'alter'])('[TP5204-01][C2X-01] %s — 같은 결재 사본은 200, 계산 결과가 다른 문서나 사본을 가리키면 403', async (endpoint) => {
      const url = `/dbcat/snapshots/${snapId}/${endpoint}?basis=work`;
      const calculation = vi.spyOn(service(), 'runMatch');
      try {
        const allowed = await req('GET', url, 'trev');
        expect(allowed.status).toBe(200);
        expect(allowed.raw).toContain('H_REPLACED');
        expect(allowed.raw).not.toContain('H_NEW');
        const current = await calculation.mock.results[0]!.value;
        const [old] = previous.review, [now] = current.review;
        // 이전 계산을 반환하는 시점만 고정한다. 현재 사본 조회와 권한 판정은 실제 DB를 사용한다.
        for (const ref of [old!, { ...old!, docId: now!.docId }, { ...old!, snapshotId: now!.snapshotId }]) {
          calculation.mockResolvedValueOnce({ ...previous, review: [ref] });
          const denied = await req('GET', url, 'trev');
          expect(denied.status).toBe(403);
          expect(denied.body).toMatchObject({ code: 'FORBIDDEN' });
          expect(denied.raw).not.toContain('H_NEW');
        }
      } finally { calculation.mockRestore(); }
    });
  });
});
