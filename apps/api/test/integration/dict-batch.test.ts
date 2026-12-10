import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { type DictRowValues, type Role } from '@neodb/domain';
import { classifyDictRows } from '@neodb/rules';
import { loadRulesCtx } from '../../src/approvals/approvals.sql.js';
import { currentBasis, loadBatchJudge, type StoredRow } from '../../src/dict-batch/dict-batch-ctx.js';
import { batchToken, judgedCols } from '../../src/dict-batch/dict-batch.service.js';
import { countRows, valueCols } from '../../src/dict-batch/dict-batch.sql.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P3-103 통합 — 사전 엑셀 일괄 API를 실제 DB(Testcontainers · 앱 계정)로: 올리기(multipart 20MB · 업로드 번호 · 불변 키 · outbox intake.read) →
// 읽기 결과(worker 102 몫 — 여기서는 같은 rules 판정 · 같은 ctx 함수로 행을 채운다) → 행 쪽 · 보정 · 계획 → 신청(§13.4 한 트랜잭션 · 결재 문서 batch 칸) →
// 낡은 제출 409 · 결재 목록 · 상세 batch → DA · 최종 승인 반영 → 반영본 · 가이드 · 편집용 내려받기(기준본 · 행 서명).

type J = Record<string, unknown>;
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
  /** worker 읽기(T-P3-102) 대신 — 행을 넣고 API와 같은 ctx · 같은 rules 판정으로 채운 뒤 ready · counts · 토큰(dictRev · checkVer = 지금) */
  async function fakeRead(id: string, rows: DictRowValues[]): Promise<number> {
    const [b] = await pg.db.select().from(BT).where(eq(BT.id, id));
    await pg.db.delete(RW).where(eq(RW.batchId, id));
    await pg.db.insert(RW).values(rows.map((v, i) => ({ batchId: id, n: i + 1, r: i + 2, ...valueCols(v), st: 'new' as const, why: '' })));
    const { ctx: rctx, users } = await loadRulesCtx(pg.db);
    const stored: StoredRow[] = rows.map((v, i) => ({ n: i + 1, r: i + 2, itemId: null, itemVer: null, values: v, st: 'new', rule: null, bad: null, why: '', pick: null, choice: null, unuseWhy: null }));
    const { ctx, inputs } = await loadBatchJudge(pg.db, users.get(b!.by)!, rctx, b!.kind, stored);
    for (const j of classifyDictRows(inputs, ctx)) await pg.db.update(RW).set(judgedCols(j)).where(and(eq(RW.batchId, id), eq(RW.n, j.n)));
    const basis = await currentBasis(pg.db);
    const rev = Number(b!.rev) + 1;
    await pg.db.update(BT).set({ status: 'ready', rowsTotal: rows.length, rowsDone: rows.length, counts: await countRows(pg.db, id), checkVer: basis.checkVer, dictRev: basis.dictRev, token: batchToken(b!, basis), rev }).where(eq(BT.id, id));
    return rev;
  }
  async function readyBatch(who: string, kind: string, rows: DictRowValues[]): Promise<{ id: string; no: string; rev: number }> {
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
      { name: '주문', abbr: 'ORD', eng: 'order' }, { name: '상품', abbr: 'PRD', eng: 'product' }, { name: '고객', abbr: 'CSTM', eng: 'customer' }, { name: '배송', abbr: 'DLV', eng: 'delivery' },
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
    expect((await req('GET', '/dict-batches?who=all', { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN' });
    const all = await req('GET', '/dict-batches?who=all&limit=200', { who: 'tda' });
    expect((all.body.items as J[]).some((b) => b.id === id)).toBe(true);
    const mine = await req('GET', '/dict-batches?kind=word', { who: 'tmod' });
    expect((mine.body.items as J[]).every((b) => b.by === 'tmod' && b.kind === 'word')).toBe(true);
    expect((await req('GET', `/dict-batches/${id}/rows?st=nope`, { who: 'tmod' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
  });

  it('[T-P3-103][MD-38] 보정 — 미리보기(저장 없음) · 저장(fix_rev · fixed · counts) · 찾아 바꾸기 서버 검증(규칙에 안 맞으면 건너뜀) · 403 · 404 · 409', async () => {
    const { id, rev } = await readyBatch('tmod', 'word', [{ name: '고객', abbr: 'CSTM', eng: 'customer' }, { name: '지역', abbr: 'RGN', eng: 'region' }]);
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
    const { id, rev } = await readyBatch('tmod', 'term', [{ name: '고객번호', dom: '번호V20', desc: '고객 식별 번호' }]);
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
    const { id, no, rev } = await readyBatch('tmod', 'word', [{ name: '계약', abbr: 'CNTR', eng: 'contract' }, { name: '고객', abbr: 'CSTM', eng: 'customer' }, { name: '지점', abbr: 'BRNC', eng: 'branch' }]);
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
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.stale).toMatchObject({ what: 'dict' });
    const plan2 = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect((plan2.body.blocks as string[]).length).toBe(1);
    const stale2 = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev + 1, idem: `b-${id}`, body: { token: plan2.body.token, why: '단어 일괄', ackWarn: true } });
    expect(stale2.body).toMatchObject({ code: 'DICT_BATCH_CHANGED', detail: { what: 'dict', from: before.dictRev, to: after.dictRev, rows: [] } });
    // 다시 검증 → reading + outbox, 읽기 결과(worker 몫)를 채운 뒤 신청
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, { who: 'tmod', ifMatch: rev + 1, idem: `r-${id}`, body: {} });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body).toMatchObject({ status: 'reading', rev: rev + 2 });
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${id}:read:${rev + 2}`))).length).toBe(1);
    const rev2 = await fakeRead(id, [{ name: '계약', abbr: 'CNTR', eng: 'contract' }, { name: '고객', abbr: 'CSTM', eng: 'customer' }, { name: '지점', abbr: 'BRNC', eng: 'branch office' }]);
    const plan3 = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan3.body.blocks).toEqual([]);
    expect((await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod2', ifMatch: rev2, idem: `c-${id}`, body: { token: plan3.body.token, why: '남의 것', ackWarn: true } })).body).toMatchObject({ code: 'NOT_FOUND' });
    expect((await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev2, idem: `d-${id}`, body: { token: plan3.body.token, why: ' ', ackWarn: true } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    const sb = await req('POST', `/dict-batches/${id}/submit`, { who: 'tmod', ifMatch: rev2, idem: `e-${id}`, body: { token: plan3.body.token, why: '단어 일괄 신청', ackWarn: true } });
    expect(sb.status, JSON.stringify(sb.body)).toBe(201);
    expect(sb.body).toMatchObject({ batch: { status: 'submitted', state: '신청됨', rev: rev2 + 1 } });
    const docs = sb.body.docs as Array<J & { id: string }>;
    expect(docs).toEqual([{ id: docs[0]!.id, step: 'da', title: `엑셀 일괄 — 단어 2건 (word_일괄.xlsx)`, part: 0, n: 2, sub: { new: 2, chg: 0, pick: 0, conflict: 0, unuse: 0, hold: 0, ex: 1 } }]);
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
    expect(dt.body).toMatchObject({ batch: ref, n: 2 });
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
    const { id, rev } = await readyBatch('tmod', 'word', [{ name: '번호', abbr: 'NO', eng: 'num' }, { name: '은행', abbr: 'BANK', eng: 'bank' }]);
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
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, { who: 'tmod', ifMatch: (g.body.batch as { rev: number }).rev, idem: `hr-${id}`, body: { holds: true } });
    expect(rv.status, JSON.stringify(rv.body)).toBe(202);
    expect(rv.body).toMatchObject({ parentId: id, status: 'reading', rowsTotal: 1 });
    expect((await pg.db.select().from(RW).where(eq(RW.batchId, rv.body.id as string))).map((r) => [r.n, r.r, r.name])).toEqual([[1, 2, '번호']]);
    expect((await req('GET', `/dict-batches/${id}`, { who: 'tmod' })).body.batch).toMatchObject({ holdNext: rv.body.id, holdLeft: 0 });
    expect((await pg.db.select().from(schema.dictBatchHolds).where(eq(schema.dictBatchHolds.batchId, id)))[0]).toMatchObject({ nextBatchId: rv.body.id });
    expect((await pg.db.select().from(OB).where(eq(OB.bizKey, `dictbatch:${rv.body.id as string}:read:1`))).length).toBe(1);
  });

  it('[T-P3-103][TP3101-04] 코드값 — 저장 값과 비교(같음 · 이름 변경 · 신규) · 한 코드 안 같은 값(CV-DUP) · 계획 항목은 코드 그룹 하나 = 항목 하나(id · ver)', async () => {
    await pg.owner.db.insert(schema.codes).values({ id: 'C-1', src: 'org', name: '성별코드', chosung: '', ver: 2 } as never);
    await pg.owner.db.insert(schema.codeValues).values([{ codeId: 'C-1', value: 'M', meaning: '남', sort: 1 }, { codeId: 'C-1', value: 'F', meaning: '여', sort: 2 }]);
    const { id } = await readyBatch('tmod', 'code', [
      { grp: '성별코드', v: 'M', nm: '남', ord: '1' }, { grp: '성별코드', v: 'F', nm: '여자', ord: '2' }, { grp: '성별코드', v: 'U', nm: '모름', ord: '3' }, { grp: '성별코드', v: 'U', nm: '중복', ord: '4' },
    ]);
    expect((await rowsOf(id)).items.map((r) => [r.st, r.rule])).toEqual([['same', null], ['chg', null], ['new', null], ['err', 'CV-DUP']]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, { who: 'tmod' });
    expect(plan.status, JSON.stringify(plan.body)).toBe(200);
    expect(plan.body).toMatchObject({ sub: { new: 1, chg: 1, ex: 2 } });
    expect(plan.body.items).toEqual([{ key: 'code:성별코드', kind: 'code', op: 'change', id: 'C-1', ver: 2, name: '성별코드', vals: [{ v: 'F', nm: '여자', ord: 2 }, { v: 'U', nm: '모름', ord: 3 }], rows: [3, 4] }]);
  });

  it('[T-P3-103][MD-38] 묶음 파일 — 원본 · 오류 가이드 · 반영 전 반영본 409 · 바구니 건수 · 버리기', async () => {
    const { id, rev } = await readyBatch('tmod', 'word', [{ name: '고객', abbr: 'CSTM', eng: 'customer' }]);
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
});
