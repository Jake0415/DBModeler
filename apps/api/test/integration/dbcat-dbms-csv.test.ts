import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { expectFreeMemory } from './dbcat-dbms-shared.js';

// T-P5-211 — DB 카탈로그 CSV 표본 파일(e2e/fixtures/dbcat)을 실제 API(POST /dbcat/sources/{id}/previews — multipart)로 올려 검사 결과를 단언:
// 정상 · 깨진 따옴표 · 칸 수 다름 · 중복 머리 · CP949(확장 글자 ‘똠’ 포함), 그리고 T11 — 컬럼 50만 행 · 파일 합계 100MiB(시험 중 생성, 커밋하지 않음)의
// 상한 판정(50만 1행 · 100MiB + 1바이트 = 막음) · 경계 정확히(50만 행 · 100MiB)의 미리보기 · 판 저장 · 모델 비교 시간 측정(03-test-plan §3-1 ‘DB 카탈로그’ 행).
// 기본 시험(G4 vitest)에는 끼지 않는다 — 통합 설정으로 이 파일만 돈다.
// 실행: VITEST_MAX_FORKS=2 npx vitest run -c vitest.integration.config.ts apps/api/test/integration/dbcat-dbms-csv.test.ts
type J = Record<string, unknown>;
const FIX = fileURLToPath(new URL('../../../../e2e/fixtures/dbcat/', import.meta.url));
const fx = (p: string) => fs.readFileSync(path.join(FIX, p));
const SRC = 'SRC-RQMS-OP';
const ACCOUNTS: Record<string, Role[]> = { tadm: ['admin'], tda: ['da'] };
const normal = () => [
  { name: 'tables.csv', data: fx('normal/tables.csv') },
  { name: 'columns.csv', data: fx('normal/columns.csv') },
  { name: 'constraints.csv', data: fx('normal/constraints.csv') },
];
const swap = (name: string, data: Buffer) => normal().map((f) => (f.name === name ? { name, data } : f));

function multipart(files: Array<{ name: string; data: Buffer | string }>): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const f of files) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(f.data), Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}

/**
 * T11 표본 — 테이블 n개 × 컬럼 per개(= 컬럼 행 n·per) + 테이블마다 PK 한 줄. extra = 컬럼 파일에 더할 행 수(상한 넘김 확인).
 * pad = 컬럼 코멘트마다 덧붙일 글, lead = 첫 테이블 코멘트에 덧붙일 글(파일 합계 바이트를 맞출 때 — catalogOfBytes)
 */
function bigCatalog(n: number, per: number, extra = 0, pad = '', lead = ''): { tables: Buffer; columns: Buffer; cons: Buffer } {
  const T = ['SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS,NUM_ROWS,LAST_ANALYZED,PARTITIONED'];
  const C = ['SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,CHAR_USED,DATA_PRECISION,DATA_SCALE,NULLABLE,DATA_DEFAULT,COMMENTS'];
  const K = ['SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION,R_SCHEMA_NAME,R_TABLE_NAME,R_COLUMN_NAME,DELETE_RULE'];
  for (let i = 0; i < n; i++) {
    const t = `TB_${String(i).padStart(6, '0')}`;
    T.push(`RQMS,${t},TABLE,테이블 ${i}${i === 0 ? lead : ''},${i},2026-12-01,N`);
    for (let j = 1; j <= per; j++) C.push(j === 1 ? `RQMS,${t},1,ID,NUMBER,22,,10,0,N,,식별자${pad}` : `RQMS,${t},${j},COL_${j},VARCHAR2,100,C,,,Y,,컬럼 ${j}${pad}`);
    K.push(`RQMS,${t},PK_${t},P,ID,1,,,,`);
  }
  for (let e = 0; e < extra; e++) C.push(`RQMS,TB_000000,${per + 1 + e},X_${e},VARCHAR2,10,C,,,Y,,`);
  const b = (L: string[]) => Buffer.from(L.join('\n') + '\n', 'utf8');
  return { tables: b(T), columns: b(C), cons: b(K) };
}
const sumBytes = (c: { tables: Buffer; columns: Buffer; cons: Buffer }) => c.tables.length + c.columns.length + c.cons.length;
/** 파일 합계가 정확히 bytes인 T11 표본 — 컬럼 코멘트를 ASCII로 고르게 채우고 나머지는 첫 테이블 코멘트에(03-test-plan §3-1 ‘컬럼 50만 행 · 100MB(C1 계약)’) */
function catalogOfBytes(n: number, per: number, bytes: number): { tables: Buffer; columns: Buffer; cons: Buffer } {
  const rem = bytes - sumBytes(bigCatalog(n, per));
  if (rem < 0) throw new Error(`표본이 이미 ${bytes}바이트를 넘음`);
  const each = Math.floor(rem / (n * per));
  const c = bigCatalog(n, per, 0, 'x'.repeat(each), 'y'.repeat(rem - each * n * per));
  if (sumBytes(c) !== bytes) throw new Error(`표본 크기 ${sumBytes(c)} ≠ ${bytes}`);
  return c;
}
const MiB100 = 100 * 1024 * 1024;

