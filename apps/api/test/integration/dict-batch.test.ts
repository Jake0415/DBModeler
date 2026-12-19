import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq, inArray, like, sql, type SQL } from 'drizzle-orm';
import { saveRulePolicy, schema } from '@neodb/db';
import { defaultPolicyBody, type DictRowValues, type Role } from '@neodb/domain';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import { changedSince, currentBasis, endedWaitDocs, judgeBatchRows, loadBatchJudge } from '../../src/dict-batch/dict-batch-ctx.js';
import { DictBatchService, batchToken } from '../../src/dict-batch/dict-batch.service.js';
import { countRows, freshMe, valueCols } from '../../src/dict-batch/dict-batch.sql.js';
import { runDictBatch } from '../../../worker/src/jobs/dict-batch.js';
import { releaseHoldsForDoc } from '../../../worker/src/jobs/dict-batch-holds.js';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-103 통합 — 사전 엑셀 일괄 API를 실제 DB(Testcontainers · 앱 계정)로: 올리기(multipart 20MB · 업로드 번호 · 불변 키 · outbox intake.read) →
// 읽기 결과(worker 102 몫 — 여기서는 worker가 저장하는 판정 행을 독립 픽스처로 넣는다. API 판정 함수를 부르지 않는다 — TP3103-09) → 행 쪽 · 보정 · 계획 → 신청(§13.4 한 트랜잭션 · 결재 문서 batch 칸) →
// 낡은 제출 409 · 결재 목록 · 상세 batch → DA · 최종 승인 반영 → 반영본 · 가이드 · 편집용 내려받기(기준본 · 행 서명).

type J = Record<string, unknown>;
/** worker 판정 행 픽스처(묶음 행 칸) */
type Fx = { v: DictRowValues; st: string; rule?: string; bad?: string; why?: string; old?: Record<string, string>; cands?: string[]; itemId?: string; itemVer?: number; doc?: string; word?: string; three?: Array<Record<string, string>> };
const nw = (v: DictRowValues): Fx => ({ v, st: 'new', why: '신규' });
const er = (v: DictRowValues, rule = 'D-DUPNAME', bad = 'name'): Fx => ({ v, st: 'err', rule, bad, why: '같은 이름' });
const BT = schema.dictBatches, RW = schema.dictBatchRows, D = schema.documents, I = schema.docItems, OB = schema.outboxEvents, AE = schema.auditEvents, BLI = schema.dictBaselineItems;
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tmod2: ['modeler'], tda: ['da'], town: ['owner'], tadm: ['admin'] };

