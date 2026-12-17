import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { dbcatUploadLimits } from '../../src/dbcat/dbcat-upload.js';
import { runDbcatPreview } from '../../../worker/src/dbcat/read-preview.js';
import { purgeDbcatPreviews } from '../../../worker/src/dbcat/purge.js';
import { PW, addUser, appUrl, interleave, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';

// T-P5-203 통합 — DB 카탈로그 C1 API를 실제 DB(Testcontainers · 앱 계정)로: 원천(Admin · DBMS별 스키마 규칙 · 중복 · 시스템 상태 잠금 · 중지/다시 사용 · If-Match)
// → 추출 SQL → 파일 올리기(CSV 201 · 엑셀 202 → worker 읽기 · 멱등 키 · 상한 경계 F-1556 · 종류) → 미리보기(만든 사람만) → 판 저장(지문 R-04 · 막음 422 · F-1555 · 감사 실패 되돌림 · 권한 회수 403)
// → 수집 이력 · 판 비교 · 테이블 목록(검색 · 칩 · 커서) · 테이블 상세(원래 철자 · __proto__) → 열람 범위 403 → CAT-9 예약 해제 409.
type J = Record<string, unknown>;
const ACCOUNTS: Record<string, { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud' }> = {
  tadm: { roles: ['admin'], systems: [] },
  tda: { roles: ['da'], systems: ['RQMS'] },
  tmod: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: [] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
};
const T = 'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS\nRQMS,RQRM_M,TABLE,요구사항,10\nRQMS,RQRM_D,TABLE,,3\nRQMS,RQ_V,VIEW,요구 뷰,\n';
const C = (len = '20', id = '1') => `SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,NULLABLE,COMMENTS\nRQMS,RQRM_M,${id},RQ_ID,VARCHAR2,${len},N,요구 번호\nRQMS,RQRM_M,2,RQ_NM,VARCHAR2,100,Y,\nRQMS,RQRM_D,1,RQ_ID,VARCHAR2,20,N,\nRQMS,RQ_V,1,RQ_ID,VARCHAR2,20,Y,\n`;
const K = 'SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION\nRQMS,RQRM_M,PK_RQRM_M,P,RQ_ID,1\n';
const SRC = 'SRC-RQMS-OP';

function multipart(files: Array<{ name: string; data: Buffer | string }>): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const f of files) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(f.data), Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}
async function xlsxOf(csvText: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('결과');
  for (const line of csvText.trim().split('\n')) ws.addRow(line.split(','));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const three = (c = C()) => [{ name: 't.csv', data: T }, { name: 'c.csv', data: c }, { name: 'k.csv', data: K }];

describe('통합: DB 카탈로그 C1 API(T-P5-203)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, o: { who: string; body?: unknown; ifMatch?: string | number; idem?: string } = { who: 'tadm' }): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    return api.call(method, `/api/v1${url}`, { cookie: ck[o.who], body: o.body, headers: Object.keys(headers).length ? { ...headers, 'x-neodb-actor': o.who } : undefined });
  }
  async function upload(who: string, list: Array<{ name: string; data: Buffer | string }>, idem = `u-${Math.random()}`, sourceId = SRC): Promise<Reply> {
    const m = multipart(list);
    const res = await api.app.inject({ method: 'POST', url: `/api/v1/dbcat/sources/${sourceId}/previews`, payload: m.payload, headers: { ...m.headers, 'idempotency-key': idem, 'x-neodb-actor': who }, cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const O = (q: string, v: unknown[] = []) => pg.owner.pool.query(q, v);
  const audits = async (act: string) => (await pg.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.act, act))).length;
  const snapCount = async () => (await pg.db.select().from(schema.dbcatSnapshots)).length;
  const rev = async (code = 'RQMS', id = SRC) => Number(((await req('GET', `/systems/${code}/dbcat/sources`, { who: 'tadm' })).body.items as J[]).find((x) => x.id === id)!.rev);

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await seedCatalogDefaults(pg.owner.db);
    await O("insert into catalog.systems (code, name, dbms, schema_name) values ('RQMS', '요구사항관리', 'Oracle', 'RQMS'), ('ERP', '전사자원', 'PostgreSQL', 'erp'), ('OFFS', '중지시스템', 'Oracle', 'OFFS')");
    await O("update catalog.systems set off = true where code = 'OFFS'");
    for (const [id, a] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles: a.roles });
      if (a.kind) await pg.owner.db.update(schema.users).set({ kind: a.kind, until: '2099-12-31' }).where(eq(schema.users.id, id));
      for (const s of a.systems) await pg.owner.db.insert(schema.userSystems).values({ userId: id, systemCode: s });
      const r = await api.login(id, PW);
      expect(r.status, `${id} ${JSON.stringify(r.body)}`).toBe(200);
      ck[id] = r.cookie!;
    }
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  describe('원천(Admin)', () => {
    it('Admin만 등록 — 다른 역할 403 FORBIDDEN, Oracle 스키마는 대문자로, ETag = rev, 감사 ‘DB 카탈로그 원천 등록’', async () => {
      const no = await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tda', body: { env: '운영', schemas: ['rqms'] }, idem: 'k-da' });
      expect(no.status).toBe(403);
      expect(no.body).toMatchObject({ code: 'FORBIDDEN' });
      const r = await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tadm', body: { env: '운영', schemas: [' rqms '] }, idem: 'k-1' });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ id: SRC, systemCode: 'RQMS', env: '운영', dbms: 'Oracle', schemas: ['RQMS'], status: '사용', method: 'file', exIsDefault: true, snapCount: 0, lastSnap: null, rev: 1, createdBy: 'tadm' });
      expect(r.headers.etag).toBe('1');
      expect(await audits('DB 카탈로그 원천 등록')).toBe(1);
    });

    it('입력 검사 — 같은 환경 409 CONFLICT_DUPLICATE(env) · 시스템 스키마 400 형식 · 빈 스키마 400 필수 · 환경 없음 400 고르세요', async () => {
      const dup = await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tadm', body: { env: '운영', schemas: ['X'] }, idem: 'k-2' });
      expect(dup.status).toBe(409);
      expect(dup.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'env' });
      const sys = await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tadm', body: { env: '검증', schemas: ['SYSTEM'] }, idem: 'k-3' });
      expect(sys.status).toBe(400);
      expect(sys.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schemas' });
      expect(((sys.body.detail as J).why as string)).toContain('시스템 스키마');
      expect((await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tadm', body: { env: '검증', schemas: [' '] }, idem: 'k-4' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'schemas' });
      expect((await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tadm', body: { schemas: ['A'] }, idem: 'k-5' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'env' });
      // PostgreSQL은 대소문자 그대로
      const pgs = await req('POST', '/systems/ERP/dbcat/sources', { who: 'tadm', body: { env: '개발', schemas: ['Sales'] }, idem: 'k-6' });
      expect(pgs.status).toBe(201);
      expect(pgs.body).toMatchObject({ id: 'SRC-ERP-DV', dbms: 'PostgreSQL', schemas: ['Sales'] });
    });

    it('사용 중지 시스템은 원천 등록을 막는다 — 409 DBCAT_WRITE_LOCKED(detail.reason sys_off)', async () => {
      const r = await req('POST', '/systems/OFFS/dbcat/sources', { who: 'tadm', body: { env: '운영', schemas: ['OFFS'] }, idem: 'k-7' });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'DBCAT_WRITE_LOCKED', detail: { reason: 'sys_off' } });
    });

    it('목록 — 담당 DA: 수집 가능 · 원천 관리 숨김, 소유자: 수집 흐리게(forbidden), 범위 밖 감리 403 FORBIDDEN_SCOPE, 중지 시스템은 설정 권한이 있을 때만', async () => {
      const da = await req('GET', '/systems/RQMS/dbcat/sources', { who: 'tda' });
      expect(da.status).toBe(200);
      expect(da.body).toMatchObject({ sys: { code: 'RQMS', name: '요구사항관리', dbms: 'Oracle', off: false, deleted: false }, picked: SRC, perms: { collect: { ok: true, reason: null, why: null }, source: false } }); // F-1605 — 계약 DbcatGate reason null
      expect((da.body.items as J[]).map((x) => x.id)).toEqual([SRC]);
      expect((await req('GET', '/systems/RQMS/dbcat/sources', { who: 'tadm' })).body.perms).toMatchObject({ source: true });
      const own = await req('GET', '/systems/RQMS/dbcat/sources', { who: 'town' });
      expect(own.status).toBe(200);
      expect(own.body.perms).toMatchObject({ collect: { ok: false, reason: 'forbidden' }, source: false });
      const aud = await req('GET', '/systems/RQMS/dbcat/sources', { who: 'taud' });
      expect(aud.status).toBe(403);
      expect(aud.body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      // F-1602(T-P5-204) — 설정 권한이 없어도 열람 범위 안이면 시스템 상태와 함께 200(화면이 대체 안내를 만든다), 쓰기는 perms.collect가 막는다
      const offOwn = await req('GET', '/systems/OFFS/dbcat/sources', { who: 'town' });
      expect(offOwn.status).toBe(200);
      expect(offOwn.body).toMatchObject({ sys: { code: 'OFFS', off: true }, perms: { collect: { ok: false }, source: false } });
      const off = await req('GET', '/systems/OFFS/dbcat/sources', { who: 'tadm' });
      expect(off.status).toBe(200);
      expect(off.body).toMatchObject({ sys: { off: true }, picked: null, perms: { collect: { ok: false, reason: 'sys_off' } } });
    });

    it('스키마 변경 — If-Match 없음 400 · 낡은 rev 409 · 같으면 감사 없이 그대로 · 바뀌면 rev + 1 · 감사(이전 → 이후)', async () => {
      expect((await req('PATCH', `/dbcat/sources/${SRC}`, { who: 'tadm', body: { schemas: ['RQMS'] } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
      expect((await req('PATCH', `/dbcat/sources/${SRC}`, { who: 'tadm', body: { schemas: ['RQMS'] }, ifMatch: 9 })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      const before = await audits('DB 카탈로그 원천 변경');
      const same = await req('PATCH', `/dbcat/sources/${SRC}`, { who: 'tadm', body: { schemas: ['rqms'] }, ifMatch: 1 });
      expect(same.status).toBe(200);
      expect(same.body).toMatchObject({ rev: 1, schemas: ['RQMS'] });
      expect(await audits('DB 카탈로그 원천 변경')).toBe(before);
    });
  });

  describe('추출 SQL · 파일 올리기 · 미리보기', () => {
    it('추출 SQL — 담당 DA 200(원천 DBMS · 스키마, 내려받기 이름), 소유자 403 FORBIDDEN, 다른 시스템 모델러 403 FORBIDDEN_SCOPE', async () => {
      const r = await req('GET', `/dbcat/sources/${SRC}/extract-sql`, { who: 'tda' });
      expect(r.status).toBe(200);
      expect(r.raw).toContain('원천 SRC-RQMS-OP · Oracle · 스키마 RQMS');
      expect(r.raw.charCodeAt(0)).not.toBe(0xfeff);
      expect(String(r.headers['content-disposition'])).toBe('attachment; filename="neodb-catalog-SRC-RQMS-OP-oracle.sql"');
      expect((await req('GET', `/dbcat/sources/${SRC}/extract-sql`, { who: 'town' })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('GET', `/dbcat/sources/${SRC}/extract-sql`, { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
    });

    it('CSV 세 파일 → 201 ready(수 · 경고 · 종류), 첫 판이라 이전 판 없음 · 같은 키 다시 보내면 같은 미리보기 · 같은 키 다른 파일 409', async () => {
      const r = await upload('tda', three(), 'p-1');
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ sourceId: SRC, status: 'ready', fingerprint: 'SRC-RQMS-OP|RQMS', ok: true, blocks: [], counts: { t: 3, c: 4, k: 1 }, kinds: { tables: 't.csv', columns: 'c.csv', cons: 'k.csv' }, prevSnapshotId: null, diff: null, createdBy: 'tda' });
      expect((r.body.files as J[]).map((f) => f.name)).toEqual(['t.csv', 'c.csv', 'k.csv']);
      expect((r.body.warns as J[]).map((w) => w.k)).toContain('PK 없는 테이블');
      const again = await upload('tda', three(), 'p-1');
      expect(again.status).toBe(201);
      expect(again.body.id).toBe(r.body.id);
      const other = await upload('tda', three(C('30')), 'p-1');
      expect(other.status).toBe(409);
      expect(other.body).toMatchObject({ code: 'CONFLICT_DUPLICATE' });
      // 만든 사람만 읽는다 — 다른 사람은 404
      expect((await req('GET', `/dbcat/previews/${r.body.id}`, { who: 'tadm' })).status).toBe(404);
      expect((await req('GET', `/dbcat/previews/${r.body.id}`, { who: 'tda' })).body).toMatchObject({ id: r.body.id, status: 'ready' });
    });

    it('CSV · 엑셀이 아닌 파일 400 DBCAT_FILE_TYPE · 권한 없는 소유자 403 · 버리기 204 뒤 404', async () => {
      const bad = await upload('tda', [{ name: 'a.txt', data: 'x' }]);
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'DBCAT_FILE_TYPE', field: 'files' });
      const fake = await upload('tda', [{ name: 'a.xlsx', data: 'not zip' }]);
      expect(fake.body).toMatchObject({ code: 'DBCAT_FILE_TYPE' });
      expect((await upload('town', three())).body).toMatchObject({ code: 'FORBIDDEN' });
      const p = await upload('tda', three());
      expect((await req('DELETE', `/dbcat/previews/${p.body.id}`, { who: 'tadm' })).status).toBe(404);
      const d = await req('DELETE', `/dbcat/previews/${p.body.id}`, { who: 'tda' });
      expect(d.status).toBe(204);
      expect((await req('DELETE', `/dbcat/previews/${p.body.id}`, { who: 'tda' })).status).toBe(404);
    });

    it('[F-1705] 담당 밖 계정(수집 권한은 있음 — ERP 모델러)이 틀린 파일 · 맞는 파일을 올리면 파일 검사 전에 403 FORBIDDEN_SCOPE — 미리보기 · 임시 파일 · 멱등 기록 없음', async () => {
      const tmp = path.join(files, 'tmp');
      const tmpCount = () => (fs.existsSync(tmp) ? fs.readdirSync(tmp).length : 0);
      const pv = async () => Number((await pg.owner.pool.query<{ n: string }>('select count(*) n from dbcat.previews')).rows[0]!.n);
      const t0 = tmpCount(), p0 = await pv();
      for (const list of [[{ name: 'a.txt', data: 'x' }], [{ name: 'a.xlsx', data: 'not zip' }], three()]) {
        const idem = `u-f1705-${Math.random()}`;
        const r = await upload('tmod', list, idem);
        expect(r.status, JSON.stringify(r.body)).toBe(403);
        expect(r.body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
        expect((await pg.owner.pool.query('select 1 from api.idempotency_keys where key = $1', [idem])).rowCount).toBe(0);
      }
      expect(await pv()).toBe(p0);
      expect(tmpCount()).toBe(t0);
    });

    it('상한(작은 상한 주입) — 파일 합계가 정확히 상한이면 받는다(F-1556: multipart 머리는 세지 않음), 1바이트 넘으면 413, Content-Length가 상한 + 여유를 넘으면 읽지 않고 413', async () => {
      const keep = { ...dbcatUploadLimits };
      const total = three().reduce((n, f) => n + Buffer.byteLength(f.data), 0);
      try {
        dbcatUploadLimits.bytes = total;
        const ok = await upload('tda', three());
        expect(ok.status, JSON.stringify(ok.body)).toBe(201);
        dbcatUploadLimits.bytes = total - 1;
        const big = await upload('tda', three());
        expect(big.status).toBe(413);
        expect(big.body).toMatchObject({ code: 'DBCAT_FILE_TOO_LARGE', field: 'files' });
        dbcatUploadLimits.bytes = total;
        dbcatUploadLimits.headroom = 10;
        const head = await upload('tda', three());
        expect(head.status).toBe(413);
        expect(head.body).toMatchObject({ code: 'DBCAT_FILE_TOO_LARGE' });
        Object.assign(dbcatUploadLimits, keep);
        dbcatUploadLimits.rows = 2;
        const rows = await upload('tda', three());
        expect(rows.status).toBe(201);
        expect(rows.body.ok).toBe(false);
        expect(rows.body.blocks).toContain('c.csv(컬럼): 데이터 행이 상한(2행)을 넘습니다 — 4행');
      } finally {
        Object.assign(dbcatUploadLimits, keep);
      }
    });
  });

  describe('판 저장 · 이력 · 비교 · 조회', () => {
    let first = '';
    it('지문이 다르면 409 DBCAT_PREVIEW_CHANGED, 맞으면 201 — 판 CAT-RQMS-OP-1(불변) · 감사 · 미리보기 지움', async () => {
      const p = await upload('tda', three());
      const wrong = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: 'SRC-RQMS-OP|X' }, idem: 's-0' });
      expect(wrong.status).toBe(409);
      expect(wrong.body).toMatchObject({ code: 'DBCAT_PREVIEW_CHANGED' });
      const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-1' });
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      expect(s.body).toMatchObject({ snapshot: { id: 'CAT-RQMS-OP-1', sourceId: SRC, seq: 1, method: 'file', fmt: 'v1', counts: { t: 3, c: 4, k: 1 }, collectedBy: 'tda', collectedByName: '시험 tda' }, diff: null });
      expect(((s.body.snapshot as J).warns as string[]).some((w) => w.startsWith('PK 없는 테이블'))).toBe(true);
      first = 'CAT-RQMS-OP-1';
      expect(await audits('DB 카탈로그 판 저장')).toBe(1);
      expect((await req('GET', `/dbcat/previews/${p.body.id}`, { who: 'tda' })).status).toBe(404);
      // 판 행은 앱 계정도 바꾸지 못한다(0041 GRANT · 트리거)
      await expect(pg.pool.query("update dbcat.snap_tables set comments = 'x' where snapshot_id = 'CAT-RQMS-OP-1'")).rejects.toThrow();
    });

    it('막음이 남은 미리보기는 422 DBCAT_BLOCKED(detail.blocks) — COLUMN_ID=1.5는 미리보기에서 막힌다(F-1555)', async () => {
      const p = await upload('tda', three(C('20', '1.5')));
      expect(p.body.ok).toBe(false);
      expect(p.body.blocks).toEqual(['c.csv(컬럼): 정수가 아니거나 범위를 벗어난 값 1건 — 2행 COLUMN_ID=1.5']);
      const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-2' });
      expect(s.status).toBe(422);
      expect(s.body).toMatchObject({ code: 'DBCAT_BLOCKED', detail: { blocks: p.body.blocks } });
    });

    it('감사 쓰기가 실패하면 판 · 판 행을 되돌린다 — 500 SERVER_AUDIT_FAILED', async () => {
      const p = await upload('tda', three(C('30')));
      const before = await snapCount();
      await O('revoke insert on audit.events from neodb_app');
      try {
        const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-3' });
        expect(s.status, JSON.stringify(s.body)).toBe(500);
        expect(s.body).toMatchObject({ code: 'SERVER_AUDIT_FAILED' });
      } finally {
        await O('grant insert on audit.events to neodb_app');
      }
      expect(await snapCount()).toBe(before);
      expect((await pg.db.select().from(schema.dbcatSnapTables).where(eq(schema.dbcatSnapTables.snapshotId, 'CAT-RQMS-OP-2'))).length).toBe(0);
    });

    it('저장 직전 권한이 회수되면 403 FORBIDDEN_STALE_PERMISSION(가드 · 첫 판정 뒤 · 원천 잠금 전에 담당 시스템을 뺌)', async () => {
      const p = await upload('tda', three(C('30')));
      const hook = api.interleave('before', /from "dbcat"\."sources".* for update/, () => O("delete from iam.user_systems where user_id = 'tda' and system_code = 'RQMS'"));
      try {
        const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-4' });
        expect(hook.fired).toBe(true);
        expect(s.status, JSON.stringify(s.body)).toBe(403);
        expect(s.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      } finally {
        hook.off();
        await O("insert into iam.user_systems (user_id, system_code) values ('tda', 'RQMS') on conflict do nothing");
      }
    });

    it('원천 스키마가 바뀌면 그 전에 만든 미리보기는 저장되지 않는다 — 409 DBCAT_PREVIEW_CHANGED(R-04)', async () => {
      const p = await upload('tda', three(C('30')));
      const r = await req('PATCH', `/dbcat/sources/${SRC}`, { who: 'tadm', body: { schemas: ['RQMS', 'RQMS_HIST'] }, ifMatch: 1 });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ rev: 2, schemas: ['RQMS', 'RQMS_HIST'] });
      const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-5' });
      expect(s.body).toMatchObject({ code: 'DBCAT_PREVIEW_CHANGED' });
      expect((await req('PATCH', `/dbcat/sources/${SRC}`, { who: 'tadm', body: { schemas: ['RQMS'] }, ifMatch: 2 })).body).toMatchObject({ rev: 3 });
    });

    it('수집 중지 — 올리기 409 DBCAT_WRITE_LOCKED(src_stopped) · 이미 중지 409 CONFLICT_STATE · 다시 사용', async () => {
      const st = await req('POST', `/dbcat/sources/${SRC}/stop`, { who: 'tadm', ifMatch: 3 });
      expect(st.status).toBe(200);
      expect(st.body).toMatchObject({ status: '중지', rev: 4 });
      const up = await upload('tda', three());
      expect(up.status).toBe(409);
      expect(up.body).toMatchObject({ code: 'DBCAT_WRITE_LOCKED', detail: { reason: 'src_stopped' } });
      expect((await req('GET', `/dbcat/sources/${SRC}/extract-sql`, { who: 'tda' })).body).toMatchObject({ code: 'DBCAT_WRITE_LOCKED' });
      expect((await req('POST', `/dbcat/sources/${SRC}/stop`, { who: 'tadm', ifMatch: 4 })).body).toMatchObject({ code: 'CONFLICT_STATE' });
      expect((await req('POST', `/dbcat/sources/${SRC}/resume`, { who: 'tadm', ifMatch: 4 })).body).toMatchObject({ status: '사용', rev: 5 });
      expect(await rev()).toBe(5);
    });

    it('엑셀이 있으면 202 reading → outbox intake.read → worker가 읽어 ready(엑셀 = CSV 같은 판정) · 이전 판 대비 변경 → 저장(판 2)', async () => {
      const t2 = T + 'RQMS,__proto__,TABLE,특이 이름,\nRQMS,Foo Bar,TABLE,소문자 공백,\n';
      const c2 = C('30') + 'RQMS,__proto__,1,X,NUMBER,22,Y,\nRQMS,Foo Bar,1,y,DATE,7,Y,\n';
      const p = await upload('tda', [{ name: 't.xlsx', data: await xlsxOf(t2) }, { name: 'c.csv', data: c2 }, { name: 'k.csv', data: K }]);
      expect(p.status, JSON.stringify(p.body)).toBe(202);
      expect(p.body).toMatchObject({ status: 'reading', ok: null, counts: null, diff: null });
      const ob = await pg.db.select().from(schema.outboxEvents).where(and(eq(schema.outboxEvents.topic, 'intake.read'), eq(schema.outboxEvents.bizKey, `dbcat:${p.body.id}:read`)));
      expect(ob.map((x) => x.payload)).toEqual([{ dbcatPreviewId: p.body.id }]);
      const notReady = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-6' });
      expect(notReady.body).toMatchObject({ code: 'DBCAT_PREVIEW_NOT_READY' });
      expect(await runDbcatPreview({ db: pg.db, filesDir: files }, p.body.id as string)).toBe('ready');
      expect(await runDbcatPreview({ db: pg.db, filesDir: files }, p.body.id as string)).toBe('skipped');
      const g = await req('GET', `/dbcat/previews/${p.body.id}`, { who: 'tda' });
      expect(g.body).toMatchObject({ status: 'ready', ok: true, counts: { t: 5, c: 6, k: 1 }, prevSnapshotId: first });
      expect(g.body.diff).toMatchObject({ tAdd: ['RQMS.__proto__', 'RQMS.Foo Bar'], cChg: [{ key: 'RQMS.RQRM_M.RQ_ID', fields: ['길이'] }] });
      const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-7' });
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      expect(s.body).toMatchObject({ snapshot: { id: 'CAT-RQMS-OP-2', seq: 2 }, diff: { total: g.body.diff && (g.body.diff as J).total } });
    });

    it('수집 이력 — 최신 먼저 · 커서, 판 비교 — from은 같은 원천의 판(아니면 400), 없으면 400 필수', async () => {
      const p1 = await req('GET', `/dbcat/sources/${SRC}/snapshots?limit=1`, { who: 'town' });
      expect(p1.status).toBe(200);
      expect((p1.body.items as J[]).map((x) => x.id)).toEqual(['CAT-RQMS-OP-2']);
      expect(p1.body.nextCursor).toBe('2');
      const p2 = await req('GET', `/dbcat/sources/${SRC}/snapshots?limit=1&cursor=2`, { who: 'town' });
      expect((p2.body.items as J[]).map((x) => x.id)).toEqual(['CAT-RQMS-OP-1']);
      expect(p2.body.nextCursor).toBeNull();
      const d = await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/diff?from=CAT-RQMS-OP-1', { who: 'town' });
      expect(d.status).toBe(200);
      expect(d.body).toMatchObject({ tAdd: ['RQMS.Foo Bar', 'RQMS.__proto__'], tDel: [], cChg: [{ key: 'RQMS.RQRM_M.RQ_ID', from: 'VARCHAR2(20) NOT NULL', to: 'VARCHAR2(30) NOT NULL', fields: ['길이'] }] });
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/diff', { who: 'town' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'from' });
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/diff?from=CAT-ERP-DV-1', { who: 'town' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'from' });
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-9/diff?from=CAT-RQMS-OP-1', { who: 'town' })).status).toBe(404);
    });

    it('테이블 목록 — 원래 철자 바이트 순 · 컬럼 수 · PK · 칩 수 · 검색(컬럼 코멘트 포함, 대소문자 무시) · 필터 · 커서', async () => {
      const all = await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/tables', { who: 'town' });
      expect(all.status).toBe(200);
      expect((all.body.items as J[]).map((x) => x.t)).toEqual(['Foo Bar', 'RQRM_D', 'RQRM_M', 'RQ_V', '__proto__']);
      expect(all.body).toMatchObject({ total: 5, chips: { all: 5, noPk: 4, noCm: 1, views: 1 }, nextCursor: null });
      expect((all.body.items as J[]).find((x) => x.t === 'RQRM_M')).toMatchObject({ s: 'RQMS', ty: 'TABLE', cm: '요구사항', rows: 10, cols: 2, pk: true, pt: 'N' });
      const q = await req('GET', `/dbcat/snapshots/CAT-RQMS-OP-2/tables?q=${encodeURIComponent('요구 번호')}`, { who: 'town' });
      expect((q.body.items as J[]).map((x) => x.t)).toEqual(['RQRM_M']);
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/tables?q=foo', { who: 'town' })).body.total).toBe(1);
      const v = await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/tables?f=views', { who: 'town' });
      expect((v.body.items as J[]).map((x) => x.t)).toEqual(['RQ_V']);
      expect(v.body.total).toBe(1);
      const pg1 = await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/tables?limit=2', { who: 'town' });
      const pg2 = await req('GET', `/dbcat/snapshots/CAT-RQMS-OP-2/tables?limit=2&cursor=${pg1.body.nextCursor}`, { who: 'town' });
      expect([...(pg1.body.items as J[]), ...(pg2.body.items as J[])].map((x) => x.t)).toEqual(['Foo Bar', 'RQRM_D', 'RQRM_M', 'RQ_V']);
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/tables?f=bad', { who: 'town' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'f' });
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/tables?cursor=!!', { who: 'town' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    });

    it('테이블 상세 — 이름은 질의로(공백 · __proto__ 그대로), 타입 글 · PK 표시, 없으면 404 · 이름 없으면 400', async () => {
      const m = await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/table?schema=RQMS&name=RQRM_M', { who: 'town' });
      expect(m.status).toBe(200);
      expect(m.body).toMatchObject({ snapshotId: 'CAT-RQMS-OP-2', table: { s: 'RQMS', t: 'RQRM_M', cm: '요구사항' }, cons: [{ k: 'PK_RQRM_M', ty: 'P', c: 'RQ_ID', pos: 1 }] });
      expect((m.body.columns as J[]).map((c) => [c.c, c.typeText, c.pk, c.nl])).toEqual([['RQ_ID', 'VARCHAR2(30)', true, 'N'], ['RQ_NM', 'VARCHAR2(100)', false, 'Y']]);
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/table?schema=RQMS&name=__proto__', { who: 'town' })).body).toMatchObject({ table: { t: '__proto__' } });
      expect((await req('GET', `/dbcat/snapshots/CAT-RQMS-OP-2/table?schema=RQMS&name=${encodeURIComponent('Foo Bar')}`, { who: 'town' })).body).toMatchObject({ table: { t: 'Foo Bar' }, columns: [{ c: 'y' }] });
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/table?schema=RQMS&name=foo%20bar', { who: 'town' })).status).toBe(404);
      expect((await req('GET', '/dbcat/snapshots/CAT-RQMS-OP-2/table?schema=RQMS', { who: 'town' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'name' });
    });

    it('열람 범위 — 담당 시스템만 보는 감리는 다른 시스템 판 · 이력 · 목록 403 FORBIDDEN_SCOPE', async () => {
      for (const u of [`/dbcat/sources/${SRC}/snapshots`, '/dbcat/snapshots/CAT-RQMS-OP-2/tables', '/dbcat/snapshots/CAT-RQMS-OP-2/table?schema=RQMS&name=RQRM_M', '/dbcat/snapshots/CAT-RQMS-OP-2/diff?from=CAT-RQMS-OP-1']) {
        const r = await req('GET', u, { who: 'taud' });
        expect(r.status, u).toBe(403);
        expect(r.body, u).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      }
    });
  });

  describe('수정 1 — 리뷰 1(TP5203-01 · 03 · 05 · 06)', () => {
    /** 동기화 지점 — 잠금을 기다리는 요청이 n개가 될 때까지(고정 대기 없음, 10초 넘으면 실패) */
    const waitLocks = async (n: number) => {
      const until = Date.now() + 10_000;
      for (;;) {
        const r = await O('select count(*)::int n from pg_locks where not granted');
        if ((r.rows[0] as { n: number }).n >= n) return;
        if (Date.now() > until) throw new Error(`잠금 대기 ${n}개를 기다리다 시간 초과`);
        await new Promise((res) => setImmediate(res));
      }
    };
    const filesOf = async (id: unknown) => ((await O('select files from dbcat.previews where id = $1', [id])).rows[0] as { files: Array<{ key: string; sha256: string }> }).files;
    const onDisk = (key: string) => fs.existsSync(path.join(files, key));
    const save = (p: Reply, idem: string) => req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem });

    it('TP5203-06 판 저장 ‖ 버리기 — 미리보기 행 잠금으로 직렬화되어 한쪽만 성공(버리기 먼저 → 저장 404, 저장 먼저 → 버리기 404)', async () => {
      for (const first of ['discard', 'save'] as const) {
        const p = await upload('tda', three());
        expect(p.status).toBe(201);
        const n0 = await snapCount();
        const hold = await pg.owner.pool.connect();
        try {
          await hold.query('begin');
          await hold.query('select 1 from dbcat.previews where id = $1 for update', [p.body.id]);
          const a = first === 'discard' ? req('DELETE', `/dbcat/previews/${p.body.id}`, { who: 'tda' }) : save(p, `s-race-${first}`);
          await waitLocks(1);
          const b = first === 'discard' ? save(p, `s-race-${first}`) : req('DELETE', `/dbcat/previews/${p.body.id}`, { who: 'tda' });
          await waitLocks(2);
          await hold.query('commit');
          const [ra, rb] = await Promise.all([a, b]);
          const [s, d] = first === 'discard' ? [rb, ra] : [ra, rb];
          if (first === 'discard') {
            expect(d.status, JSON.stringify(d.body)).toBe(204);
            expect(s.status, JSON.stringify(s.body)).toBe(404);
            expect(await snapCount()).toBe(n0);
          } else {
            expect(s.status, JSON.stringify(s.body)).toBe(201);
            expect(d.status).toBe(404);
            expect(await snapCount()).toBe(n0 + 1);
          }
        } finally {
          hold.release();
        }
      }
    });

    it('TP5203-03 CSV를 읽는 중 원천 스키마가 바뀌면 새 스키마로 다시 판정하지 않고 결과를 버린다 — 409 DBCAT_PREVIEW_CHANGED · 미리보기 없음', async () => {
      const n0 = (await O('select count(*)::int n from dbcat.previews')).rows[0] as { n: number };
      const hold = await pg.owner.pool.connect();
      try {
        await hold.query('begin');
        await hold.query('select 1 from dbcat.sources where id = $1 for update', [SRC]);
        const up = upload('tda', three());
        await waitLocks(1); // 읽기 · 판정을 마치고 원천 잠금을 기다리는 중
        await hold.query("update dbcat.sources set schemas = '{RQMS,RQMS_HIST}' where id = $1", [SRC]);
        await hold.query('commit');
        const r = await up;
        expect(r.status, JSON.stringify(r.body)).toBe(409);
        expect(r.body).toMatchObject({ code: 'DBCAT_PREVIEW_CHANGED', detail: { preview: 'SRC-RQMS-OP|RQMS', current: 'SRC-RQMS-OP|RQMS|RQMS_HIST' } });
        expect((await O('select count(*)::int n from dbcat.previews')).rows[0]).toEqual(n0);
      } finally {
        hold.release();
        await O("update dbcat.sources set schemas = '{RQMS}' where id = $1", [SRC]);
      }
      expect((await upload('tda', three())).status).toBe(201);
    });

    it('TP5203-05 주기 정리 — 만료 미리보기를 지우고, 가리키는 곳(다른 미리보기 · 판 해시)이 없는 올린 파일만 지운다 · 버리기도 파일을 지운다', async () => {
      const u = (tag: string) => ({ name: 't.csv', data: `${T}RQMS,${tag},TABLE,,\n` });
      const rest = three().slice(1);
      const a = await upload('tda', [u('PURGE_1'), ...rest]);
      const b = await upload('tda', [u('PURGE_1'), { name: 't2.csv', data: `${T}RQMS,PURGE_2,TABLE,,\n` }, ...rest]);
      expect([a.status, b.status]).toEqual([201, 201]);
      const fa = await filesOf(a.body.id), fb = await filesOf(b.body.id);
      expect(fa[0]!.key).toBe(fb[0]!.key);
      for (const f of [...fa, ...fb]) expect(onDisk(f.key), f.key).toBe(true);
      await O("update dbcat.previews set expires_at = now() - interval '1 minute' where id = $1", [a.body.id]);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 0 });
      expect((await O('select 1 from dbcat.previews where id = $1', [a.body.id])).rowCount).toBe(0);
      expect(onDisk(fa[0]!.key)).toBe(true); // 아직 b가 가리킨다
      await O("update dbcat.previews set expires_at = now() - interval '1 minute' where id = $1", [b.body.id]);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 2 });
      expect([onDisk(fb[0]!.key), onDisk(fb[1]!.key)]).toEqual([false, false]);
      for (const f of fb.slice(2)) expect(onDisk(f.key), `판이 가리키는 ${f.key}`).toBe(true);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 0, files: 0 });
      // 버리기 — 지운 뒤 가리키는 곳이 없는 파일은 바로 지운다
      const c = await upload('tda', [u('PURGE_3'), ...rest]);
      const fc = await filesOf(c.body.id);
      expect((await req('DELETE', `/dbcat/previews/${c.body.id}`, { who: 'tda' })).status).toBe(204);
      expect(onDisk(fc[0]!.key)).toBe(false);
      expect(onDisk(fc[1]!.key)).toBe(true);
    });

    it('[TP5203-13] 두 파일 업로드와 주기 정리가 겹치면 업로드가 성공하고 사용 중인 파일의 정리는 다음 주기에 끝난다', async () => {
      const rows = [];
      for (const tag of ['ONE', 'TWO']) {
        const file = { name: `${tag}.csv`, data: `${T}RQMS,PURGE_LOCK_${tag},TABLE,,\n` };
        const preview = await upload('tda', [file]);
        expect(preview.status).toBe(201);
        const [stored] = await filesOf(preview.body.id);
        rows.push({ id: preview.body.id, key: stored!.key, file });
      }
      const [a, b] = rows.sort((x, y) => x.key.localeCompare(y.key)) as [typeof rows[number], typeof rows[number]];
      await O("update dbcat.previews set expires_at = now() - interval '1 minute' where id = $1", [a.id]);
      await O("update dbcat.previews set expires_at = now() - interval '2 minutes' where id = $1", [b.id]);

      let pending: Promise<Reply> | undefined;
      // B 행 삭제 직후에는 정리가 B 잠금을 쥔다. 업로드가 A를 잡고 B를 기다릴 때 정리를 계속한다.
      const hook = interleave(pg.pool, 'after', /delete from "dbcat"\."previews"/i, async () => {
        pending = upload('tda', [a.file, b.file]);
        await waitLocks(1);
      });
      const warn = vi.fn();
      try {
        const first = await purgeDbcatPreviews(pg.db, files, { log: { warn } });
        const uploaded = await pending;
        expect(hook.fired).toBe(true);
        expect(uploaded?.status, JSON.stringify(uploaded?.body)).toBe(201);
        expect(warn.mock.calls).toEqual([]);
        expect(first).toEqual({ previews: 1, files: 1 });
        expect((await O('select id from dbcat.previews where id in ($1, $2)', [a.id, b.id])).rows).toEqual([{ id: a.id }]);
        expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 0 });
        expect((await filesOf(uploaded!.body.id)).map((f) => f.key)).toEqual([a.key, b.key]);
        for (const row of rows) expect(fs.readFileSync(path.join(files, row.key), 'utf8')).toBe(row.file.data);
      } finally {
        hook.off();
        await pending;
      }
    });

    it('TP5203-11 dbcat 파일은 dbcat/ 키로만 — 모델 가져오기가 같은 파일(uploads/ 키)을 커밋 전에 쓰고 있어도 주기 정리 · 버리기가 지우지 않는다', async () => {
      const x = await xlsxOf(T);
      const sha = createHash('sha256').update(x).digest('hex');
      const at = new Date();
      const mk = `uploads/${at.getUTCFullYear()}/${String(at.getUTCMonth() + 1).padStart(2, '0')}/${sha}.xlsx`;
      // 모델 가져오기가 같은 내용을 불변 키로 옮겼고 아직 커밋 전(묶음 행 없음)
      fs.mkdirSync(path.dirname(path.join(files, mk)), { recursive: true });
      fs.writeFileSync(path.join(files, mk), x);
      const rest = three().slice(1);
      const a = await upload('tda', [{ name: 't.xlsx', data: x }, ...rest]);
      expect(a.status, JSON.stringify(a.body)).toBe(202);
      const fa = await filesOf(a.body.id);
      for (const f of fa) expect(f.key).toMatch(/^dbcat\/\d{4}\/\d{2}\/[0-9a-f]{64}\.(csv|xlsx)$/);
      expect(onDisk(fa[0]!.key)).toBe(true);
      await O("update dbcat.previews set expires_at = now() - interval '1 minute' where id = $1", [a.body.id]);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 1 });
      expect([onDisk(fa[0]!.key), onDisk(mk)]).toEqual([false, true]);
      // 버리기
      const b = await upload('tda', [{ name: 't.xlsx', data: x }, ...rest]);
      expect((await req('DELETE', `/dbcat/previews/${b.body.id}`, { who: 'tda' })).status).toBe(204);
      expect([onDisk(fa[0]!.key), onDisk(mk)]).toEqual([false, true]);
      // dbcat/ 밖 키를 가리키는 미리보기 행이 있어도 지우지 않는다(소유가 아닌 파일)
      const c = await upload('tda', [{ name: 't.xlsx', data: x }, ...rest]);
      await O("update dbcat.previews set files = jsonb_build_array(jsonb_build_object('name', 't.xlsx', 'size', 1, 'sha256', $2::text, 'key', $3::text)), expires_at = now() - interval '1 minute' where id = $1", [c.body.id, sha, mk]);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 0 });
      expect(onDisk(mk)).toBe(true);
    });

    it('TP5203-05 파일 삭제가 실패하면 미리보기 행을 남겨 다음 정리가 다시 찾는다(주기 정리 · 버리기)', async () => {
      const rest = three().slice(1);
      const failOnce = () => vi.spyOn(fs.promises, 'rm').mockRejectedValueOnce(Object.assign(new Error('EBUSY: 파일을 쓰는 중'), { code: 'EBUSY' }));
      const a = await upload('tda', [{ name: 't.csv', data: `${T}RQMS,RM_FAIL_1,TABLE,,\n` }, ...rest]);
      const fa = await filesOf(a.body.id);
      await O("update dbcat.previews set expires_at = now() - interval '1 minute' where id = $1", [a.body.id]);
      const rm = failOnce();
      try {
        expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 0, files: 0 });
      } finally { rm.mockRestore(); }
      expect((await O('select 1 from dbcat.previews where id = $1', [a.body.id])).rowCount).toBe(1);
      expect(onDisk(fa[0]!.key)).toBe(true);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 1 });
      expect(onDisk(fa[0]!.key)).toBe(false);
      // 버리기 — 사용자에게는 버려졌고(204 · 다시 404), 행은 만료로 남아 주기 정리가 파일을 지운다
      const c = await upload('tda', [{ name: 't.csv', data: `${T}RQMS,RM_FAIL_2,TABLE,,\n` }, ...rest]);
      const fc = await filesOf(c.body.id);
      const rm2 = failOnce();
      try {
        const d = await req('DELETE', `/dbcat/previews/${c.body.id}`, { who: 'tda' });
        expect(d.status, JSON.stringify(d.body)).toBe(204);
      } finally { rm2.mockRestore(); }
      expect((await req('GET', `/dbcat/previews/${c.body.id}`, { who: 'tda' })).status).toBe(404);
      expect((await req('DELETE', `/dbcat/previews/${c.body.id}`, { who: 'tda' })).status).toBe(404);
      expect(onDisk(fc[0]!.key)).toBe(true);
      expect((await O("select 1 from dbcat.previews where id = $1 and status = 'failed' and error_code = 'DBCAT_PREVIEW_DISCARDED' and expires_at > now()", [c.body.id])).rowCount).toBe(1);
      expect(await purgeDbcatPreviews(pg.db, files)).toEqual({ previews: 1, files: 1 });
      expect(onDisk(fc[0]!.key)).toBe(false);
    });

    it('TP5203-01 CAT-9 — 영구 삭제된 시스템의 보관 판은 C1 조회(이력 · 목록 · 상세 · 비교 · 미리보기)에서 막는다: 기관 전체 조회 404, 범위 밖 403', async () => {
      await O("insert into catalog.systems (code, name, dbms, schema_name) values ('GONE', '없앨시스템', 'Oracle', 'GONE')");
      expect((await req('POST', '/systems/GONE/dbcat/sources', { who: 'tadm', body: { env: '운영', schemas: ['GONE'] }, idem: 'k-gone' })).status).toBe(201);
      const g = three().map((f) => ({ name: f.name, data: f.data.replace(/RQMS/g, 'GONE') }));
      const p = await upload('tadm', g, 'p-gone-1', 'SRC-GONE-OP');
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      const s = await req('POST', '/dbcat/sources/SRC-GONE-OP/snapshots', { who: 'tadm', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-gone' });
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const p2 = await upload('tadm', g, 'p-gone-2', 'SRC-GONE-OP');
      const urls = ['/dbcat/sources/SRC-GONE-OP/snapshots', '/dbcat/snapshots/CAT-GONE-OP-1/tables', '/dbcat/snapshots/CAT-GONE-OP-1/table?schema=GONE&name=RQRM_M', '/dbcat/snapshots/CAT-GONE-OP-1/diff?from=CAT-GONE-OP-1'];
      for (const who of ['tadm', 'town']) for (const x of urls) expect((await req('GET', x, { who })).status, `${who} ${x}`).toBe(200);
      expect((await req('GET', `/dbcat/previews/${p2.body.id}`, { who: 'tadm' })).status).toBe(200);
      await O("delete from catalog.systems where code = 'GONE'");
      for (const who of ['tadm', 'town']) for (const x of urls) {
        const r = await req('GET', x, { who });
        expect(r.status, `${who} ${x}`).toBe(404);
        expect(r.body).toMatchObject({ code: 'NOT_FOUND' });
      }
      for (const x of urls) expect((await req('GET', x, { who: 'taud' })).body, x).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', `/dbcat/previews/${p2.body.id}`, { who: 'tadm' })).status).toBe(404);
      // 판은 지우지 않고 보관(CAT-9)
      expect((await O("select count(*)::int n from dbcat.snapshots where source_id = 'SRC-GONE-OP'")).rows[0]).toEqual({ n: 1 });
    });
  });

  describe('T-P5-413 — 판 저장의 미리보기 원천 불일치(951 P5A-4 · F-1710)', () => {
    it('같은 계정이 다른 원천에서 만든 미리보기로 저장하면 409 DBCAT_PREVIEW_CHANGED(detail = 지금 지문만) · 판 없음, 남의 미리보기는 404 유지', async () => {
      const src2 = await req('POST', '/systems/RQMS/dbcat/sources', { who: 'tadm', body: { env: '검증', schemas: ['RQMS'] }, idem: 'k-413' });
      expect(src2.status, JSON.stringify(src2.body)).toBe(201);
      const SRC2 = String(src2.body.id);
      const p = await upload('tda', three(), 'u-413', SRC2);
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      expect(p.body).toMatchObject({ sourceId: SRC2, status: 'ready', ok: true });
      const n0 = await snapCount();
      const a0 = await audits('DB 카탈로그 판 저장');
      const schemas = ((await req('GET', '/systems/RQMS/dbcat/sources', { who: 'tadm' })).body.items as J[]).find((x) => x.id === SRC)!.schemas as string[];
      const cur = [SRC, ...schemas].join('|');
      // 요청 지문을 지금 원천 지문에 맞춰도 미리보기의 원천이 다르면 막는다
      const s = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tda', body: { previewId: p.body.id, fingerprint: cur }, idem: 's-413' });
      expect(s.status, JSON.stringify(s.body)).toBe(409);
      expect(s.body).toMatchObject({ code: 'DBCAT_PREVIEW_CHANGED', detail: { fingerprint: cur } });
      // detail은 미리보기 쪽 원천을 드러내지 않는다
      expect(JSON.stringify(s.body)).not.toContain(SRC2);
      expect(await snapCount()).toBe(n0);
      expect(await audits('DB 카탈로그 판 저장')).toBe(a0);
      // 미리보기는 그대로 남아 제 원천에는 저장할 수 있다
      expect((await req('GET', `/dbcat/previews/${p.body.id}`, { who: 'tda' })).body).toMatchObject({ id: p.body.id, status: 'ready' });
      // 남의 미리보기는 원천이 같든 다르든 404(존재를 드러내지 않음)
      const other = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tadm', body: { previewId: p.body.id, fingerprint: cur }, idem: 's-413-o' });
      expect(other.status, JSON.stringify(other.body)).toBe(404);
      const other2 = await req('POST', `/dbcat/sources/${SRC2}/snapshots`, { who: 'tadm', body: { previewId: p.body.id, fingerprint: p.body.fingerprint }, idem: 's-413-o2' });
      expect(other2.status, JSON.stringify(other2.body)).toBe(404);
      // F-1712 — 남의 미리보기 = 없는 미리보기와 같은 본문(코드 · 문구 · detail · field 모두) — 존재를 드러내지 않는다
      const none = await req('POST', `/dbcat/sources/${SRC}/snapshots`, { who: 'tadm', body: { previewId: '00000000-0000-4000-8000-000000000000', fingerprint: cur }, idem: 's-413-none' });
      expect(none.status, JSON.stringify(none.body)).toBe(404);
      expect(none.body).toMatchObject({ code: 'NOT_FOUND' });
      expect(other.body).toEqual(none.body);
      expect(other2.body).toEqual(none.body);
      expect(await snapCount()).toBe(n0);
    });
  });

  describe('CAT-9 — 코드 예약 해제', () => {
    it('그 코드의 원천이 보관되어 있으면 예약을 풀지 않는다(409 DBCAT_CODE_HELD), 원천이 없는 코드는 풀린다', async () => {
      await O("insert into dbcat.sources (id, system_code, env, dbms, schemas) values ('SRC-OLDX-OP', 'OLDX', 'OP', 'Oracle', '{OLDX}')");
      await O("insert into catalog.reserved_system_codes (code, name) values ('OLDX', '옛 시스템'), ('NEWX', '빈 코드')");
      const held = await req('DELETE', '/system-codes/reserved/OLDX', { who: 'tadm' });
      expect(held.status, JSON.stringify(held.body)).toBe(409);
      expect(held.body).toMatchObject({ code: 'DBCAT_CODE_HELD', detail: { code: 'OLDX' } });
      expect((await O("select 1 from catalog.reserved_system_codes where code = 'OLDX'")).rowCount).toBe(1);
      expect(await audits('시스템 코드 예약 해제')).toBe(0);
      const ok = await req('DELETE', '/system-codes/reserved/NEWX', { who: 'tadm' });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(await audits('시스템 코드 예약 해제')).toBe(1);
    });
  });
});
