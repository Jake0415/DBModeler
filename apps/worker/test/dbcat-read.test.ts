import fs from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { schema } from '@neodb/db';
import type { JobSender } from '../src/jobs/registry.js';
import { createIntakeOutboxHandler, createIntakeReadJob } from '../src/intake/read-model-def.js';
import { createDbcatReadJob, DBCAT_READ_JOB, DBCAT_XLSX_LIMITS, enqueueDbcatPreview, readXlsxRows, runDbcatPreview } from '../src/dbcat/read-preview.js';
import { judgeFiles } from '../src/dbcat/judge.js';
import { createDbcatPurgeJob, DBCAT_PREVIEW_PURGE, DBCAT_PREVIEW_PURGE_CRON, fileLockName } from '../src/dbcat/purge.js';
import { tmpDir, writeBigBook, writeBook, writeZip } from './xlsx-helpers.js';

// T-P5-203 — DB 카탈로그 엑셀 읽기(worker): 첫 시트 → 행 배열(빈 칸 채움) · 행 상한(메모리 — 상한 + 1행만 모음) · 읽기 오류 · 엑셀 = CSV 같은 판정 · outbox 갈래 · 작업 정의.
const ID = '5c1e7a2b-9d40-4f6e-8a13-2b7c9e0d4f61';
const SRC = { id: 'SRC-RQMS-OP', dbms: 'Oracle' as const, schemas: ['RQMS'] };
const L = { ...DBCAT_XLSX_LIMITS, readMs: 30_000 };
const t = tmpDir('neodb-dbcat-');
afterAll(() => t.clean());

const T = [['SCHEMA_NAME', 'TABLE_NAME', 'TABLE_TYPE', 'COMMENTS'], ['RQMS', 'RQRM_M', 'TABLE', '요구사항'], ['RQMS', 'RQRM_D', 'TABLE', null]];
const C = [['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME', 'DATA_TYPE', 'DATA_LENGTH', 'NULLABLE', 'COMMENTS'], ['RQMS', 'RQRM_M', 1, 'RQ_ID', 'VARCHAR2', 20, 'N', null], ['RQMS', 'RQRM_D', 1, 'RQ_ID', 'VARCHAR2', 20, 'N', '번호']];
const K = [['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME', 'POSITION'], ['RQMS', 'RQRM_M', 'PK_RQRM_M', 'P', 'RQ_ID', 1]];
const csv = (rows: unknown[][]) => rows.map((r) => r.map((x) => (x == null ? '' : String(x))).join(',')).join('\n') + '\n';

describe('엑셀 읽기 — 첫 시트를 행 배열로', () => {
  it('첫 시트만 · 뒤쪽 빈 칸은 머리 칸 수까지 빈 글자로 채운다(칸 수 막음이 나지 않게)', async () => {
    const f = await writeBook(t.file(), { 테이블: T, 다른시트: [['X']] });
    const r = await readXlsxRows(f, { limits: L, rowsMax: 100 });
    expect('rows' in r).toBe(true);
    const rows = (r as { rows: Array<{ n: number; v: string[] }> }).rows;
    expect(rows.map((x) => x.n)).toEqual([1, 2, 3]);
    expect(rows[2]!.v).toEqual(['RQMS', 'RQRM_D', 'TABLE', '']);
  });

  it('엑셀 세 파일의 판정 = 같은 내용 CSV의 판정(domain dbcatParseRows — 막음 · 경고 · 수 · 판 행)', async () => {
    const xs = [];
    for (const [n, rows] of [['t.xlsx', T], ['c.xlsx', C], ['k.xlsx', K]] as const) {
      const r = await readXlsxRows(await writeBook(t.file(), { s: rows as unknown[][] }), { limits: L, rowsMax: 100 });
      xs.push({ name: n, size: 10, ...(r as object) });
    }
    const viaX = judgeFiles(xs, SRC);
    const viaC = judgeFiles([['t.xlsx', T], ['c.xlsx', C], ['k.xlsx', K]].map(([n, rows]) => ({ name: n as string, size: 10, text: csv(rows as unknown[][]) })), SRC);
    expect(viaX.result.ok).toBe(true);
    expect(viaX).toEqual(viaC);
    expect(viaX.result.counts).toEqual({ t: 2, c: 2, k: 1 });
  });

  it('행 상한(주입) — 상한 + 1행까지만 모으고 실제 행 수를 돌려준다 → 그 파일을 domain과 같은 글로 막는다', async () => {
    const f = await writeBigBook(t.file(), 'c', C[0]!, 25, (i) => ['RQMS', 'RQRM_M', i + 1, `C${i}`, 'VARCHAR2', 10, 'Y', null]);
    const r = (await readXlsxRows(f, { limits: L, rowsMax: 10 })) as { rows: unknown[]; over?: number };
    expect(r.rows.length).toBe(11); // 머리 + 10행(상한) + 넘는 1행은 모으지 않음 — 상한 + 1행까지
    expect(r.over).toBe(25);
    const ok = (await readXlsxRows(f, { limits: L, rowsMax: 25 })) as { rows: unknown[]; over?: number };
    expect(ok.over).toBeUndefined();
    expect(ok.rows.length).toBe(26);
    const j = judgeFiles([{ name: 'c.xlsx', size: 1, ...r }], SRC, 10);
    expect(j.result.blocks[0]).toBe('c.xlsx(컬럼): 데이터 행이 상한(10행)을 넘습니다 — 25행');
    expect(j.result.blocks.some((b) => b.startsWith('컬럼 파일이 없습니다'))).toBe(false);
  });

  it('엑셀이 아닌 zip · 깨진 파일은 그 파일을 읽지 못한 것으로(작업은 실패하지 않음)', async () => {
    const z = writeZip(t.file(), [{ name: 'hello.txt', data: 'x' }]);
    const r = await readXlsxRows(z, { limits: L, rowsMax: 10 });
    expect('err' in r).toBe(true);
    const j = judgeFiles([{ name: 'z.xlsx', size: 1, ...(r as { err: string }) }], SRC);
    expect(j.result.blocks[0]).toMatch(/^z\.xlsx: 읽지 못했습니다 — /);
  });
});