describe('통합: DB 카탈로그 CSV 표본 올리기 검사 · T11 50만 컬럼 시간 측정(T-P5-211)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};
  let n = 0;

  async function req(method: 'GET' | 'POST', url: string, who: string, body?: unknown): Promise<Reply> {
    return api.call(method, `/api/v1${url}`, { cookie: ck[who], body, headers: method === 'POST' ? { 'idempotency-key': `k-${++n}`, 'x-neodb-actor': who } : undefined });
  }
  async function upload(list: Array<{ name: string; data: Buffer | string }>, who = 'tda'): Promise<Reply> {
    const m = multipart(list);
    const res = await api.app.inject({ method: 'POST', url: `/api/v1/dbcat/sources/${SRC}/previews`, payload: m.payload, headers: { ...m.headers, 'idempotency-key': `u-${++n}`, 'x-neodb-actor': who }, cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  const save = (p: Reply) => req('POST', `/dbcat/sources/${SRC}/snapshots`, 'tda', { previewId: p.body.id, fingerprint: p.body.fingerprint });

  beforeAll(async () => {
    expectFreeMemory(5);
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat-211-'));
    process.env.FILES_DIR = files;
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await seedCatalogDefaults(pg.owner.db);
    await pg.owner.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('RQMS', '요구사항관리', 'Oracle', 'RQMS')");
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      if (roles.includes('da')) await pg.owner.db.insert(schema.userSystems).values({ userId: id, systemCode: 'RQMS' });
      const r = await api.login(id, PW);
      expect(r.status, `${id} ${JSON.stringify(r.body)}`).toBe(200);
      ck[id] = r.cookie!;
    }
    const s = await req('POST', '/systems/RQMS/dbcat/sources', 'tadm', { env: '운영', schemas: ['RQMS'] });
    expect(s.status, JSON.stringify(s.body)).toBe(201);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; });

  describe('CSV 표본 → 올리기 검사', () => {
    it('정상(UTF-8 · 따옴표 안 쉼표 · "" · 여러 줄 값 · 구체화 뷰 · 같은 이름 FK 두 테이블) — 막음 없음, 판 저장', async () => {
      const p = await upload(normal());
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      expect(p.body).toMatchObject({ ok: true, blocks: [], counts: { t: 5, c: 9, k: 4 }, kinds: { tables: 'tables.csv', columns: 'columns.csv', cons: 'constraints.csv' } });
      const s = await save(p);
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const snap = (s.body.snapshot as J).id as string;
      const all = await req('GET', `/dbcat/snapshots/${snap}/tables`, 'tda');
      expect((all.body.items as J[]).find((x) => x.t === 'RQRM_M')).toMatchObject({ cm: '요구사항, 기본', rows: 10, cols: 3, pk: true });
      expect((all.body.items as J[]).find((x) => x.t === 'RQ_MV')).toMatchObject({ ty: 'MVIEW' });
      expect((all.body.items as J[]).find((x) => x.t === 'RQRM_H')).toMatchObject({ pt: 'Y' });
    });

    it('깨진 따옴표 — 막음: 연 따옴표가 닫히지 않은 줄 번호', async () => {
      const p = await upload(swap('columns.csv', fx('broken-quote/columns.csv')));
      expect(p.status).toBe(201);
      expect(p.body.ok).toBe(false);
      expect(p.body.blocks).toEqual(['columns.csv: CSV 형식 오류 — 3행에서 연 따옴표가 파일 끝까지 닫히지 않았습니다']);
      expect((await save(p)).body).toMatchObject({ code: 'DBCAT_BLOCKED' });
    });

    it('칸 수 다름 — 막음: 첫 줄 칸 수와 다른 행 번호 · 칸 수', async () => {
      const p = await upload(swap('columns.csv', fx('column-count/columns.csv')));
      expect(p.body.ok).toBe(false);
      expect(p.body.blocks).toEqual(['columns.csv: 칸 수가 첫 줄(8칸)과 다른 행 2개 — 3행(9칸), 4행(7칸)']);
    });

    it('중복 머리(대소문자만 다른 SCHEMA_NAME · schema_name) — 막음', async () => {
      const p = await upload(swap('tables.csv', fx('dup-header/tables.csv')));
      expect(p.body.ok).toBe(false);
      // 머리 중복은 종류 판별 전에 막혀 ‘테이블 파일이 없습니다’도 함께 나온다(깨진 따옴표는 첫 줄로 종류를 셈 — 메시지 정리는 followups 후보)
      expect(p.body.blocks).toContain('tables.csv: 첫 줄에 같은 열 이름이 두 번 이상 있습니다 — SCHEMA_NAME');
      expect((p.body.blocks as string[]).filter((b) => b.startsWith('columns.csv') || b.startsWith('constraints.csv'))).toEqual([]);
    });

    it('CP949(KS X 1001 · CRLF) — UTF-8이 아니면 CP949로 읽어 한글 주석이 그대로', async () => {
      const bytes = fx('cp949/columns.csv');
      expect(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes)).toThrow();
      const p = await upload(swap('columns.csv', bytes));
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      expect(p.body).toMatchObject({ ok: true, blocks: [], counts: { t: 5, c: 8, k: 4 } });
      const s = await save(p);
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const snap = (s.body.snapshot as J).id as string;
      const q = await req('GET', `/dbcat/snapshots/${snap}/tables?q=${encodeURIComponent('각하 결재')}`, 'tda');
      expect((q.body.items as J[]).map((x) => x.t)).toEqual(['RQRM_M']);
    });

    it('[TP5211-01] CP949 확장 글자(‘똠’ 8C 63) — UHC까지 바르게 풀어 원문 그대로 저장 · 검색(Node euc-kr 디코더는 UHC를 몰라 직접 푼다)', async () => {
      const bytes = fx('cp949-ext/columns.csv');
      expect(bytes.includes(Buffer.from([0x8c, 0x63]))).toBe(true);
      const p = await upload(swap('columns.csv', bytes));
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      expect(p.body).toMatchObject({ ok: true, blocks: [] });
      const s = await save(p);
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const snap = (s.body.snapshot as J).id as string;
      const q = await req('GET', `/dbcat/snapshots/${snap}/tables?q=${encodeURIComponent('똠방각하')}`, 'tda');
      expect((q.body.items as J[]).map((x) => x.t)).toEqual(['RQRM_M']);
      const d = await req('GET', `/dbcat/snapshots/${snap}/table?schema=RQMS&name=RQRM_M`, 'tda');
      expect(d.status, JSON.stringify(d.body).slice(0, 300)).toBe(200);
      expect(JSON.stringify(d.body)).toContain('요구 이름, 똠방각하');
    });
  });

  describe('T11 — 컬럼 50만 행 · 파일 합계 100MiB 경계', () => {
    it('상한 판정 — 컬럼 50만 1행은 막음(원본 데이터 행 수)', async () => {
      const big = bigCatalog(50_000, 10, 1);
      const p = await upload([{ name: 'tables.csv', data: big.tables }, { name: 'columns.csv', data: big.columns }, { name: 'constraints.csv', data: big.cons }]);
      expect(p.status, JSON.stringify(p.body).slice(0, 500)).toBe(201);
      expect(p.body.ok).toBe(false);
      expect((p.body.blocks as string[]).join('\n')).toMatch(/columns\.csv.*상한.*넘습니다.*500,001/);
    }, 600_000);

    it('[TP5211-02] 크기 상한 — 파일 합계 100MiB + 1바이트는 413 DBCAT_FILE_TOO_LARGE(읽기 전 · 읽는 중 모두)', async () => {
      const over = catalogOfBytes(50_000, 10, MiB100 + 1);
      const p = await upload([{ name: 'tables.csv', data: over.tables }, { name: 'columns.csv', data: over.columns }, { name: 'constraints.csv', data: over.cons }]);
      expect(p.status, JSON.stringify(p.body).slice(0, 500)).toBe(413);
      expect(p.body).toMatchObject({ code: 'DBCAT_FILE_TOO_LARGE' });
      // Content-Length가 상한 + 머리 여유(1MiB)를 넘으면 본문을 읽기 전에 막는다
      const far = Buffer.alloc(MiB100 + 2 * 1024 * 1024, 0x41);
      const q = await upload([{ name: 'columns.csv', data: far }]);
      expect(q.status, JSON.stringify(q.body).slice(0, 500)).toBe(413);
      expect(q.body).toMatchObject({ code: 'DBCAT_FILE_TOO_LARGE' });
    }, 600_000);

    it('[TP5211-02] 경계 정확히(컬럼 50만 행 · 파일 합계 100MiB) — 미리보기 · 판 저장 · 모델 비교가 끝나고 시간을 기록한다', async () => {
      const big = catalogOfBytes(50_000, 10, MiB100);
      expect(sumBytes(big)).toBe(MiB100);
      const mb = sumBytes(big) / 1024 / 1024;
      const t0 = performance.now();
      const p = await upload([{ name: 'tables.csv', data: big.tables }, { name: 'columns.csv', data: big.columns }, { name: 'constraints.csv', data: big.cons }]);
      const t1 = performance.now();
      expect(p.status, JSON.stringify(p.body).slice(0, 500)).toBe(201);
      expect(p.body).toMatchObject({ ok: true, blocks: [], counts: { t: 50_000, c: 500_000, k: 50_000 } });
      const s = await save(p);
      const t2 = performance.now();
      expect(s.status, JSON.stringify(s.body).slice(0, 500)).toBe(201);
      const snap = (s.body.snapshot as J).id as string;
      const m = await req('GET', `/dbcat/snapshots/${snap}/match`, 'tda');
      const t3 = performance.now();
      expect(m.status, JSON.stringify(m.body).slice(0, 500)).toBe(200);
      const list = await req('GET', `/dbcat/snapshots/${snap}/tables?q=TB_049999`, 'tda');
      const t4 = performance.now();
      expect((list.body.items as J[]).map((x) => x.t)).toEqual(['TB_049999']);
      const rec = { files_mb: +mb.toFixed(1), preview_ms: Math.round(t1 - t0), save_ms: Math.round(t2 - t1), match_ms: Math.round(t3 - t2), table_search_ms: Math.round(t4 - t3), total_ms: Math.round(t4 - t0) };
      console.log(`[T11 DB 카탈로그 50만 컬럼 · 100MiB] ${JSON.stringify(rec)}`);
      expect(rec.total_ms).toBeGreaterThan(0);
    }, 900_000);
  });
});