function multipart(fields: Record<string, string>, file: { name: string; data: Buffer } | null): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  if (file) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${bd}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${bd}` } };
}
async function xlsxOf(head: string[], rows: string[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('목록');
  ws.addRow(head);
  for (const r of rows) ws.addRow(r);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('통합: 사전 엑셀 일괄 API(T-P3-103)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; idem?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  async function upload(who: string, fields: Record<string, string>, file: { name: string; data: Buffer } | null, idem = `u-${Math.random()}`): Promise<Reply> {
    const m = multipart(fields, file);
    const res = await api.app.inject({ method: 'POST', url: '/api/v1/dict-batches', payload: m.payload, headers: { ...m.headers, 'idempotency-key': idem }, cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as J, raw: res.body };
  }
  /**
   * worker 읽기(T-P3-102) 대신 — worker가 저장하는 판정 행(묶음 행 칸: 값 · 분류 · 규칙 · old · 후보 · 문서)을 시험이 직접 적은 독립 픽스처로 넣고 ready · counts · 토큰.
   * API 판정(loadBatchJudge · classifyDictRows)을 부르지 않는다(TP3103-09) — API 재판정(계획 · 신청)이 픽스처와 다르면 계획 blocks · 신청 409로 드러난다.
   */
  async function fakeRead(id: string, rows: Fx[]): Promise<number> {
    const [b] = await pg.db.select().from(BT).where(eq(BT.id, id));
    await pg.db.delete(RW).where(eq(RW.batchId, id));
    await pg.db.insert(RW).values(rows.map((x, i) => ({
      batchId: id, n: i + 1, r: i + 2, ...valueCols(x.v), st: x.st as 'new', rule: x.rule ?? null, bad: x.bad ?? null, why: x.why ?? '', old: x.old ?? null,
      cands: x.cands ?? null, itemId: x.itemId ?? null, itemVer: x.itemVer ?? null, doc: x.doc ?? null, word: x.word ?? null, three: x.three ?? null,
    })));
    const basis = await currentBasis(pg.db);
    const rev = Number(b!.rev) + 1;
    await pg.db.update(BT).set({ status: 'ready', rowsTotal: rows.length, rowsDone: rows.length, counts: await countRows(pg.db, id), checkVer: basis.checkVer, dictRev: basis.dictRev, token: batchToken(b!, basis), rev }).where(eq(BT.id, id));
    return rev;
  }
  async function readyBatch(who: string, kind: string, rows: Fx[]): Promise<{ id: string; no: string; rev: number }> {
    const u = await upload(who, { kind }, { name: `${kind}_일괄.xlsx`, data: await xlsxOf(['이름'], [['x']]) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    return { id: u.body.id as string, no: u.body.no as string, rev: await fakeRead(u.body.id as string, rows) };
  }
  const rowsOf = async (id: string, q = '') => (await req('GET', `/dict-batches/${id}/rows${q}`, { who: 'tmod' })).body as { items: Array<J & { n: number; st: string; values: J }>; nextCursor: string | null; total: number };
  const W = (id: string, name: string, abbr: string, o: J = {}) => pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, chosung: '', ...o } as never);

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-files-'));
    process.env.FILES_DIR = files;
    process.env.DICT_ROW_SIG_KEY = 'it-sig-key';
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
    await W('W-1', '고객', 'CUST');
    await W('W-2', '번호', 'NO', { isFormat: true });
    await pg.owner.db.insert(schema.domains).values({ id: 'D-1', src: 'org', name: '번호V20', chosung: '', dataType: 'V' } as never);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; delete process.env.DICT_ROW_SIG_KEY; });

  it('[T-P3-103][MD-08] 올리기 — 202 · 업로드 번호 · 불변 키 · outbox intake.read(dictBatchId · dictbatch:<id>:read:1) · 감사, 형식 · 크기 · 종류 오류', async () => {
    const data = await xlsxOf(['단어명', '영문약어명', '영문명'], [['주소', 'ADDR', 'address']]);
    const u = await upload('tmod', { kind: 'word' }, { name: '../단어_1차.xlsx', data });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    expect(u.body).toMatchObject({ kind: 'word', mode: 'roundtrip', status: 'reading', state: '검증 중', fileName: '단어_1차.xlsx', fileBytes: data.length, fileType: 'xlsx', rev: 1, by: 'tmod', byName: '시험 tmod', docs: [] });
    expect(u.body.no).toMatch(/^UP-\d{4}-\d{4,}$/);
    expect(u.headers.etag).toBe('1');
    const id = u.body.id as string;
    const [row] = await pg.db.select().from(BT).where(eq(BT.id, id));
    expect(row!.fileKey).toMatch(/^uploads\/\d{4}\/\d{2}\/[0-9a-f]{64}\.xlsx$/);
    expect(fs.existsSync(path.join(files, row!.fileKey))).toBe(true);
    const [ob] = await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${id}:read:1`));
    expect(ob).toMatchObject({ topic: 'intake.read', payload: { dictBatchId: id } });
    expect((await pg.db.select({ act: AE.act }).from(AE).where(like(AE.target, `%${u.body.no as string}%`))).map((a) => a.act)).toEqual(['엑셀 일괄 올리기']);
    // 업로드 번호는 시퀀스 — 다음 업로드는 더 큰 번호
    const u2 = await upload('tmod', { kind: 'term' }, { name: 'a.csv', data: Buffer.from('용어명,도메인명\n고객번호,번호V20\n') });
    expect(u2.status, JSON.stringify(u2.body)).toBe(202);
    expect(Number(String(u2.body.no).split('-')[2])).toBeGreaterThan(Number(String(u.body.no).split('-')[2]));
    expect(u2.body).toMatchObject({ fileType: 'csv', encoding: 'utf8' });
    // 형식 · 종류
    expect((await upload('tmod', { kind: 'word' }, { name: 'a.txt', data: Buffer.from('x') })).body).toMatchObject({ code: 'VALIDATION_FILE_TYPE', field: 'file' });
    expect((await upload('tmod', { kind: 'word' }, { name: 'a.xlsx', data: Buffer.from('not zip') })).body).toMatchObject({ code: 'VALIDATION_FILE_TYPE' });
    expect((await upload('tmod', {}, { name: 'a.xlsx', data })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'kind' });
    expect((await upload('tmod', { kind: 'entity' }, { name: 'a.xlsx', data })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
    expect((await upload('tmod', { kind: 'word', baselineId: 'BL-20260101-0000' }, { name: 'a.xlsx', data })).body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('[T-P3-103][F-1545] 올리기 멱등 — 묶음이 커밋되는 순간 같은 키의 끝남 기록도 함께 커밋(업무 뒤 기록 전에 죽어도 같은 키로 묶음이 하나 더 생기지 않음) · 같은 키 재시도 = 같은 묶음', async () => {
    const data = await xlsxOf(['단어명', '영문약어명', '영문명'], [['주소', 'ADDR', 'address']]);
    const idem = `u-f1545-${Math.random()}`;
    let atCommit: string | null = null;
    // 업무 트랜잭션(묶음 insert) 안에서 다음 commit 직후 — 응답 전 · 인터셉터의 끝남 기록 전 — 다른 연결에서 본 키 상태
    const outer = api.interleave('before', /insert into "intake"\."dict_batches"/i, async () => {
      api.interleave('after', /^\s*commit\b/i, async () => {
        atCommit = (await pg.owner.pool.query<{ state: string }>('select state from api.idempotency_keys where key = $1', [idem])).rows[0]?.state ?? 'none';
      });
    });
    const u = await upload('tmod', { kind: 'word' }, { name: 'f1545.xlsx', data }, idem);
    outer.off();
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    expect(atCommit).toBe('done');
    const again = await upload('tmod', { kind: 'word' }, { name: 'f1545.xlsx', data }, idem);
    expect([again.status, again.body.id, again.headers.etag]).toEqual([202, u.body.id, '1']);
    expect((await pg.db.select({ id: BT.id }).from(BT).where(eq(BT.fileName, 'f1545.xlsx'))).length).toBe(1);
  });

  it('[T-P3-103][F-1211] 보정본 숨김 열(항목 ID · 버전) — 코드값 행의 코드 칸을 다른 코드로 바꿔도 파일 값 그대로(처음 고칠 때의 값 · 두 번 바꿔도) · 변경점 시트에 내부 표시가 나오지 않는다', async () => {
    const b = await readyBatch('tmod', 'code', [{ v: { grp: '원래코드F1211', v: '01', nm: '하나', ord: '1' } as DictRowValues, st: 'err', rule: 'C-NOGRP', bad: 'grp', why: '없는 코드', itemId: 'C-F1211', itemVer: 3 }]);
    const f1 = await fixNow(b.id, 'cell', [{ n: 1, values: { grp: '새코드F1211' } }]);
    expect(f1.body.skipped).toEqual([]);
    await fixNow(b.id, 'cell', [{ n: 1, values: { grp: '또새코드F1211' } }]);
    const [row] = await pg.db.select().from(RW).where(eq(RW.batchId, b.id));
    expect(row!.itemId).not.toBe('C-F1211'); // 행의 항목 ID는 판정이 바꾼다(코드값 판정은 그룹으로) — 숨김 열만 파일 값
    const res = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${b.id}/files/fixed`, cookies: { neodb_sid: ck.tmod! } });
    expect(res.statusCode, res.body).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.rawPayload as never);
    const ws = wb.worksheets[0]!;
    const head = (ws.getRow(1).values as unknown[]).map((x) => String(x ?? ''));
    const at = (k: string) => head.indexOf(k);
    const idCol = at('항목 ID'), verCol = at('버전'); // domain HIDDEN_LABELS
    expect([idCol > 0, verCol > 0]).toEqual([true, true]);
    expect([ws.getRow(2).getCell(idCol).text, ws.getRow(2).getCell(verCol).text]).toEqual(['C-F1211', '3']);
    const changes = wb.getWorksheet('변경점')!;
    const cells: string[] = [];
    changes.eachRow((r) => r.eachCell((c) => cells.push(c.text)));
    expect(cells.join('|')).not.toMatch(/@/);
    expect(cells).toContain('원래코드F1211');
  });

  it('[T-P3-103][ST-R04] 20MB 상한 — 앱 전역 10MiB와 따로: 12MB CSV는 받고 20MB 넘으면 413', async () => {
    const line = '고객번호,번호V20,설명입니다\n';
    const big = Buffer.from(line.repeat(Math.ceil((12 * 1024 * 1024) / Buffer.byteLength(line))));
    const ok = await upload('tmod', { kind: 'term' }, { name: 'big.csv', data: big });
    expect(ok.status, JSON.stringify(ok.body).slice(0, 300)).toBe(202);
    const over = Buffer.alloc(20 * 1024 * 1024 + 10, 0x41);
    const r = await upload('tmod', { kind: 'term' }, { name: 'over.csv', data: over });
    expect(r.status).toBe(413);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FILE_TOO_LARGE', field: 'file' });
    expect(fs.readdirSync(path.join(files, 'tmp'))).toEqual([]);
  });

  it('[T-P3-103][MD-38] 묶음 · 행 쪽(키셋 · 분류 · 검색) · 남의 묶음 404 · excel.viewall(DA) 보기 · who=all 403', async () => {
    const { id } = await readyBatch('tmod', 'word', [
      nw({ name: '주문', abbr: 'ORD', eng: 'order' }), nw({ name: '상품', abbr: 'PRD', eng: 'product' }), er({ name: '고객', abbr: 'CSTM', eng: 'customer' }), nw({ name: '배송', abbr: 'DLV', eng: 'delivery' }),
    ]);
    const g = await req('GET', `/dict-batches/${id}`, { who: 'tmod' });
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(g.body).toMatchObject({ batch: { status: 'ready', state: '임시 저장', progress: 100, rowsTotal: 4 }, stale: null });
    const p1 = await rowsOf(id, '?limit=2');
    expect(p1.items.map((r) => r.n)).toEqual([1, 2]);
    expect(p1.total).toBe(4);
    const p2 = await rowsOf(id, `?limit=2&cursor=${p1.nextCursor}`);
    expect(p2.items.map((r) => r.n)).toEqual([3, 4]);
    expect(p2.nextCursor).toBeNull();
    // 고객은 사전에 있음 → 같은 이름 막음(오류)
    const errs = await rowsOf(id, '?st=err');
    expect(errs.items.map((r) => r.values.name)).toEqual(['고객']);
    expect((await rowsOf(id, '?q=%EB%B0%B0')).items.map((r) => r.values.name)).toEqual(['배송']);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod2' })).body).toMatchObject({ code: 'NOT_FOUND' });
    expect((await req('GET', `/dict-batches/${id}/rows`, { who: 'tmod2' })).status).toBe(404);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tda' })).status).toBe(200);
    // [A-2 · T-P3-055] 보기(excel.viewall)로는 남의 묶음 열 매핑을 저장할 수 없다 — 다른 쓰기처럼 404, 묶음은 그대로
    const seen = (await req('GET', `/dict-batches/${id}`, { who: 'tda' })).body.batch as J;
    const mpOther = await req('PUT', `/dict-batches/${id}/mapping`, { who: 'tda', ifMatch: seen.rev as number, body: { overrides: {} } });
    expect([mpOther.status, mpOther.body.code]).toEqual([404, 'NOT_FOUND']);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch).toMatchObject({ rev: seen.rev, status: seen.status });
    expect((await req('GET', '/dict-batches?who=all', { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN' });
    const all = await req('GET', '/dict-batches?who=all&limit=200', { who: 'tda' });
    expect((all.body.items as J[]).some((b) => b.id === id)).toBe(true);
    const mine = await req('GET', '/dict-batches?kind=word', { who: 'tmod' });
    expect((mine.body.items as J[]).every((b) => b.by === 'tmod' && b.kind === 'word')).toBe(true);
    expect((await req('GET', `/dict-batches/${id}/rows?st=nope`, { who: 'tmod' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });

  it('[T-P3-103][MD-38] 보정 — 미리보기(저장 없음) · 저장(fix_rev · fixed · counts) · 찾아 바꾸기 서버 검증(규칙에 안 맞으면 건너뜀) · 403 · 404 · 409', async () => {
    const { id, rev } = await readyBatch('tmod', 'word', [er({ name: '고객', abbr: 'CSTM', eng: 'customer' }), nw({ name: '지역', abbr: 'RGN', eng: 'region' })]);
    expect((await rowsOf(id)).items[0]).toMatchObject({ st: 'err' });
    const body = { source: 'cell', edits: [{ n: 1, values: { name: '고객등급', abbr: 'CUSTGR' } }] };
    const pv = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { ...body, preview: true } });
    expect(pv.status, JSON.stringify(pv.body)).toBe(200);
    expect(pv.body).toMatchObject({ rev, rows: [{ n: 1, st: 'new', values: { name: '고객등급', abbr: 'CUSTGR' }, fixed: { name: '고객', abbr: 'CSTM' } }], skipped: [] });
    expect((await rowsOf(id)).items[0]).toMatchObject({ st: 'err', values: { name: '고객' } });
    const sv = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body });
    expect(sv.status, JSON.stringify(sv.body)).toBe(200);
    expect(sv.body).toMatchObject({ rev: rev + 1, fixRev: 1, counts: { new: 2, err: 0 } });
    expect(sv.headers.etag).toBe(String(rev + 1));
    expect((await rowsOf(id)).items[0]).toMatchObject({ st: 'new', values: { name: '고객등급' }, fixed: { name: '고객', abbr: 'CSTM' } });
    // 찾아 바꾸기 — 바꾼 뒤 약어가 규칙에 맞지 않으면 그 행은 건너뜀(저장 안 함)
    const rp = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev + 1, body: { source: 'replace', edits: [{ n: 2, values: { abbr: 'r g n' } }] } });
    expect(rp.status, JSON.stringify(rp.body)).toBe(200);
    expect(rp.body.skipped).toEqual([expect.objectContaining({ n: 2 })]);
    expect((await rowsOf(id)).items[1]).toMatchObject({ values: { abbr: 'RGN' } });
    // 낡은 rev · 남의 묶음 · 신청 권한 없음 · 형식
    expect((await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: 1, body })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
    expect((await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod2', ifMatch: rev + 2, body })).body).toMatchObject({ code: 'NOT_FOUND' });
    expect((await req('POST', `/dict-batches/${id}/fixes`, { who: 'tadm', ifMatch: rev + 2, body })).body).toMatchObject({ code: 'FORBIDDEN' });
    expect((await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev + 2, body: { source: 'cell', edits: [{ n: 1, values: { zzz: 'x' } }] } })).body).toMatchObject({ code: 'VALIDATION_FORMAT' });
    // 열 매핑 — 다시 읽기(outbox · 행 지움)
    const mp = await req('PUT', `/dict-batches/${id}/mapping`, { who: 'tmod', ifMatch: rev + 2, body: { overrides: { 0: 'name', 3: null } } });
    expect(mp.status, JSON.stringify(mp.body)).toBe(202);
    expect(mp.body).toMatchObject({ status: 'reading', rev: rev + 3 });
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${id}:read:${rev + 3}`))).length).toBe(1);
    expect((await req('PUT', `/dict-batches/${id}/mapping`, { who: 'tmod', ifMatch: rev + 3, body: { overrides: { 0: 'nope' } } })).body).toMatchObject({ code: 'VALIDATION_FORMAT' });
  });

  it('[T-P3-103][MD-09][TP3101-02] 용어 분해 후보 — 고른 분해(parts)가 계획 · 결재 항목 · doc_items까지 가고 결재 재검사가 막지 않는다', async () => {
    await W('W-3', '고객번', 'CSTB');
    await W('W-4', '호', 'HO');
    const { id, rev } = await readyBatch('tmod', 'term', [{ v: { name: '고객번호', dom: '번호V20', desc: '고객 식별 번호' }, st: 'pick', why: '분해 후보 2개(MD-09)', cands: ['고객번+호 · CSTB_HO', '고객+번호 · CUST_NO'] }]);
    const r0 = (await rowsOf(id)).items[0]!;
    expect(r0.st).toBe('pick');
    const cands = r0.cands as string[];
    const pick = cands.findIndex((c) => c.startsWith('고객+번호'));
    expect(pick).toBeGreaterThanOrEqual(0);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'pick', edits: [{ n: 1, pick }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    expect(fx.body.rows).toEqual([expect.objectContaining({ st: 'pick', pick })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    expect(plan.body).toMatchObject({ sub: { pick: 1 }, blocks: [], items: [{ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', parts: ['고객', '번호'], rows: [2] }] });
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev + 1, idem: `s-${id}`, body: { token: plan.body.token, why: '용어 일괄', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    const docId = (sb.body.docs as J[])[0]!.id as string;
    const [it0] = await pg.db.select().from(I).where(eq(I.docId, docId));
    expect(it0).toMatchObject({ name: '고객번호', abbr: 'CUST_NO', after: expect.objectContaining({ parts: ['고객', '번호'], dom: '번호V20', description: '고객 식별 번호' }) });
    // 결재 상세 조회 재검사 — 같은 분해라 막음 없음
    const dt = await req('GET', `/approvals/${docId}`, { who: 'tda' });
    expect(dt.status, JSON.stringify(dt.body)).toBe(200);
    const probs = ((dt.body.recheck as { items: Array<{ key: string; problems: Array<{ lvl: string }> }> }).items.find((x) => x.key === 'r2')?.problems ?? []);
    expect(probs.filter((p) => p.lvl === 'block')).toEqual([]);
  });

  it('[T-P3-103][§13.4][F-979] 신청 — 토큰(보정 뒤 fix · 사전 바뀜 dict 409 DICT_BATCH_CHANGED) · 한 트랜잭션 문서(batch_id · part 0 · key · 제목) · 결재함 batch 칸 · 반영 · 반영본', async () => {
    const { id, no, rev } = await readyBatch('tmod', 'word', [nw({ name: '계약', abbr: 'CNTR', eng: 'contract' }), er({ name: '고객', abbr: 'CSTM', eng: 'customer' }), nw({ name: '지점', abbr: 'BRNC', eng: 'branch' })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { new: 2, ex: 1 }, blocks: [] });
    expect((plan.body.items as J[]).map((x) => x.name)).toEqual(['계약', '지점']);
    // 계획 뒤 보정 저장 → 토큰 다름(what fix)
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'cell', edits: [{ n: 3, values: { eng: 'branch office' } }] } });
    expect(fx.status).toBe(200);
    const stale1 = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev + 1, idem: `a-${id}`, body: { token: plan.body.token, why: '단어 일괄', ackWarn: true } });
    expect(stale1.status).toBe(409);
    expect(stale1.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', message: '신청하지 않았습니다. 검증한 뒤 기준이 바뀌었습니다. [다시 검증]한 뒤 신청하세요', detail: { what: 'fix', rows: [] } });
    // 사전이 바뀜(judge_gens dict 세대) → what dict · from/to · GET stale 배너
    const before = await currentBasis(pg.db);
    await pg.owner.db.update(schema.words).set({ description: '바뀜' } as never).where(eq(schema.words.id, 'W-1'));
    const after = await currentBasis(pg.db);
    expect(after.dictRev).toBeGreaterThan(before.dictRev);
    const detailStale = (await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.stale;
    expect(detailStale).toMatchObject({ what: 'dict' });
    // [BH-uploads-011] 목록도 상세와 같은 판정(F-1025) — 새로 검증한 묶음은 null, 묶음마다 세대를 다시 읽지 않는다
    const fresh = await readyBatch('tmod', 'word', [nw({ name: '목록새것', abbr: 'LSTN', eng: 'fresh' })]);
    const listed = (await req('GET', '/dict-batches?limit=100', { who: 'tmod' })).body.items as J[];
    const of = (x: string) => listed.find((i) => i.id === x)!;
    expect(of(id).stale).toEqual(detailStale);
    expect(of(fresh.id).stale).toBeNull();
    for (const i of listed) expect(i.status === 'ready' || i.stale === null, String(i.id)).toBe(true);
    const plan2 = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect((plan2.body.blocks as string[]).length).toBe(1);
    const stale2 = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev + 1, idem: `b-${id}`, body: { token: plan2.body.token, why: '단어 일괄', ackWarn: true } });
    expect(stale2.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', from: before.dictRev, to: after.dictRev, rows: [2] } }); // 2행(고객)이 짝지은 W-1이 검증 뒤 바뀜(TP3103-R1-04)
    // 다시 검증 → reading + outbox, 읽기 결과(worker 몫)를 채운 뒤 신청
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, { who: 'tmod', ifMatch: rev + 1, idem: `r-${id}`, body: {} });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body).toMatchObject({ status: 'reading', rev: rev + 2 });
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${id}:read:${rev + 2}`))).length).toBe(1);
    const rev2 = await fakeRead(id, [nw({ name: '계약', abbr: 'CNTR', eng: 'contract' }), er({ name: '고객', abbr: 'CSTM', eng: 'customer' }), nw({ name: '지점', abbr: 'BRNC', eng: 'branch office' })]);
    const plan3 = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan3.body.blocks).toEqual([]);
    expect((await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod2', ifMatch: rev2, idem: `c-${id}`, body: { token: plan3.body.token, why: '남의 것', ackWarn: true } })).body).toMatchObject({ code: 'NOT_FOUND' });
    expect((await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev2, idem: `d-${id}`, body: { token: plan3.body.token, why: ' ', ackWarn: true } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev2, idem: `e-${id}`, body: { token: plan3.body.token, why: '단어 일괄 신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    expect(sb.body).toMatchObject({ batch: { status: 'submitted', state: '신청됨', rev: rev2 + 1 } });
    const docs = sb.body.docs as Array<J & { id: string }>;
    expect(docs).toEqual([{ id: docs[0]!.id, step: 'da', title: `엑셀 일괄 — 단어 2건 (${no})`, part: 0, n: 2, sub: { new: 2, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 1 } }]);
    const [doc] = await pg.db.select().from(D).where(eq(D.id, docs[0]!.id));
    expect(doc).toMatchObject({ type: 'dict', batchId: id, batchPart: 0, key: `dict:batch:${no}:0`, why: '단어 일괄 신청', req: 'tmod' });
    expect((await pg.db.select().from(schema.itemReservations).where(eq(schema.itemReservations.docId, doc!.id))).length).toBe(2);
    // 같은 묶음 다시 신청 → 409(상태)
    expect((await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev2 + 1, idem: `f-${id}`, body: { token: plan3.body.token, why: 'x', ackWarn: true } })).body).toMatchObject({ code: 'CONFLICT_STATE' });
    // 결재함 목록 · 상세 batch 칸(ApprovalBatchRef)
    const ref = { id, no, part: 0, kind: 'word', fileName: 'word_일괄.xlsx', sub: { new: 2, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 1 } };
    const list = await req('GET', '/approvals?box=all&limit=50', { who: 'tda' });
    expect(list.status, JSON.stringify(list.body)).toBe(200);
    expect((list.body.items as J[]).find((x) => x.id === doc!.id)).toMatchObject({ batch: ref });
    const dt = await req('GET', `/approvals/${doc!.id}`, { who: 'tda' });
    expect(dt.body).toMatchObject({ batch: { ...ref, baselineId: null }, n: 2 });
    // [BH-approvals-075] 기준본 번호(T-P3-052)
    await pg.owner.db.insert(schema.dictBaselines).values({ id: 'BL-20260101-0905', kind: 'word', by: 'tmod', fileName: '단어.xlsx' });
    await pg.owner.db.update(BT).set({ baselineId: 'BL-20260101-0905' }).where(eq(BT.id, id));
    expect((await req('GET', `/approvals/${doc!.id}`, { who: 'tda' })).body.batch).toMatchObject({ baselineId: 'BL-20260101-0905' });
    // 원본 파일명은 올린 사람 · excel.viewall(DA)에게만 — 결재 목록 · 상세. 묶음 id는 그대로
    const seenBy = async (who: string) => {
      const l = ((await req('GET', '/approvals?box=all&limit=50', { who })).body.items as J[]).find((x) => x.id === doc!.id);
      const one = await req('GET', `/approvals/${doc!.id}`, { who });
      expect(one.status, `${who} ${JSON.stringify(one.body)}`).toBe(200);
      return [l, one.body].map((x) => { const b = (x as J).batch as J; return [b.id, b.fileName]; });
    };
    for (const who of ['tmod', 'tda']) expect(await seenBy(who), who).toEqual([[id, 'word_일괄.xlsx'], [id, 'word_일괄.xlsx']]);
    expect(await seenBy('town')).toEqual([[id, null], [id, null]]);
    // 반영 — 기존 결재 경로(DA → 최종 승인)
    expect((await req('POST', `/approvals/${doc!.id}/approve`, { who: 'tda', ifMatch: 1, body: {} })).status).toBe(200);
    const fin = await req('POST', `/approvals/${doc!.id}/approve`, { who: 'town', ifMatch: 2, body: {} });
    expect(fin.status, JSON.stringify(fin.body)).toBe(200);
    const ws = await pg.db.select({ name: schema.words.name, abbr: schema.words.abbr, eng: schema.words.eng }).from(schema.words).where(eq(schema.words.src, 'org'));
    expect(ws).toEqual(expect.arrayContaining([{ name: '계약', abbr: 'CNTR', eng: 'contract' }, { name: '지점', abbr: 'BRNC', eng: 'branch office' }]));
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch).toMatchObject({ state: '반영됨' });
    const ap = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/applied`, cookies: { neodb_sid: ck.tmod! } });
    expect(ap.statusCode).toBe(200);
    expect(ap.headers['content-type']).toContain('spreadsheetml');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(ap.rawPayload as never);
    const sh = wb.worksheets[1]!;
    expect(sh.getRow(1).values).toEqual(expect.arrayContaining(['단어명', '영문약어명', '항목 ID', '행 서명']));
    expect(sh.rowCount).toBe(3); // 머리글 + 반영된 두 단어(고객은 신청하지 않음)
  });

  it('[T-P3-103][TP3101-01] 같은 항목 변경이 결재 중이면 보류(waitDiff) — 신청에서 빠지고 dict_batch_holds.wait_doc · 보류 행 다시 검증은 새 묶음(parentId · holdNext)', async () => {
    const basket = await req('POST', '/approvals', {
      who: 'tmod', idem: 'bk-1',
      body: { type: 'dict', basket: 'bk-1', title: '번호 영문명', why: '먼저 고침', items: [{ key: 'a', kind: 'word', op: 'change', itemId: 'W-2', itemVer: 1, name: '번호', abbr: 'NO', after: { eng: 'number' } }] },
    });
    expect(basket.status, JSON.stringify(basket.body)).toBe(201);
    const { id, rev } = await readyBatch('tmod', 'word', [
      { v: { name: '번호', abbr: 'NO', eng: 'num' }, st: 'waitDiff', doc: basket.body.id as string, why: '진행 중(같은 항목의 다른 변경) — 고친 값 보류', old: { eng: '' } }, nw({ name: '은행', abbr: 'BANK', eng: 'bank' }),
    ]);
    const rs = (await rowsOf(id)).items;
    expect(rs[0]).toMatchObject({ st: 'waitDiff', doc: basket.body.id });
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { new: 1, hold: 1 }, blocks: [] });
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev, idem: `h-${id}`, body: { token: plan.body.token, why: '보류 포함 신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    expect((sb.body.docs as Array<{ n: number }>)[0]!.n).toBe(1);
    const holds = await pg.db.select().from(schema.dictBatchHolds).where(eq(schema.dictBatchHolds.batchId, id));
    expect(holds).toEqual([expect.objectContaining({ n: 1, reason: 'waitDiff', waitDoc: basket.body.id, releasedAt: null })]);
    const g = await req('GET', `/dict-batches/${id}`, { who: 'tmod' });
    const hold = (idem: string) => req('POST', `/dict-batches/${id}/revalidate`, { who: 'tmod', ifMatch: (g.body.batch as { rev: number }).rev, idem, body: { holds: true } });
    // [BH-uploads-028] 모두 아직 결재 중이면 새 묶음을 만들지 않는다 — 409 · 묶음 · 보류 그대로
    const wait = await hold(`hw-${id}`);
    expect([wait.status, wait.body.code, wait.body.detail]).toEqual([409, 'CONFLICT_STATE', { holds: 1, ready: 0 }]);
    expect(await pg.db.select().from(schema.dictBatches).where(eq(schema.dictBatches.parentId, id))).toEqual([]);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch).toEqual(g.body.batch);
    expect((await act('tda', basket.body.id as string, 'reject', { why: '반려' })).status).toBe(200);
    const rv = await hold(`hr-${id}`);
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body).toMatchObject({ parentId: id, status: 'reading', rowsTotal: 1, holdResult: { ready: 1, waiting: 0 } });
    expect((await pg.db.select().from(RW).where(eq(RW.batchId, rv.body.id as string))).map((r) => [r.n, r.r, r.name])).toEqual([[1, 2, '번호']]);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch).toMatchObject({ holdNext: rv.body.id, holdLeft: 0 });
    expect((await pg.db.select().from(schema.dictBatchHolds).where(eq(schema.dictBatchHolds.batchId, id)))[0]).toMatchObject({ nextBatchId: rv.body.id });
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${rv.body.id as string}:read:1`))).length).toBe(1);
  });

  it('[T-P3-103][TP3101-04] 코드값 — 저장 값과 비교(같음 · 이름 변경 · 신규) · 한 코드 안 같은 값(CV-DUP) · 계획 항목은 코드 그룹 하나 = 항목 하나(id · ver)', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-1', src: 'org', name: '성별코드', chosung: '', ver: 2, ownType: 'VARCHAR', ownLength: 50 } as never);
    await pg.owner.db.insert(schema.codeValues).values([{ codeId: 'C-1', value: 'M', meaning: '남', sort: 1 }, { codeId: 'C-1', value: 'F', meaning: '여', sort: 2 }]);
    const { id } = await readyBatch('tmod', 'code', [
      { v: { grp: '성별코드', v: 'M', nm: '남', ord: '1' }, st: 'same' }, { v: { grp: '성별코드', v: 'F', nm: '여자', ord: '2' }, st: 'chg', old: { nm: '여' } },
      nw({ grp: '성별코드', v: 'U', nm: '모름', ord: '3' }), er({ grp: '성별코드', v: 'U', nm: '중복', ord: '4' }, 'CV-DUP', 'v'),
    ]);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.rule])).toEqual([['same', null], ['chg', null], ['new', null], ['err', 'CV-DUP']]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    expect(plan.body).toMatchObject({ sub: { new: 1, chg: 1, ex: 2 } });
    expect(plan.body.items).toEqual([{ key: 'code:성별코드', kind: 'code', op: 'change', id: 'C-1', ver: 2, name: '성별코드', vals: [{ v: 'F', nm: '여자', ord: 2 }, { v: 'U', nm: '모름', ord: 3 }], rows: [3, 4] }]);
  });

  it('[T-P3-103][MD-38] 묶음 파일 — 원본 · 오류 가이드 · 반영 전 반영본 409 · 바구니 건수 · 버리기', async () => {
    const { id, rev } = await readyBatch('tmod', 'word', [er({ name: '고객', abbr: 'CSTM', eng: 'customer' })]);
    const orig = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/original`, cookies: { neodb_sid: ck.tmod! } });
    expect(orig.statusCode).toBe(200);
    expect(orig.headers['content-disposition']).toContain("filename*=UTF-8''word_");
    const gd = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/guide`, cookies: { neodb_sid: ck.tmod! } });
    expect(gd.statusCode).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(gd.rawPayload as never);
    expect(wb.worksheets[0]!.getRow(2).getCell(1).value).toBe(2);
    expect((await req('GET', `/dict-batches/${id}/files/applied`, { who: 'tmod' })).body).toMatchObject({ code: 'CONFLICT_STATE' });
    expect((await req('GET', `/dict-batches/${id}/files/nope`, { who: 'tmod' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect((await req('GET', `/dict-batches/${id}/files/guide`, { who: 'tmod2' })).status).toBe(404);
    const bk = await req('POST', `/dict-batches/${id}/basket`, { who: 'tmod', ifMatch: rev, body: { n: 3 } });
    expect(bk.body).toMatchObject({ basketN: 3, rev: rev + 1 });
    expect((await req('POST', `/dict-batches/${id}/discard`, { who: 'tda', ifMatch: rev + 1 })).status).toBe(404);
    const dc = await req('POST', `/dict-batches/${id}/discard`, { who: 'tmod', ifMatch: rev + 1 });
    expect(dc.body).toMatchObject({ status: 'discarded', state: '취소', rev: rev + 2 });
    expect((await req('POST', `/dict-batches/${id}/discard`, { who: 'tmod', ifMatch: rev + 2 })).body).toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it('[T-P3-103][MD-08] 편집용 내려받기 — 기준본 기록(항목 ID · 버전) · X-Baseline-Id · 숨김 열 행 서명 HMAC · 빈 양식은 기록 없음', async () => {
    const r = await api.app.inject({ method: 'POST', url: '/api/v1/dict-exports', payload: { kind: 'word', scope: 'org' }, cookies: { neodb_sid: ck.tmod! } });
    expect(r.statusCode, r.body.slice(0, 300)).toBe(200);
    const bl = String(r.headers['x-baseline-id']);
    expect(bl).toMatch(/^BL-\d{8}-\d{4}(-[0-9a-z]{1,8})?$/);
    const items = await pg.db.select().from(BLI).where(eq(BLI.baselineId, bl));
    expect(items.map((x) => x.itemId).sort()).toEqual(expect.arrayContaining(['W-1', 'W-2']));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.rawPayload as never);
    const sh = wb.worksheets[1]!;
    const head = (sh.getRow(1).values as unknown[]).slice(1);
    const row = (n: number) => Object.fromEntries(head.map((h, i) => [String(h), sh.getRow(n).getCell(i + 1).value]));
    const w1 = [2, 3, 4, 5].map(row).find((x) => x['항목 ID'] === 'W-1')!;
    const { createHmac } = await import('node:crypto');
    expect(w1['행 서명']).toBe(createHmac('sha256', 'it-sig-key').update(`${bl}|W-1|${w1['버전']}`).digest('hex'));
    expect(sh.getColumn(head.indexOf('항목 ID') + 1).hidden).toBe(true);
    const blank = await api.app.inject({ method: 'POST', url: '/api/v1/dict-exports', payload: { kind: 'term', scope: 'blank' }, cookies: { neodb_sid: ck.tmod! } });
    expect(blank.statusCode).toBe(200);
    expect(blank.headers['x-baseline-id']).toBeUndefined();
    expect((await req('POST', '/dict-exports', { who: 'tmod', body: { kind: 'x', scope: 'org' } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
  });
  /* ---------- 수정 1(리뷰 TP3103-01 ~ 09) ---------- */

  const docRev = async (docId: string) => Number((await pg.db.select({ rev: D.rev }).from(D).where(eq(D.id, docId)))[0]!.rev);
  const act = async (who: string, docId: string, kind: 'approve' | 'reject' | 'reject-items' | 'withdraw', body: J = {}) =>
    req('POST', `/approvals/${docId}/${kind}`, { who, ifMatch: await docRev(docId), body });
  /** DA → 최종 승인(반영) */
  async function finish(docId: string): Promise<void> {
    const a = await act('tda', docId, 'approve');
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const f = await act('town', docId, 'approve');
    expect(f.status, JSON.stringify(f.body)).toBe(200);
  }
  const batchRev = async (id: string) => ((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch as { rev: number }).rev;
  async function submitNow(id: string, idem: string, why = '일괄 신청'): Promise<Reply> {
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    return req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: await batchRev(id), idem, body: { token: plan.body.token, why, ackWarn: true } });
  }
  const docIdOf = (r: Reply) => ((r.body.docs as J[]).at(-1)!.id as string);

  it('[T-P3-103][TP3103-01] 3방향 병합 기준본 = 반영 이력 before.ver — V1 파일에서 설명만 고치고 그사이 V2에서 영문명이 바뀌면 V2 영문명이 보존된다', async () => {
    await W('W-21', '주소', 'ADDR', { eng: 'address', description: '설명1' });
    const bk = await req('POST', '/approvals', {
      who: 'tmod2', idem: 'bk-21',
      body: { type: 'dict', basket: 'bk-21', title: '주소 고침', why: '영문명 · 설명 고침', items: [{ key: 'a', kind: 'word', op: 'change', itemId: 'W-21', itemVer: 1, name: '주소', abbr: 'ADDR', after: { eng: 'addr2', description: '설명2' } }] },
    });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    await finish(bk.body.id as string);
    expect((await pg.db.select().from(schema.words).where(eq(schema.words.id, 'W-21')))[0]).toMatchObject({ ver: 2, eng: 'addr2', description: '설명2' });
    // 반영 이력: item_ver = 새 버전(2), before.ver = 기준본 버전(1)
    const [hist] = await pg.db.select().from(I).where(eq(I.docId, bk.body.id as string));
    expect(hist).toMatchObject({ itemVer: 2, before: expect.objectContaining({ ver: 1, eng: 'address' }) });
    // worker 판정 행: V1 파일(영문명은 그대로, 설명은 고침) — 설명이 양쪽에서 다르게 바뀌어 충돌(3방향 base = V1)
    const { id, rev } = await readyBatch('tmod', 'word', [{
      v: { name: '주소', abbr: 'ADDR', eng: 'address', desc: '설명3' }, st: 'conflict', itemId: 'W-21', itemVer: 1, why: '내려받은 뒤 설명 변경(V1 → V2)',
      three: [{ field: 'desc', base: '설명1', cur: '설명2', file: '설명3' }],
    }]);
    const p0 = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(p0.body).toMatchObject({ sub: { conflict: 0, ex: 1 }, blocks: ['신청할 행이 없습니다'] });
    // 파일 값 선택 → 충돌 칸(설명)만 파일 값, 파일이 안 바꾼 영문명은 V2 값 유지
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'choice', edits: [{ n: 1, choice: 'file' }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    expect(fx.body.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ eng: 'addr2', desc: '설명3' }) })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body.blocks).toEqual([]);
    expect(plan.body.items).toEqual([expect.objectContaining({ op: 'change', id: 'W-21', ver: 2, eng: 'addr2', desc: '설명3' })]);
    const sb = await submitNow(id, `s21-${id}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    const [it0] = await pg.db.select().from(I).where(eq(I.docId, docIdOf(sb)));
    expect(it0!.after).toMatchObject({ eng: 'addr2', description: '설명3' });
  });

  it('[T-P3-103][TP3103-02] 코드값 일부만 고치면 그 값만 — 사용 중 값만 병합 · 상위 코드값(parentValue) 보존 · 미사용 값은 되살리지 않는다', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-2', src: 'org', name: '지역코드', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    await pg.owner.db.insert(schema.codeValues).values([
      { codeId: 'C-2', value: 'A', meaning: '가', sort: 1 }, { codeId: 'C-2', value: 'B', meaning: '나', sort: 2, parentValue: 'A' },
      { codeId: 'C-2', value: 'X', meaning: '엑스', sort: 3, status: 'retired' },
    ] as never);
    const { id } = await readyBatch('tmod', 'code', [{ v: { grp: '지역코드', v: 'B', nm: '나나', ord: '2' }, st: 'chg', why: '코드값명 변경', old: { nm: '나' } }]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { chg: 1 }, blocks: [] });
    const sb = await submitNow(id, `s22-${id}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    const [it0] = await pg.db.select().from(I).where(eq(I.docId, docIdOf(sb)));
    expect((it0!.after as { values: unknown[] }).values).toEqual([
      { value: 'A', meaning: '가', sort: 1, parentValue: null }, { value: 'B', meaning: '나나', sort: 2, parentValue: 'A' },
    ]);
    await finish(docIdOf(sb));
    const vs = await pg.db.select({ v: schema.codeValues.value, nm: schema.codeValues.meaning, p: schema.codeValues.parentValue, st: schema.codeValues.status })
      .from(schema.codeValues).where(eq(schema.codeValues.codeId, 'C-2')).orderBy(schema.codeValues.value);
    expect(vs).toEqual([{ v: 'A', nm: '가', p: null, st: 'active' }, { v: 'B', nm: '나나', p: 'A', st: 'active' }, { v: 'X', nm: '엑스', p: null, st: 'retired' }]);
  });

  it('[T-P3-103][TP3103-03][MD-09] 기존 용어 이름을 고치고 분해 후보를 고르면 — 분류 chg · 결재 항목 변경(기존 ID · 현재 버전) · 고른 분해 parts', async () => {
    await W('W-31', '계좌', 'ACCT');
    await W('W-32', '계좌번', 'ACBN');
    await pg.owner.db.insert(schema.terms).values({ id: 'T-31', src: 'org', name: '계좌번호구', abbr: 'ACCT_NO_X', chosung: '', domainId: 'D-1' } as never);
    const { id, rev } = await readyBatch('tmod', 'term', [{
      v: { name: '계좌번호', dom: '번호V20', desc: '계좌 번호' }, st: 'pick', itemId: 'T-31', itemVer: 1, why: '분해 후보 2개(MD-09)', cands: ['계좌번+호 · ACBN_HO', '계좌+번호 · ACCT_NO'],
    }]);
    const pick = 1;
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'pick', edits: [{ n: 1, pick }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    expect(fx.body.rows).toEqual([expect.objectContaining({ st: 'chg', pick, itemId: 'T-31', cands: ['계좌번+호 · ACBN_HO', '계좌+번호 · ACCT_NO'] })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { chg: 1, pick: 0, new: 0 }, blocks: [] });
    expect(plan.body.items).toEqual([expect.objectContaining({ op: 'change', id: 'T-31', ver: 1, name: '계좌번호', abbr: 'ACCT_NO', parts: ['계좌', '번호'] })]);
  });

  it('[T-P3-103][TP3103-04] 계획을 본 뒤 앞선 신청이 회수돼 보류 행이 신청 대상으로 바뀌면 — 같은 토큰으로 신청해도 409 DICT_BATCH_CHANGED(rows = 그 행) · 계획 blocks', async () => {
    await W('W-41', '계정', 'ACNT');
    const bk = await req('POST', '/approvals', {
      who: 'tmod2', idem: 'bk-41',
      body: { type: 'dict', basket: 'bk-41', title: '계정 영문명', why: '먼저 고침', items: [{ key: 'a', kind: 'word', op: 'change', itemId: 'W-41', itemVer: 1, name: '계정', abbr: 'ACNT', after: { eng: 'account' } }] },
    });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    const { id, rev } = await readyBatch('tmod', 'word', [
      { v: { name: '계정', abbr: 'ACNT', eng: 'acnt' }, st: 'waitDiff', why: '진행 중(같은 항목의 다른 변경) — 고친 값 보류', old: { eng: '' } }, nw({ name: '예금', abbr: 'DPST', eng: 'deposit' }),
    ]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { new: 1, hold: 1 }, blocks: [] });
    const wd = await act('tmod2', bk.body.id as string, 'withdraw', { why: '취소' });
    expect(wd.status, JSON.stringify(wd.body)).toBe(200);
    expect((await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body.blocks).toEqual(['검증한 뒤 판정이 바뀐 행 1건 — [다시 검증]한 뒤 신청하세요']);
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev, idem: `s41-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(409);
    expect(sb.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1] } });
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(0);
  });

  it('[BH-excel-import-124][F-1575][F-1273] 검증(계획 토큰) 뒤 다른 계정이 같은 항목을 신청하면 — 내 신청은 409 DICT_BATCH_CHANGED + detail.overlap(행 번호 · 이름, 결재 대기로 바뀐 행만)', async () => {
    await W('W-124', '겹침단어', 'OVLP');
    // A(tmod)가 같은 항목을 고친 묶음을 검증해 계획 토큰을 받는다(그때는 신청 대상 chg)
    const { id, rev } = await readyBatch('tmod', 'word', [
      { v: { name: '겹침단어', abbr: 'OVLP', eng: 'overlap' }, st: 'chg', why: '영문명 변경', old: { eng: '' }, itemId: 'W-124', itemVer: 1 }, nw({ name: '겹침아님', abbr: 'NOVL', eng: 'none' }),
    ]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { chg: 1, new: 1 }, blocks: [] });
    // B(tmod2)가 같은 항목 변경을 먼저 신청(바구니 — API로)
    const bk = await req('POST', '/approvals', {
      who: 'tmod2', idem: 'bk-124',
      body: { type: 'dict', basket: 'bk-124', title: '겹침 먼저', why: '먼저 신청', items: [{ key: 'a', kind: 'word', op: 'change', itemId: 'W-124', itemVer: 1, name: '겹침단어', abbr: 'OVLP', after: { eng: 'ovlp' } }] },
    });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    // A가 받은 토큰 그대로 신청 — 재판정이 그 행을 결재 대기(waitDiff)로 바꿔 409, overlap = 그 행
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev, idem: `s124-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(409);
    expect(sb.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1], overlap: [{ n: 1, name: '겹침단어' }] } });
    expect(JSON.stringify(sb.body.detail)).not.toContain(String(bk.body.id)); // 남의 문서 번호는 싣지 않는다
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(0);
  });

  it('[F-1575][TP5002-05] 재판정 뒤 예약 잠금을 기다리는 사이 다른 신청이 먼저 커밋하면 — CONFLICT_DUPLICATE가 아니라 409 DICT_BATCH_CHANGED + detail.overlap(잠금 뒤 재판정)', async () => {
    await W('W-125', '경합단어', 'RACE');
    const { id, rev } = await readyBatch('tmod', 'word', [
      { v: { name: '경합단어', abbr: 'RACE', eng: 'race' }, st: 'chg', why: '영문명 변경', old: { eng: '' }, itemId: 'W-125', itemVer: 1 }, nw({ name: '경합아님', abbr: 'NORACE', eng: 'none' }),
    ]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { chg: 1, new: 1 }, blocks: [] });
    const O = pg.owner.pool;
    const waiting = async () => Number((await O.query("select count(*)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and l.locktype = 'advisory' and a.datname = current_database()")).rows[0].n);
    // 다른 신청(tmod2) 트랜잭션 — 예약 버킷을 모두 잡은 채로 A의 신청이 재판정을 마치고 예약 잠금을 기다리게 한 뒤, 같은 항목 예약 · 문서를 커밋한다
    let release!: () => void;
    const gate = new Promise<void>((ok) => { release = ok; });
    let held!: () => void;
    const holding = new Promise<void>((ok) => { held = ok; });
    const other = pg.owner.db.transaction(async (tx) => {
      await tx.execute(sql`select count(pg_advisory_xact_lock(7112, b)) from generate_series(0, 511) b`);
      held();
      await gate;
      await tx.insert(D).values({ id: 'REQ-2099-0125', type: 'dict', step: 'da', line: ['da', 'final'], req: 'tmod2', key: 'dict:bk-125', title: '경합 먼저', why: '먼저 신청' } as never);
      await tx.insert(I).values({ docId: 'REQ-2099-0125', key: 'a', seq: 1, kind: 'word', op: 'change', itemId: 'W-125', itemVer: 1, name: '경합단어', abbr: 'RACE', after: { eng: 'race2' } } as never);
      await tx.insert(schema.itemReservations).values({ docId: 'REQ-2099-0125', itemKey: 'a', res: 'edit', kind: 'word', itemId: 'W-125', expectedVer: 1, nameKey: null, abbrKey: null });
    });
    await holding;
    const sb = req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev, idem: `s125-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    try {
      for (let i = 0; i < 400 && (await waiting()) < 1; i++) await new Promise((ok) => setTimeout(ok, 25));
      expect(await waiting(), 'A의 신청이 예약 잠금을 기다림').toBeGreaterThanOrEqual(1);
    } finally {
      release();
      await other;
    }
    const r = await sb;
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1], overlap: [{ n: 1, name: '경합단어' }] } });
    expect(JSON.stringify(r.body.detail)).not.toContain('REQ-2099-0125'); // 남의 문서 번호는 싣지 않는다
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(0);
  });

  /* ---------- T-P3-111 보류 행 다시 신청(worker 판정까지 실제로) ---------- */
  const deps111 = () => ({ db: pg.db as never, filesDir: files, sigKey: 'it-sig-key' });
  const work = (id: string) => runDictBatch(deps111(), id);

  it('[TP3052-02 · T-P3-052] 남의 기준본 — 올리기는 없는 기준본과 같은 404, 워커도 남의 기준본의 항목을 ‘빠짐’ 행으로 내지 않는다(DA는 볼 수 있음)', async () => {
    await pg.owner.db.insert(schema.words).values({ id: 'W-BL52', src: 'org', name: '기준본비밀', abbr: 'BLSC', chosung: '' } as never).onConflictDoNothing();
    const ex = await api.app.inject({ method: 'POST', url: '/api/v1/dict-exports', payload: { kind: 'word', scope: 'org' }, cookies: { neodb_sid: ck.tmod! } });
    expect(ex.statusCode, ex.body.slice(0, 300)).toBe(200);
    const bl = String(ex.headers['x-baseline-id']);
    const file = async () => ({ name: '기준본남.xlsx', data: await xlsxOf(['단어명', '영문약어명', '영문명', '설명'], [['기준본다른', 'BLOT', 'other', '']]) });
    const shape = (r: { status: number; body: J }) => [r.status, r.body.code, r.body.message, r.body.field, r.body.detail];
    const other = await upload('tmod2', { kind: 'word', baselineId: bl }, await file());
    expect(shape(other)).toEqual(shape(await upload('tmod2', { kind: 'word', baselineId: 'BL-20260101-0000' }, await file())));
    expect(other.status).toBe(404);
    expect((await upload('tda', { kind: 'word', baselineId: bl }, await file())).status).toBe(202);
    // 워커 — 묶음에 남의 기준본이 붙어 있어도(올린 뒤 바뀐 권한 등) 그 기준본의 항목을 읽지 않는다. 올린 사람 자신의 기준본은 읽는다(대조)
    const missingOf = async (who: string) => {
      const u = await upload(who, { kind: 'word' }, await file());
      expect(u.status, u.raw).toBe(202);
      const id = u.body.id as string;
      await pg.owner.db.update(BT).set({ baselineId: bl }).where(eq(BT.id, id));
      expect(await work(id)).toBe('ready');
      return (await pg.db.select({ itemId: RW.itemId }).from(RW).where(and(eq(RW.batchId, id), eq(RW.st, 'missing')))).map((r) => r.itemId);
    };
    expect(await missingOf('tmod')).toContain('W-BL52');
    expect(await missingOf('tmod2')).toEqual([]);
  });
  const again = async (id: string, idem: string, body: J, who = 'tmod') => req('POST', `/dict-batches/${id}/revalidate`, { who, ifMatch: await batchRev(id), idem, body });
  /** 단어 X를 약어 A로 신청(tmod2, 결재 중) → X를 약어 B로 담은 파일 → 나머지 1행 신청 */
  async function heldCase(k: string, x: string, other: string): Promise<{ id: string; doc: string }> {
    const bk = await req('POST', '/approvals', { who: 'tmod2', idem: `bk-${k}`, body: { type: 'dict', basket: `bk-${k}`, title: x, why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: x, abbr: `${k}A`, after: { eng: 'first' } }] } });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    const data = await xlsxOf(['단어명', '영문약어명', '영문명', '설명'], [[x, `${k}X`, 'second', ''], [other, `${k}Z`, 'other', '']]);
    const u = await upload('tmod', { kind: 'word', mode: 'init' }, { name: `${k}.xlsx`, data });
    const id = u.body.id as string;
    expect(await work(id)).toBe('ready');
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['waitDiff', 'new']);
    const sb = await submitNow(id, `s-${k}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    return { id, doc: bk.body.id as string };
  }

  it('[T-P3-111] (가) 앞선 신청 반려 알림이 먼저 처리돼도 — 보류 단추가 남고 다시 검증 202 · 보류 행만 · 신청 · 반영, 두 번째는 409, 남의 묶음은 404', async () => {
    const { id, doc } = await heldCase('QHA', '가보류어', '가나머지');
    const before = (await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch as J;
    const rj = await act('tda', doc, 'reject', { why: '반려' });
    expect(rj.status, JSON.stringify(rj.body)).toBe(200);
    await releaseHoldsForDoc(pg.db as never, doc);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch).toEqual(before);
    expect(before).toMatchObject({ holdLeft: 1, counts: { waitDiff: 1, new: 1 } });
    expect((await again(id, 'h-a0', { holds: true }, 'tmod2')).status).toBe(404);
    const rv = await again(id, 'h-a1', { holds: true });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    const kid = rv.body.id as string;
    expect(await work(kid)).toBe('ready');
    expect((await rowsOf(kid)).items.map((r) => [r.n, r.r, r.values.name, r.st])).toEqual([[1, 2, '가보류어', 'new']]);
    const twice = await again(id, 'h-a2', { holds: true });
    expect([twice.status, twice.body.code]).toEqual([409, 'CONFLICT_STATE']);
    // 이어 간 묶음의 열 매핑은 바꾸지 않는다(행이 파일이 아니라 앞 묶음에서 왔다 — 지우면 보류 행을 잃는다)
    const mp = await req('PUT', `/dict-batches/${kid}/mapping`, { who: 'tmod', ifMatch: await batchRev(kid), body: { overrides: {} } });
    expect([mp.status, mp.body.code]).toEqual([409, 'CONFLICT_STATE']);
    expect((await rowsOf(kid)).items).toHaveLength(1);
    const sb = await submitNow(kid, 's-a-kid');
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    await finish(docIdOf(sb));
    expect((await pg.db.select({ abbr: schema.words.abbr }).from(schema.words).where(eq(schema.words.name, '가보류어')))[0]).toEqual({ abbr: 'QHAX' });
  });

  it('[T-P3-114][TP3114-03] 신청 재판정 뒤 · 커밋 전에 선행 문서가 끝나면 — 끝난 문서를 기다리는 보류를 저장하지 않고 409 DICT_BATCH_CHANGED(rows = 그 행), 되돌린 뒤 알림 처리가 그 행을 풀어 같이 신청된다', async () => {
    const x = '마보류어', k = 'QHM';
    const bk = await req('POST', '/approvals', { who: 'tmod2', idem: `bk-${k}`, body: { type: 'dict', basket: `bk-${k}`, title: x, why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: x, abbr: `${k}A`, after: { eng: 'first' } }] } });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    const doc = bk.body.id as string;
    const u = await upload('tmod', { kind: 'word', mode: 'init' }, { name: `${k}.xlsx`, data: await xlsxOf(['단어명', '영문약어명', '영문명', '설명'], [[x, `${k}X`, 'second', ''], ['마나머지', `${k}Z`, 'other', '']]) });
    const id = u.body.id as string;
    expect(await work(id)).toBe('ready');
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['waitDiff', 'new']);
    // 재판정(양보)이 끝난 바로 뒤 — 결재 신청 잠금 전 — 에 선행 문서 반려 + 알림 처리(worker)가 끼어든다.
    // 알림 처리는 신청이 잠근 묶음 행을 기다리므로(releaseBatch FOR UPDATE) 여기서 기다리지 않는다 — 신청이 되돌려진 뒤 이어진다
    const orig = ApprovalsService.prototype.createDict;
    let cut = 0;
    let release: Promise<unknown> = Promise.resolve();
    const spy = vi.spyOn(ApprovalsService.prototype, 'createDict').mockImplementationOnce(async function (this: ApprovalsService, ...a: Parameters<typeof orig>) {
      cut = (await act('tda', doc, 'reject', { why: '반려' })).status;
      release = releaseHoldsForDoc(pg.db as never, doc);
      return orig.apply(this, a);
    });
    const sb = await submitNow(id, `s-${k}`).finally(() => spy.mockRestore());
    expect(cut).toBe(200);
    expect(sb.status, JSON.stringify(sb.body)).toBe(409);
    expect(sb.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1] } });
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(0);
    await release;
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['new', 'new']);
    const sb2 = await submitNow(id, `s2-${k}`);
    expect(sb2.status, JSON.stringify(sb2.body)).toBe(201);
    expect((await pg.db.select().from(I).where(eq(I.docId, docIdOf(sb2)))).map((r) => r.name).sort()).toEqual(['마나머지', '마보류어']);
  });

  it('[F-1131] 신청의 ‘끝난 선행 문서’ 확인 — 기다리는 문서가 65,535개를 넘어도 PostgreSQL 매개변수 한도에 걸리지 않는다(배열 매개변수 하나)', async () => {
    const r = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-F1131', body: { type: 'dict', basket: 'bk-F1131', title: '아끝난문', why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: '아끝난문', abbr: 'QFNA', after: { eng: 'f1131' } }] } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const open = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-F1131b', body: { type: 'dict', basket: 'bk-F1131b', title: '아검토중', why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: '아검토중', abbr: 'QFNB', after: { eng: 'f1131b' } }] } });
    expect(open.status, JSON.stringify(open.body)).toBe(201);
    const ended = r.body.id as string;
    expect((await act('tda', ended, 'reject', { why: '반려' })).status).toBe(200);
    const ids = [ended, open.body.id as string, ...Array.from({ length: 70_000 }, (_, i) => `NO-${i}`)];
    expect([...(await endedWaitDocs(pg.db as never, ids))]).toEqual([ended]);
    expect([...(await endedWaitDocs(pg.db as never, []))]).toEqual([]);
  });

  /**
   * F-1131(남은 틈) — 신청이 ‘선행 문서가 아직 검토 중’을 확인한 뒤 커밋하기까지 다른 연결이 그 문서를 끝내지 못한다(선행 문서 행 FOR SHARE).
   * 결재 신청(createDict)이 돌아온 뒤 — 커밋 전 — 에 다른 연결(API)이 선행 문서를 반려 · 최종 승인하려 한다: 그 전이는 신청이 커밋할 때까지 기다리고,
   * 신청은 아직 검토 중인 문서를 기다리는 보류로 커밋된다. 둘 다 끝나고(교착 40P01 없음 — 409 · 500 아님) 시간 제한 안. 뒤이은 알림 처리가 보류를 푼다.
   */
  async function waitAfterSubmitLocks(k: string, x: string, how: 'reject' | 'final') {
    const bk = await req('POST', '/approvals', { who: 'tmod2', idem: `bk-${k}`, body: { type: 'dict', basket: `bk-${k}`, title: x, why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: x, abbr: `${k}A`, after: { eng: 'first' } }] } });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    const doc = bk.body.id as string;
    if (how === 'final') expect((await act('tda', doc, 'approve')).status).toBe(200);
    const u = await upload('tmod', { kind: 'word', mode: 'init' }, { name: `${k}.xlsx`, data: await xlsxOf(['단어명', '영문약어명', '영문명', '설명'], [[x, `${k}X`, 'second', ''], [`${x}나머지`, `${k}Z`, 'other', '']]) });
    const id = u.body.id as string;
    expect(await work(id)).toBe('ready');
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['waitDiff', 'new']);
    const orig = ApprovalsService.prototype.createDict;
    let other: Promise<Reply> = Promise.resolve({ status: 0, body: {} } as Reply);
    let settledInside = true;
    const spy = vi.spyOn(ApprovalsService.prototype, 'createDict').mockImplementationOnce(async function (this: ApprovalsService, ...a: Parameters<typeof orig>) {
      const out = await orig.apply(this, a);
      // 신청 트랜잭션이 열린 채 — 다른 연결의 전이를 시작하고 1.5초 동안 끝나지 않는지 본다
      other = how === 'reject' ? act('tda', doc, 'reject', { why: '반려' }) : act('town', doc, 'approve');
      settledInside = await Promise.race([other.then(() => true, () => true), new Promise<boolean>((r) => setTimeout(() => r(false), 1500))]);
      return out;
    });
    const t0 = Date.now();
    const sb = await submitNow(id, `s-${k}`).finally(() => spy.mockRestore());
    const done = await other;
    expect(Date.now() - t0).toBeLessThan(20_000);
    expect(settledInside, '신청 커밋 전에는 선행 문서 전이가 끝나지 않는다(FOR SHARE)').toBe(false);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const HD = schema.dictBatchHolds;
    expect((await pg.db.select({ n: HD.n, waitDoc: HD.waitDoc }).from(HD).where(eq(HD.batchId, id)))).toEqual([{ n: 1, waitDoc: doc }]);
    expect((await pg.db.select({ step: D.step }).from(D).where(eq(D.id, doc)))[0]!.step).toBe(how === 'reject' ? 'rejected' : 'done');
    await releaseHoldsForDoc(pg.db as never, doc);
    return { id, doc };
  }

  it('[F-1131] 신청 확인 ~ 커밋 사이 — 다른 연결의 선행 문서 반려는 신청 커밋까지 기다린다(둘 다 끝남 · 교착 없음), 보류는 알림 처리가 푼다', async () => {
    await waitAfterSubmitLocks('QHS', '자틈반려', 'reject');
  }, 60_000);

  it('[F-1131] 신청 확인 ~ 커밋 사이 — 다른 연결의 선행 문서 최종 승인(사전 반영 · 세대 올림)도 기다릴 뿐 교착하지 않는다', async () => {
    await waitAfterSubmitLocks('QHT', '차틈승인', 'final');
    expect((await pg.db.select({ abbr: schema.words.abbr }).from(schema.words).where(eq(schema.words.name, '차틈승인')))[0]).toEqual({ abbr: 'QHTA' });
  }, 60_000);

  it('[F-1131] 선행 문서 7만 건 — 끝남 확인 + 공유 잠금이 매개변수 한도 없이 되고, 잠근 동안 다른 연결은 그 문서를 고치지 못한다', async () => {
    const r = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-F1131L', body: { type: 'dict', basket: 'bk-F1131L', title: '카칠만', why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: '카칠만', abbr: 'QFLA', after: { eng: 'f1131l' } }] } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const base = r.body.id as string;
    // 시험 DB에서만 — 같은 검토 중 문서를 7만 건 복사(id · key만 다르게)
    await pg.owner.db.execute(sql`insert into appr.documents select (jsonb_populate_record(null::appr.documents, to_jsonb(d) || jsonb_build_object('id', 'F1131L-' || g, 'key', 'F1131L-' || g))).* from appr.documents d cross join generate_series(1, 70000) g where d.id = ${base}`);
    const ended = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-F1131M', body: { type: 'dict', basket: 'bk-F1131M', title: '카끝남', why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: '카끝남', abbr: 'QFLB', after: { eng: 'f1131m' } }] } });
    expect((await act('tda', ended.body.id as string, 'reject', { why: '반려' })).status).toBe(200);
    const ids = [base, ended.body.id as string, ...Array.from({ length: 70_000 }, (_, i) => `F1131L-${i + 1}`)];
    const blocked = await pg.db.transaction(async (tx) => {
      const got = await endedWaitDocs(tx as never, ids, { lock: true });
      expect([...got]).toEqual([ended.body.id]);
      // 다른 연결 — 잠근 문서(마지막 복사본)를 고치려는 잠금은 바로 실패해야 한다
      return pg.owner.db.execute(sql`select id from appr.documents where id = 'F1131L-70000' for update nowait`).then(() => 'free', (e: { code?: string; cause?: { code?: string } }) => String(e.code ?? e.cause?.code ?? e));
    });
    expect(blocked).toBe('55P03');
  }, 120_000);

  /**
   * TP6G7C2-01 — 사업 종료 ‖ 같은 사업 외주 모델러의 일괄 신청(선행 문서 = 같은 사업 다른 외주 모델러의 검토 중 신청).
   * 사업 종료는 IAM 사용자 잠금(배타) → 대상이 신청한 문서 FOR UPDATE → 대상 계정 행 FOR UPDATE(TP4102-02). 일괄 신청은 실행자 행 FOR SHARE → 선행 문서 FOR SHARE라,
   * 일괄 신청이 결재 전이와 같은 IAM 공유 잠금을 맨 앞(실행자 재검사 전)에 잡지 않으면 역순 교착이 된다. 신청이 실행자 행을 쥔 채(선행 문서 잠금 전) 사업 종료를 시작하고,
   * 그 요청이 이 신청 세션을 실제로 기다리는지(pg_blocking_pids) 확인한 뒤 신청을 계속한다 — 둘 다 끝나야 한다(교착 40P01 · 409 · 500 없음).
   */
  it('[TP6G7C2-01][TP4102-02][F-1131] 사업 종료 ‖ 같은 사업 외주 모델러의 일괄 신청(선행 문서 대기) — 사업 종료는 신청 커밋까지 기다리고 둘 다 끝난다(교착 없음)', async () => {
    const k = 'QPC', x = '타종료교착';
    await seedCatalogDefaults(pg.owner.db);
    await pg.owner.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', 'ERP', 'Oracle', 'ERP') on conflict do nothing");
    const pc = await req('POST', '/projects', { who: 'tadm', idem: `pj-${k}`, body: { name: '종료교착', vendor: '용역사', kind: 'out', from: '2026-01-01', to: '2099-12-31', systems: ['ERP'] } });
    expect(pc.status, JSON.stringify(pc.body)).toBe(201);
    const pj = pc.body.id as string;
    for (const [uid, out] of [['tpout', true], ['tpout2', true], ['tpheir', false]] as const) {
      await addUser(pg.db, { id: uid, roles: ['modeler'] });
      await pg.db.update(schema.users).set({ name: `시험 ${uid}`, ...(out ? { kind: 'out', until: '2099-12-31', projectId: pj } : {}) } as never).where(eq(schema.users.id, uid));
      await pg.db.insert(schema.userSystems).values({ userId: uid, systemCode: 'ERP' });
      const r = await api.login(uid, PW);
      expect(r.status, uid).toBe(200);
      ck[uid] = r.cookie!;
    }
    const bk = await req('POST', '/approvals', { who: 'tpout2', idem: `bk-${k}`, body: { type: 'dict', basket: `bk-${k}`, title: x, why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: x, abbr: `${k}A`, after: { eng: 'first' } }] } });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    const doc = bk.body.id as string;
    const u = await upload('tpout', { kind: 'word', mode: 'init' }, { name: `${k}.xlsx`, data: await xlsxOf(['단어명', '영문약어명', '영문명', '설명'], [[x, `${k}X`, 'second', ''], [`${x}나머지`, `${k}Z`, 'other', '']]) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    expect(await work(id)).toBe('ready');
    const rows = (await req('GET', `/dict-batches/${id}/rows`, { who: 'tpout' })).body as { items: Array<{ st: string }> };
    expect(rows.items.map((r) => r.st)).toEqual(['waitDiff', 'new']);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tpout' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    const rev = ((await req('GET', `/dict-batches/${id}`, { who: 'tpout' })).body.batch as { rev: number }).rev;
    const cp = await req('GET', `/projects/${pj}/close-plan`, { who: 'tadm' });
    expect(cp.status, JSON.stringify(cp.body)).toBe(200);
    const orig = ApprovalsService.prototype.createDict;
    let close: Promise<Reply> = Promise.resolve({ status: 0, body: {} } as Reply);
    const spy = vi.spyOn(ApprovalsService.prototype, 'createDict').mockImplementationOnce(async function (this: ApprovalsService, ...a: Parameters<typeof orig>) {
      // 신청 트랜잭션 안 — 실행자 행(FOR SHARE)을 쥔 채, 선행 문서 잠금(docLock) 전. 사업 종료가 이 세션을 실제로 기다릴 때까지
      const holder = Number(((await a[3].tx!.execute(sql`select pg_backend_pid() as pid`)) as unknown as { rows: Array<{ pid: number }> }).rows[0]!.pid);
      close = req('POST', `/projects/${pj}/close`, { who: 'tadm', idem: `cl-${k}`, ifMatch: (cp.body.project as { rev: number }).rev, body: { pick: ['tpout', 'tpout2'], heir: 'tpheir', why: '사업 종료' } });
      await untilLockWait(holder);
      return orig.apply(this, a);
    });
    const t0 = Date.now();
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tpout', ifMatch: rev, idem: `s-${k}`, body: { token: plan.body.token, why: '일괄 신청', ackWarn: true } }).finally(() => spy.mockRestore());
    const cl = await close;
    expect(Date.now() - t0).toBeLessThan(20_000);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    expect(cl.status, JSON.stringify(cl.body)).toBe(200);
    // 신청이 먼저 커밋됐다 — 보류는 검토 중 선행 문서를 기다리고, 사업 종료는 그 뒤에 두 계정을 중지했다
    const HD = schema.dictBatchHolds;
    expect(await pg.db.select({ n: HD.n, waitDoc: HD.waitDoc }).from(HD).where(eq(HD.batchId, id))).toEqual([{ n: 1, waitDoc: doc }]);
    expect((await pg.db.select({ id: schema.users.id, st: schema.users.status }).from(schema.users).where(inArray(schema.users.id, ['tpout', 'tpout2'])).orderBy(schema.users.id)).map((r) => r.st)).toEqual(['stopped', 'stopped']);
  }, 60_000);

  it('[T-P3-045][BH-uploads-027] 일부만 끝났으면 — 새 묶음을 만들고 신청 가능 · 아직 대기 수를 답하며, 남은 행은 그 문서가 끝나면 새 묶음에서 풀린다', async () => {
    const first = async (k: string, x: string) => {
      const r = await req('POST', '/approvals', { who: 'tmod2', idem: `bk-${k}`, body: { type: 'dict', basket: `bk-${k}`, title: x, why: '먼저', items: [{ key: 'a', kind: 'word', op: 'add', name: x, abbr: `${k}A`, after: { eng: 'first' } }] } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    };
    const d1 = await first('QHPA', '바보류어'), d2 = await first('QHPB', '사보류어');
    const u = await upload('tmod', { kind: 'word', mode: 'init' }, { name: 'part.xlsx', data: await xlsxOf(['단어명', '영문약어명', '영문명', '설명'], [['바보류어', 'QHPX', 'a', ''], ['사보류어', 'QHPY', 'b', ''], ['바나머지', 'QHPZ', 'c', '']]) });
    const id = u.body.id as string;
    expect(await work(id)).toBe('ready');
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['waitDiff', 'waitDiff', 'new']);
    expect((await submitNow(id, 's-part')).status).toBe(201);
    expect((await again(id, 'h-p0', { holds: true })).body.detail).toEqual({ holds: 2, ready: 0 });
    expect((await act('tda', d1, 'reject', { why: '반려' })).status).toBe(200);
    const rv = await again(id, 'h-p1', { holds: true });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body).toMatchObject({ rowsTotal: 2, holdResult: { ready: 1, waiting: 1 } });
    const kid = rv.body.id as string;
    expect(await work(kid)).toBe('ready');
    expect((await rowsOf(kid)).items.map((r) => [r.values.name, r.st])).toEqual([['바보류어', 'new'], ['사보류어', 'waitDiff']]);
    expect((await act('tda', d2, 'reject', { why: '반려' })).status).toBe(200);
    await releaseHoldsForDoc(pg.db as never, d2);
    expect((await rowsOf(kid)).items.map((r) => r.st)).toEqual(['new', 'new']);
    // 보류를 옮기는 것이 아닌 다시 검증에는 수를 싣지 않는다
    const plain = await again(kid, 'h-p2', { holds: false });
    expect(plain.status).toBe(202);
    expect(plain.body).not.toHaveProperty('holdResult');
  });

  it('[T-P3-045][BH-uploads-027] 앞선 변경이 반영돼 버전 충돌이 된 보류 행은 고르기 전이라 신청 가능으로 세지 않는다', async () => {
    await W('W-045', '자보류어', 'QHCF', { eng: 'base' });
    const bk = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-045cf', body: { type: 'dict', basket: 'bk-045cf', title: '자보류어', why: '먼저', items: [{ key: 'a', kind: 'word', op: 'change', itemId: 'W-045', itemVer: 1, name: '자보류어', abbr: 'QHCF', after: { eng: 'theirs' } }] } });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    const { id } = await readyBatch('tmod', 'word', [
      { v: { name: '자보류어', abbr: 'QHCF', eng: 'mine' }, st: 'waitDiff', itemId: 'W-045', itemVer: 1, doc: bk.body.id as string, why: '진행 중', old: { eng: 'base' } }, nw({ name: '자나머지', abbr: 'QHCG', eng: 'rest' }),
    ]);
    const sb = await submitNow(id, 's-045cf');
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    await finish(bk.body.id as string);
    const rv = await again(id, 'h-045cf', { holds: true });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body.holdResult).toEqual({ ready: 0, waiting: 0 });
  });

  it('[T-P3-111] (나) 알림보다 먼저 누르면 — 새 묶음에 보류 행만, 고친 값이 다시 검증 뒤에도 남는다', async () => {
    const { id, doc } = await heldCase('QHB', '나보류어', '나나머지');
    expect((await act('tda', doc, 'reject', { why: '반려' })).status).toBe(200);
    const kid = (await again(id, 'h-b1', { holds: true })).body.id as string;
    expect(await work(kid)).toBe('ready');
    await releaseHoldsForDoc(pg.db as never, doc);
    expect((await rowsOf(kid)).items.map((r) => [r.values.name, r.st])).toEqual([['나보류어', 'new']]);
    const fx = await req('POST', `/dict-batches/${kid}/fixes`, { who: 'tmod', ifMatch: await batchRev(kid), idem: 'fx-b', body: { source: 'cell', edits: [{ n: 1, values: { eng: 'corrected' } }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    expect((await again(kid, 'h-b2', { holds: false })).status).toBe(202);
    expect(await work(kid)).toBe('ready');
    expect((await rowsOf(kid)).items).toEqual([expect.objectContaining({ n: 1, r: 2, st: 'new', values: expect.objectContaining({ name: '나보류어', eng: 'corrected' }), fixed: { eng: 'second' } })]);
    expect((await submitNow(kid, 's-b-kid')).status).toBe(201);
  });

  it('[T-P3-111][TP3111-02] 이어 간 묶음의 검증이 끝내 실패하면 — 복사한 행(고친 값 포함)을 그대로 다시 검증할 수 있다(파일이 없어도), 이어 가지 않은 묶음의 파일 오류는 그대로 409', async () => {
    const { id, doc } = await heldCase('QHC', '다보류어', '다나머지');
    expect((await act('tda', doc, 'reject', { why: '반려' })).status).toBe(200);
    const kid = (await again(id, 'h-c1', { holds: true })).body.id as string;
    expect(await work(kid)).toBe('ready');
    const fx = await req('POST', `/dict-batches/${kid}/fixes`, { who: 'tmod', ifMatch: await batchRev(kid), idem: 'fx-c', body: { source: 'cell', edits: [{ n: 1, values: { eng: 'corrected' } }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    const kept = (await rowsOf(kid)).items;
    expect((await again(kid, 'h-c2', { holds: false })).status).toBe(202);
    // 검증 도중 멈춤 · 재시도를 다 씀 → failed
    const stop = new AbortController();
    stop.abort();
    expect(await runDictBatch(deps111(), kid, { signal: stop.signal, lastTry: true })).toBe('failed');
    expect((await req('GET', `/dict-batches/${kid}`, { who: 'tmod' })).body.batch).toMatchObject({ status: 'failed', errorCode: 'FILE_UNREADABLE' });
    expect((await rowsOf(kid)).items).toEqual(kept);
    expect((await again(kid, 'h-c3', { holds: false }, 'tmod2')).status).toBe(404);
    const rv = await again(kid, 'h-c4', { holds: false });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body).toMatchObject({ id: kid, parentId: id, status: 'reading', errorCode: null, errorMsg: null });
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${kid}:read:${rv.body.rev as number}`))).length).toBe(1);
    const [b] = await pg.db.select().from(BT).where(eq(BT.id, kid));
    fs.rmSync(path.join(files, b!.fileKey), { force: true });
    expect(await work(kid)).toBe('ready');
    expect((await rowsOf(kid)).items).toEqual(kept);
    expect(kept).toEqual([expect.objectContaining({ n: 1, r: 2, st: 'new', values: expect.objectContaining({ name: '다보류어', eng: 'corrected' }), fixed: { eng: 'second' } })]);
    expect((await submitNow(kid, 's-c-kid')).status).toBe(201);
    // 이어 가지 않은 묶음 — 파일을 다시 읽어도 같은 오류라 지금처럼 409(열 매핑 · 다시 올리기)
    const u = await upload('tmod', { kind: 'word' }, { name: 'bad.xlsx', data: await xlsxOf(['모르는열'], [['x']]) });
    expect(await work(u.body.id as string)).toBe('failed');
    const no = await again(u.body.id as string, 'h-c5', { holds: false });
    expect([no.status, no.body.code]).toEqual([409, 'CONFLICT_STATE']);
  });

  it('[T-P3-111][TP3111-03] 보류 1,200행 이어 가기 — 실제 업로드 · 신청 · 다시 검증으로: 복사 중간 실패는 모두 되돌려지고, 행 수 · 값이 원본 보류와 같고, 같은 멱등 키 재전송은 자식을 둘 만들지 않는다', async () => {
    const N = 1200;
    const L = (k: number) => String.fromCharCode(65 + k);
    const abc = (i: number) => L(Math.floor(i / 676) % 26) + L(Math.floor(i / 26) % 26) + L(i % 26);
    const nameOf = (i: number) => `겹${String.fromCharCode(0xac00 + i * 7)}어`;
    const head = ['단어명', '영문약어명', '영문명', '설명'];
    // 앞선 신청(tmod2) — 새 단어 1,200개, 결재 중
    const ua = await upload('tmod2', { kind: 'word', mode: 'init' }, { name: 'many-a.xlsx', data: await xlsxOf(head, Array.from({ length: N }, (_, i) => [nameOf(i), `KA${abc(i)}`, 'first', ''])) });
    expect(await work(ua.body.id as string)).toBe('ready');
    const get2 = async (u: string) => (await req('GET', `/dict-batches/${ua.body.id as string}${u}`, { who: 'tmod2' })).body;
    const pa = await get2('/plan');
    const sa = await req('POST', `/dict-batches/${ua.body.id as string}/submit`, { who: 'tmod2', ifMatch: ((await get2('')).batch as { rev: number }).rev, idem: 's-many-a', body: { token: pa.token, why: '먼저', ackWarn: true } });
    expect(sa.status, JSON.stringify(sa.body).slice(0, 400)).toBe(201);
    // 뒤 묶음(tmod) — 같은 단어를 다른 약어로(보류 1,200) + 신규 1(2번째 행)
    const mine = Array.from({ length: N }, (_, i) => [nameOf(i), `KB${abc(i)}`, `eng ${i}`, `설명 ${i}`]);
    mine.splice(1, 0, ['겹나머지', 'KCREST', 'rest', '']);
    const ub = await upload('tmod', { kind: 'word', mode: 'init' }, { name: 'many-b.xlsx', data: await xlsxOf(head, mine) });
    const id = ub.body.id as string;
    expect(await work(id)).toBe('ready');
    const sb = await submitNow(id, 's-many-b');
    expect(sb.status, JSON.stringify(sb.body).slice(0, 400)).toBe(201);
    const HD = schema.dictBatchHolds;
    const holdRows = () => pg.db.select().from(HD).where(eq(HD.batchId, id)).orderBy(HD.n);
    const heldN = (await holdRows()).map((h) => h.n);
    expect(heldN).toHaveLength(N);
    const kids = () => pg.db.select().from(BT).where(eq(BT.parentId, id));
    const parent = async () => (await pg.db.select().from(BT).where(eq(BT.id, id)))[0]!;
    const audits = async () => (await pg.db.select({ n: sql<number>`count(*)::int` }).from(AE).where(eq(AE.act, '엑셀 일괄 보류 행 다시 검증')))[0]!.n;
    // 앞선 신청이 모두 결재 중이면 이어 가지 못한다(BH-uploads-028) — 회수해 푼다
    expect((await again(id, 'h-many-w', { holds: true })).body.detail).toEqual({ holds: N, ready: 0 });
    expect((await act('tmod2', docIdOf(sa), 'withdraw', { why: '정리' })).status).toBe(200);
    const before = [await parent(), await holdRows(), await audits()];
    // 복사 중간(1,001번째 행 — 둘째 INSERT)에서 실패 → 묶음 · 행 · 보류 · outbox · 감사 모두 그대로
    await pg.owner.db.execute(sql.raw("create function public.t111_boom() returns trigger language plpgsql as $$ begin raise exception 't111 boom'; end $$"));
    await pg.owner.db.execute(sql.raw('create trigger t111_boom before insert on intake.dict_batch_rows for each row when (new.n = 1001) execute function public.t111_boom()'));
    const rowsAll = async () => (await pg.db.select({ n: sql<number>`count(*)::int` }).from(RW))[0]!.n;
    const reads = async () => (await pg.db.select({ n: sql<number>`count(*)::int` }).from(OB).where(eq(OB.topic, 'intake.read')))[0]!.n;
    const total = [await rowsAll(), await reads()];
    try {
      expect((await again(id, 'h-many-x', { holds: true })).status).toBe(500);
    } finally {
      await pg.owner.db.execute(sql.raw('drop trigger t111_boom on intake.dict_batch_rows'));
      await pg.owner.db.execute(sql.raw('drop function public.t111_boom()'));
    }
    expect(await kids()).toEqual([]);
    expect([await parent(), await holdRows(), await audits()]).toEqual(before);
    expect([await rowsAll(), await reads()]).toEqual(total);
    // 이어 가기 + 같은 멱등 키 · 같은 본문 재전송(응답을 못 받은 경우)
    const rev = await batchRev(id);
    const send = () => req('POST', `/dict-batches/${id}/revalidate`, { who: 'tmod', ifMatch: rev, idem: 'h-many', body: { holds: true } });
    const rv = await send();
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    const kid = rv.body.id as string;
    const re = await send();
    expect([re.status, re.body.id]).toEqual([202, kid]);
    expect((await kids()).map((k) => k.id)).toEqual([kid]);
    expect(rv.body).toMatchObject({ parentId: id, rowsTotal: N });
    // 원본 보류 = 자식 행(수 · 파일 행 번호 · 값)
    const all = async (b: string) => pg.db.select().from(RW).where(eq(RW.batchId, b)).orderBy(RW.n);
    const pick = (r: typeof RW.$inferSelect) => [r.r, r.name, r.abbr, r.eng, r.descr];
    const src = (await all(id)).filter((r) => heldN.includes(r.n));
    const copied = await all(kid);
    expect(copied.map((r) => r.n)).toEqual(Array.from({ length: N }, (_, i) => i + 1));
    expect(copied.map(pick)).toEqual(src.map(pick));
    expect(copied.map(pick)).toEqual(Array.from({ length: N }, (_, i) => [i === 0 ? 2 : i + 3, nameOf(i), `KB${abc(i)}`, `eng ${i}`, `설명 ${i}`]));
    expect((await holdRows()).filter((h) => h.nextBatchId === kid && h.releasedAt)).toHaveLength(N);
    // 검증 뒤에도 같은 행 · 같은 값, 앞선 신청이 회수돼 모두 신규 1,200
    expect(await work(kid)).toBe('ready');
    expect((await all(kid)).map(pick)).toEqual(src.map(pick));
    expect((await req('GET', `/dict-batches/${kid}`, { who: 'tmod' })).body.batch).toMatchObject({ rowsTotal: N, counts: { waitDiff: 0, new: N, missing: 0 } });
  }, 300_000);

  it('[T-P3-111][TP3111-01] 자동 병합한 칸 — 응답의 three에는 나오지 않고, 다른 칸을 고쳐 다시 판정해도 · 사전이 되돌아와도 변경으로 나가지 않는다', async () => {
    await W('W-112', '병합어', 'MRGWD', { ver: 2, description: 'B', eng: 'e' });
    const hist = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-mg', body: { type: 'dict', basket: 'bk-mg', title: 'x', why: 'x', items: [{ key: 'a', kind: 'word', op: 'add', name: '병합이력', abbr: 'MRGHS', after: { eng: 'x' } }] } });
    expect(hist.status, JSON.stringify(hist.body)).toBe(201);
    await pg.owner.db.update(I).set({ status: 'applied', op: 'change', itemId: 'W-112', itemVer: 2, name: '병합어', abbr: 'MRGWD', before: { ver: 1, name: '병합어', abbr: 'MRGWD', eng: 'e', description: 'A' } } as never).where(eq(I.docId, hist.body.id as string));
    await pg.owner.db.update(D).set({ step: 'done', doneAt: new Date() } as never).where(eq(D.id, hist.body.id as string));
    // worker가 저장한 행 — 파일 설명 A(안 고침)를 현재 B로 병합
    const { id } = await readyBatch('tmod', 'word', [{ v: { name: '병합어', abbr: 'MRGWD', eng: 'e', desc: 'B' }, st: 'same', itemId: 'W-112', itemVer: 1, three: [{ field: 'desc', base: 'A', cur: 'B', file: 'A', auto: '1' }], why: '' }]);
    expect((await rowsOf(id)).items[0]).toMatchObject({ three: null, values: { desc: 'B' } });
    const fix = async (values: J) => req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: await batchRev(id), idem: `mg-${Math.random()}`, body: { source: 'cell', edits: [{ n: 1, values }] } });
    // 사전이 A로 되돌아옴(V3) → 영문명만 고쳐 다시 판정 — 설명은 지금 값 A, 변경은 영문명뿐
    await pg.owner.db.update(schema.words).set({ ver: 3, description: 'A' } as never).where(eq(schema.words.id, 'W-112'));
    const f1 = await fix({ eng: 'e2' });
    expect(f1.status, JSON.stringify(f1.body)).toBe(200);
    expect(f1.body.rows).toEqual([expect.objectContaining({ st: 'chg', three: null, old: { eng: 'e' }, values: expect.objectContaining({ eng: 'e2', desc: 'A' }), fixed: { eng: 'e' } })]);
    // 그 칸을 사람이 고치면 사람 값 — 되돌릴 값(fixed)은 병합 값이 아니라 파일 값
    expect((await fix({ desc: '고침' })).body.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ desc: '고침' }), fixed: { eng: 'e', desc: 'A' } })]);
    const back = await fix({ desc: 'A' });
    expect(back.body.rows).toEqual([expect.objectContaining({ old: { eng: 'e' }, values: expect.objectContaining({ desc: 'A' }), fixed: { eng: 'e' } })]);
  });

  it('[T-P3-111][MD-38] 사전에 없는 코드(새 코드 그룹)의 엑셀 — 검증에서 오류 행(코드 그룹 칸), 신청 대상이 아니다', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-111', src: 'org', name: '있는상태', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    const u = await upload('tmod', { kind: 'code', mode: 'init' }, { name: 'code.csv', data: Buffer.from('코드명,코드값,코드값명,순서\n있는상태,A,가,1\n없는상태,A,가,1\n') });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    expect(await work(id), JSON.stringify((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch)).toBe('ready');
    expect((await rowsOf(id)).items.map((r) => [r.values.grp, r.st, r.rule, r.bad, r.why])).toEqual([
      ['있는상태', 'new', null, null, '새 코드값'], ['없는상태', 'err', 'X-CHECK', 'grp', '사전에 없는 코드입니다 — 새 코드는 [표준 신청]에서 먼저 신청하세요'],
    ]);
    const plan = (await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body;
    expect(plan).toMatchObject({ sub: { new: 1, ex: 1 }, blocks: [], items: [{ name: '있는상태', op: 'change' }] });
  });

  it('[T-P3-117][MD-38] 이미 있는 코드 그룹 2개 × 값 5개 — 검증 · 계획이 같은 판정(같은 그룹 ID는 겹침이 아님), 신청 · 승인 · 반영까지. 같은 그룹 · 같은 값은 계속 CV-DUP', async () => {
    await pg.owner.db.insert(schema.codes).values([{ id: 'C-117A', src: 'org', name: '진행상태', chosung: '', ownType: 'VARCHAR', ownLength: 50 }, { id: 'C-117B', src: 'org', name: '접수경로', chosung: '', ownType: 'VARCHAR', ownLength: 50 }] as never);
    await pg.owner.db.insert(schema.codeValues).values([{ codeId: 'C-117A', value: 'A', meaning: '옛이름', sort: 1 }, { codeId: 'C-117B', value: 'A', meaning: '경로A', sort: 1 }]);
    const V = ['A', 'B', 'C', 'D', 'E'];
    const lines = [...V.map((v, i) => `진행상태,${v},상태${v},${i + 1}`), ...V.map((v, i) => `접수경로,${v},경로${v},${i + 1}`), '접수경로,E,또E,6'];
    const u = await upload('tmod', { kind: 'code', mode: 'init' }, { name: 'code117.csv', data: Buffer.from(`코드명,코드값,코드값명,순서\n${lines.join('\n')}\n`) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    expect(await work(id)).toBe('ready');
    const N4 = ['new', 'new', 'new', 'new'];
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['chg', ...N4, 'same', ...N4, 'err']);
    // 실제 검증이 남긴 행 — 한 그룹의 행이 모두 그룹 ID를 갖는다(이 결함의 조건)
    expect((await pg.db.select({ x: RW.itemId }).from(RW).where(eq(RW.batchId, id)).orderBy(RW.n)).slice(0, 10).map((r) => r.x)).toEqual([...V.map(() => 'C-117A'), ...V.map(() => 'C-117B')]);
    const plan = (await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body;
    expect(plan).toMatchObject({ sub: { new: 8, chg: 1 }, blocks: [] });
    const sb = await submitNow(id, `s117-${id}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    // [T-P3-G6F1] 연결 문서의 n = 신청 행 수(제목의 n건 — 목업 excel-import createDoc n) · 결재 항목은 코드 그룹 2개
    const no117 = ((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch as { no: string }).no;
    // F-1294 — 제목 괄호 안 = 묶음 번호(파일 이름 아님)
    expect((sb.body.docs as Array<{ n: number; title: string }>).at(-1)).toMatchObject({ n: 9, title: `엑셀 일괄 — 코드값 9건(항목 2) (${no117})` });
    expect(((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch.docs as Array<{ n: number }>).at(-1)!.n).toBe(9);
    await finish(docIdOf(sb));
    const vs = await pg.db.select({ c: schema.codeValues.codeId, v: schema.codeValues.value, nm: schema.codeValues.meaning }).from(schema.codeValues)
      .where(sql`${schema.codeValues.codeId} in ('C-117A', 'C-117B')`).orderBy(schema.codeValues.codeId, schema.codeValues.value);
    expect(vs.map((x) => `${x.c}:${x.v}:${x.nm}`)).toEqual([...V.map((v) => `C-117A:${v}:상태${v}`), ...V.map((v) => `C-117B:${v}:경로${v}`)]);
  });

  it('[S-23][T-P3-G6F1] 파일에 없는 기존 코드값이 검수 기준(차단)을 어기면 — 검증에서 그 코드 행이 그룹 칸 오류(신청 400 전에), 칸 고치기로 그 값을 덮으면 풀리고, 모두 덮은 파일은 신청 201', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-G6F1', src: 'org', name: '글자상태', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    await pg.owner.db.insert(schema.codeValues).values([{ codeId: 'C-G6F1', value: 'A', meaning: '가', sort: 1 }, { codeId: 'C-G6F1', value: 'B', meaning: '옛 0-B', sort: 2 }]);
    const up = async (name: string, lines: string[]) => {
      const u = await upload('tmod', { kind: 'code', mode: 'init' }, { name, data: Buffer.from(`코드명,코드값,코드값명,순서\n${lines.join('\n')}\n`) });
      expect(u.status, JSON.stringify(u.body)).toBe(202);
      expect(await work(u.body.id as string)).toBe('ready');
      return u.body.id as string;
    };
    // ① 파일 = A만 → 신청 목록(저장 값 + 파일 병합)에 B '옛 0-B'가 남아 막힌다 — 검증(worker)에서 그룹 칸 오류
    const id = await up('g6f1a.csv', ['글자상태,A,가가,1', '글자상태,C,다,3']);
    const rows = (await rowsOf(id)).items;
    expect(rows.map((r) => [r.st, r.rule, r.bad])).toEqual([['err', 'P-CHARS', 'grp'], ['err', 'P-CHARS', 'grp']]);
    expect(rows[0]!.why).toMatch(/^기존 코드값 'B'\(파일에 없음\) — 코드값명에 허용되지 않은 문자 - — /);
    const plan = (await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body;
    expect(plan).toMatchObject({ items: [], blocks: ['신청할 행이 없습니다'] });
    // ② 칸 고치기(API 재판정 — 묶음의 다른 행도 본다): C 행을 B로 바꿔 '옛 0-B'를 덮으면 두 행 모두 풀린다 — 같은 코드 그룹의 A 행도 함께 다시 판정(07 E3 · 재리뷰 1 · G6F1-05)
    const rev = Number((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch.rev);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'cell', edits: [{ n: 2, values: { v: 'B', nm: '옛 비' } }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    expect((fx.body.rows as Array<{ n: number; st: string }>).map((r) => [r.n, r.st])).toEqual([[2, 'chg'], [1, 'chg']]);
    expect((await rowsOf(id)).items.map((r) => [r.values.v, r.st])).toEqual([['A', 'chg'], ['B', 'chg']]);
    // 신청 준비도 같은 판정 — ‘판정이 바뀐 행’으로 다시 검증을 요구하지 않는다
    expect((await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body).toMatchObject({ blocks: [] });
    // ②-2 다시 B 행을 자기 오류(코드값명 위반)로 고치면 B가 신청에서 빠져 '옛 0-B'가 남는다 — A 행도 다시 그룹 오류
    const rev1 = Number((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch.rev);
    const fx1 = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev1, body: { source: 'cell', edits: [{ n: 2, values: { nm: '옛 0-비' } }] } });
    expect(fx1.status, JSON.stringify(fx1.body)).toBe(200);
    expect((await rowsOf(id)).items.map((r) => [r.values.v, r.st, r.bad])).toEqual([['A', 'err', 'grp'], ['B', 'err', 'nm']]);
    expect((await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body).toMatchObject({ items: [], blocks: ['신청할 행이 없습니다'] });
    // ①-2 파일의 B 행이 자기 오류면(검증 — worker) 덮지 못한다: A 행도 그룹 오류(재리뷰 1 · G6F1-01)
    const id3 = await up('g6f1c.csv', ['글자상태,A,가가,1', '글자상태,B,옛 0-비,2']);
    expect((await rowsOf(id3)).items.map((r) => [r.st, r.bad])).toEqual([['err', 'grp'], ['err', 'nm']]);
    // ③ 모두 덮은 파일 — 검증 통과 · 계획 막음 없음 · 신청 201(신청 검사와 같은 판정)
    const id2 = await up('g6f1b.csv', ['글자상태,A,가가,1', '글자상태,B,옛 비,2']);
    expect((await rowsOf(id2)).items.map((r) => r.st)).toEqual(['chg', 'chg']);
    // A 행만 고쳐 다시 판정해도 B는 묶음의 다른 행이 덮는다(loadBatchJudge fileOf) — 그룹 오류가 되지 않는다
    const rev2 = Number((await req('GET', `/dict-batches/${id2}`, { who: 'tmod' })).body.batch.rev);
    const fx2 = await req('POST', `/dict-batches/${id2}/fixes`, { who: 'tmod', ifMatch: rev2, body: { source: 'cell', edits: [{ n: 1, values: { nm: '가가가' } }] } });
    expect(fx2.status, JSON.stringify(fx2.body)).toBe(200);
    expect((await rowsOf(id2)).items.map((r) => [r.values.nm, r.st])).toEqual([['가가가', 'chg'], ['옛 비', 'chg']]);
    expect((await req('GET', `/dict-batches/${id2}/plan`, { who: 'tmod' })).body).toMatchObject({ blocks: [] });
    const sb = await submitNow(id2, `sg6f1-${id2}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
  });

  // ---- T-P3-G6F1 수정 3: 보정이 코드 그룹의 행에 닿으면 그 그룹 전체를 신청 준비와 같은 판정으로 파일 순서대로 다시 판정(재리뷰 2 · 05 · 06 · 07) ----
  /**
   * 불변식 — 보정이 저장한 판정 = 신청 준비의 전체 재판정(서비스 judgeAll 그대로). 분류 · 규칙 · 칸 · 사유가 다른 행 번호와
   * 신청 준비가 세는 ‘판정이 바뀐 행’(judgementChanged)을 돌려준다 — 둘 다 비어야 한다
   */
  async function drift(id: string): Promise<{ rows: number[]; changed: number[] }> {
    const svc = api.app.get(DictBatchService) as unknown as { judgeAll(q: unknown, me: unknown, rctx: unknown, b: unknown): Promise<{ js: Array<{ n: number; st: string; rule: string | null; bad: string | null; why: string }>; changedRows: number[] }> };
    const { me, rctx } = await freshMe(pg.db, { id: 'tmod' } as never, ['dict.request']);
    const [b] = await pg.db.select().from(BT).where(eq(BT.id, id));
    const { js, changedRows } = await svc.judgeAll(pg.db, me, rctx, b);
    const stored = new Map((await pg.db.select().from(RW).where(eq(RW.batchId, id))).map((r) => [r.n, r]));
    const rows = js.filter((j) => {
      const s = stored.get(j.n)!;
      return s.st !== j.st || (s.rule ?? null) !== (j.rule ?? null) || (s.bad ?? null) !== (j.bad ?? null) || (s.why ?? '') !== (j.why ?? '');
    }).map((j) => j.n);
    return { rows, changed: changedRows };
  }
  const NO_DRIFT = { rows: [], changed: [] };
  /** 저장 값이 있는 코드 + 그 코드의 CSV 파일 올리기 · 검증(worker) */
  async function codeCase(id: string, name: string, vals: Array<[string, string]>, file: string, lines: string[]): Promise<string> {
    await pg.owner.db.insert(schema.codes).values({ id, src: 'org', name, chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    await pg.owner.db.insert(schema.codeValues).values(vals.map(([value, meaning], i) => ({ codeId: id, value, meaning, sort: i + 1 })));
    const u = await upload('tmod', { kind: 'code', mode: 'init' }, { name: file, data: Buffer.from(`코드명,코드값,코드값명,순서\n${lines.join('\n')}\n`) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    expect(await work(u.body.id as string)).toBe('ready');
    return u.body.id as string;
  }
  async function fixNow(id: string, source: string, edits: unknown[], preview = false): Promise<Reply> {
    const rev = Number((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch.rev);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source, edits, ...(preview ? { preview } : {}) } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    return fx;
  }
  const changedOf = async (id: string) => ((await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body.blocks as string[]).filter((x) => x.includes('판정이 바뀐 행'));

  it('[S-23][T-P3-G6F1] 수정 3 · 05 — 기존 B · C가 검수 기준 위반, 파일 A · D에서 D를 B로 고치면 A의 그룹 오류 사유에 B가 남지 않는다(C만) · 저장 판정 = 신청 준비 재판정', async () => {
    const id = await codeCase('C-G6F1-05', '글자오공', [['A', '가'], ['B', '옛 0-B'], ['C', '옛 0-C']], 'g6f1-05.csv', ['글자오공,A,가,1', '글자오공,D,라,4']);
    const before = (await rowsOf(id)).items;
    expect(before.map((r) => [r.st, r.bad])).toEqual([['err', 'grp'], ['err', 'grp']]);
    expect(before[0]!.why).toMatch(/^기존 코드값 'B'\(파일에 없음\) — .* 외 1건$/);
    expect(await drift(id)).toEqual(NO_DRIFT);
    const fx = await fixNow(id, 'cell', [{ n: 2, values: { v: 'B', nm: '옛 비' } }]);
    // 고친 행 + 사유가 바뀐 같은 그룹의 A 행 — 둘 다 C만 남은 그룹 오류
    expect((fx.body.rows as Array<{ n: number; st: string; bad: string }>).map((r) => [r.n, r.st, r.bad])).toEqual([[2, 'err', 'grp'], [1, 'err', 'grp']]);
    const after = (await rowsOf(id)).items;
    expect(after.map((r) => [r.values.v, r.st, r.bad])).toEqual([['A', 'err', 'grp'], ['B', 'err', 'grp']]);
    for (const r of after) {
      expect(r.why).toMatch(/^기존 코드값 'C'\(파일에 없음\) — /);
      expect(r.why).not.toMatch(/'B'| 외 /);
    }
    expect(await drift(id)).toEqual(NO_DRIFT);
    expect(await changedOf(id)).toEqual([]);
  });

  it('[S-23][T-P3-G6F1] 수정 3 · 06 — 찾아 바꾸기로 B 행 코드값명이 금지 문자가 되면 B 편집은 건너뛰고, A의 그룹 판정은 건너뛴 편집 없이(B가 여전히 덮음) 계산한다', async () => {
    const id = await codeCase('C-G6F1-06', '글자오육', [['A', '가'], ['B', '옛 0-B']], 'g6f1-06.csv', ['글자오육,A,가가,1', '글자오육,B,옛 비,2']);
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['chg', 'chg']);
    const edits = [{ n: 1, values: { nm: '가가가' } }, { n: 2, values: { nm: '옛 0-비' } }];
    // 미리보기 — 고칠 행만(A), B는 건너뜀
    const pv = await fixNow(id, 'replace', edits, true);
    expect((pv.body.rows as Array<{ n: number; st: string }>).map((r) => [r.n, r.st])).toEqual([[1, 'chg']]);
    expect((pv.body.skipped as Array<{ n: number; why: string }>).map((s) => s.n)).toEqual([2]);
    const fx = await fixNow(id, 'replace', edits);
    expect((fx.body.rows as Array<{ n: number; st: string }>).map((r) => [r.n, r.st])).toEqual([[1, 'chg']]);
    expect(fx.body.skipped).toEqual([{ n: 2, why: expect.stringMatching(/^바꾼 뒤 규칙에 맞지 않음 — /) }]);
    expect((await rowsOf(id)).items.map((r) => [r.values.nm, r.st, r.bad ?? null])).toEqual([['가가가', 'chg', null], ['옛 비', 'chg', null]]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    expect(await changedOf(id)).toEqual([]);
  });

  it('[S-23][T-P3-G6F1] 수정 3 · 07 — A · A · C 그룹 오류에서 두 번째 A 이름을 고치고 C를 B로 바꾸면 보정 결과와 신청 준비가 같은 A(첫 행)를 남긴다(둘째는 CV-DUP)', async () => {
    const id = await codeCase('C-G6F1-07', '글자오칠', [['A', '가'], ['B', '옛 0-B']], 'g6f1-07.csv', ['글자오칠,A,가,1', '글자오칠,A,가,2', '글자오칠,C,다,3']);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.bad])).toEqual([['err', 'grp'], ['err', 'grp'], ['err', 'grp']]);
    const fx = await fixNow(id, 'cell', [{ n: 2, values: { nm: '가나' } }, { n: 3, values: { v: 'B', nm: '옛 비' } }]);
    expect((fx.body.rows as Array<{ n: number; st: string }>).map((r) => [r.n, r.st])).toEqual([[2, 'err'], [3, 'chg'], [1, 'same']]);
    const after = (await rowsOf(id)).items;
    expect(after.map((r) => [r.values.v, r.values.nm, r.st, r.rule ?? null, r.bad ?? null])).toEqual([['A', '가', 'same', null, null], ['A', '가나', 'err', 'CV-DUP', 'v'], ['B', '옛 비', 'chg', null, null]]);
    expect(after[1]!.why).toMatch(/^코드값 'A'가 2행\(가\)에도 있음/);
    expect(await drift(id)).toEqual(NO_DRIFT);
    expect(await changedOf(id)).toEqual([]);
  });

  it('[S-23][T-P3-G6F1] 수정 3 · 불변식 — 기존 G6F1 경우(덮기 · 자기 오류로 되돌리기 · 다른 행 고치기)도 보정 뒤 저장 판정 = 신청 준비 재판정', async () => {
    const id = await codeCase('C-G6F1-IV', '글자불변', [['A', '가'], ['B', '옛 0-B']], 'g6f1-iv.csv', ['글자불변,A,가가,1', '글자불변,C,다,3']);
    expect(await drift(id)).toEqual(NO_DRIFT);
    await fixNow(id, 'cell', [{ n: 2, values: { v: 'B', nm: '옛 비' } }]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    await fixNow(id, 'cell', [{ n: 2, values: { nm: '옛 0-비' } }]);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.bad])).toEqual([['err', 'grp'], ['err', 'nm']]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    await fixNow(id, 'cell', [{ n: 1, values: { nm: '가가가' } }]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    // 코드 그룹을 옮기면 떠난 그룹 · 들어간 그룹 둘 다 다시 판정 — 없는 코드로 옮긴 행은 코드 그룹 칸 오류, 남은 A는 B를 덮는 행이 없어 그룹 오류 그대로
    await fixNow(id, 'cell', [{ n: 2, values: { grp: '없는코드', nm: '옛 비' } }]);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.bad])).toEqual([['err', 'grp'], ['err', 'grp']]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    await fixNow(id, 'cell', [{ n: 2, values: { grp: '글자불변' } }]);
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['chg', 'chg']);
    expect(await drift(id)).toEqual(NO_DRIFT);
    expect(await changedOf(id)).toEqual([]);
  });

  // ---- T-P3-G6F1 수정 4(재리뷰 3 · 08): 보정의 코드 그룹 묶기 = 신청 준비와 같은 그룹 키(JS trim — U+00A0 · U+3000 · 탭 등 유니코드 공백) ----
  // 파일 셀은 읽을 때 잘리고(cellText) 사전에 있는 값(same · chg) 행은 그룹 칸을 못 고치므로, 앞뒤 공백이 남은 그룹명은 신규 행의 그룹 칸 고치기로 저장된다
  const ch = (...cps: number[]) => String.fromCharCode(...cps);
  it('[S-23][T-P3-G6F1] 수정 4 · 08 불변식 — 앞 행 그룹명 앞에 U+00A0을 넣고 뒤 행 값을 A로 고치면 보정도 신청 준비처럼 같은 그룹으로 묶어 뒤 행이 CV-DUP · 저장 판정 = 신청 준비 재판정', async () => {
    const id = await codeCase('C-G6F1-08', '글자공백', [['Z', '지']], 'g6f1-08.csv', ['글자공백,Z,지,1', '글자공백,A,가,2', '글자공백,D,라,3']);
    expect((await rowsOf(id)).items.map((r) => r.st)).toEqual(['same', 'new', 'new']);
    await fixNow(id, 'cell', [{ n: 2, values: { grp: `${ch(0xa0)}글자공백` } }]);
    expect((await rowsOf(id)).items.map((r) => [r.values.grp, r.st])).toEqual([['글자공백', 'same'], [`${ch(0xa0)}글자공백`, 'new'], ['글자공백', 'new']]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    await fixNow(id, 'cell', [{ n: 3, values: { v: 'A', nm: '가' } }]);
    const after = (await rowsOf(id)).items;
    expect(after.map((r) => [r.values.v, r.st, r.rule ?? null, r.bad ?? null])).toEqual([['Z', 'same', null, null], ['A', 'new', null, null], ['A', 'err', 'CV-DUP', 'v']]);
    expect(after[2]!.why).toMatch(/^코드값 'A'가 3행\(가\)에도 있음/); // 엑셀 행 번호(머리글 포함) — 둘째 데이터 행
    expect(await drift(id)).toEqual(NO_DRIFT);
    expect(await changedOf(id)).toEqual([]);
  });

  it('[S-23][T-P3-G6F1] 수정 4 · 08 불변식 — 다른 공백류(전각 공백 U+3000 · 탭 · U+2003 · U+FEFF · U+2028)로 감싼 그룹명도 보정과 신청 준비가 같은 그룹으로 묶는다', async () => {
    const id = await codeCase('C-G6F1-08B', '글자공백비', [['Z', '지']], 'g6f1-08b.csv', ['글자공백비,Z,지,1', '글자공백비,A,가,2', '글자공백비,D,라,3', '글자공백비,E,마,4']);
    await fixNow(id, 'cell', [{ n: 2, values: { grp: `${ch(0x3000)}글자공백비${ch(9)}` } }]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    // 셋째 행도 다른 공백으로 감싸며 값을 A로 — 저장된 둘째(U+3000 · 탭)와 같은 그룹이라 CV-DUP
    await fixNow(id, 'cell', [{ n: 3, values: { grp: `${ch(0x2003)}글자공백비${ch(0xfeff, 0x2028)}`, v: 'A', nm: '가' } }]);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.rule ?? null])).toEqual([['same', null], ['new', null], ['err', 'CV-DUP'], ['new', null]]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    // 넷째 값을 A로 — 저장된 둘째 · 셋째(둘 다 앞뒤 공백)와 같은 그룹
    await fixNow(id, 'cell', [{ n: 4, values: { v: 'A', nm: '가' } }]);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.rule ?? null])).toEqual([['same', null], ['new', null], ['err', 'CV-DUP'], ['err', 'CV-DUP']]);
    expect(await drift(id)).toEqual(NO_DRIFT);
    expect(await changedOf(id)).toEqual([]);
  });

  it('[T-P3-G6F1] 수정 3 · 측정 — 3만 행 코드 그룹 하나에서 한 행 칸 고치기(그룹 전체 재판정) 시간', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-G6F1-BIG', src: 'org', name: '큰그룹', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    const N = 30_000;
    const rows: Fx[] = Array.from({ length: N }, (_, i) => ({ v: { grp: '큰그룹', v: `V${i}`, nm: `값${i}`, ord: String(i + 1) }, st: 'new', why: '새 코드값' }));
    const { id } = await bulkBatch('code', rows);
    const t0 = performance.now();
    const fx = await fixNow(id, 'cell', [{ n: 5, values: { nm: '고친값' } }]);
    const ms = Math.round(performance.now() - t0);
    console.log(`[G6F1 수정 3 측정] 3만 행 코드 그룹 칸 고치기 ${ms}ms · 응답 행 ${(fx.body.rows as unknown[]).length}`);
    expect((fx.body.rows as Array<{ n: number }>).map((r) => r.n)).toEqual([5]);
  }, 300_000);

  it('[T-P3-117] 코드값 — 고치기 전 검증이 남긴 X-DUPID는 이어 가지 않고, 다른 종류의 X-DUPID는 그대로', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-117C', src: 'org', name: '옛중복', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    const dup = (v: DictRowValues, itemId: string): Fx => ({ v, st: 'err', rule: 'X-DUPID', bad: 'id', why: '같은 항목 ID', itemId });
    const judge = async (kind: 'code' | 'word', rows: Fx[]) => {
      const { id } = await readyBatch('tmod', kind, rows);
      const b = (await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body.blocks as string[];
      return b.filter((x) => x.includes('판정이 바뀐 행')).length;
    };
    // 코드값은 이제 신규로 판정돼 저장된 오류와 달라진다(다시 검증 안내), 단어는 여전히 겹침이라 달라지지 않는다
    expect(await judge('code', [dup({ grp: '옛중복', v: 'A', nm: '가', ord: '1' }, 'C-117C'), dup({ grp: '옛중복', v: 'B', nm: '나', ord: '2' }, 'C-117C')])).toBe(1);
    await W('W-117', '겹침', 'DUPW');
    expect(await judge('word', [nw({ name: '새말이', abbr: 'NWML', eng: 'new', desc: '' }), dup({ name: '겹침', abbr: 'DUPW', eng: 'a', desc: '' }, 'W-117'), dup({ name: '겹침', abbr: 'DUPW', eng: 'b', desc: '' }, 'W-117')])).toBe(0);
  });

  it('[T-P3-117] 단어 · 용어 · 도메인은 같은 항목 ID 두 행이 재판정에서 계속 X-DUPID — 코드값만 아니다', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-117D', src: 'org', name: '겹침코드', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    const { me, rctx } = await freshMe(pg.db, { id: 'tmod' } as never, ['dict.request']);
    // 저장된 규칙은 없다(st new) — 앞 판정을 이어 온 것이 아니라 재판정이 스스로 찾은 겹침만 본다
    const rules = async (kind: 'word' | 'term' | 'domain' | 'code', itemId: string, a: DictRowValues, b: DictRowValues) => {
      const rows = [a, b].map((values, i) => ({ n: i + 1, r: i + 2, itemId, itemVer: 1, values, st: 'new', rule: null, bad: null, why: '', pick: null, choice: null, unuseWhy: null }));
      const { ctx, inputs, retired } = await loadBatchJudge(pg.db, me, rctx, kind, rows as never);
      return judgeBatchRows(inputs, ctx, retired).map((j) => [j.st, j.rule, j.bad]);
    };
    const DUP = [['err', 'X-DUPID', 'id'], ['err', 'X-DUPID', 'id']];
    expect(await rules('word', 'W-1', { name: '고객', abbr: 'CUST', eng: 'a', desc: '' }, { name: '고객', abbr: 'CUST', eng: 'b', desc: '' })).toEqual(DUP);
    expect(await rules('term', 'T-117', { name: '고객번호', dom: '번호V20', abbr: 'CUST_NO', desc: 'a' }, { name: '고객번호', dom: '번호V20', abbr: 'CUST_NO', desc: 'b' })).toEqual(DUP);
    expect(await rules('domain', 'D-1', { name: '번호V20', dg: '번호', type: 'V', len: '20', scale: '', desc: 'a' }, { name: '번호V20', dg: '번호', type: 'V', len: '20', scale: '', desc: 'b' })).toEqual(DUP);
    expect(await rules('code', 'C-117D', { grp: '겹침코드', v: 'A', nm: '가', ord: '1' }, { grp: '겹침코드', v: 'B', nm: '나', ord: '2' })).toEqual([['new', null, null], ['new', null, null]]);
  });

  it('[T-P3-117][BH-excel-import-038] 검증 중 취소 — worker가 행을 넣는 중(커밋 전)이어도 기다리지 않고 바로 취소된다', async () => {
    const u = await upload('tmod', { kind: 'word', mode: 'init' }, { name: 'cancel117.xlsx', data: await xlsxOf(['단어명', '영문약어명'], [['취소', 'CNCL']]) });
    const id = u.body.id as string;
    let release!: () => void;
    const gate = new Promise<void>((ok) => { release = ok; });
    let locked!: () => void;
    const ready = new Promise<void>((ok) => { locked = ok; });
    // worker 검증 트랜잭션의 묶음 INSERT — 외래 키가 묶음 행에 FOR KEY SHARE를 건다
    const writing = pg.owner.db.transaction(async (tx) => {
      await tx.insert(RW).values({ batchId: id, n: 1, r: 2, st: 'new', why: '' } as never);
      locked();
      await gate;
    });
    await ready;
    const asked = req('POST', `/dict-batches/${id}/discard`, { who: 'tmod', ifMatch: 1 });
    try {
      const r = await Promise.race([asked, new Promise<null>((ok) => setTimeout(() => ok(null), 3000))]);
      expect(r?.status ?? '3초 넘게 기다림').toBe(200);
      expect(r!.body.status).toBe('discarded');
    } finally {
      release();
      await writing;
      await asked;
    }
  });

  it('[T-P3-111] 충돌에서 파일 값을 고른 뒤 — 분류는 충돌 그대로, 다시 검증 · 계획 값은 변경, 현재 값 유지로 되돌리면 신청에서 빠진다', async () => {
    await W('W-111', '충돌어', 'CNFLT', { ver: 2, description: '현재', eng: 'e' });
    const hist = await req('POST', '/approvals', { who: 'tmod2', idem: 'bk-cf', body: { type: 'dict', basket: 'bk-cf', title: 'x', why: 'x', items: [{ key: 'a', kind: 'word', op: 'add', name: '이력어', abbr: 'HSTWD', after: { eng: 'x' } }] } });
    expect(hist.status, JSON.stringify(hist.body)).toBe(201);
    // 기준본 V1 값 — 반영 이력 before
    await pg.owner.db.update(I).set({ status: 'applied', op: 'change', itemId: 'W-111', itemVer: 2, name: '충돌어', abbr: 'CNFLT', before: { ver: 1, name: '충돌어', abbr: 'CNFLT', eng: 'e', description: '처음' } } as never).where(eq(I.docId, hist.body.id as string));
    await pg.owner.db.update(D).set({ step: 'done', doneAt: new Date() } as never).where(eq(D.id, hist.body.id as string));
    const three = [{ field: 'desc', base: '처음', cur: '현재', file: '파일' }];
    const { id } = await readyBatch('tmod', 'word', [{ v: { name: '충돌어', abbr: 'CNFLT', eng: 'e', desc: '파일' }, st: 'conflict', itemId: 'W-111', itemVer: 1, three, why: '' }]);
    const choose = async (choice: string) => req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: await batchRev(id), idem: `cf-${choice}-${Math.random()}`, body: { source: 'choice', edits: [{ n: 1, choice }] } });
    const f1 = await choose('file');
    expect(f1.status, JSON.stringify(f1.body)).toBe(200);
    expect(f1.body).toMatchObject({ skipped: [], rows: [{ st: 'conflict', choice: 'file', three }], counts: { conflict: 1, chg: 0 } });
    const plan = async () => (await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' })).body;
    expect(await plan()).toMatchObject({ sub: { conflict: 1 }, blocks: [], items: [{ op: 'change', id: 'W-111', ver: 2, desc: '파일' }] });
    expect((await choose('keep')).body).toMatchObject({ skipped: [], rows: [{ st: 'conflict', choice: 'keep' }] });
    expect(await plan()).toMatchObject({ sub: { conflict: 0 }, items: [] });
    expect((await choose('file')).body).toMatchObject({ skipped: [], rows: [{ choice: 'file' }] });
    const sb = await submitNow(id, 's-cf');
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    expect((await pg.db.select().from(I).where(eq(I.docId, docIdOf(sb))))[0]).toMatchObject({ op: 'change', itemId: 'W-111', itemVer: 2, after: expect.objectContaining({ description: '파일' }) });
  });

  it('[T-P3-103][TP3103-05] 사전이 바뀌어 409일 때 rows — 분류는 그대로(chg)여도 현재 값 · 버전이 달라진 행을 담는다', async () => {
    await W('W-51', '잔액', 'BAL', { eng: 'bal' });
    const { id } = await readyBatch('tmod', 'word', [{ v: { name: '잔액', abbr: 'BAL', eng: 'balance' }, st: 'chg', why: '변경', old: { eng: 'bal' } }, nw({ name: '이자', abbr: 'INTR', eng: 'interest' })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { new: 1, chg: 1 }, blocks: [] });
    await pg.owner.db.update(schema.words).set({ description: '계좌 잔액', ver: 2 } as never).where(eq(schema.words.id, 'W-51'));
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: await batchRev(id), idem: `s51-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(409);
    expect(sb.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1] } });
  });

  it('[T-P3-103][TP3103-07][TP3103-09] 결재 batch.sub는 문서별 신청 시점 — 같은 Idempotency-Key 재전송 · 반려 뒤 보정 · 재신청 · 회수 뒤 재신청에도 앞 문서 숫자 그대로', async () => {
    const { id } = await readyBatch('tmod', 'word', [nw({ name: '가람', abbr: 'GRM', eng: 'garam' }), nw({ name: '나래', abbr: 'NRE', eng: 'narae' })]);
    const p1 = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    const r1 = await batchRev(id);
    const body1 = { token: p1.body.token, why: '일괄 신청', ackWarn: true };
    const s1 = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: r1, idem: `s71-${id}`, body: body1 });
    expect(s1.status, JSON.stringify(s1.body)).toBe(201);
    const d1 = docIdOf(s1);
    // 같은 Idempotency-Key 재전송(같은 요청) → 같은 응답 · 문서 하나
    const again = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: r1, idem: `s71-${id}`, body: body1 });
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    expect(docIdOf(again)).toBe(d1);
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(1);
    const sub1 = { new: 2, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 0 };
    expect((await req('GET', `/approvals/${d1}`, { who: 'tda' })).body.batch).toMatchObject({ sub: sub1 });
    // 반려 → 보완(2행 이름을 사전에 있는 이름으로 → 오류) → 재신청: 문서 2의 숫자는 새 판정, 문서 1은 그대로
    expect((await act('tda', d1, 'reject', { why: '다시' })).status).toBe(200);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: await batchRev(id), body: { source: 'cell', edits: [{ n: 2, values: { name: '고객', abbr: 'CSTM' } }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    expect(fx.body.rows).toEqual([expect.objectContaining({ st: 'err' })]);
    const s2 = await submitNow(id, `s72-${id}`);
    expect(s2.status, JSON.stringify(s2.body)).toBe(201);
    const d2 = docIdOf(s2);
    expect(d2).not.toBe(d1);
    const sub2 = { new: 1, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 1 };
    expect((await req('GET', `/approvals/${d1}`, { who: 'tda' })).body.batch).toMatchObject({ sub: sub1 });
    expect((await req('GET', `/approvals/${d2}`, { who: 'tda' })).body.batch).toMatchObject({ sub: sub2 });
    // 회수 → 같은 내용으로 재신청(문서 3) — 앞 두 문서 숫자 그대로, 묶음 docs에도 문서별로
    expect((await act('tmod', d2, 'withdraw', { why: '다시 낼게요' })).status).toBe(200);
    const s3 = await submitNow(id, `s73-${id}`);
    expect(s3.status, JSON.stringify(s3.body)).toBe(201);
    expect((s3.body.docs as Array<{ id: string; step: string; sub: unknown }>).map((d) => [d.id, d.step, d.sub])).toEqual([
      [d1, 'rejected', sub1], [d2, 'withdrawn', sub2], [docIdOf(s3), 'da', sub2],
    ]);
    const list = await req('GET', '/approvals?box=all&limit=200', { who: 'tda' });
    expect((list.body.items as J[]).find((x) => x.id === d1)).toMatchObject({ batch: { sub: sub1 } });
    // 신청 시점 행 숫자는 서버 칸 — 결재 상세 항목 after에 드러나지 않는다
    expect(JSON.stringify((await req('GET', `/approvals/${d1}`, { who: 'tda' })).body.items)).not.toContain('batchSub');
  });

  it('[T-P3-103][TP3103-07] 서버 칸 batchSub — 결재 신청 입력 after의 같은 키는 버리고, 반영(apply)은 남긴다', async () => {
    await W('W-71', '다온', 'DAON');
    const bk = await req('POST', '/approvals', {
      who: 'tmod', idem: 'bk-71',
      body: { type: 'dict', basket: 'bk-71', title: '다온 영문명', why: '고침', items: [{ key: 'a', kind: 'word', op: 'change', itemId: 'W-71', itemVer: 1, name: '다온', abbr: 'DAON', after: { eng: 'daon', batchSub: { new: 9 } } }] },
    });
    expect(bk.status, JSON.stringify(bk.body)).toBe(201);
    expect((await pg.db.select().from(I).where(eq(I.docId, bk.body.id as string)))[0]!.after).not.toHaveProperty('batchSub');
    const { id } = await readyBatch('tmod', 'word', [nw({ name: '라온', abbr: 'RAON', eng: 'raon' })]);
    const sb = await submitNow(id, `s74-${id}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    const d = docIdOf(sb);
    await finish(d);
    const [it0] = await pg.db.select().from(I).where(eq(I.docId, d));
    expect(it0).toMatchObject({ status: 'applied', after: expect.objectContaining({ batchSub: expect.objectContaining({ new: 1 }) }) });
    expect((await req('GET', `/approvals/${d}`, { who: 'tda' })).body.batch).toMatchObject({ sub: { new: 1, ex: 0 } });
  });

  it('[T-P3-103][TP3103-08] 반영본 — 완료 문서의 반영된 항목 ID만(일부 반려된 변경 항목은 같은 이름이 사전에 있어도 빠진다)', async () => {
    await W('W-81', '가격', 'PRC');
    await W('W-82', '나이', 'AGE');
    const { id } = await readyBatch('tmod', 'word', [
      { v: { name: '가격', abbr: 'PRC', eng: 'price' }, st: 'chg', why: '변경', old: { eng: '' } }, { v: { name: '나이', abbr: 'AGE', eng: 'age' }, st: 'chg', why: '변경', old: { eng: '' } },
    ]);
    const sb = await submitNow(id, `s81-${id}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    const d = docIdOf(sb);
    const ri = await act('tda', d, 'reject-items', { why: '나이는 보류', items: ['r3'] });
    expect(ri.status, JSON.stringify(ri.body)).toBe(200);
    await finish(d);
    expect((await pg.db.select({ step: D.step }).from(D).where(eq(D.id, d)))[0]!.step).toBe('done');
    const ap = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/applied`, cookies: { neodb_sid: ck.tmod! } });
    expect(ap.statusCode, ap.body.slice(0, 300)).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(ap.rawPayload as never);
    const sh = wb.worksheets[1]!;
    const head = (sh.getRow(1).values as unknown[]).slice(1);
    const idCol = head.indexOf('항목 ID') + 1;
    expect(sh.rowCount).toBe(2);
    expect(sh.getRow(2).getCell(idCol).value).toBe('W-81');
  });

  /** 대량 묶음 — 고유 이름(한글 세 글자) · 약어(Q + 글자 넷), worker 판정 = 신규 */
  async function bigBatch(n: number, from: number): Promise<{ id: string }> {
    const u = await upload('tmod', { kind: 'word' }, { name: `big_${n}.xlsx`, data: await xlsxOf(['이름'], [['x']]) });
    expect(u.status).toBe(202);
    const id = u.body.id as string;
    const L = (k: number) => String.fromCharCode(65 + k);
    const rows: Fx[] = [];
    for (let j = from; j < from + n; j++) {
      const name = String.fromCharCode(0xb098 + (j % 100), 0xb098 + (Math.floor(j / 100) % 100), 0xb098 + Math.floor(j / 10000));
      const abbr = `Q${L(j % 26)}${L(Math.floor(j / 26) % 26)}${L(Math.floor(j / 676) % 26)}${L(Math.floor(j / 17576) % 26)}`;
      rows.push(nw({ name, abbr, eng: 'e' }));
    }
    const [b] = await pg.db.select().from(BT).where(eq(BT.id, id));
    for (let i = 0; i < n; i += 2000) {
      await pg.db.insert(RW).values(rows.slice(i, i + 2000).map((x, k) => ({ batchId: id, n: i + k + 1, r: i + k + 2, ...valueCols(x.v), st: 'new' as const, why: '신규' })));
    }
    const basis = await currentBasis(pg.db);
    await pg.db.update(BT).set({ status: 'ready', rowsTotal: n, rowsDone: n, counts: await countRows(pg.db, id), checkVer: basis.checkVer, dictRev: basis.dictRev, token: batchToken(b!, basis), rev: 2 }).where(eq(BT.id, id));
    return { id };
  }

  it('[T-P3-103][TP3103-06] 10만 행 — 계획(전체 재판정 · loadCheckEnv)이 PostgreSQL 매개변수 한도(65,535)를 넘지 않는다', async () => {
    const N = 100_000;
    const { id } = await bigBatch(N, 0);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body).slice(0, 500)).toBe(200);
    expect(plan.body.sub).toMatchObject({ new: N });
    expect(plan.body.blocks).toEqual([]);
  }, 600_000);

  it('[T-P3-103][TP3103-06] 대량 신청 — 5,500행(결재 항목 · 예약 · 예약 겹침 조회가 예전 방식이면 매개변수 한도를 넘는 크기)도 한 트랜잭션으로 신청된다', async () => {
    const N = 5_500;
    const { id } = await bigBatch(N, 0);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body.blocks).toEqual([]);
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: 2, idem: `s06-${id}`, body: { token: plan.body.token, why: '대량 신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body).slice(0, 500)).toBe(201);
    expect((sb.body.docs as Array<{ n: number; sub: { new: number } }>)[0]).toMatchObject({ n: N, sub: { new: N } });
    expect((await pg.db.select({ n: sql<number>`count(*)::int` }).from(schema.itemReservations).where(eq(schema.itemReservations.docId, docIdOf(sb))))[0]!.n).toBe(N);
  }, 600_000);

  /* ---------- 수정 2(재리뷰 1 TP3103-R1-01 ~ 05) ---------- */

  /** 판정 행 픽스처를 많이(2,000행씩) — fakeRead와 같은 칸 */
  async function bulkBatch(kind: string, rows: Fx[]): Promise<{ id: string }> {
    const u = await upload('tmod', { kind }, { name: `bulk_${rows.length}.xlsx`, data: await xlsxOf(['이름'], [['x']]) });
    expect(u.status).toBe(202);
    const id = u.body.id as string;
    const [b] = await pg.db.select().from(BT).where(eq(BT.id, id));
    for (let i = 0; i < rows.length; i += 2000) {
      await pg.db.insert(RW).values(rows.slice(i, i + 2000).map((x, k) => ({
        batchId: id, n: i + k + 1, r: i + k + 2, ...valueCols(x.v), st: x.st as 'new', rule: x.rule ?? null, bad: x.bad ?? null, why: x.why ?? '', old: x.old ?? null,
        itemId: x.itemId ?? null, itemVer: x.itemVer ?? null, doc: x.doc ?? null,
      })));
    }
    const basis = await currentBasis(pg.db);
    await pg.db.update(BT).set({ status: 'ready', rowsTotal: rows.length, rowsDone: rows.length, counts: await countRows(pg.db, id), checkVer: basis.checkVer, dictRev: basis.dictRev, token: batchToken(b!, basis), rev: 2 }).where(eq(BT.id, id));
    return { id };
  }

  it('[T-P3-103][TP3103-R1-01] 용어 기준본의 도메인 = 그 시점 이름 — 도메인 개명(코드V10 → 코드V12) 뒤 다른 도메인이 옛 이름을 다시 써도, V1 파일에서 설명만 고치면 도메인 참조는 그대로', async () => {
    await W('W-61', '코드', 'CD');
    await pg.owner.db.insert(schema.domains).values({ id: 'D-61', src: 'org', name: '코드V10', chosung: '', dataType: 'V', length: 10 } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-61', src: 'org', name: '고객코드', abbr: 'CUST_CD', chosung: '', domainId: 'D-61', description: '설명1' } as never);
    // V1 → V2: 용어 설명 고침(반영 이력 before = V1, domainId D-61)
    const t2 = await req('POST', '/approvals', {
      who: 'tmod2', idem: 'bk-61',
      body: { type: 'dict', basket: 'bk-61', title: '용어 고침', why: '설명', items: [{ key: 'a', kind: 'term', op: 'change', itemId: 'T-61', itemVer: 1, name: '고객코드', abbr: 'CUST_CD', after: { description: '설명2' } }] },
    });
    expect(t2.status, JSON.stringify(t2.body)).toBe(201);
    await finish(t2.body.id as string);
    // 그 뒤 도메인 개명(반영 이력 before.name = 코드V10) · 다른 도메인이 옛 이름을 다시 씀
    const d2 = await req('POST', '/approvals', {
      who: 'tmod2', idem: 'bk-61d',
      body: { type: 'dict', basket: 'bk-61d', title: '도메인 개명', why: '길이', items: [{ key: 'a', kind: 'domain', op: 'change', itemId: 'D-61', itemVer: 1, name: '코드V12', abbr: '', after: { name: '코드V12', length: 12 } }] },
    });
    expect(d2.status, JSON.stringify(d2.body)).toBe(201);
    await finish(d2.body.id as string);
    expect((await pg.db.select().from(schema.domains).where(eq(schema.domains.id, 'D-61')))[0]).toMatchObject({ name: '코드V12' });
    await pg.owner.db.insert(schema.domains).values({ id: 'D-62', src: 'org', name: '코드V10', chosung: '', dataType: 'V', length: 10 } as never);
    // V1 파일: 도메인 칸은 그때 이름(코드V10) 그대로, 설명만 고침 → 설명 충돌(설명1 → 설명2 · 설명3)
    const { id, rev } = await readyBatch('tmod', 'term', [{
      v: { name: '고객코드', abbr: 'CUST_CD', dom: '코드V10', desc: '설명3' }, st: 'conflict', itemId: 'T-61', itemVer: 1, why: '내려받은 뒤 설명 변경(V1 → V2)',
      three: [{ field: 'desc', base: '설명1', cur: '설명2', file: '설명3' }],
    }]);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'choice', edits: [{ n: 1, choice: 'file' }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    // 파일이 건드리지 않은 도메인 칸은 지금 값(D-61의 지금 이름 코드V12) — 옛 이름(코드V10 = 이제 D-62)으로 바뀌지 않는다
    expect(fx.body.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ dom: '코드V12', desc: '설명3' }) })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body.items).toEqual([expect.objectContaining({ op: 'change', id: 'T-61', dom: '코드V12', desc: '설명3' })]);
  });

  it('[T-P3-103][TP3103-R1-02] 옛 파일에 남은 미사용 코드값 — 신규로 판정 · 신청하지 않고(같은 이름 = 동일, 다른 이름 = 오류) 반영 뒤에도 미사용 그대로', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-7', src: 'org', name: '등급코드', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    await pg.owner.db.insert(schema.codeValues).values([
      { codeId: 'C-7', value: 'A', meaning: '에이', sort: 1 }, { codeId: 'C-7', value: 'X', meaning: '엑스', sort: 2, status: 'retired' },
      { codeId: 'C-7', value: 'Y', meaning: '와이', sort: 3, status: 'retired' },
    ] as never);
    const { id } = await readyBatch('tmod', 'code', [
      { v: { grp: '등급코드', v: 'A', nm: '에이에이', ord: '1' }, st: 'chg', why: '코드값명 변경', old: { nm: '에이' } },
      { v: { grp: '등급코드', v: 'X', nm: '엑스', ord: '2' }, st: 'same', why: '미사용 코드값' },
      { v: { grp: '등급코드', v: 'Y', nm: '와이와이', ord: '3' }, st: 'err', rule: 'X-CHECK', bad: 'v', why: '미사용 코드값' },
    ]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { chg: 1, new: 0 }, blocks: [] });
    expect((plan.body.items as Array<{ vals: Array<{ v: string }> }>)[0]!.vals.map((x) => x.v)).toEqual(['A']);
    const sb = await submitNow(id, `sr2-${id}`);
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    const [it0] = await pg.db.select().from(I).where(eq(I.docId, docIdOf(sb)));
    expect((it0!.after as { values: Array<{ value: string }> }).values.map((x) => x.value)).toEqual(['A']);
    await finish(docIdOf(sb));
    const vs = await pg.db.select({ v: schema.codeValues.value, nm: schema.codeValues.meaning, st: schema.codeValues.status })
      .from(schema.codeValues).where(eq(schema.codeValues.codeId, 'C-7')).orderBy(schema.codeValues.value);
    expect(vs).toEqual([{ v: 'A', nm: '에이에이', st: 'active' }, { v: 'X', nm: '엑스', st: 'retired' }, { v: 'Y', nm: '와이', st: 'retired' }]);
  });

  /** 이 시험이 잡은 잠금(holder 세션)을 기다리는 세션이 생길 때까지(sleep 대신 — pg_blocking_pids, TP3103-R2-02 · F-1079: 다른 대기는 세지 않는다) */
  async function untilLockWait(holder: number): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const [w] = (await pg.owner.db.execute(sql`select count(*)::int as n from pg_stat_activity where ${holder}::int = any(pg_blocking_pids(pid))`) as unknown as { rows: Array<{ n: number }> }).rows;
      if (Number(w?.n ?? 0) > 0) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('잠금을 기다리는 세션이 없습니다');
  }

  it('[T-P3-103][TP3103-R1-03][TP3103-R2-02][§13.4] 잠금 순서 — 일괄 신청이 사전 행을 기다리는 동안 그 행을 바꾸는 반영(행 FOR UPDATE → 세대 올리기)이 교착 없이 끝나고 신청은 409 DICT_BATCH_CHANGED(rows = 그 행)', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-9', src: 'org', name: '상태코드', chosung: '', ownType: 'VARCHAR', ownLength: 50 } as never);
    await pg.owner.db.insert(schema.codeValues).values([{ codeId: 'C-9', value: 'A', meaning: '가', sort: 1 }] as never);
    const { id } = await readyBatch('tmod', 'code', [{ v: { grp: '상태코드', v: 'A', nm: '가가', ord: '1' }, st: 'chg', why: '코드값명 변경', old: { nm: '가' } }]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body.blocks).toEqual([]);
    const rev = await batchRev(id);
    const g0 = (await currentBasis(pg.db)).dictRev;
    let pending: Promise<Reply> | null = null;
    let applyErr: unknown = null;
    // 최종 승인 반영과 같은 순서: 사전 행 FOR UPDATE → (신청이 그 행을 기다리는 것을 확인한 뒤) 사전 행 고침 = 세대 올리기(judge_bump) → 커밋 → 잠금 풂
    await pg.owner.db.transaction(async (t) => {
      await t.execute(sql`select 1 from dict.codes where id = 'C-9' for update`);
      const holder = Number((await t.execute(sql`select pg_backend_pid() as pid`) as unknown as { rows: Array<{ pid: number }> }).rows[0]!.pid);
      pending = req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev, idem: `sr3-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
      await untilLockWait(holder);
      await t.execute(sql`update dict.codes set ver = ver + 1 where id = 'C-9'`);
    }).catch((e: unknown) => { applyErr = e; });
    const sb = await pending!;
    expect(applyErr).toBeNull();
    // 행 잠금 직후 세대를 다시 본다 — 수정 대상 버전 어긋남(CONFLICT_STALE_REVISION)으로 빠지지 않고 계약대로 DICT_BATCH_CHANGED + 다시 확인할 행
    expect(sb.status, JSON.stringify(sb.body)).toBe(409);
    expect(sb.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', from: g0, to: g0 + 1, rows: [1] } });
    expect((await pg.db.select().from(D).where(eq(D.batchId, id))).length).toBe(0);
  }, 60_000);

  it('[T-P3-103][TP3103-R1-04] 사전이 바뀌어 409일 때 rows — 값은 그대로이고 현재 버전만 바뀐 행 · 파일에서 빠진 행도 담는다', async () => {
    await W('W-171', '원금', 'PRIN', { eng: 'p' });
    await W('W-172', '만기', 'MAT', { eng: 'm' });
    const { id } = await readyBatch('tmod', 'word', [
      { v: { name: '원금', abbr: 'PRIN', eng: 'principal' }, st: 'chg', why: '변경', old: { eng: 'p' } },
      { v: { name: '만기', abbr: 'MAT', eng: 'm' }, st: 'missing', itemId: 'W-172', itemVer: 1, why: '파일에서 빠짐' },
      nw({ name: '수수료', abbr: 'FEE', eng: 'fee' }),
    ]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { new: 1, chg: 1 }, blocks: [] });
    await pg.owner.db.update(schema.words).set({ ver: 2 } as never).where(sql`id in ('W-171', 'W-172')`);
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: await batchRev(id), idem: `sr4-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(409);
    expect(sb.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1, 2] } });
  });

  it('[T-P3-103][TP3103-R1-05] 보류 위주 대량 신청 — 보류 13,200행(행마다 매개변수 5개 = 66,000 > 65,535) · 신청 1행도 한 트랜잭션으로 신청되고 보류가 모두 남는다', async () => {
    const N = 13_200;
    const L = (k: number) => String.fromCharCode(65 + k);
    const gen = (j: number) => ({ name: String.fromCharCode(0xb098 + (j % 100), 0xb098 + (Math.floor(j / 100) % 100), 0xb098 + Math.floor(j / 10000)), abbr: `H${L(j % 26)}${L(Math.floor(j / 26) % 26)}${L(Math.floor(j / 676) % 26)}${L(Math.floor(j / 17576) % 26)}` });
    const ws = Array.from({ length: N }, (_, i) => ({ id: `WH-${i}`, ...gen(200_000 + i) }));
    for (let i = 0; i < N; i += 2000) await pg.owner.db.insert(schema.words).values(ws.slice(i, i + 2000).map((w) => ({ ...w, src: 'org', chosung: '', eng: 'e' })) as never);
    // 앞선 신청: 같은 단어들의 영문명 변경(결재 중 → 수정 예약) — 5,000건 이하씩 세 문서(한 문서 10만 항목 권고 잠금 한계는 F-1016, 범위 밖)
    for (let i = 0; i < N; i += 5000) {
      const a = await bulkBatch('word', ws.slice(i, i + 5000).map((w) => ({ v: { name: w.name, abbr: w.abbr, eng: 'f1' }, st: 'chg', why: '변경', old: { eng: 'e' } })));
      const sa = await submitNow(a.id, `sr5a-${a.id}`);
      expect(sa.status, JSON.stringify(sa.body).slice(0, 500)).toBe(201);
    }
    // 뒤 묶음: 같은 단어의 다른 변경 = 보류(waitDiff) 13,200 + 신규 1
    const b = await bulkBatch('word', [
      ...ws.map((w): Fx => ({ v: { name: w.name, abbr: w.abbr, eng: 'f2' }, st: 'waitDiff', why: '진행 중(같은 항목의 다른 변경) — 고친 값 보류', old: { eng: 'e' } })),
      nw({ ...gen(260_000), eng: 'e' }),
    ]);
    const plan = await req('GET', `/dict-batches/${b.id}/plan`, { who: 'tmod' });
    expect(plan.body, JSON.stringify(plan.body).slice(0, 500)).toMatchObject({ sub: { new: 1, hold: N }, blocks: [] });
    const sb = await req('POST', `/dict-batches/${b.id}/submit`, { who: 'tmod', ifMatch: 2, idem: `sr5b-${b.id}`, body: { token: plan.body.token, why: '보류 위주', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body).slice(0, 500)).toBe(201);
    expect((await pg.db.select({ n: sql<number>`count(*)::int` }).from(schema.dictBatchHolds).where(eq(schema.dictBatchHolds.batchId, b.id)))[0]!.n).toBe(N);
  }, 1_200_000);

  /* ---------- 수정 3(재리뷰 2 TP3103-R2-01 ~ 03) ---------- */

  it('[T-P3-103][TP3103-R2-01] 용어 기준본의 도메인 = 기준본 시각(내려받기 at)의 이름 — 내려받은 뒤 도메인 개명이 용어 V2보다 먼저고 다른 도메인이 옛 이름을 다시 써도, 설명만 고친 파일은 도메인 참조를 바꾸지 않는다', async () => {
    await W('W-181', '유형', 'TP');
    await pg.owner.db.insert(schema.domains).values({ id: 'D-181', src: 'org', name: '유형V8', chosung: '', dataType: 'V', length: 8 } as never);
    await pg.owner.db.insert(schema.terms).values({ id: 'T-181', src: 'org', name: '고객유형', abbr: 'CUST_TP', chosung: '', domainId: 'D-181', description: '설명1' } as never);
    const rename = async (key: string, ver: number, name: string, length: number) => {
      const r = await req('POST', '/approvals', {
        who: 'tmod2', idem: key,
        body: { type: 'dict', basket: key, title: '도메인 개명', why: '길이', items: [{ key: 'a', kind: 'domain', op: 'change', itemId: 'D-181', itemVer: ver, name, abbr: '', after: { name, length } }] },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      await finish(r.body.id as string);
    };
    // 내려받기 전 개명(유형V8 → 유형V10) — 기준본 시각의 이름은 유형V10(이 개명의 before.name 유형V8이 아니다)
    await rename('bk-81a', 1, '유형V10', 10);
    const ex = await api.app.inject({ method: 'POST', url: '/api/v1/dict-exports', payload: { kind: 'term', scope: 'org' }, cookies: { neodb_sid: ck.tmod! } });
    expect(ex.statusCode, ex.body.slice(0, 300)).toBe(200);
    const bl = String(ex.headers['x-baseline-id']);
    expect(await pg.db.select({ ver: BLI.ver }).from(BLI).where(sql`${BLI.baselineId} = ${bl} and ${BLI.itemId} = 'T-181'`)).toEqual([{ ver: 1 }]);
    // 내려받은 뒤: 도메인 개명(유형V10 → 유형V12)이 먼저, 그 다음 용어 V1 → V2(설명 고침 — 반영 이력 before.domainId = D-181)
    await rename('bk-81b', 2, '유형V12', 12);
    const t2 = await req('POST', '/approvals', {
      who: 'tmod2', idem: 'bk-81t',
      body: { type: 'dict', basket: 'bk-81t', title: '용어 고침', why: '설명', items: [{ key: 'a', kind: 'term', op: 'change', itemId: 'T-181', itemVer: 1, name: '고객유형', abbr: 'CUST_TP', after: { description: '설명2' } }] },
    });
    expect(t2.status, JSON.stringify(t2.body)).toBe(201);
    await finish(t2.body.id as string);
    // 다른 도메인이 기준본 시각의 이름(유형V10)을 다시 씀
    await pg.owner.db.insert(schema.domains).values({ id: 'D-182', src: 'org', name: '유형V10', chosung: '', dataType: 'V', length: 10 } as never);
    // 기준본 파일: 도메인 칸은 내려받을 때 이름(유형V10) 그대로, 설명만 고침 → 설명 충돌(설명1 → 설명2 · 설명3)
    const u = await upload('tmod', { kind: 'term', baselineId: bl }, { name: '용어_기준본.xlsx', data: await xlsxOf(['이름'], [['x']]) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    const rev = await fakeRead(id, [{
      v: { name: '고객유형', abbr: 'CUST_TP', dom: '유형V10', desc: '설명3' }, st: 'conflict', itemId: 'T-181', itemVer: 1, why: '내려받은 뒤 설명 변경(V1 → V2)',
      three: [{ field: 'desc', base: '설명1', cur: '설명2', file: '설명3' }],
    }]);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'choice', edits: [{ n: 1, choice: 'file' }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    // 파일이 건드리지 않은 도메인 칸은 지금 값(D-181의 지금 이름 유형V12) — 옛 이름(유형V10 = 이제 D-182)으로 바뀌지 않는다
    expect(fx.body.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ dom: '유형V12', desc: '설명3' }) })]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body.items).toEqual([expect.objectContaining({ op: 'change', id: 'T-181', dom: '유형V12', desc: '설명3' })]);
  });

  /** worker judge 스캔처럼 바뀐 항목 기록을 지금 세대까지 정리(투영 워터마크 이하 삭제) */
  const purgeDirty = () => pg.owner.db.execute(sql`delete from model.judge_dirty where kind = 'dict' and gen <= (select gen from model.judge_gens where kind = 'dict')`);

  it('[T-P3-103][TP3103-R2-03] 검증 세대 뒤 바뀐 항목 — 보존 확인과 변경 키를 한 스냅샷으로 읽는다(사이에 기록이 정리돼도 빈 결과가 아니다)', async () => {
    await W('W-93', '이자', 'INT', { eng: 'i' });
    const g0 = (await currentBasis(pg.db)).dictRev;
    await pg.owner.db.update(schema.words).set({ eng: 'ii' } as never).where(eq(schema.words.id, 'W-93'));
    // 조회 문장이 끝나자마자 정리가 커밋되는 경합 — 첫 문장 뒤에 정리한다(한 문장이면 그 문장의 스냅샷에는 기록이 남아 있다)
    let purged = false;
    const racy = {
      execute: async (s: SQL) => {
        const r = await pg.db.execute(s);
        if (!purged) { purged = true; await purgeDirty(); }
        return r;
      },
    };
    const got = await changedSince(racy as never, 'word', g0, ['W-93'], ['이자']);
    expect(got).not.toBeNull();
    expect({ ids: [...got!.ids], names: [...got!.names] }).toEqual({ ids: ['W-93'], names: ['이자'] });
    // 정리된 뒤에는 gen 뒤를 다 볼 수 없다 → null(부르는 쪽이 모든 행을 바뀐 것으로)
    expect(await changedSince(pg.db, 'word', g0, ['W-93'], ['이자'])).toBeNull();
  });

  it('[T-P3-103][TP3103-R2-03] 사전이 바뀌어 409일 때 rows — 기록이 남아 있으면 바뀐 행만(관계없는 변경이면 없음), 정리됐으면 모든 행 + 파일에서 빠진 행', async () => {
    await W('W-94', '수량', 'QTY', { eng: 'q' });
    await W('W-95', '단가', 'UPRC', { eng: 'u' });
    const { id } = await readyBatch('tmod', 'word', [
      { v: { name: '수량', abbr: 'QTY', eng: 'quantity' }, st: 'chg', why: '변경', old: { eng: 'q' } },
      { v: { name: '단가', abbr: 'UPRC', eng: 'u' }, st: 'missing', itemId: 'W-95', itemVer: 1, why: '파일에서 빠짐' },
      nw({ name: '할인', abbr: 'DSCNT', eng: 'discount' }),
    ]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.body).toMatchObject({ sub: { new: 1, chg: 1 }, blocks: [] });
    await W('W-96', '비고', 'RMK'); // 이 묶음과 관계없는 사전 변경 — 세대만 오른다
    const submit = async (k: string) => req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: await batchRev(id), idem: `${k}-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    const kept = await submit('sr6a');
    expect(kept.status, JSON.stringify(kept.body)).toBe(409);
    expect(kept.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [] } });
    await purgeDirty();
    const gone = await submit('sr6b');
    expect(gone.status, JSON.stringify(gone.body)).toBe(409);
    expect(gone.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1, 2, 3] } });
  });

  /* ---------- 수정 4(재리뷰 3 TP3103-R3-01 — D-101: 내보낼 때 파일에 쓴 도메인 이름을 기준본에 저장) ---------- */

  /**
   * 용어 기준본 도메인 시나리오: 도메인 개명 A→B → 내려받기(파일 도메인 칸 B) → B→A → 용어 V1→V2(설명) → 다른 도메인이 B를 씀 →
   * 설명만 고친 기준본 파일(도메인 칸 B 그대로). race = 내려받기 시각(기준본 at)이 A→B 반영보다 앞서고 행 조회는 그 뒤(개명된 값)인 경우.
   * legacy = 맵 없는 옛 기준본(이번 수정 전 기록).
   */
  async function termDomCase(t: { n: number; word: [string, string]; term: [string, string]; a: string; b: string }, o: { race?: boolean; legacy?: boolean } = {}): Promise<{ rows: J[]; items: J[]; m: Record<string, string> | null }> {
    const d1 = `D-${t.n}1`;
    const tid = `T-${t.n}`;
    await W(`W-${t.n}`, t.word[0], t.word[1]);
    await pg.owner.db.insert(schema.domains).values({ id: d1, src: 'org', name: t.a, chosung: '', dataType: 'V', length: 2 } as never);
    await pg.owner.db.insert(schema.terms).values({ id: tid, src: 'org', name: t.term[0], abbr: t.term[1], chosung: '', domainId: d1, description: '설명1' } as never);
    const rename = async (key: string, ver: number, name: string, length: number): Promise<string> => {
      const r = await req('POST', '/approvals', {
        who: 'tmod2', idem: key,
        body: { type: 'dict', basket: key, title: '도메인 개명', why: '길이', items: [{ key: 'a', kind: 'domain', op: 'change', itemId: d1, itemVer: ver, name, abbr: '', after: { name, length } }] },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      await finish(r.body.id as string);
      return r.body.id as string;
    };
    const docAB = await rename(`bk-${t.n}a`, 1, t.b, 3);
    const doneAt = (await pg.db.execute(sql`select done_at as at from appr.documents where id = ${docAB}`) as unknown as { rows: Array<{ at: string | Date }> }).rows[0]!.at;
    const doExport = () => api.app.inject({ method: 'POST', url: '/api/v1/dict-exports', payload: { kind: 'term', scope: 'org' }, cookies: { neodb_sid: ck.tmod! } });
    let ex: Awaited<ReturnType<typeof doExport>>;
    if (o.race) {
      // 내려받기 시각(now)은 행 조회보다 먼저 잡힌다 — 그 사이에 A→B가 반영된 경우: 기준본 at < A→B 반영 시각, 파일 도메인 칸은 B
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(new Date(doneAt).getTime() - 2000));
      try { ex = await doExport(); } finally { vi.useRealTimers(); }
    } else ex = await doExport();
    expect(ex.statusCode, ex.body.slice(0, 300)).toBe(200);
    const bl = String(ex.headers['x-baseline-id']);
    const [b0] = (await pg.db.execute(sql`select at, scope->'domNames' as m from intake.dict_baselines where id = ${bl}`) as unknown as { rows: Array<{ at: string | Date; m: Record<string, string> | null }> }).rows;
    if (o.race) expect(new Date(b0!.at).getTime()).toBeLessThan(new Date(doneAt).getTime());
    if (o.legacy) await pg.owner.db.execute(sql`update intake.dict_baselines set scope = scope - 'domNames' where id = ${bl}`);
    await rename(`bk-${t.n}b`, 2, t.a, 2);
    const t2 = await req('POST', '/approvals', {
      who: 'tmod2', idem: `bk-${t.n}t`,
      body: { type: 'dict', basket: `bk-${t.n}t`, title: '용어 고침', why: '설명', items: [{ key: 'a', kind: 'term', op: 'change', itemId: tid, itemVer: 1, name: t.term[0], abbr: t.term[1], after: { description: '설명2' } }] },
    });
    expect(t2.status, JSON.stringify(t2.body)).toBe(201);
    await finish(t2.body.id as string);
    expect((await pg.db.select().from(schema.domains).where(eq(schema.domains.id, d1)))[0]).toMatchObject({ name: t.a });
    // 다른 도메인이 파일에 쓰인 이름(B)을 씀
    await pg.owner.db.insert(schema.domains).values({ id: `D-${t.n}2`, src: 'org', name: t.b, chosung: '', dataType: 'V', length: 3 } as never);
    const u = await upload('tmod', { kind: 'term', baselineId: bl }, { name: `용어_기준본_${t.n}.xlsx`, data: await xlsxOf(['이름'], [['x']]) });
    expect(u.status, JSON.stringify(u.body)).toBe(202);
    const id = u.body.id as string;
    const rev = await fakeRead(id, [{
      v: { name: t.term[0], abbr: t.term[1], dom: t.b, desc: '설명3' }, st: 'conflict', itemId: tid, itemVer: 1, why: '내려받은 뒤 설명 변경(V1 → V2)',
      three: [{ field: 'desc', base: '설명1', cur: '설명2', file: '설명3' }],
    }]);
    const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: rev, body: { source: 'choice', edits: [{ n: 1, choice: 'file' }] } });
    expect(fx.status, JSON.stringify(fx.body)).toBe(200);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    return { rows: fx.body.rows as J[], items: plan.body.items as J[], m: b0!.m };
  }

  it('[T-P3-103][TP3103-R3-01] 용어 기준본의 도메인 = 파일에 쓴 값(D-101) — 내려받기 시각 기록과 행 조회 사이에 A→B 개명이 반영돼도, B→A 뒤 다른 도메인이 B를 쓸 때 설명만 고친 파일은 원래 도메인을 유지한다', async () => {
    const r = await termDomCase({ n: 301, word: ['등급', 'GRD'], term: ['고객등급', 'CUST_GRD'], a: '등급V2', b: '등급V3' }, { race: true });
    // 파일이 건드리지 않은 도메인 칸(B = 기준값)은 지금 값(D-3011의 지금 이름 A) — B(이제 D-3012)로 바뀌지 않는다
    expect(r.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ dom: '등급V2', desc: '설명3' }) })]);
    expect(r.items).toEqual([expect.objectContaining({ op: 'change', id: 'T-301', dom: '등급V2', desc: '설명3' })]);
    // 기준본에 파일에 쓴 바로 그 값(도메인 ID → 파일의 도메인 칸 B)
    expect(r.m).toMatchObject({ 'D-3011': '등급V3' });
  });

  it('[T-P3-103][TP3103-R3-01] A→B 개명 뒤 내려받기 → B→A → 다른 도메인이 B를 씀 — 설명만 고친 파일은 원래 도메인을 유지한다', async () => {
    const r = await termDomCase({ n: 302, word: ['순위', 'RNK'], term: ['고객순위', 'CUST_RNK'], a: '순위V2', b: '순위V3' });
    expect(r.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ dom: '순위V2', desc: '설명3' }) })]);
    expect(r.items).toEqual([expect.objectContaining({ op: 'change', id: 'T-302', dom: '순위V2', desc: '설명3' })]);
    // 기준본에 파일에 쓴 바로 그 값(도메인 ID → 파일의 도메인 칸 B)
    expect(r.m).toMatchObject({ 'D-3021': '순위V3' });
  });

  it('[T-P3-103][TP3103-R3-01] 맵 없는 옛 기준본 — 이력 방식(기준본 시각 뒤 처음 반영된 도메인 변경의 before.name)으로 기준값을 만든다', async () => {
    const r = await termDomCase({ n: 303, word: ['단계', 'STG'], term: ['고객단계', 'CUST_STG'], a: '단계V2', b: '단계V3' }, { legacy: true });
    // 이력 방식 기준값 = B→A의 before.name(B) = 파일 값 → 도메인 칸은 지금 값(A). 기준값이 없으면(3방향 병합 안 함) 파일 값 B로 바뀐다
    expect(r.rows).toEqual([expect.objectContaining({ values: expect.objectContaining({ dom: '단계V2', desc: '설명3' }) })]);
    expect(r.items).toEqual([expect.objectContaining({ op: 'change', id: 'T-303', dom: '단계V2', desc: '설명3' })]);
    // 기준본에 파일에 쓴 바로 그 값(도메인 ID → 파일의 도메인 칸 B)
    expect(r.m).toMatchObject({ 'D-3031': '단계V3' });
  });

  describe('[MD-13] 왕복 확인(T-P3-902)', () => {
    const verify = (id: string, who = 'tmod') => req('POST', `/dict-batches/${id}/verify`, { who, idem: `vf-${Math.random()}` });
    const stored = async (id: string) => (await pg.db.select({ at: BT.roundTripAt, rev: BT.rev }).from(BT).where(eq(BT.id, id)))[0]!;
    /** 실제 파일 → worker 판정 → 신청 */
    async function submitted(kind: string, head: string[], rows: string[][], k: string): Promise<{ id: string; doc: string }> {
      const u = await upload('tmod', { kind, mode: 'init' }, { name: `${k}.csv`, data: Buffer.from([head, ...rows].map((r) => r.join(',')).join('\n') + '\n') });
      expect(u.status, u.raw).toBe(202);
      const id = u.body.id as string;
      expect(await work(id)).toBe('ready');
      const sb = await submitNow(id, `vs-${k}`);
      expect(sb.status, sb.raw).toBe(201);
      return { id, doc: docIdOf(sb) };
    }

    it('[MD-13] 신규 단어 — 반영 전 409 · 남의 묶음 404 · 권한 없는 역할 403 · 반영 뒤 모두 같으면 왕복 완료(시각 · 감사, rev 그대로), 사전이 바뀌면 다른 행 · 시각 유지', async () => {
      await W('W-901', '왕복있던', 'RTOLD', { eng: 'old' });
      const { id, doc } = await submitted('word', ['단어명', '영문약어명', '영문명', '설명'], [['왕복가', 'RTGA', 'rt ga', '설명가'], ['왕복있던', 'RTOLD', 'new eng', '설명나']], 'rt1');
      const early = await verify(id);
      expect([early.status, early.body.code], early.raw).toEqual([409, 'CONFLICT_STATE']);
      await finish(doc);
      expect((await verify(id, 'tmod2')).status).toBe(404);
      for (const who of ['town', 'tadm']) expect((await verify(id, who)).status, who).toBe(403);
      expect((await req('POST', `/dict-batches/${id}/verify`, { idem: 'vf-anon' })).status).toBe(401);
      const before = await stored(id);
      expect(before.at).toBeNull();
      const v = await verify(id);
      expect(v.status, v.raw).toBe(200);
      expect(v.body).toMatchObject({ total: 2, diff: 0, rows: [], batch: { id, rev: Number(before.rev), roundTripAt: expect.any(String) } });
      const done = await stored(id);
      expect([done.at instanceof Date, done.rev]).toEqual([true, before.rev]);
      const acts = async () => (await pg.db.select({ act: AE.act, why: AE.why }).from(AE).where(eq(AE.act, '엑셀 일괄 왕복 확인')));
      expect(await acts()).toEqual([{ act: '엑셀 일괄 왕복 확인', why: '2행 모두 동일 → 왕복 완료' }]);
      // 다시 확인해도 시각 · 감사는 한 번
      expect((await verify(id)).body).toMatchObject({ diff: 0 });
      expect([(await stored(id)).at, (await acts()).length]).toEqual([done.at, 1]);
      // 그 뒤 사전이 바뀌었다 — 파일이 낸 칸만 견준다(다른 칸은 달라도 같은 것)
      await pg.owner.db.update(schema.words).set({ isFormat: true }).where(eq(schema.words.id, 'W-901'));
      expect((await verify(id)).body).toMatchObject({ diff: 0 });
      await pg.owner.db.update(schema.words).set({ eng: 'changed' }).where(eq(schema.words.id, 'W-901'));
      const d = await verify(id);
      expect(d.body).toMatchObject({ total: 2, diff: 1, rows: [{ itemId: 'W-901', name: '왕복있던', fields: [{ field: 'eng', file: 'new eng', cur: 'changed' }] }] });
      expect((await stored(id)).at).toEqual(done.at);
    });

    it('[MD-13][MD-31] 코드값 — 앞자리 0까지 같으면 완료, 값 이름이 다르거나 값이 사용 중지면 다른 행(시각 없음)', async () => {
      await pg.owner.db.insert(schema.codes).values({ id: 'C-901', src: 'org', name: '왕복코드', abbr: 'RT_CD', chosung: '', ownType: 'CHAR', ownLength: 2 } as never);
      const { id, doc } = await submitted('code', ['코드명', '코드값', '코드값명', '순서'], [['왕복코드', '01', '하나', '1'], ['왕복코드', '02', '둘', '2']], 'rt2');
      await finish(doc);
      const CV = schema.codeValues;
      await pg.owner.db.update(CV).set({ meaning: '이름바뀜' }).where(sql`${CV.codeId} = 'C-901' and ${CV.value} = '01'`);
      await pg.owner.db.update(CV).set({ status: 'retired' }).where(sql`${CV.codeId} = 'C-901' and ${CV.value} = '02'`);
      const d = await verify(id);
      expect(d.status, d.raw).toBe(200);
      expect(d.body).toMatchObject({ total: 2, diff: 2 });
      expect((d.body.rows as Array<{ fields: J[] }>)[0]!.fields).toEqual([expect.objectContaining({ field: 'nm', file: '하나', cur: '이름바뀜' })]);
      expect((await stored(id)).at).toBeNull();
      await pg.owner.db.update(CV).set({ meaning: '하나', status: 'active' }).where(sql`${CV.codeId} = 'C-901' and ${CV.value} = '01'`);
      await pg.owner.db.update(CV).set({ status: 'active' }).where(sql`${CV.codeId} = 'C-901' and ${CV.value} = '02'`);
      expect((await verify(id)).body).toMatchObject({ total: 2, diff: 0, batch: { roundTripAt: expect.any(String) } });
    });

    it('[R-28 · TP3055-02 · TP3055-03] 남의 시스템 전용 코드(T-P3-902 수정 1 · 01 · 02) — 올린 사람이 지금 볼 수 없으면 파일에 적어도 없는 코드와 같고, 왕복 확인은 새 응답도 멱등 재생도 그 행을 빼고 센다', async () => {
      const O = pg.owner.pool;
      await seedCatalogDefaults(pg.owner.db);
      await O.query("insert into catalog.systems (code, name, dbms, schema_name) values ('RQMS', 'R', 'Oracle', 'RQ') on conflict do nothing");
      await addUser(pg.db, { id: 'tout', roles: ['modeler'] });
      await pg.owner.db.update(schema.users).set({ kind: 'out', until: '2099-12-31' }).where(eq(schema.users.id, 'tout'));
      const lg = await api.login('tout', PW);
      ck.tout = lg.cookie!;
      const grant = () => O.query("insert into iam.user_systems (user_id, system_code) values ('tout', 'RQMS')");
      const revoke = () => O.query("delete from iam.user_systems where user_id = 'tout'");
      await O.query(`insert into dict.codes (id, src, name, abbr, chosung, own_type, own_length, scope, target_system) values
        ('C-951', 'org', '공개왕복', 'OPEN_RT', '', 'CHAR', 2, 'common', null), ('C-952', 'org', '전용왕복', 'SEC_RT', '', 'CHAR', 2, 'system', 'RQMS')`);
      await O.query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-952', '01', '비밀이름', 1), ('C-951', '01', '하나', 1)");
      const up = async (rows: string[]) => {
        const u = await upload('tout', { kind: 'code', mode: 'init' }, { name: 'sec.csv', data: Buffer.from(['코드명,코드값,코드값명,순서', ...rows].join('\n') + '\n') });
        expect(u.status, u.raw).toBe(202);
        expect(await work(u.body.id as string)).toBe('ready');
        return u.body.id as string;
      };
      const rev = async (id: string) => Number((await stored(id)).rev);
      const shown = (r: J) => [r.st, r.rule, r.bad, r.why, r.old, r.itemId];
      // ① 볼 수 없는 코드 = 없는 코드 (worker 판정 · 한 행 고치기)
      const a = await up(['전용왕복,01,딴이름,1', '없는왕복,01,딴이름,1', '전용왕복,999,길다,2']);
      const rs = async (id: string, who = 'tout') => (await req('GET', `/dict-batches/${id}/rows`, { who })).body.items as J[];
      const [x, y, z] = await rs(a);
      expect(shown(x!)).toEqual(shown(y!));
      expect(shown(z!)).toEqual(shown(y!));
      const fx = await req('POST', `/dict-batches/${a}/fixes`, { who: 'tout', ifMatch: await rev(a), body: { source: 'cell', preview: true, edits: [{ n: 1, values: { nm: '또' } }, { n: 2, values: { nm: '또' } }] } });
      expect(fx.status, fx.raw).toBe(200);
      const [fa, fb] = fx.body.rows as J[];
      expect(shown(fa!)).toEqual(shown(fb!));
      expect(JSON.stringify(await rs(a)) + fx.raw).not.toContain('비밀이름');
      // ② 볼 수 있을 때 판정한 행도 범위를 잃으면 가린다(행 목록 · 계획)
      await grant();
      const b = await up(['전용왕복,01,딴이름,1']);
      expect((await rs(b))[0]).toMatchObject({ st: 'chg', old: { nm: '비밀이름' } });
      await revoke();
      expect(shown((await rs(b))[0]!)).toEqual(shown(y!));
      const pl = await req('GET', `/dict-batches/${b}/plan`, { who: 'tout' });
      expect([pl.raw.includes('비밀이름'), pl.raw.includes('C-952'), pl.body.items]).toEqual([false, false, []]);
      expect((await rs(b, 'tda'))[0]).toMatchObject({ st: 'chg' });
      // ③ 왕복 확인
      await grant();
      const c = await up(['공개왕복,02,둘,2', '전용왕복,02,둘,2']);
      const p = await req('GET', `/dict-batches/${c}/plan`, { who: 'tout' });
      const subRev = await rev(c);
      const subBody = { token: p.body.token, why: '신청', ackWarn: true };
      const sb = await req('POST', `/dict-batches/${c}/submit`, { who: 'tout', ifMatch: subRev, idem: 'sec-sub', body: subBody });
      expect(sb.status, sb.raw).toBe(201);
      await finish(docIdOf(sb));
      await O.query("update dict.code_values set meaning = '바뀐비밀' where code_id = 'C-952' and value = '02'");
      await O.query("update dict.code_values set meaning = '바뀐공개' where code_id = 'C-951' and value = '02'");
      const vf = (idem: string) => req('POST', `/dict-batches/${c}/verify`, { who: 'tout', idem });
      expect((await vf('sec-k1')).body).toMatchObject({ total: 2, diff: 2 });
      await revoke();
      for (const k of ['sec-k1', 'sec-k2']) {
        const v = await vf(k);
        expect([v.status, v.body.total, v.body.diff, /바뀐비밀|C-952/.test(v.raw)], `${k} ${v.raw}`).toEqual([200, 1, 1, false]);
      }
      // 가려진 행이 있으면 나머지가 같아도 왕복 완료로 적지 않는다
      await O.query("update dict.code_values set meaning = '둘' where code_id = 'C-951' and value = '02'");
      // F-1218 — 뺀 행이 있다는 표시(수는 싣지 않는다)
      expect((await vf('sec-k3')).body).toMatchObject({ total: 1, diff: 0, partial: true, batch: { roundTripAt: null } });
      expect((await vf('sec-k1')).body.partial).toBe(true);
      // 볼 수 있는 행이 없으면 재생도 409
      await O.query("update dict.codes set scope = 'system', target_system = 'RQMS' where id = 'C-951'");
      for (const k of ['sec-k1', 'sec-k4']) expect((await vf(k)).body, k).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'noRows', partial: true } });
      await grant();
      const all = (await vf('sec-k1')).body;
      expect(all).toMatchObject({ total: 2, diff: 2 });
      expect(all).not.toHaveProperty('partial');
      // 뺀 채 저장된 응답은 다시 볼 수 있게 되면 새로 견준다
      const full = (await vf('sec-k3')).body;
      expect(full).toMatchObject({ total: 2 });
      expect(full).not.toHaveProperty('partial');
      // [TP3055-03] 열람권을 잃은 뒤 같은 키로 신청을 다시 보내면 저장된 201 대신 404
      await revoke();
      const replay = await req('POST', `/dict-batches/${c}/submit`, { who: 'tout', ifMatch: subRev, idem: 'sec-sub', body: subBody });
      expect([replay.status, replay.body.code], replay.raw).toEqual([404, 'NOT_FOUND']);
      expect(replay.raw).not.toMatch(/전용왕복|C-952/);
      // [TP3055-02] 검증 뒤 코드 열람권을 잃고 신청 — 바뀐 행(409 DICT_BATCH_CHANGED)보다 먼저 공용 404
      await grant();
      const d = await up(['전용왕복,03,셋,3']);
      const pd = await req('GET', `/dict-batches/${d}/plan`, { who: 'tout' });
      await revoke();
      const sd = await req('POST', `/dict-batches/${d}/submit`, { who: 'tout', ifMatch: await rev(d), idem: 'sec-sub-d', body: { token: pd.body.token, why: '신청', ackWarn: true } });
      expect([sd.status, sd.body.code], sd.raw).toEqual([404, 'NOT_FOUND']);
      expect(sd.body).not.toHaveProperty('detail');
      await grant();
    });

    describe('[R-28] 열람권을 잃은 전용 코드의 저장 행(T-P3-902 수정 2)', () => {
      const O = () => pg.owner.pool;
      const grant = () => O().query("insert into iam.user_systems (user_id, system_code) values ('tout', 'RQMS') on conflict do nothing");
      const revoke = () => O().query("delete from iam.user_systems where user_id = 'tout'");
      const shown = (r: J) => [r.st, r.rule, r.bad, r.why, r.old, r.itemId];
      const list = async (id: string, qs = '') => (await req('GET', `/dict-batches/${id}/rows${qs}`, { who: 'tout' })).body as { items: Array<J & { n: number }>; total: number; nextCursor: string | null };
      const fix = async (id: string, edits: J[], preview = true) => req('POST', `/dict-batches/${id}/fixes`, { who: 'tout', ifMatch: String((await stored(id)).rev), body: { source: 'cell', preview, edits } });
      const upX = async (rows: unknown[][]) => {
        const u = await upload('tout', { kind: 'code', mode: 'init' }, { name: 'hid.xlsx', data: await xlsxOf(['코드명', '코드값', '코드값명', '순서'], rows as string[][]) });
        expect(u.status, u.raw).toBe(202);
        expect(await work(u.body.id as string)).toBe('ready');
        return u.body.id as string;
      };
      beforeAll(async () => {
        await O().query("insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-971', 'org', '자릿C2', '', 'CHAR', 2)");
        await O().query(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values
          ('C-971', 'org', '자릿전용', 'HID_A', '', 'D-971', 'system', 'RQMS'), ('C-972', 'org', '자릿공개', 'HID_B', '', 'D-971', 'common', null)`);
        await O().query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-971', '01', '비밀이름', 1)");
      });

      it('[R-28] 01 — 저장된 X-ZERO(자릿수 · 보정값)를 다시 검증 · 미리보기 · 저장 · 목록 · 가이드 어디서도 다시 쓰지 않는다, 볼 수 있으면 그대로 남는다', async () => {
        await grant();
        const id = await upX([['자릿전용', 1, '하나', 1], ['없는자릿', 1, '하나', 1]]);
        expect((await list(id)).items[0]).toMatchObject({ st: 'err', rule: 'X-ZERO', why: expect.stringContaining("'01'") });
        const edits = [{ n: 1, values: { nm: '또' } }, { n: 2, values: { nm: '또' } }];
        expect(((await fix(id, edits)).body.rows as J[])[0]).toMatchObject({ rule: 'X-ZERO' });
        await revoke();
        for (const preview of [true, false]) {
          const f = await fix(id, edits, preview);
          expect(f.status, f.raw).toBe(200);
          const [a, b] = f.body.rows as J[];
          expect(shown(a!), `preview ${preview}`).toEqual(shown(b!));
          expect(f.raw).not.toMatch(/'01'|X-ZERO/);
        }
        const l = await list(id);
        expect(shown(l.items[0]!)).toEqual(shown(l.items[1]!));
        expect(JSON.stringify(await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' }))).not.toMatch(/'01'|X-ZERO/);
      });

      it('[R-28] 07 — 분류로 거르기 · 전체 수 · 쪽 나눔 · 묶음 집계가 보이는 분류(err) 기준이고, 못 보는 코드의 ‘빠짐’ 행은 없는 행이다', async () => {
        await grant();
        const id = await upX([['자릿전용', '01', '딴이름', 1], ['자릿공개', '01', '하나', 1], ['자릿전용', '02', '둘', 2], ['자릿공개', '02', '둘', 2]]);
        await pg.owner.db.insert(RW).values({ batchId: id, n: 5, r: null, st: 'missing', itemId: 'C-971', itemVer: 1, grp: '자릿전용', why: '파일에서 빠짐' } as never);
        const ns = async (qs: string) => { const l = await list(id, qs); return [l.total, l.items.map((r) => [r.n, r.st])]; };
        expect(await ns('?st=chg')).toEqual([1, [[1, 'chg']]]);
        await revoke();
        expect(await ns('')).toEqual([4, [[1, 'err'], [2, 'new'], [3, 'err'], [4, 'new']]]);
        expect(await ns('?st=chg')).toEqual([0, []]);
        expect(await ns('?st=missing')).toEqual([0, []]);
        expect(await ns('?st=new')).toEqual([2, [[2, 'new'], [4, 'new']]]);
        expect(await ns('?st=err')).toEqual([2, [[1, 'err'], [3, 'err']]]);
        const p1 = await list(id, '?st=err&limit=1');
        expect([p1.total, p1.items.map((r) => r.n)]).toEqual([2, [1]]);
        const p2 = await list(id, `?st=err&limit=1&cursor=${p1.nextCursor!}`);
        expect([p2.total, p2.items.map((r) => r.n), p2.nextCursor]).toEqual([2, [3], null]);
        expect(((await req('GET', `/dict-batches/${id}`, { who: 'tout' })).body.batch as J).counts).toMatchObject({ err: 2, new: 2, chg: 0, missing: 0 });
        const f = await fix(id, [{ n: 5, choice: 'unuse', unuseWhy: '안 씀' }, { n: 1, values: { v: '09' } }]);
        expect(f.body, f.raw).toMatchObject({ skipped: [{ n: 5, why: '없는 행' }], counts: { err: 2, chg: 0, missing: 0 } });
        // [F-1210] 이력 목록의 batch.counts도 같은 ‘보이는 분류’ — 못 보는 코드의 chg · missing 행을 세지 않는다(저장된 counts는 그 행까지 센다)
        const stored = (await pg.db.select({ counts: BT.counts }).from(BT).where(eq(BT.id, id)))[0]!.counts as J;
        expect(stored).toMatchObject({ chg: 1, err: 0 });
        const mine = (await req('GET', '/dict-batches?who=me', { who: 'tout' })).body.items as J[];
        expect(mine.find((x) => x.id === id)!.counts).toMatchObject({ err: 2, new: 2, chg: 0, missing: 0 });
        // 다시 볼 수 있으면 저장된 분류 그대로
        await grant();
        expect(await ns('?st=chg')).toEqual([1, [[1, 'chg']]]);
      });

      it('[R-28][F-1211 · TP6205-01] 보정본 숨김 열 — 코드 칸을 공개 코드로 고친 뒤 열람권을 잃으면 파일의 원래 항목 ID · 버전(못 보는 전용 코드)을 쓰지 않는다(D-118 가림)', async () => {
        await grant();
        const id = await upX([['자릿전용', '09', '아홉', 9]]); // 사전에 없는 값(새 코드값) — 고칠 수 있는 행
        const [before] = await pg.db.select().from(RW).where(eq(RW.batchId, id));
        expect([before!.itemId, before!.st]).toEqual(['C-971', 'new']);
        const f = await fix(id, [{ n: 1, values: { grp: '자릿공개' } }], false);
        expect(f.status, f.raw).toBe(200);
        const [after] = await pg.db.select().from(RW).where(eq(RW.batchId, id));
        expect([after!.itemId, (after!.fixed as J | null)?.['@fileId']], f.raw).toEqual(['C-972', 'C-971']);
        const hidden = async () => {
          const res = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/fixed`, cookies: { neodb_sid: ck.tout! } });
          expect(res.statusCode, res.body).toBe(200);
          const wb = new ExcelJS.Workbook();
          await wb.xlsx.load(res.rawPayload as never);
          const ws = wb.worksheets[0]!;
          const head = (ws.getRow(1).values as unknown[]).map((x) => String(x ?? ''));
          const all: string[] = [];
          wb.eachSheet((s) => s.eachRow((row) => row.eachCell((c) => all.push(c.text))));
          return { cols: [ws.getRow(2).getCell(head.indexOf('항목 ID')).text, ws.getRow(2).getCell(head.indexOf('버전')).text], all: all.join('|') };
        };
        // 볼 수 있으면 파일 값 그대로(F-1211)
        const seen = await hidden();
        expect(seen.cols).toEqual(['C-971', String(before!.itemVer ?? '')]);
        await revoke();
        const cut = await hidden();
        expect(cut.cols).toEqual(['', '']);
        expect(cut.all).not.toMatch(/C-971/);
      });

      /* ---------- 수정 3 — 규칙 A(저장된 item_id가 못 보는 코드면 이름이 무엇이든 가린다) · 규칙 B(앞 판정은 그룹이 그대로이고 가려지지 않는 행에서만) ---------- */

      /** 묶음 파일(가이드 · 보정본)의 모든 칸 글 */
      const fileText = async (id: string, variant: string): Promise<string> => {
        const res = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/${variant}`, cookies: { neodb_sid: ck.tout! } });
        expect(res.statusCode, variant).toBe(200);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(res.rawPayload as never);
        const out: string[] = [];
        wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => out.push(c.text))));
        return out.join('|');
      };

      it('[R-28] 08(수정 3 · 규칙 A) — 같은 이름의 공개 코드가 있어도 저장된 항목이 못 보는 전용 코드면 목록 · 거르기 · 집계 · 고치기 · 계획 · 파일 모두 가린다', async () => {
        await O().query(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, own_type, own_length, scope, target_system) values
          ('C-973', 'org', '같은이름코드', 'HID_C', '', 'D-971', null, null, 'system', 'RQMS'), ('C-974', 'org', '같은이름코드', 'HID_D', '', null, 'VARCHAR', 10, 'common', null)`);
        await O().query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-973', '01', '비밀이름', 1)");
        await grant();
        const id = await upX([['같은이름코드', 1, '하나', 1], ['같은이름코드', '01', '딴이름', 1], ['없는자릿', '01', '하나', 1], ['자릿공개', '02', '둘', 2]]);
        await pg.owner.db.insert(RW).values({ batchId: id, n: 5, r: null, st: 'missing', itemId: 'C-973', itemVer: 1, grp: '같은이름코드', why: '파일에서 빠짐' } as never);
        const before = (await list(id)).items;
        expect(before[0]).toMatchObject({ st: 'err', rule: 'X-ZERO', itemId: 'C-973' });
        expect(before[1]).toMatchObject({ st: 'chg', old: { nm: '비밀이름' }, itemId: 'C-973' });
        await revoke();
        const leak = /비밀이름|X-ZERO|C-973|엑셀이/;
        const same = async (when: string) => {
          const l = await list(id);
          expect([l.total, l.items.map((r) => r.n)], when).toEqual([4, [1, 2, 3, 4]]);
          expect(shown(l.items[0]!), when).toEqual(shown(l.items[2]!));
          expect(shown(l.items[1]!), when).toEqual(shown(l.items[2]!));
        };
        await same('목록');
        for (const [st, ns] of [['chg', []], ['missing', []], ['err', [1, 2, 3]], ['new', [4]]] as const) {
          const l = await list(id, `?st=${st}`);
          expect([l.total, l.items.map((r) => r.n)], st).toEqual([ns.length, ns]);
        }
        expect(((await req('GET', `/dict-batches/${id}`, { who: 'tout' })).body.batch as J).counts).toMatchObject({ err: 3, new: 1, chg: 0, missing: 0 });
        const pl = await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' });
        expect([(pl.body.items as J[]).map((i) => i.name), leak.test(pl.raw)], pl.raw).toEqual([['자릿공개'], false]);
        for (const v of ['guide', 'fixed']) expect(await fileText(id, v), v).not.toMatch(leak);
        // 가려진 행은 파일 안 겹침(같은 코드값)의 상대도 아니다 — 보이는 분류가 err이므로
        expect(((await fix(id, [{ n: 3, values: { grp: '같은이름코드' } }])).body.rows as J[])[0]).toMatchObject({ st: 'new', itemId: 'C-974' });
        for (const preview of [true, false]) {
          const f = await fix(id, [1, 2, 3].map((n) => ({ n, values: { nm: '또' } })), preview);
          const [a, b, c] = f.body.rows as J[];
          expect([shown(a!), shown(b!), leak.test(f.raw)], f.raw).toEqual([shown(c!), shown(c!), false]);
        }
        await same('고친 뒤');
      });

      it('[R-28] 01(수정 3 · 규칙 B) — X-ZERO가 저장된 행의 코드를 바꾸면 앞 판정을 버리고 새 코드로 처음부터 판정한다(볼 수 있어도 · 없어도), 되돌리면 다시 없는 코드', async () => {
        await O().query("insert into dict.codes (id, src, name, abbr, chosung, own_type, own_length, scope) values ('C-975', 'org', '자유공개', 'HID_E', '', 'VARCHAR', 10, 'common')");
        await grant();
        const id = await upX([['자릿전용', 1, '하나', 1], ['없는자릿', 2, '하나', 1]]);
        expect((await list(id)).items[0]).toMatchObject({ rule: 'X-ZERO', itemId: 'C-971' });
        const to = (grp: string) => [1, 2].map((n) => ({ n, values: { grp } }));
        const open = ['new', null, null, '새 코드값', null, 'C-975'];
        expect(((await fix(id, to('자유공개'))).body.rows as J[]).map(shown)).toEqual([open, open]);
        await revoke();
        for (const preview of [true, false]) {
          const f = await fix(id, to('자유공개'), preview);
          expect((f.body.rows as J[]).map(shown), f.raw).toEqual([open, open]);
          expect(f.raw).not.toMatch(/'01'|X-ZERO|C-971/);
        }
        expect((await list(id)).items.map(shown)).toEqual([open, open]);
        const pl = await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' });
        expect(pl.body, pl.raw).toMatchObject({ blocks: [], items: [{ name: '자유공개', id: 'C-975' }] });
        const back = (await fix(id, [{ n: 1, values: { grp: '자릿전용' } }, { n: 2, values: { grp: '없는자릿' } }], false)).body.rows as J[];
        expect(shown(back[0]!)).toEqual(shown(back[1]!));
        expect(back[0]).toMatchObject({ st: 'err', rule: 'X-CHECK', itemId: null });
      });

      it('[R-28] 규칙 A의 바탕(수정 3) — 고치기가 저장하는 항목은 그 판정에 쓴 코드라, 나중에 생긴 전용 코드로 판정한 행도 범위를 잃으면 가린다', async () => {
        await grant();
        const id = await upX([['나중코드', '01', '딴이름', 1]]);
        expect((await list(id)).items[0]).toMatchObject({ st: 'err', itemId: null });
        await O().query(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values
          ('C-976', 'org', '나중코드', 'HID_F', '', 'D-971', 'system', 'RQMS'), ('C-977', 'org', '나중코드', 'HID_G', '', 'D-971', 'common', null)`);
        await O().query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-976', '01', '비밀이름', 1)");
        expect(((await fix(id, [{ n: 1, values: { ord: '2' } }], false)).body.rows as J[])[0]).toMatchObject({ st: 'chg', old: { nm: '비밀이름' }, itemId: 'C-976' });
        await revoke();
        const l = await list(id);
        expect(l.items[0]).toMatchObject({ st: 'err', rule: 'X-CHECK', old: null, itemId: null });
        expect(JSON.stringify(l)).not.toContain('비밀이름');
      });

      it('[R-28][MD-13] 왕복 확인도 규칙 A(수정 3) — 저장된 항목이 못 보는 전용 코드인 행은 공개 코드에 반영됐어도 뺀다', async () => {
        await grant();
        const id = await upX([['자릿공개', '05', '다섯', 5], ['자릿공개', '06', '여섯', 6]]);
        const p = await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' });
        const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tout', ifMatch: String((await stored(id)).rev), idem: 'hid-sub3', body: { token: p.body.token, why: '신청', ackWarn: true } });
        expect(sb.status, sb.raw).toBe(201);
        await finish(docIdOf(sb));
        await pg.owner.db.update(RW).set({ itemId: 'C-971' }).where(sql`${RW.batchId} = ${id} and ${RW.n} = 1`);
        expect((await verify(id, 'tout')).body).toMatchObject({ total: 2, diff: 0 });
        await pg.owner.db.update(BT).set({ roundTripAt: null }).where(eq(BT.id, id));
        await revoke();
        expect((await verify(id, 'tout')).body).toMatchObject({ total: 1, diff: 0, batch: { roundTripAt: null } });
      });

      it('[TP3055-02 · R-28] 선행 열람권 검사는 신청 대상 행만 — 못 보는 코드의 ‘빠짐’ 행(계획에서 빠짐)이 있어도 공개 행만으로 신청되고, 신청 대상이 못 보는 코드면 404', async () => {
        await grant();
        const id = await upX([['자릿공개', '07', '일곱', 7]]);
        await pg.owner.db.insert(RW).values({ batchId: id, n: 2, r: null, st: 'missing', itemId: 'C-971', itemVer: 1, grp: '자릿전용', why: '파일에서 빠짐' } as never);
        await revoke();
        const p = await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' });
        expect([p.status, (p.body.items as J[]).map((x) => x.id), /C-971|자릿전용/.test(p.raw)], p.raw).toEqual([200, ['C-972'], false]);
        const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tout', ifMatch: String((await stored(id)).rev), idem: 'hid-sub4', body: { token: p.body.token, why: '신청', ackWarn: true } });
        expect(sb.status, sb.raw).toBe(201);
        const items = await pg.owner.db.select({ id: I.itemId }).from(I).where(eq(I.docId, docIdOf(sb)));
        expect(items.map((x) => x.id)).toEqual(['C-972']);
        await finish(docIdOf(sb));
        // 신청 대상(파일에 있는 행)이 못 보는 코드면 그대로 404
        await grant();
        const h = await upX([['자릿전용', '08', '여덟', 8]]);
        const ph = await req('GET', `/dict-batches/${h}/plan`, { who: 'tout' });
        await revoke();
        const sh = await req('POST', `/dict-batches/${h}/submit`, { who: 'tout', ifMatch: String((await stored(h)).rev), idem: 'hid-sub5', body: { token: ph.body.token, why: '신청', ackWarn: true } });
        expect([sh.status, sh.body.code, sh.body.detail], sh.raw).toEqual([404, 'NOT_FOUND', undefined]);
        // [TP3055-01] 이미 쓴 키를 다른 묶음에 다시 보내도 없는 묶음과 숨긴 코드 묶음의 응답이 같다
        const same = (r: { status: number; body: J }) => ({ status: r.status, code: r.body.code, message: r.body.message, field: r.body.field, detail: r.body.detail });
        const reuse = async (bid: string) => same(await req('POST', `/dict-batches/${bid}/submit`, { who: 'tout', ifMatch: '1', idem: 'hid-sub4', body: { token: 'x', why: '신청', ackWarn: true } }));
        // 기대를 따로 적는다(재리뷰 2 TP3055-01 중간) — 다른 요청에 쓴 키라 둘 다 409 CONFLICT_DUPLICATE(Idempotency-Key · 키 재사용),
        // 대상을 읽기 전의 판정이라 없는 묶음과 숨긴 코드 묶음이 같은 응답이다
        const gone = await reuse('00000000-0000-4000-8000-000000000000');
        const hid = await reuse(h);
        const reused = { status: 409, code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } };
        expect(gone, JSON.stringify(gone)).toMatchObject(reused);
        expect(hid, JSON.stringify(hid)).toMatchObject(reused);
        expect(hid).toEqual(gone);
      });

      it('[TP3055-02 · R-28] 선행 열람권 검사 = 신청 계획이 고른 행(재리뷰 2 신규 01) — 못 보는 코드가 저장된 오류 행 · 빠짐 행이 섞여도 공개 행만으로 신청되고, 고른 행에 못 보는 코드가 하나라도 있으면 404', async () => {
        await grant();
        // 1행: 저장된 오류(X-ZERO) — 판정에 쓴 코드가 전용 C-971. 2행: 공개 코드 C-972의 새 값. 3행: 못 보는 코드의 빠짐(미사용 선택)
        const id = await upX([['자릿전용', 1, '하나', 1], ['자릿공개', '09', '아홉', 9]]);
        await pg.owner.db.insert(RW).values({ batchId: id, n: 3, r: null, st: 'missing', itemId: 'C-971', itemVer: 1, grp: '자릿전용', why: '파일에서 빠짐', choice: 'unuse', unuseWhy: '안 씀' } as never);
        const before = (await list(id)).items;
        expect([before[0], before[1]]).toMatchObject([{ st: 'err', rule: 'X-ZERO', itemId: 'C-971' }, { itemId: 'C-972' }]);
        await revoke();
        const p = await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' });
        expect([p.status, (p.body.items as J[]).map((x) => x.id), /C-971|자릿전용/.test(p.raw)], p.raw).toEqual([200, ['C-972'], false]);
        const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tout', ifMatch: String((await stored(id)).rev), idem: 'hid-sub6', body: { token: p.body.token, why: '신청', ackWarn: true } });
        expect(sb.status, sb.raw).toBe(201);
        expect(sb.raw).not.toMatch(/C-971|자릿전용/);
        const items = await pg.owner.db.select({ id: I.itemId }).from(I).where(eq(I.docId, docIdOf(sb)));
        expect(items.map((x) => x.id)).toEqual(['C-972']);
        await finish(docIdOf(sb));
        // 고른 행(공개 새 값 + 못 보는 코드의 새 값)에 못 보는 코드가 섞이면 — 공개 행이 있어도 404, 바뀐 행 번호(detail)를 주지 않는다
        await grant();
        const m = await upX([['자릿공개', '10', '열', 10], ['자릿전용', '11', '열하나', 11]]);
        const pm = await req('GET', `/dict-batches/${m}/plan`, { who: 'tout' });
        await revoke();
        const sm = await req('POST', `/dict-batches/${m}/submit`, { who: 'tout', ifMatch: String((await stored(m)).rev), idem: 'hid-sub7', body: { token: pm.body.token, why: '신청', ackWarn: true } });
        expect([sm.status, sm.body.code, sm.body.detail], sm.raw).toEqual([404, 'NOT_FOUND', undefined]);
        await grant();
      });

      it('[TP3055-02 · R-28] 선행 열람권 검사는 저장된 판정의 코드 ID 기준(재리뷰 3 신규 02) — 저장된 공개 코드가 미사용이 되면 동명 전용 코드가 있든 없든 응답 · 보이는 행이 같다', async () => {
        await grant();
        await O().query(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values
          ('C-981', 'org', '동명없음', 'SAME_A', '', 'D-971', 'common', null), ('C-982', 'org', '동명있음', 'SAME_B', '', 'D-971', 'common', null)`);
        // 두 묶음을 같은 사전 세대에서 검증 — 1행은 각 공개 코드의 새 값(신청 대상)
        const a = await upX([['동명없음', '21', '스물하나', 1]]);
        const c = await upX([['동명있음', '21', '스물하나', 1]]);
        expect([(await list(a)).items[0], (await list(c)).items[0]]).toMatchObject([{ st: 'new', itemId: 'C-981' }, { st: 'new', itemId: 'C-982' }]);
        // 두 공개 코드를 미사용으로, 한쪽 이름에만 못 보게 될 전용 코드를 만든다
        await O().query("update dict.codes set status = 'retired' where id in ('C-981', 'C-982')");
        await O().query("insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values ('C-983', 'org', '동명있음', 'SAME_H', '', 'D-971', 'system', 'RQMS')");
        await O().query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-983', '21', '비밀스물', 1)");
        await revoke();
        // 보이는 행(목록) — 저장된 항목이 공개 코드라 둘 다 저장 판정 그대로
        const la = (await list(a)).items[0]!, lc = (await list(c)).items[0]!;
        expect([la.st, la.rule, la.bad, la.why, la.itemId], JSON.stringify(la)).toEqual(['new', null, null, la.why, 'C-981']);
        expect([lc.st, lc.rule, lc.bad, lc.why, lc.itemId], JSON.stringify(lc)).toEqual([la.st, la.rule, la.bad, la.why, 'C-982']);
        const pa = await req('GET', `/dict-batches/${a}/plan`, { who: 'tout' });
        const pc = await req('GET', `/dict-batches/${c}/plan`, { who: 'tout' });
        expect([pa.status, pc.status, pc.body.blocks], pc.raw).toEqual([200, 200, pa.body.blocks]);
        expect(pc.raw).not.toMatch(/C-983|비밀스물/);
        const sub = async (bid: string, token: unknown, idem: string) => req('POST', `/dict-batches/${bid}/submit`, { who: 'tout', ifMatch: String((await stored(bid)).rev), idem, body: { token, why: '신청', ackWarn: true } });
        const sa = await sub(a, pa.body.token, 'same-name-a');
        const sc = await sub(c, pc.body.token, 'same-name-c');
        // 기대: 둘 다 사전이 바뀐 409(신청 당시 고른 공개 코드가 미사용) — 동명 전용 코드의 유무로 갈리지 않는다
        const body = (r: { status: number; body: J }) => ({ status: r.status, code: r.body.code, message: r.body.message, field: r.body.field, detail: r.body.detail });
        expect(body(sa), sa.raw).toMatchObject({ status: 409, code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: [1] } });
        expect(body(sc), sc.raw).toEqual(body(sa));
        expect(sc.raw).not.toMatch(/C-983|비밀스물/);
        await grant();
      });

      it('[TP3055-02 · R-28] 신청하지 않는 숨긴 행은 바뀐 행이 아니다(재리뷰 3 신규 03) — 못 보게 된 코드의 동일 행이 재판정에서 오류가 돼도 공개 행 신청은 201, 응답 · 계획에 그 행 번호가 없다', async () => {
        await grant();
        // 1행: 공개 코드 C-972의 새 값(신청 대상). 2행: 전용 코드 C-971의 기존 값 그대로(동일 — 계획에서 빠짐)
        const id = await upX([['자릿공개', '13', '열셋', 13], ['자릿전용', '01', '비밀이름', 1]]);
        expect((await list(id)).items.map((x) => [x.n, x.st, x.itemId])).toEqual([[1, 'new', 'C-972'], [2, 'same', 'C-971']]);
        await revoke();
        const p = await req('GET', `/dict-batches/${id}/plan`, { who: 'tout' });
        expect([p.status, (p.body.items as J[]).map((x) => x.id), p.body.blocks], p.raw).toEqual([200, ['C-972'], []]);
        const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tout', ifMatch: String((await stored(id)).rev), idem: 'hid-same-1', body: { token: p.body.token, why: '신청', ackWarn: true } });
        expect(sb.status, sb.raw).toBe(201);
        expect(sb.raw).not.toMatch(/C-971|자릿전용|비밀이름/);
        const items = await pg.owner.db.select({ id: I.itemId }).from(I).where(eq(I.docId, docIdOf(sb)));
        expect(items.map((x) => x.id)).toEqual(['C-972']);
        await finish(docIdOf(sb));
        await grant();
      });

      // 재리뷰 4 신규 04(치명) — 저장된 항목이 없는 행(사전에 없는 코드 X-CHECK)은 이름이 같은 전용 코드가 있을 때만 가려져 409 rows에서 먼저 빠졌다.
      // 사전 변경 기록이 정리돼 changedSince가 null이면 남은 행을 모두 돌려주므로 rows 차이로 전용 코드의 존재가 드러났다.
      // 같은 묶음 모양(공개 코드의 새 값 + 사전에 없는 코드)을 두 개 검증하고 한쪽 이름에만 못 보는 전용 코드를 만든 뒤, 목록 · 집계 · 거르기 · 계획 · 신청 응답이 모두 같아야 한다
      it.each([
        ['사전 변경 기록이 남은 때(이름 · 항목 ID로 바뀐 행 찾기)', false],
        ['사전 변경 기록이 정리된 뒤(changedSince null — 모든 행 다시 확인)', true],
      ])('[TP3055-02 · R-28] 저장된 항목이 없는 행은 동명 전용 코드가 있든 없든 응답이 같다(재리뷰 4 신규 04) — %s', async (_t, purge) => {
        await grant();
        const tag = purge ? 'P' : 'K';
        const [na, nc] = [`없는코드${tag}A`, `없는코드${tag}B`];
        const v1 = purge ? '41' : '42';
        const a = await upX([['자릿공개', v1, '공개값', 1], [na, '01', '하나', 1]]);
        const c = await upX([['자릿공개', v1, '공개값', 1], [nc, '01', '하나', 1]]);
        expect([...(await list(a)).items, ...(await list(c)).items].map((x) => [x.n, x.st, x.rule, x.itemId])).toEqual([
          [1, 'new', null, 'C-972'], [2, 'err', 'X-CHECK', null], [1, 'new', null, 'C-972'], [2, 'err', 'X-CHECK', null],
        ]);
        // 한쪽 이름에만 못 보게 될 전용 코드 — 사전 세대가 오른다
        await O().query(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values ('C-98${purge ? 5 : 4}', 'org', $1, 'TWIN_${tag}', '', 'D-971', 'system', 'RQMS')`, [nc]);
        if (purge) await O().query("delete from model.judge_dirty where kind = 'dict'");
        await revoke();
        const body = (r: { status: number; body: J }) => ({ status: r.status, code: r.body.code, message: r.body.message, field: r.body.field, detail: r.body.detail });
        const seen = async (bid: string, idem: string) => {
          // 두 묶음은 2행 코드 이름만 다르다 — 그 칸만 빼고 견준다
          const rows = (await list(bid)).items.map(({ grp: _g, values, ...x }) => ({ ...x, values: { ...(values as J), grp: undefined } }));
          const errs = await list(bid, '?st=err');
          const g = await req('GET', `/dict-batches/${bid}`, { who: 'tout' });
          const p = await req('GET', `/dict-batches/${bid}/plan`, { who: 'tout' });
          const s = await req('POST', `/dict-batches/${bid}/submit`, { who: 'tout', ifMatch: String((await stored(bid)).rev), idem, body: { token: p.body.token, why: '신청', ackWarn: true } });
          return {
            rows, errs: [errs.total, errs.items.map((x) => x.n)], counts: (g.body.batch as J).counts, stale: g.body.stale,
            plan: [p.status, p.body.blocks, p.body.items, p.body.sub], submit: body(s), raw: s.raw + p.raw,
          };
        };
        const ra = await seen(a, `twin-${tag}-a`);
        const rc = await seen(c, `twin-${tag}-c`);
        // 기대: 사전 세대가 바뀐 409 — 기록이 정리됐으면 모든 행(1 · 2)을 다시 확인, 남았으면 짝지은 공개 코드 · 이름이 그대로라 다시 확인할 행 없음
        expect(ra.submit, JSON.stringify(ra.submit)).toMatchObject({ status: 409, code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', rows: purge ? [1, 2] : [] } });
        const { raw: rawC, ...restC } = rc;
        const { raw: _rawA, ...restA } = ra;
        expect(restC).toEqual(restA);
        expect(rawC).not.toMatch(/C-98[45]|TWIN_/);
        await grant();
      });

      it('[TP3055-02 · R-28] 동명 전용 코드가 검증 전부터 있어도(올린 사람이 못 봄) 목록 · 계획 · 201 신청 · 결재 항목 · 멱등 재생이 없을 때와 같다(재리뷰 4 신규 04)', async () => {
        // 두 묶음 = 각자의 공개 코드 새 값(신청 대상) + 사전에 없는 코드. 한쪽 이름에만 올린 사람이 못 보는 전용 코드가 검증 전부터 있다
        await O().query(`insert into dict.codes (id, src, name, abbr, chosung, domain_id, scope, target_system) values
          ('C-987', 'org', '공개W1', 'OPEN_W1', '', 'D-971', 'common', null), ('C-988', 'org', '공개W2', 'OPEN_W2', '', 'D-971', 'common', null),
          ('C-986', 'org', '없는코드WB', 'TWIN_W', '', 'D-971', 'system', 'RQMS')`);
        await revoke();
        const a = await upX([['공개W1', '51', '공개값', 1], ['없는코드WA', '01', '하나', 1]]);
        const c = await upX([['공개W2', '51', '공개값', 1], ['없는코드WB', '01', '하나', 1]]);
        // 두 묶음의 차이(공개 코드 · 없는 코드 이름 · 묶음 · 문서 식별자)만 지운 모양
        const norm = (s: string, bid: string) => s.replaceAll(bid, 'B').replaceAll(/UP-\d{4}-\d{4,}/g, 'UP-N') /* 결재 제목의 묶음 번호(F-1294) */.replaceAll(/C-98[78]/g, 'C-OPEN').replaceAll(/공개W[12]/g, '공개W').replaceAll(/OPEN_W[12]/g, 'OPEN_W')
          .replaceAll(/없는코드W[AB]/g, '없는코드W').replaceAll(/"(no|fileName|docId|id|at|createdAt|updatedAt|submittedAt|uploadedAt|verifiedAt|lastAt|expiresAt|fileSha256)":"[^"]*"/g, '"$1":"-"').replaceAll(/"fileBytes":\d+/g, '"fileBytes":0');
        const pj = (s: string, bid: string) => JSON.parse(norm(s, bid)) as unknown;
        const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon((x as J)[k])])) : x);
        const flow = async (bid: string, idem: string) => {
          const rows = await req('GET', `/dict-batches/${bid}/rows`, { who: 'tout' });
          const p = await req('GET', `/dict-batches/${bid}/plan`, { who: 'tout' });
          const send = async () => req('POST', `/dict-batches/${bid}/submit`, { who: 'tout', ifMatch: String(rev), idem, body: { token: p.body.token, why: '신청', ackWarn: true } });
          const rev = (await stored(bid)).rev;
          const s = await send();
          const again = await send();
          const items = s.status === 201 ? await pg.owner.db.select({ op: I.op, kind: I.kind, name: I.name, after: I.after }).from(I).where(eq(I.docId, docIdOf(s))) : [];
          return {
            rows: [rows.status, pj(rows.raw, bid)], plan: [p.status, pj(JSON.stringify({ ...p.body, token: undefined }), bid)],
            submit: [s.status, pj(JSON.stringify(canon(s.body)), bid)], replay: [again.status, pj(JSON.stringify(canon(again.body)), bid)], items: pj(JSON.stringify(items), bid), raw: rows.raw + p.raw + s.raw + again.raw,
          };
        };
        const fa = await flow(a, 'twin-w-a');
        const fc = await flow(c, 'twin-w-c');
        // 기대: 2행은 둘 다 사전에 없는 코드(X-CHECK), 공개 행만 201로 신청되고 같은 키 재전송은 같은 201
        expect([fa.submit[0], fa.replay[0], fa.plan[0]], fa.raw).toEqual([201, 201, 200]);
        expect(fa.replay[1]).toEqual(fa.submit[1]);
        expect(JSON.stringify(fa.rows[1])).toMatch(/X-CHECK/);
        const { raw: rawC, ...restC } = fc;
        const { raw: _rawA, ...restA } = fa;
        expect(restC).toEqual(restA);
        expect(rawC).not.toMatch(/C-986|TWIN_W/);
        await grant();
      });
    });

    it('[MD-13] 도메인(수정 1 · 03) — 이름이 아니라 저장된 타입 · 길이 · 소수 길이 · 그룹과 견준다', async () => {
      const O = pg.owner.pool;
      await O.query("insert into types.logical_types (ab, name, arg, kind) values ('N', '숫자', 'p,s', 'add') on conflict do nothing");
      await O.query("insert into dict.domain_groups (id, src, name) values ('G-91', 'org', '수치'), ('G-92', 'org', '딴그룹')");
      await O.query("insert into dict.domain_classes (id, src, group_id, name) values ('DC-91', 'org', 'G-91', '왕복액')");
      const { id, doc } = await submitted('domain', ['도메인그룹', '데이터 타입', '길이', '소수점 길이', '설명'], [['왕복액', 'N', '18', '2', '금액']], 'rt4');
      await finish(doc);
      expect((await verify(id)).body).toMatchObject({ total: 1, diff: 0 });
      const set = (text: string) => O.query(`update dict.domains set ${text} where name like '왕복액N18%'`);
      // 같은 뜻 — 표준 이름으로 저장 · 그룹 · 분류를 이어 줌
      await set("data_type = 'NUMERIC', class_id = 'DC-91', group_id = 'G-91'");
      expect((await verify(id)).body).toMatchObject({ diff: 0 });
      await set("data_type = 'VARCHAR', length = 10, scale = 4, class_id = null, group_id = 'G-92'");
      expect(((await verify(id)).body.rows as Array<{ fields: J[] }>)[0]!.fields).toEqual([
        expect.objectContaining({ field: 'dg', file: '왕복액', cur: '딴그룹' }), expect.objectContaining({ field: 'type', file: 'N', cur: 'VARCHAR' }),
        expect.objectContaining({ field: 'len', file: '18', cur: '10' }), expect.objectContaining({ field: 'scale', file: '2', cur: '4' }),
      ]);
    });

    it('[F-1205] 엑셀로 반영한 도메인은 도메인그룹 칸(분류 이름)대로 분류 · 그룹 연결을 저장하고, 연결을 모두 지우면 왕복 확인이 다르다', async () => {
      const O = pg.owner.pool;
      await O.query("insert into types.logical_types (ab, name, arg, kind) values ('N', '숫자', 'p,s', 'add') on conflict do nothing");
      await O.query("insert into dict.domain_groups (id, src, name) values ('G-1205', 'org', '연결수치')");
      await O.query("insert into dict.domain_classes (id, src, group_id, name) values ('DC-1205', 'org', 'G-1205', '연결액')");
      const { id, doc } = await submitted('domain', ['도메인그룹', '데이터 타입', '길이', '소수점 길이', '설명'], [['연결액', 'N', '12', '0', '연결 금액']], 'f1205a');
      await finish(doc);
      // ① 승인 뒤 분류 · 그룹 연결이 파일의 도메인그룹(분류 이름)대로
      expect((await O.query("select class_id, group_id from dict.domains where name like '연결액N12%'")).rows).toEqual([{ class_id: 'DC-1205', group_id: 'G-1205' }]);
      expect((await verify(id)).body).toMatchObject({ total: 1, diff: 0 });
      // ② 연결을 모두 지우면 이름 앞부분으로 대신 견주지 않는다 — 다름
      await O.query("update dict.domains set class_id = null, group_id = null where name like '연결액N12%'");
      expect(((await verify(id)).body.rows as Array<{ fields: J[] }>)[0]!.fields).toEqual([expect.objectContaining({ field: 'dg', file: '연결액', cur: '' })]);
    });

    it('[F-1205][TP6G7C1-01][TP6G7C1-02] 그룹 이름만 있는 도메인그룹 칸도 판정을 통과해 groupId만 저장하고, 반영본(분류 ≠ 그룹 이름 · 그룹만)을 그대로 다시 올리면 모두 동일', async () => {
      const O = pg.owner.pool;
      await O.query("insert into types.logical_types (ab, name, arg, kind) values ('N', '숫자', 'p,s', 'add') on conflict do nothing");
      await O.query("insert into dict.domain_groups (id, src, name) values ('G-1205C', 'org', '이음수치'), ('G-1205D', 'org', '이음그룹')");
      await O.query("insert into dict.domain_classes (id, src, group_id, name) values ('DC-1205C', 'org', 'G-1205C', '이음액')");
      // ① 그룹만 있는 이름(이음그룹) — 판정 통과(신규) · 신청 · 승인 뒤 group_id만
      const { id, doc } = await submitted('domain', ['도메인그룹', '데이터 타입', '길이', '소수점 길이', '설명'], [['이음액', 'N', '12', '0', '이음 금액'], ['이음그룹', 'N', '9', '0', '그룹만']], 'f1205c');
      expect((await rowsOf(id)).items.map((r) => [r.values.dg, r.st])).toEqual([['이음액', 'new'], ['이음그룹', 'new']]);
      await finish(doc);
      expect((await O.query("select name, class_id, group_id from dict.domains where name like '이음%' order by group_id")).rows).toEqual([
        { name: '이음액N12,0', class_id: 'DC-1205C', group_id: 'G-1205C' }, { name: '이음그룹N9,0', class_id: null, group_id: 'G-1205D' },
      ]);
      expect((await verify(id)).body).toMatchObject({ total: 2, diff: 0 });
      // ①-2 엑셀 묶음이 아닌 일반 도메인 신청은 그룹 이름만으로 분류 검사를 건너뛰지 않는다(TP6G7C1-RR1-01 — 목업 app.js 1237): 그룹 id를 실어도 분류 누락 400
      const gen = await req('POST', '/approvals', { who: 'tmod', idem: 'b-rr1-01', body: { type: 'dict', basket: 'b-rr1-01', title: 'b-rr1-01', why: '시험', items: [
        { key: 'd', kind: 'domain', op: 'add', name: '이음그룹N7,0', abbr: '', after: { dataType: 'NUMERIC', length: 7, scale: 0, groupId: 'G-1205D', classId: '' } },
      ] } });
      expect(gen.status, gen.raw).toBe(400);
      expect(gen.raw).toContain("도메인분류 '이음그룹'가 없음 — 분류를 같이 작성하세요");
      // ② 반영본 — 도메인그룹 칸은 분류 이름(그룹 이름이 아니라) · 그룹만이면 그룹 이름. 그대로 다시 올리면 모두 동일
      const ap = await api.app.inject({ method: 'GET', url: `/api/v1/dict-batches/${id}/files/applied`, cookies: { neodb_sid: ck.tmod! } });
      expect(ap.statusCode, ap.body.slice(0, 300)).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(ap.rawPayload as never);
      const sh = wb.worksheets[1]!;
      const dgCol = (sh.getRow(1).values as unknown[]).findIndex((x) => typeof x === 'string' && x.replace(/\s/g, '') === '도메인그룹');
      expect(dgCol, JSON.stringify(sh.getRow(1).values)).toBeGreaterThan(0);
      expect([2, 3].map((r) => sh.getRow(r).getCell(dgCol).value).sort()).toEqual(['이음그룹', '이음액']);
      const u = await upload('tmod', { kind: 'domain' }, { name: 'f1205c_반영본.xlsx', data: Buffer.from(ap.rawPayload) });
      expect(u.status, u.raw).toBe(202);
      expect(await work(u.body.id as string)).toBe('ready');
      expect((await rowsOf(u.body.id as string)).items.map((r) => [r.values.name, r.st, r.why]).sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1))).toEqual([
        ['이음그룹N9,0', 'same', expect.any(String)], ['이음액N12,0', 'same', expect.any(String)],
      ]);
    });

    it('[F-1205] 도메인도 자체 규격도 없는(무규격) 기존 코드에 값을 더하는 행은 판정에서 코드 그룹 칸 오류이고 신청되지 않는다', async () => {
      const O = pg.owner.pool;
      await O.query("insert into dict.codes (id, src, name, abbr, chosung) values ('C-1205', 'org', '무규격코드', 'NOSPEC_CD', '')");
      await O.query("insert into dict.code_values (code_id, value, meaning, sort, parent_value, status) values ('C-1205', 'A', '가', 1, null, 'active')");
      const u = await upload('tmod', { kind: 'code', mode: 'init' }, { name: 'f1205b.csv', data: Buffer.from('코드명,코드값,코드값명,순서\n무규격코드,A,가,1\n무규격코드,B,나,2\n') });
      expect(u.status, u.raw).toBe(202);
      const id = u.body.id as string;
      expect(await work(id)).toBe('ready');
      const why = '도메인도 자체 규격도 없는 코드입니다 — 사전 화면의 변경 폼에서 도메인이나 자체 규격(타입 · 길이)을 먼저 정하세요';
      expect((await rowsOf(id)).items.map((r) => [r.st, r.bad ?? null, r.st === 'err' ? r.why : null])).toEqual([['same', null, null], ['err', 'grp', why]]);
      const pl = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
      expect(pl.body).toMatchObject({ items: [], blocks: ['신청할 행이 없습니다'] });
      const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: await batchRev(id), idem: 'f1205b', body: { token: pl.body.token, why: '무규격', ackWarn: true } });
      expect(sb.status, sb.raw).not.toBe(201);
      expect((await O.query("select value from dict.code_values where code_id = 'C-1205' order by value")).rows).toEqual([{ value: 'A' }]);
    });

    it('[BH-excel-import-075][F-1300] 도메인 길이를 고치면 다시 계산된 도메인명 · 영문약어명도 고친 칸(fixed = 파일 값)으로 남는다', async () => {
      const O = pg.owner.pool;
      await O.query("insert into types.logical_types (ab, name, arg, kind) values ('N', '숫자', 'p,s', 'add') on conflict do nothing");
      await O.query("insert into dict.domain_groups (id, src, name) values ('G-93', 'org', '고침수치') on conflict do nothing");
      await O.query("insert into dict.domain_classes (id, src, group_id, name) values ('DC-93', 'org', 'G-93', '고침액') on conflict do nothing");
      const u = await upload('tmod', { kind: 'domain', mode: 'init' }, { name: 'fix075.csv', data: Buffer.from('도메인그룹,데이터 타입,길이,소수점 길이,설명\n고침액,N,9,,고칠 도메인\n') });
      expect(u.status, u.raw).toBe(202);
      const id = u.body.id as string;
      expect(await work(id)).toBe('ready');
      const [before] = (await rowsOf(id)).items as Array<J & { n: number; values: Record<string, string>; fixed: Record<string, string> | null }>;
      expect(before!.values.name, '계산된 도메인명').toMatch(/^고침액N9/);
      const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: await batchRev(id), body: { source: 'cell', edits: [{ n: before!.n, values: { len: '11' } }] } });
      expect(fx.status, fx.raw).toBe(200);
      const [after] = (await rowsOf(id)).items as Array<J & { values: Record<string, string>; fixed: Record<string, string> | null }>;
      expect(after!.values.name).toMatch(/^고침액N11/);
      expect(after!.fixed).toMatchObject({ len: '9', name: before!.values.name });
      if (before!.values.abbr !== undefined && before!.values.abbr !== after!.values.abbr) expect(after!.fixed!.abbr).toBe(before!.values.abbr);
    });

    it('[BH-excel-import-076][F-1300] 용어명을 고친 재판정 — 미등록 단어가 생기면 처음부터 같은 이름이던 행과 같은 사유(T-UNKWORD · 미등록 단어명)', async () => {
      const u = await upload('tmod', { kind: 'term' }, { name: 'fix076.csv', data: Buffer.from('용어명,도메인명,설명\n고객 번호,번호V20,이름 고칠 용어\n고객쀍말,번호V20,처음부터 미등록\n') });
      expect(u.status, u.raw).toBe(202);
      const id = u.body.id as string;
      expect(await work(id)).toBe('ready');
      const [r1, r2] = (await rowsOf(id)).items as Array<J & { n: number; st: string; rule: string | null; why: string }>;
      expect(r2).toMatchObject({ st: 'err', rule: 'T-UNKWORD' });
      expect(r2!.why).toMatch(/미등록 단어: [^—]*쀍[^—]* — 단어부터 등록하세요/);
      const fx = await req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch: await batchRev(id), body: { source: 'cell', edits: [{ n: r1!.n, values: { name: '고객쀍말' } }] } });
      expect(fx.status, fx.raw).toBe(200);
      const after = ((await rowsOf(id)).items as Array<J & { n: number; rule: string | null; why: string }>).find((r) => r.n === r1!.n)!;
      expect(after.rule).toBe('T-UNKWORD');
      expect(after.why).toBe(r2!.why);
    });

    it('[MD-31] 미사용 상위 값 아래 사용 중 값이 있는 코드(수정 1 · 05) — 값을 더해도 신청되고 상위 값은 미사용 그대로 남는다', async () => {
      const O = pg.owner.pool;
      await O.query("insert into dict.codes (id, src, name, abbr, chosung, own_type, own_length) values ('C-961', 'org', '계층왕복', 'TREE_RT', '', 'CHAR', 2), ('C-962', 'org', '어긋난계층', 'TREE_BAD', '', 'CHAR', 2)");
      await O.query(`insert into dict.code_values (code_id, value, meaning, sort, parent_value, status) values ('C-961', '09', '할아버지', 1, null, 'retired'), ('C-961', '10', '상위', 2, '09', 'retired'),
        ('C-961', '11', '하위', 3, '10', 'active'), ('C-961', '99', '안쓰는값', 9, null, 'retired'), ('C-962', '123', '긴값', 1, null, 'active')`);
      const { doc } = await submitted('code', ['코드명', '코드값', '코드값명', '순서'], [['계층왕복', '12', '새값', '4']], 'rt5');
      await finish(doc);
      expect((await O.query("select value, parent_value, status from dict.code_values where code_id = 'C-961' order by value")).rows).toEqual([
        { value: '09', parent_value: null, status: 'retired' }, { value: '10', parent_value: '09', status: 'retired' }, { value: '11', parent_value: '10', status: 'active' },
        { value: '12', parent_value: null, status: 'active' }, { value: '99', parent_value: null, status: 'retired' },
      ]);
      // 저장된 값이 이미 규격에 어긋난 코드 — 신청에서야 막히지 않고 계획에서 같은 문구로 알린다
      const u = await upload('tmod', { kind: 'code', mode: 'init' }, { name: 'bad.csv', data: Buffer.from('코드명,코드값,코드값명,순서\n어긋난계층,01,하나,1\n') });
      expect(await work(u.body.id as string)).toBe('ready');
      const pl = await req('GET', `/dict-batches/${u.body.id as string}/plan`, { who: 'tmod' });
      expect(pl.body.blocks).toEqual(["코드 '어긋난계층' — 자체 규격 CHAR(2) 길이 2자와 다른 값: 123"]);
    });

    it('[MD-13] 모든 항목이 빠진 문서는 반영본이 없어 409(noRows)', async () => {
      const { id, doc } = await submitted('word', ['단어명', '영문약어명', '영문명', '설명'], [['왕복빈', 'RTBIN', 'rt bin', '설명']], 'rt3');
      await finish(doc);
      await pg.owner.db.update(I).set({ status: 'rejected', rejectWhy: '뺌', rejectedBy: 'tda', rejectedAt: new Date() }).where(eq(I.docId, doc));
      const r = await verify(id);
      expect([r.status, r.body.detail], r.raw).toEqual([409, expect.objectContaining({ reason: 'noRows' })]);
    });
  });

  // 이 파일의 마지막 — 검수 기준을 저장한다
  it('[T-P3-302 수정 1 · 04] 검증한 뒤 검수 기준이 바뀌면 한 행만 고칠 수 없다(미리보기 포함) — 다시 검증한 뒤에는 된다', async () => {
    const fx = [nw({ name: '기준가', abbr: 'GAA', eng: 'ga' }), nw({ name: '기준나', abbr: 'NAA', eng: 'na' })];
    const { id, rev } = await readyBatch('tmod', 'word', fx);
    const basis = await currentBasis(pg.db);
    const body = defaultPolicyBody();
    body.fields.word.abbr.max = 4;
    const saved = await pg.owner.db.transaction((tx) => saveRulePolicy(tx, { expectVer: basis.checkVer, body: body as unknown as Record<string, unknown>, changes: [{ k: 'word' }], what: '시험', why: '', by: 'tda', byName: '시험 tda' }));
    expect(saved.ok).toBe(true);
    const fix = (ifMatch: number, preview: boolean) => req('POST', `/dict-batches/${id}/fixes`, { who: 'tmod', ifMatch, body: { source: 'cell', preview, edits: [{ n: 1, values: { eng: 'changed' } }] } });
    for (const preview of [true, false]) {
      const r = await fix(rev, preview);
      expect([r.status, r.body.code], r.raw).toEqual([409, 'CONFLICT_STATE']);
      expect(r.body).toMatchObject({ message: expect.stringContaining('[다시 검증]'), detail: { reason: 'policy', from: basis.checkVer, to: basis.checkVer + 1 } });
    }
    expect((await rowsOf(id)).items[0]!.values.eng).toBe('ga');
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, { who: 'tmod', ifMatch: rev, idem: `pol-${id}`, body: {} });
    expect(rv.status, rv.raw).toBe(202);
    const ok = await fix(await fakeRead(id, fx), false);
    expect(ok.status, ok.raw).toBe(200);
  });
});