describe('outbox 갈래 · 작업 정의', () => {
  const sender = () => {
    const sent: Array<{ name: string; data: object; o: { singletonKey?: string } }> = [];
    const s: JobSender = { send: async (name, data, o) => { sent.push({ name, data, o }); return 'job'; } };
    return { s, sent };
  };
  const fakeDb = (status: string | null) => ({ select: () => ({ from: () => ({ where: async () => (status ? [{ status }] : []) }) }) }) as never;
  const ev = (payload: Record<string, unknown>) => ({ id: 1, bizKey: `dbcat:${ID}:read`, topic: 'intake.read', payload, attempt: 1 });

  it('intake.read { dbcatPreviewId } → 카탈로그 갈래로(엑셀 정의서 읽기 작업은 넣지 않음), id가 틀리면 던진다', async () => {
    const got: string[] = [];
    const { s, sent } = sender();
    const h = createIntakeOutboxHandler({ getSender: () => s, getDb: () => fakeDb('reading'), job: createIntakeReadJob(() => { throw new Error('x'); }), dbcat: async (id) => { got.push(id); } });
    await h(ev({ dbcatPreviewId: ID }), {});
    expect(got).toEqual([ID]);
    expect(sent).toEqual([]);
    await expect(h(ev({ dbcatPreviewId: 'x' }), {})).rejects.toThrow('카탈로그 미리보기 id');
    const noBranch = createIntakeOutboxHandler({ getSender: () => s, getDb: () => fakeDb('reading'), job: createIntakeReadJob(() => { throw new Error('x'); }) });
    await expect(noBranch(ev({ dbcatPreviewId: ID }), {})).rejects.toThrow('연결되지 않았습니다');
  });

  it('미리보기 주기 정리 작업 정의(TP5203-05) — 이름 · 10분 cron · 재시도 2', () => {
    const job = createDbcatPurgeJob(() => { throw new Error('x'); });
    expect(job).toMatchObject({ name: DBCAT_PREVIEW_PURGE, cron: DBCAT_PREVIEW_PURGE_CRON, retry: { limit: 2 } });
    expect(DBCAT_PREVIEW_PURGE_CRON).toBe('*/10 * * * *');
    expect(fileLockName('uploads/2026/12/a.csv')).toBe('dbcat.file:uploads/2026/12/a.csv');
  });

  it('reading인 미리보기만 읽기 작업을 넣는다(singletonKey = 미리보기 id) · 작업 정의(재시도 1 · 업무 키)', async () => {
    const job = createDbcatReadJob(() => { throw new Error('x'); });
    expect(job.name).toBe(DBCAT_READ_JOB);
    expect(job.retry).toMatchObject({ limit: 1, backoff: false });
    expect(job.dedupeKey!({ previewId: ID })).toBe(ID);
    expect(job.timeoutSec).toBeGreaterThan(DBCAT_XLSX_LIMITS.readMs / 1000);
    const { s, sent } = sender();
    await enqueueDbcatPreview(fakeDb('reading'), s, job, ID);
    expect(sent).toEqual([{ name: DBCAT_READ_JOB, data: { previewId: ID }, o: { singletonKey: ID } }]);
    for (const st of ['ready', 'failed', null]) {
      const x = sender();
      await enqueueDbcatPreview(fakeDb(st), x.s, job, ID);
      expect(x.sent).toEqual([]);
    }
  });

  it('읽기 작업 — 미리보기가 reading이 아니면(이미 읽음 · 버림) 아무것도 하지 않는다', async () => {
    for (const st of ['ready', null]) expect(await runDbcatPreview({ db: fakeDb(st), filesDir: t.dir }, ID)).toBe('skipped');
  });
});

