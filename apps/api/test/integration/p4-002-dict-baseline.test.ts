import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { DICT_BASELINE_OUT_STATUS, type Role } from '@neodb/domain';
import { editSheet } from '../../src/dict-batch/dict-batch-files.js';
import { writeXlsx } from '../../src/dict-batch/xlsx-write.js';
import { runDictBatch } from '../../../worker/src/jobs/dict-batch.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-002 통합 — 엑셀 가져오기 기준본: 올리기 전 기준본 조회(GET /dict-baselines/latest — BH-excel-import-003 · F-1272) ·
// 기준본 범위 기록(dictBaselineScopeRecord) · applyScope(BH-excel-import-052 · F-1271 — 좁힌 기준본 밖 행은 st 'out'으로 목록 · 집계 · 계획에서 빼고 보정본에만).
// worker 판정까지 실제로 돌린다(runDictBatch).

type J = Record<string, unknown>;
const RW = schema.dictBatchRows, BT = schema.dictBatches;
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tmod2: ['modeler'] };

describe('통합: 엑셀 가져오기 기준본 · 범위(T-P4-002)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST', url: string, o: { who?: string; body?: unknown } = {}) {
    const res = await api.app.inject({ method, url: `/api/v1${url}`, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[o.who ?? 'tmod']! } });
    let body: J = {};
    try { body = res.json(); } catch { body = {}; }
    return { status: res.statusCode, body, headers: res.headers as J, raw: res.rawPayload };
  }
  async function upload(who: string, fields: Record<string, string>, file: { name: string; data: Buffer }) {
    const bd = `----neodb${Math.random().toString(16).slice(2)}`;
    const parts: Buffer[] = [];
    for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
    parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from('\r\n'), Buffer.from(`--${bd}--\r\n`));
    const res = await api.app.inject({ method: 'POST', url: '/api/v1/dict-batches', payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}`, 'idempotency-key': `u-${Math.random()}` }, cookies: { neodb_sid: ck[who]! } });
    expect(res.statusCode, res.body).toBe(202);
    return (res.json() as J).id as string;
  }
  async function exportWords(body: J): Promise<string> {
    const r = await req('POST', '/dict-exports', { body: { kind: 'word', ...body } });
    expect(r.status).toBe(200);
    return String(r.headers['x-baseline-id']);
  }
  const ver = async (id: string) => (await pg.db.select({ ver: schema.words.ver }).from(schema.words).where(eq(schema.words.id, id)))[0]!.ver;

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-p4002-'));
    process.env.FILES_DIR = files;
    process.env.DICT_ROW_SIG_KEY = 'it-sig-key';
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await pg.owner.db.insert(schema.words).values([
      { id: 'W-A', src: 'org', name: '고객', abbr: 'CUST', chosung: '' },
      { id: 'W-B', src: 'org', name: '번호', abbr: 'NO', chosung: '' },
      { id: 'W-C', src: 'org', name: '계좌', abbr: 'ACNT', chosung: '' },
    ] as never);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; delete process.env.DICT_ROW_SIG_KEY; });

  it('[BH-excel-import-003][F-1272] 올리기 전 기준본 — 내려받은 기록이 없으면 204, 있으면 내 가장 최근 하나(범위 이름 · 좁힘), 남의 기준본은 안 보임, kind 틀리면 400', async () => {
    const none = await req('GET', '/dict-baselines/latest?kind=word');
    expect(none.status).toBe(204);
    const bad = await req('GET', '/dict-baselines/latest?kind=entity');
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
    expect((await req('GET', '/dict-baselines/latest')).status).toBe(400);
    const whole = await exportWords({ scope: 'org' });
    const narrowed = await exportWords({ scope: 'org', q: '고객' });
    const got = await req('GET', '/dict-baselines/latest?kind=word');
    expect(got.status).toBe(200);
    expect(got.body).toEqual({ id: narrowed, kind: 'word', at: expect.any(String), by: 'tmod', byName: '시험 tmod', itemsN: 1, scopeLabel: '단어 · 검색 결과(고객)', narrowed: true });
    expect(narrowed).not.toBe(whole);
    // 기준본 기록 — 실제 적용 조건(applied)을 남긴다
    const [row] = await pg.db.select({ scope: schema.dictBaselines.scope }).from(schema.dictBaselines).where(eq(schema.dictBaselines.id, whole));
    expect(row!.scope).toMatchObject({ scope: 'org', applied: { q: null, ids: null } });
    // 다른 사람은 내 기준본을 보지 않는다
    expect((await req('GET', '/dict-baselines/latest?kind=word', { who: 'tmod2' })).status).toBe(204);
    expect((await req('GET', '/dict-baselines/latest?kind=term')).status).toBe(204);
  });

  it('[BH-excel-import-052][F-1271] applyScope — 좁힌 기준본 밖 행은 st out으로 남고 목록 · 집계 · 계획에서 빠지며 보정본에만 상태와 함께 있다 · 빠짐 판정은 범위 안에서만', async () => {
    const bl = await exportWords({ scope: 'org', q: '고객' });
    const sheet = editSheet('word', [
      { values: { name: '고객', abbr: 'CUST', eng: 'customer', desc: '설명 고침' }, id: 'W-A', ver: await ver('W-A') },
      { values: { name: '번호', abbr: 'NO', eng: '', desc: '범위 밖 고침' }, id: 'W-B', ver: await ver('W-B') },
      { values: { name: '새단어', abbr: 'NEWW', eng: 'new', desc: '' }, id: null, ver: null },
    ], bl);
    const id = await upload('tmod', { kind: 'word', baselineId: bl }, { name: '단어_범위.xlsx', data: writeXlsx([sheet]) });
    expect(await runDictBatch({ db: pg.db as never, filesDir: files, sigKey: 'it-sig-key' }, id)).toBe('ready');
    const saved = await pg.db.select({ n: RW.n, st: RW.st, itemId: RW.itemId, why: RW.why }).from(RW).where(eq(RW.batchId, id)).orderBy(RW.n);
    expect(saved.find((r) => r.itemId === 'W-B')).toMatchObject({ st: 'out', why: DICT_BASELINE_OUT_STATUS });
    // W-C(계좌)는 기준본 밖이라 ‘파일에서 빠짐’이 아니다
    expect(saved.filter((r) => r.st === 'missing')).toEqual([]);
    const got = await req('GET', `/dict-batches/${id}`);
    expect(got.status).toBe(200);
    const batch = got.body.batch as J & { counts: Record<string, number> };
    expect(batch).toMatchObject({ outOfScope: 1, baseline: { id: bl, narrowed: true, scopeLabel: '단어 · 검색 결과(고객)', itemsN: 1 } });
    expect(Object.values(batch.counts).reduce((a, b) => a + b, 0)).toBe(2);
    const rows = await req('GET', `/dict-batches/${id}/rows`);
    expect((rows.body.items as J[]).map((r) => r.itemId)).not.toContain('W-B');
    expect(rows.body.total).toBe(2);
    expect((await req('GET', `/dict-batches/${id}/rows?st=out`)).status).toBe(400);
    const plan = await req('GET', `/dict-batches/${id}/plan`);
    expect(plan.status, JSON.stringify(plan.body).slice(0, 300)).toBe(200);
    expect(JSON.stringify(plan.body.items)).not.toContain('W-B');
    const st = (await pg.db.select({ counts: BT.counts }).from(BT).where(eq(BT.id, id)))[0]!.counts as Record<string, number>;
    expect(st).not.toHaveProperty('out');
    // 보정본 — 범위 밖 행이 편집 시트에 파일 값 그대로 · 상태 시트에 안내와 함께
    const f = await req('GET', `/dict-batches/${id}/files/fixed`);
    expect(f.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(f.raw as never);
    const names = wb.worksheets.map((w) => w.name);
    expect(names).toContain('기준본 범위 밖');
    const out = wb.getWorksheet('기준본 범위 밖')!;
    expect(String(out.getRow(1).getCell(1).value)).toBe(`기준본 ${bl} 범위(단어 · 검색 결과(고객)) 밖 1행은 비교·신청에서 뺐습니다`);
    expect(String(out.getRow(3).getCell(2).value)).toBe(DICT_BASELINE_OUT_STATUS);
    const edit = wb.worksheets[0]!;
    const names1: string[] = [];
    edit.eachRow((r, i) => { if (i > 1) names1.push(String(r.getCell(1).value)); });
    expect(names1).toEqual(['고객', '번호', '새단어']);
  });

  it('[BH-excel-import-052] 좁히지 않은 기준본(기관 사전 전체)이면 범위 밖 행이 없다 — 기준본에 없는 항목은 빠짐으로', async () => {
    const bl = await exportWords({ scope: 'org' });
    const sheet = editSheet('word', [{ values: { name: '번호', abbr: 'NO', eng: '', desc: '고침' }, id: 'W-B', ver: await ver('W-B') }], bl);
    const id = await upload('tmod', { kind: 'word', baselineId: bl }, { name: '단어_전체.xlsx', data: writeXlsx([sheet]) });
    expect(await runDictBatch({ db: pg.db as never, filesDir: files, sigKey: 'it-sig-key' }, id)).toBe('ready');
    const saved = await pg.db.select({ st: RW.st, itemId: RW.itemId }).from(RW).where(and(eq(RW.batchId, id)));
    expect(saved.filter((r) => r.st === 'out')).toEqual([]);
    expect(saved.filter((r) => r.st === 'missing').map((r) => r.itemId).sort()).toEqual(['W-A', 'W-C']);
    expect((await req('GET', `/dict-batches/${id}`)).body.batch).toMatchObject({ outOfScope: 0, baseline: { id: bl, narrowed: false, scopeLabel: '단어 · 기관 사전 전체' } });
  });
});