describe('읽기 작업 — 결과 쓰기 · 실패 처리(가짜 DB)', () => {
  /** select(미리보기 · 원천) · update(set → where → returning) 흉내 — 쓴 값을 모은다 */
  /** schemas = 원천 스키마가 select마다 차례로 바뀌는 모양(읽기 시작 · 결과 쓰기 직전) — 미리보기 지문은 RQMS로 만든 것 */
  const fake = (files: Array<{ name: string; size: number; sha256: string; key: string }>, schemas: string[][] = [['RQMS']]) => {
    const sets: Array<Record<string, unknown>> = [];
    let k = 0;
    const src = () => [{ id: SRC.id, dbms: 'Oracle', schemas: schemas[Math.min(k++, schemas.length - 1)] }];
    const rows = (t: unknown) => (t === schema.dbcatPreviews ? [{ id: ID, status: 'reading', sourceId: SRC.id, fingerprint: 'SRC-RQMS-OP|RQMS', files }] : src());
    const db = {
      select: () => ({ from: (t: unknown) => ({ where: () => { const r = Promise.resolve().then(() => rows(t)); return Object.assign(r, { for: async () => r }); } }) }),
      update: () => ({ set: (v: Record<string, unknown>) => ({ where: () => { sets.push(v); return Object.assign(Promise.resolve([]), { returning: async () => [{ id: ID }] }); } }) }),
      transaction: async (fn: (tx: unknown) => unknown) => fn(db),
    } as Record<string, unknown>;
    return { db: db as never, sets };
  };
  const put = (key: string, text: string) => { const f = path.join(t.dir, key); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

  it('CSV · 엑셀 파일을 읽어 ready + 결과 · 판 행을 쓴다', async () => {
    put('uploads/2026/12/t.csv', csv(T));
    put('uploads/2026/12/k.csv', csv(K));
    const x = await writeBook(path.join(t.dir, 'uploads/2026/12/c.xlsx'), { c: C });
    expect(fs.existsSync(x)).toBe(true);
    const f = fake([{ name: 't.csv', size: 1, sha256: 'a', key: 'uploads/2026/12/t.csv' }, { name: 'c.xlsx', size: 1, sha256: 'b', key: 'uploads/2026/12/c.xlsx' }, { name: 'k.csv', size: 1, sha256: 'c', key: 'uploads/2026/12/k.csv' }]);
    expect(await runDbcatPreview({ db: f.db, filesDir: t.dir }, ID)).toBe('ready');
    expect(f.sets).toHaveLength(1);
    expect(f.sets[0]).toMatchObject({ status: 'ready', result: { ok: true, counts: { t: 2, c: 2, k: 1 }, kinds: { tables: 't.csv', columns: 'c.xlsx', cons: 'k.csv' } } });
  });

  it('R-04(TP5203-03) — 미리보기를 만든 뒤 원천 스키마가 바뀌었으면 읽지 않고 failed(DBCAT_PREVIEW_CHANGED), 읽는 중에 바뀌어도 결과를 버린다', async () => {
    put('uploads/2026/12/t2.csv', csv(T));
    const fl = [{ name: 't.csv', size: 1, sha256: 'a', key: 'uploads/2026/12/t2.csv' }];
    const before = fake(fl, [['RQMS', 'RQMS_HIST']]);
    expect(await runDbcatPreview({ db: before.db, filesDir: t.dir }, ID)).toBe('failed');
    expect(before.sets).toEqual([expect.objectContaining({ status: 'failed', errorCode: 'DBCAT_PREVIEW_CHANGED', result: { blocks: ['원천 스키마가 바뀌었습니다 — 파일을 다시 올리세요'] } })]);
    const during = fake(fl, [['RQMS'], ['RQMS', 'RQMS_HIST']]);
    expect(await runDbcatPreview({ db: during.db, filesDir: t.dir }, ID)).toBe('failed');
    expect(during.sets).toHaveLength(1);
    expect(during.sets[0]).toMatchObject({ status: 'failed', errorCode: 'DBCAT_PREVIEW_CHANGED' });
  });

  it('읽다가 예상 밖 오류 — 첫 시도는 던져 재시도, 마지막 시도면 failed(FILE_UNREADABLE · 다시 올리라는 막음)', async () => {
    const f = fake([{ name: 'gone.csv', size: 1, sha256: 'a', key: 'uploads/2026/12/none.csv' }]);
    await expect(runDbcatPreview({ db: f.db, filesDir: t.dir }, ID)).rejects.toThrow();
    expect(f.sets).toEqual([]);
    expect(await runDbcatPreview({ db: f.db, filesDir: t.dir }, ID, { lastTry: true })).toBe('failed');
    expect(f.sets[0]).toMatchObject({ status: 'failed', errorCode: 'FILE_UNREADABLE', result: { blocks: ['파일을 읽지 못했습니다 — 파일을 다시 올리세요'] } });
    const ac = new AbortController();
    ac.abort();
    const g = fake([{ name: 'gone.csv', size: 1, sha256: 'a', key: 'uploads/2026/12/none.csv' }]);
    expect(await runDbcatPreview({ db: g.db, filesDir: t.dir }, ID, { signal: ac.signal })).toBe('failed');
    expect(g.sets[0]).toMatchObject({ status: 'failed', errorCode: 'FILE_READ_TIMEOUT' });
  });
});
