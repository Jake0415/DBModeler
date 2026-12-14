import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { DICT_BATCH_DESC_APPEND, dictBatchRecheckToast, type Role } from '@neodb/domain';
import { DICT_BATCH_UNDO_MAX } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { runDictBatch } from '../../../worker/src/jobs/dict-batch.js';
import { dictRowSig } from '../../../worker/src/jobs/dict-batch-judge.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-002b 통합 — 101 계약 구현(@desc+ 매핑 · fixes itemId · dupOf · 사전 준비도 · 재검사 409 rowCount) + E2E 서버 결함(F-1351 도메인 약어 · F-1352 미등록 단어명).

type J = Record<string, unknown>;
type Row = J & { n: number; st: string; rule: string | null; why: string; itemId: string | null; values: Record<string, string>; fixed: Record<string, string> | null; dupOf?: string | null };
const ACCOUNTS: Record<string, Role[]> = { tmod: ['modeler'], tmod2: ['modeler'], tda: ['da'], town: ['owner'] };

function multipart(fields: Record<string, string>, file: { name: string; data: Buffer }): { payload: Buffer; headers: Record<string, string> } {
  const bd = `----neodb${Math.random().toString(16).slice(2)}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${bd}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file.data, Buffer.from('\r\n'));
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

describe('통합: 사전 엑셀 일괄 101 계약 구현 · 서버 결함(T-P4-002b)', () => {
  let pg: TestPg;
  let api: TestApi;
  let files: string;
  const ck: Record<string, string> = {};
  const O = (s: string, p: unknown[] = []) => pg.owner.pool.query(s, p);

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, who: string, o: { body?: unknown; ifMatch?: number; idem?: string } = {}) {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = o.idem;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), cookies: { neodb_sid: ck[who]! } });
    let body: J = {};
    try { body = res.json(); } catch { body = {}; }
    return { status: res.statusCode, body, raw: res.body };
  }
  const work = (id: string) => runDictBatch({ db: pg.db as never, filesDir: files, sigKey: 'it-sig-key' }, id);
  async function up(who: string, kind: string, head: string[], rows: string[][]): Promise<string> {
    const m = multipart({ kind, mode: 'init' }, { name: `${kind}.xlsx`, data: await xlsxOf(head, rows) });
    const res = await api.app.inject({ method: 'POST', url: '/api/v1/dict-batches', payload: m.payload, headers: { ...m.headers, 'idempotency-key': `u-${Math.random()}` }, cookies: { neodb_sid: ck[who]! } });
    expect(res.statusCode, res.body).toBe(202);
    const id = (res.json() as J).id as string;
    expect(await work(id)).toBe('ready');
    return id;
  }
  const rev = async (id: string) => Number((await pg.db.select({ rev: schema.dictBatches.rev }).from(schema.dictBatches).where(eq(schema.dictBatches.id, id)))[0]!.rev);
  const rows = async (id: string, who = 'tmod') => ((await req('GET', `/dict-batches/${id}/rows`, who)).body.items as Row[]);
  const fix = async (id: string, edits: unknown[], who = 'tmod') => req('POST', `/dict-batches/${id}/fixes`, who, { ifMatch: await rev(id), body: { source: 'cell', edits } });

  beforeAll(async () => {
    files = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-p4002b-'));
    process.env.FILES_DIR = files;
    process.env.DICT_ROW_SIG_KEY = 'it-sig-key';
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      ck[id] = (await api.login(id, PW)).cookie!;
    }
    await O(`insert into dict.words (id, src, name, abbr, chosung) values ('W-1', 'org', '고객', 'CUST', ''), ('W-2', 'org', '명', 'NM', ''),
      ('W-3', 'org', '산출물', 'DLVRBL', ''), ('W-4', 'org', '번호', 'NO', ''), ('W-5', 'common', '수량', 'QTY', '')`.replace("'common', '수량', 'QTY', ''", "'org', '수량', 'QTY', ''"));
    // 목업 5행(건수N5 · CNT_N5 — T-P4-002c 수정 1): 적힌 도메인명의 분류 단어 건수 = CNT
    await O(`insert into dict.words (id, src, name, abbr, chosung) values ('W-6', 'org', '건수', 'CNT', '')`);
    await O(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-1', 'org', '명V20', '', '', 'VARCHAR')`);
  }, 300_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); fs.rmSync(files, { recursive: true, force: true }); delete process.env.FILES_DIR; delete process.env.DICT_ROW_SIG_KEY; });

  it('[BH-excel-import-076][F-1352] 용어명을 고친 재판정 — T-UNKWORD 사유에 미등록 단어명(처음부터 미등록인 행과 같은 사유)', async () => {
    const id = await up('tmod', 'term', ['용어명', '도메인명', '설명'], [['고객 번호', '명V20', '이름 고칠 용어'], ['고객없는말쀍', '명V20', '처음부터 미등록']]);
    const before = await rows(id);
    expect(before.map((r) => r.st)).toEqual(['err', 'err']);
    expect(before[1]!.why).toMatch(/^미등록 단어: [^—]*쀍[^—]* — 단어부터 등록하세요$/);
    const r = await fix(id, [{ n: 1, values: { name: '고객없는말쀍' } }]);
    expect(r.status, r.raw).toBe(200);
    const after = (await rows(id))[0]!;
    expect(after).toMatchObject({ st: 'err', rule: 'T-UNKWORD' });
    expect(after.why).toBe(before[1]!.why);
  });

  it('[BH-excel-import-075][F-1351] 도메인 — 길이를 고치면 도메인명과 영문약어명 끝이 다시 계산되고 행 값 · fixed(파일 값)에 영문약어명이 실린다', async () => {
    const id = await up('tmod', 'domain', ['도메인 그룹', '데이터 타입', '길이', '설명', '도메인명'], [['명', 'V', '91', '고칠 도메인', '명V91']]);
    const first = (await rows(id))[0]!;
    expect(first.values).toMatchObject({ name: '명V91', abbr: 'NM_V91' });
    const r = await fix(id, [{ n: 1, values: { len: '93' } }]);
    expect(r.status, r.raw).toBe(200);
    const after = (await rows(id))[0]!;
    expect(after.values).toMatchObject({ name: '명V93', abbr: 'NM_V93', len: '93' });
    expect(after.fixed).toMatchObject({ name: '명V91', abbr: 'NM_V91', len: '91' });
  });

  it('[MD-09][F-1350] 분해 후보 선택 — 고른 분해로 약어를 다시 계산하지만 고친 칸(fixed)으로 남기지 않는다(목업: 후보 선택은 선택만)', async () => {
    await O(`insert into dict.words (id, src, name, abbr, chosung) values ('W-21', 'org', '뷁톳', 'JXAQ', ''), ('W-22', 'org', '숍뎅', 'KXBQ', ''), ('W-23', 'org', '뷁', 'GXCQ', ''), ('W-24', 'org', '톳숍뎅', 'HXDQ', '')`);
    const id = await up('tmod', 'term', ['용어명', '도메인명', '설명'], [['뷁톳숍뎅', '명V20', '분해 후보 둘']]);
    const before = (await rows(id))[0]!;
    expect(before.st).toBe('pick');
    const at = (before.cands as string[]).findIndex((c) => c.startsWith('뷁톳+숍뎅'));
    const r = await req('POST', `/dict-batches/${id}/fixes`, 'tmod', { ifMatch: await rev(id), body: { source: 'pick', edits: [{ n: 1, pick: at }] } });
    expect(r.status, r.raw).toBe(200);
    const after = (await rows(id))[0]!;
    expect(after.values.abbr).toBe('JXAQ_KXBQ');
    expect(after.fixed).toBeNull();
  });

  it('[BH-excel-import-033][F-1315] 열 매핑 @desc+ — 그 열을 설명 끝에 ‘머리글: 값’으로 덧붙여 다시 읽는다, 코드값 묶음은 400', async () => {
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명', '비고'], [['완화', 'MTGT', 'mitigation', '위험을 줄임', '2차 검토']]);
    expect((await rows(id))[0]!.values.desc).toBe('위험을 줄임');
    const r = await req('PUT', `/dict-batches/${id}/mapping`, 'tmod', { ifMatch: await rev(id), body: { overrides: { 4: DICT_BATCH_DESC_APPEND } } });
    expect(r.status, r.raw).toBe(202);
    expect(await work(id)).toBe('ready');
    expect((await rows(id))[0]!.values.desc).toBe('위험을 줄임\n비고: 2차 검토');
    const hm = (await req('GET', `/dict-batches/${id}`, 'tmod')).body as { headerMap: { columns: Array<{ index: number; status: string }> } };
    expect(hm.headerMap.columns.find((c) => c.index === 4)).toMatchObject({ status: 'append' });
    const cid = await up('tmod', 'code', ['코드명', '코드값', '코드값명', '비고'], [['상태', '01', '하나', 'x']]);
    const bad = await req('PUT', `/dict-batches/${cid}/mapping`, 'tmod', { ifMatch: await rev(cid), body: { overrides: { 3: DICT_BATCH_DESC_APPEND } } });
    expect(bad.status, bad.raw).toBe(400);
    expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'overrides' });
  });

  it('[BH-excel-import-087][BH-excel-import-088][F-1324] 행 dupOf(사전의 같은 이름 항목) · fixes itemId — dupOf면 기존 항목 변경으로, 다른 ID는 400, null은 새 항목으로 다시 판정', async () => {
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명'], [['산출물', 'DLVR', 'deliverable', '새 약어'], ['완충', 'BUFR', 'buffer', '']]);
    const [a, b] = await rows(id);
    expect(a).toMatchObject({ st: 'err', rule: 'X-NAMEDUP', itemId: null, dupOf: 'W-3' });
    expect(b!.dupOf).toBeNull();
    const wrong = await fix(id, [{ n: 1, itemId: 'W-1' }]);
    expect(wrong.status, wrong.raw).toBe(400);
    expect(wrong.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'itemId' });
    const code = await fix(id, [{ n: 2, itemId: 'W-2' }]);
    expect(code.status).toBe(400);
    const ok = await fix(id, [{ n: 1, itemId: 'W-3' }]);
    expect(ok.status, ok.raw).toBe(200);
    const now = (await rows(id))[0]!;
    expect(now).toMatchObject({ st: 'chg', itemId: 'W-3', dupOf: null });
    expect(now.old).toMatchObject({ abbr: 'DLVRBL' });
    // 다시 ID를 지우면 새 항목으로 다시 판정 — 같은 이름이라 다시 X-NAMEDUP(dupOf W-3)
    const clear = await fix(id, [{ n: 1, itemId: null }]);
    expect(clear.status, clear.raw).toBe(200);
    expect((await rows(id))[0]).toMatchObject({ st: 'err', rule: 'X-NAMEDUP', itemId: null, dupOf: 'W-3' });
  });

  it('[BH-excel-import-123][TP4101-07] 신청 — 결재 재검사(신청 목록 전체)에서 막힐 항목이 있으면 문서를 만들지 않고 행을 오류로 저장(커밋) · 409 CONFLICT_STATE recheck_blocked(count · rowCount)', async () => {
    // 같은 약어의 새 단어 둘 — 행 판정(한 행씩)은 통과, 신청 목록 전체 검사(약어를 다른 항목이 씀)는 막는다
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명'], [['재검사가', 'RCHK', 'recheck a', ''], ['재검사나', 'RCHK', 'recheck b', ''], ['재검사다', 'RCHD', 'recheck c', '']]);
    expect((await rows(id)).map((r) => r.st)).toEqual(['new', 'new', 'new']);
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect(plan.status, plan.raw).toBe(200);
    const docsBefore = (await O('select count(*)::int n from appr.documents')).rows[0].n as number;
    const r0 = await rev(id);
    const s = await req('POST', `/dict-batches/${id}/submit`, 'tmod', { ifMatch: r0, idem: `s-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(s.status, s.raw).toBe(409);
    expect(s.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'recheck_blocked', count: 2, rows: [1, 2], rowCount: 2 } });
    const d = s.body.detail as { count: number; items: Array<{ name: string; problems: string[] }>; rowCount: number };
    expect(d.items.map((x) => x.name)).toEqual(['재검사가', '재검사나']);
    expect(d.items[0]!.problems[0]).toMatch(/약어 RCHK/);
    // 각 항목의 문제 = 상대 항목 이름 + 약어 중복 문구 그대로(TP4002b-R04 — E2E 토스트 단언과 같은 문장)
    expect(d.items.map((x) => x.problems[0])).toEqual(["약어 RCHK를 '재검사나'가 씀", "약어 RCHK를 '재검사가'가 씀"]);
    expect(dictBatchRecheckToast(d)).toMatch(/^결재 재검사에서 막힐 항목이 2건 있습니다 — 재검사가: .+ 그 2행을 오류로 돌려 결과 검토를 열었습니다\. 고친 뒤 신청하세요$/);
    // 문서는 만들지 않았고, 행 오류 · 집계 · rev는 커밋됐다
    expect((await O('select count(*)::int n from appr.documents')).rows[0].n).toBe(docsBefore);
    const after = await rows(id);
    expect(after.map((r) => [r.st, r.rule])).toEqual([['err', 'W-DUPABBR'], ['err', 'W-DUPABBR'], ['new', null]]);
    expect(after[0]!.why).toMatch(/^약어 RCHK/);
    expect(await rev(id)).toBe(r0 + 1);
    const b = (await req('GET', `/dict-batches/${id}`, 'tmod')).body.batch as { status: string; counts: { err: number; new: number } };
    expect(b).toMatchObject({ status: 'ready', counts: { err: 2, new: 1 } });
  });

  /* ---------- 수정 1(TP4002b-01 ~ 03) ---------- */

  const submitNow = async (id: string, idem: string) => {
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect(plan.status, plan.raw).toBe(200);
    return req('POST', `/dict-batches/${id}/submit`, 'tmod', { ifMatch: await rev(id), idem, body: { token: plan.body.token, why: '신청', ackWarn: true } });
  };

  it('[BH-excel-import-123][TP4002b-01] 재검사에서 약어가 겹쳐 오류로 저장된 두 행 — 한 행의 약어를 고치면 짝 행도 함께 다시 판정(신규)되고 바로 신청된다', async () => {
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명'], [['짝검사가', 'PAIRK', 'pair a', ''], ['짝검사나', 'PAIRK', 'pair b', '']]);
    const s1 = await submitNow(id, `p1-${id}`);
    expect(s1.status, s1.raw).toBe(409);
    expect((await rows(id)).map((r) => [r.st, r.rule])).toEqual([['err', 'W-DUPABBR'], ['err', 'W-DUPABBR']]);
    const f = await fix(id, [{ n: 2, values: { abbr: 'PAIRL' } }]);
    expect(f.status, f.raw).toBe(200);
    // 짝 행(1)도 응답 · 저장에 신규로
    expect((f.body.rows as Row[]).map((r) => [r.n, r.st]).sort()).toEqual([[1, 'new'], [2, 'new']]);
    expect((await rows(id)).map((r) => r.st)).toEqual(['new', 'new']);
    const s2 = await submitNow(id, `p2-${id}`);
    expect(s2.status, s2.raw).toBe(201);
  });

  it('[BH-excel-import-123][TP4002b-01] 세 행이 겹쳐 한 행만 고치면 남은 두 행은 오류 그대로 — 신청 준비는 ‘판정 변경’(409 DICT_BATCH_CHANGED)으로 막지 않고 고친 행만 신청', async () => {
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명'], [['삼중가', 'TRIPK', 't a', ''], ['삼중나', 'TRIPK', 't b', ''], ['삼중다', 'TRIPK', 't c', '']]);
    expect((await submitNow(id, `t1-${id}`)).status).toBe(409);
    expect((await fix(id, [{ n: 1, values: { abbr: 'TRIPA' } }])).status).toBe(200);
    expect((await rows(id)).map((r) => r.st)).toEqual(['new', 'err', 'err']);
    // 남은 둘은 서로 겹쳐 계속 오류(계획의 판정 변경 아님) — 오류 행은 신청에서 빠지고 고친 행만 신청된다
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect((plan.body.blocks as string[]).join('\n')).not.toMatch(/판정이 바뀐 행/);
    const s = await submitNow(id, `t2-${id}`);
    expect(s.status, s.raw).toBe(201);
    expect((await rows(id)).map((r) => r.st)).toEqual(['new', 'err', 'err']);
  });

  it('[BH-excel-import-087][TP4002b-02] X-DUPID 복사 행 ‘ID 지우고 새 항목으로’ — 이름 · 약어가 같아도 지운 ID를 다시 붙이지 않고(다음 판정 · 신청 계획에서도), 짝 행은 X-DUPID가 풀린다', async () => {
    const sg = (ver: number) => dictRowSig('it-sig-key', { baselineId: 'BL-20261201-0900', itemId: 'W-3', ver });
    const head = ['단어명', '영문약어', '영문명', '단어설명', '항목 ID', '버전', '기준본', '행 서명'];
    const id = await up('tmod', 'word', head, [['산출물', 'DLVRBL', 'deliverable', '원본', 'W-3', '1', 'BL-20261201-0900', sg(1)], ['산출물', 'DLVRBL', 'deliverable', '복사', 'W-3', '1', 'BL-20261201-0900', sg(1)]]);
    expect((await rows(id)).map((r) => [r.st, r.rule, r.itemId])).toEqual([['err', 'X-DUPID', 'W-3'], ['err', 'X-DUPID', 'W-3']]);
    const f = await fix(id, [{ n: 2, itemId: null }]);
    expect(f.status, f.raw).toBe(200);
    const [a, b] = await rows(id);
    expect(b).toMatchObject({ itemId: null, st: 'err', rule: 'X-NAMEDUP', dupOf: 'W-3' });
    expect(b!.fixed).toMatchObject({ id: 'W-3' });
    expect(a).toMatchObject({ itemId: 'W-3' });
    expect(a!.rule).not.toBe('X-DUPID');
    // 다른 칸을 고친 다음 판정에서도 ID를 다시 붙이지 않는다
    expect((await fix(id, [{ n: 2, values: { desc: '복사 고침' } }])).status).toBe(200);
    expect((await rows(id))[1]).toMatchObject({ itemId: null, rule: 'X-NAMEDUP' });
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect(plan.status, plan.raw).toBe(200);
    expect((plan.body.blocks as string[]).join('\n')).not.toMatch(/판정이 바뀐 행/);
    // 다시 검증(worker)도 새 항목 의도를 지킨다
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, 'tmod', { ifMatch: await rev(id), idem: `rv-${id}`, body: {} });
    expect(rv.status, rv.raw).toBe(202);
    expect(await work(id)).toBe('ready');
    expect((await rows(id)).map((r) => [r.itemId, r.rule])).toEqual([['W-3', null], [null, 'X-NAMEDUP']]);
  });

  it('[BH-excel-import-087][BH-excel-import-088][TP4002b-02] 지운 복사 행에 다시 기존 항목 변경으로(088) — 원본 행도 같은 ID라 둘 다 X-DUPID(신청 준비와 같은 판정), 088 되돌리기(null)는 받는다', async () => {
    const sg = dictRowSig('it-sig-key', { baselineId: 'BL-20261201-0900', itemId: 'W-3', ver: 1 });
    const head = ['단어명', '영문약어', '영문명', '단어설명', '항목 ID', '버전', '기준본', '행 서명'];
    const id = await up('tmod', 'word', head, [['산출물', 'DLVRBL', 'deliverable', '원본', 'W-3', '1', 'BL-20261201-0900', sg], ['산출물', 'DLVRBL', 'deliverable', '복사', 'W-3', '1', 'BL-20261201-0900', sg]]);
    expect((await fix(id, [{ n: 2, itemId: null }])).status).toBe(200);
    expect((await rows(id))[1]!.dupOf).toBe('W-3');
    const again = await fix(id, [{ n: 2, itemId: 'W-3' }]);
    expect(again.status, again.raw).toBe(200);
    const now = await rows(id);
    expect(now.map((r) => [r.itemId, r.rule])).toEqual([['W-3', 'X-DUPID'], ['W-3', 'X-DUPID']]);
    // 파일 ID로 돌아왔으므로 보정 기록의 id는 지워진다
    expect(now[1]!.fixed?.id).toBeUndefined();
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect((plan.body.blocks as string[]).join('\n')).not.toMatch(/판정이 바뀐 행/);
    // 다시 X-DUPID라 ‘ID 지우고 새 항목으로’(null)를 받는다
    expect((await fix(id, [{ n: 2, itemId: null }])).status).toBe(200);
    expect((await rows(id)).map((r) => [r.itemId, r.rule])).toEqual([['W-3', null], [null, 'X-NAMEDUP']]);
  });

  it('[BH-excel-import-087][TP4002b-02] X-DUPID가 아닌 일반 행 · 088로 바꾸지 않은 행의 항목 ID는 지울 수 없다(400)', async () => {
    const sg = dictRowSig('it-sig-key', { baselineId: 'BL-20261201-0900', itemId: 'W-1', ver: 1 });
    const head = ['단어명', '영문약어', '영문명', '단어설명', '항목 ID', '버전', '기준본', '행 서명'];
    const id = await up('tmod', 'word', head, [['일반행', 'NRML', 'normal', '', '', '', '', ''], ['고객', 'CUST', 'customer', '고침', 'W-1', '1', 'BL-20261201-0900', sg]]);
    expect((await rows(id)).map((r) => [r.itemId, r.rule])).toEqual([[null, null], ['W-1', null]]);
    for (const n of [1, 2]) {
      const r = await fix(id, [{ n, itemId: null }]);
      expect(r.status, r.raw).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'itemId' });
    }
    expect((await rows(id))[1]).toMatchObject({ itemId: 'W-1', fixed: null });
  });

  it('[BH-excel-import-075][F-1351][TP4002b-03] 도메인 자동 약어 NM_V91 — 분류 단어가 없는 그룹으로 바꾸면 약어를 짓지 않고, 다른 분류면 그 단어로 다시(다시 검증 worker도 같은 값)', async () => {
    const id = await up('tmod', 'domain', ['도메인 그룹', '데이터 타입', '길이', '설명', '도메인명'], [['명', 'V', '91', '그룹 바꿈', '명V91'], ['명', 'V', '92', '다른 분류', '명V92']]);
    expect((await rows(id)).map((r) => r.values.abbr)).toEqual(['NM_V91', 'NM_V92']);
    expect((await fix(id, [{ n: 1, values: { dg: '없는분류' } }, { n: 2, values: { dg: '수량' } }])).status).toBe(200);
    const api1 = (await rows(id)).map((r) => r.values.abbr ?? '');
    expect(api1).toEqual(['', 'QTY_V92']);
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, 'tmod', { ifMatch: await rev(id), idem: `rv-${id}`, body: {} });
    expect(rv.status, rv.raw).toBe(202);
    expect(await work(id)).toBe('ready');
    expect((await rows(id)).map((r) => r.values.abbr ?? '')).toEqual(api1);
  });

  /* ---------- 수정 2(재리뷰 1 TP4002b-R01 ~ R03) ---------- */

  const blockedPair = async (nm: string, ab: string) => {
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명'], [[`${nm}가`, ab, 'pair a', ''], [`${nm}나`, ab, 'pair b', '']]);
    expect((await submitNow(id, `${ab}1-${id}`)).status).toBe(409);
    expect((await rows(id)).map((r) => [r.st, r.rule])).toEqual([['err', 'W-DUPABBR'], ['err', 'W-DUPABBR']]);
    return id;
  };

  it('[BH-excel-import-123][TP4002b-R01] 재검사로 약어가 겹친 두 행을 한 요청으로 고치되 약어는 그대로(설명만) — 둘 다 오류 유지, 신청 준비는 판정 변경으로 막지 않는다', async () => {
    const id = await blockedPair('묶음일', 'QAK');
    const f = await fix(id, [{ n: 1, values: { desc: '설명 가' } }, { n: 2, values: { desc: '설명 나' } }]);
    expect(f.status, f.raw).toBe(200);
    expect((f.body.rows as Row[]).map((r) => [r.n, r.st]).sort()).toEqual([[1, 'err'], [2, 'err']]);
    expect((await rows(id)).map((r) => [r.st, r.values.desc])).toEqual([['err', '설명 가'], ['err', '설명 나']]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect((plan.body.blocks as string[]).join('\n')).not.toMatch(/판정이 바뀐 행/);
    // 여러 요청으로 한 행씩 고쳐도(약어 그대로) — 고친 행과 고치지 않은 짝을 보정 뒤 값으로 함께 판정해 둘 다 오류
    expect((await fix(id, [{ n: 1, values: { desc: '다시 가' } }])).status).toBe(200);
    expect((await rows(id)).map((r) => r.st)).toEqual(['err', 'err']);
    expect((await fix(id, [{ n: 2, values: { desc: '다시 나' } }])).status).toBe(200);
    expect((await rows(id)).map((r) => r.st)).toEqual(['err', 'err']);
  });

  it('[BH-excel-import-123][TP4002b-R01] 두 행을 한 요청으로 같은 새 약어로 고치면 둘 다 오류, 서로 다른 약어로 고치면 둘 다 풀려 바로 신청된다', async () => {
    const id = await blockedPair('묶음이', 'QCK');
    const same = await fix(id, [{ n: 1, values: { abbr: 'QDK' } }, { n: 2, values: { abbr: 'QDK' } }]);
    expect(same.status, same.raw).toBe(200);
    expect((await rows(id)).map((r) => [r.st, r.values.abbr])).toEqual([['err', 'QDK'], ['err', 'QDK']]);
    const diff = await fix(id, [{ n: 1, values: { abbr: 'QEA' } }, { n: 2, values: { abbr: 'QEB' } }]);
    expect(diff.status, diff.raw).toBe(200);
    expect((await rows(id)).map((r) => r.st)).toEqual(['new', 'new']);
    const s = await submitNow(id, `qc2-${id}`);
    expect(s.status, s.raw).toBe(201);
  });

  it('[BH-excel-import-087][BH-excel-import-088][TP4002b-R02] 같은 ID가 겹친 두 행의 ID를 한 요청으로 지운 뒤 한 행에 088로 원래 ID를 다시 붙여도 — 되돌리기(null) 200 · 새 항목 의도 유지', async () => {
    const sg = dictRowSig('it-sig-key', { baselineId: 'BL-20261201-0900', itemId: 'W-3', ver: 1 });
    const head = ['단어명', '영문약어', '영문명', '단어설명', '항목 ID', '버전', '기준본', '행 서명'];
    const id = await up('tmod', 'word', head, [['산출물', 'DLVRBL', 'deliverable', '가', 'W-3', '1', 'BL-20261201-0900', sg], ['산출물', 'DLVRBL', 'deliverable', '나', 'W-3', '1', 'BL-20261201-0900', sg]]);
    const both = await fix(id, [{ n: 1, itemId: null }, { n: 2, itemId: null }]);
    expect(both.status, both.raw).toBe(200);
    expect((await rows(id)).map((r) => [r.itemId, r.fixed?.id])).toEqual([[null, 'W-3'], [null, 'W-3']]);
    // 한 행에 088로 원래 ID — 파일 ID로 돌아와 fixed.id는 지워지고, 내부 표시는 응답에 싣지 않는다
    const a = await fix(id, [{ n: 2, itemId: 'W-3' }]);
    expect(a.status, a.raw).toBe(200);
    const mid = await rows(id);
    expect(mid[1]).toMatchObject({ itemId: 'W-3' });
    expect(mid[1]!.fixed?.id).toBeUndefined();
    expect(Object.keys(mid[1]!.fixed ?? {}).some((k) => k.startsWith('@'))).toBe(false);
    expect(mid[0]).toMatchObject({ itemId: null, fixed: { id: 'W-3' } });
    // 화면 되돌리기(itemId: null)는 받는다 — 다시 새 항목(지운 파일 ID 기록)
    const undo = await fix(id, [{ n: 2, itemId: null }]);
    expect(undo.status, undo.raw).toBe(200);
    const end = await rows(id);
    expect(end.map((r) => [r.itemId, r.fixed?.id])).toEqual([[null, 'W-3'], [null, 'W-3']]);
    // 다음 판정 · 다시 검증에서도 새 항목 의도(ID를 다시 붙이지 않음)
    expect((await fix(id, [{ n: 2, values: { desc: '나 고침' } }])).status).toBe(200);
    expect((await rows(id)).map((r) => r.itemId)).toEqual([null, null]);
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, 'tmod', { ifMatch: await rev(id), idem: `rv-${id}`, body: {} });
    expect(rv.status, rv.raw).toBe(202);
    expect(await work(id)).toBe('ready');
    expect((await rows(id)).map((r) => r.itemId)).toEqual([null, null]);
  });

  it('[F-1351][TP4002b-R03] 도메인 — 사람이 자동 값과 같은 약어(NM_V91)를 직접 넣으면 분류를 바꿔도 NM 앞부분을 지킨다(API · 다시 검증 worker 같은 값)', async () => {
    const id = await up('tmod', 'domain', ['도메인 그룹', '데이터 타입', '길이', '설명', '도메인명'], [['명', 'V', '91', '직접 넣음', '명V91']]);
    expect((await rows(id))[0]!.values.abbr).toBe('NM_V91');
    expect((await fix(id, [{ n: 1, values: { abbr: 'NM_V91' } }])).status).toBe(200);
    expect((await fix(id, [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    const r1 = (await rows(id))[0]!;
    expect(r1.values.abbr).toBe('NM_V91');
    expect(Object.keys(r1.fixed ?? {}).some((k) => k.startsWith('@'))).toBe(false);
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, 'tmod', { ifMatch: await rev(id), idem: `rv-${id}`, body: {} });
    expect(rv.status, rv.raw).toBe(202);
    expect(await work(id)).toBe('ready');
    expect((await rows(id))[0]!.values.abbr).toBe('NM_V91');
    // 약어를 비우면 다시 자동 약어 — 지금 분류(수량)로 짓는다
    expect((await fix(id, [{ n: 1, values: { abbr: '' } }])).status).toBe(200);
    expect((await rows(id))[0]!.values.abbr).toBe('QTY_V91');
  });

  /* ---------- 수정 3(재리뷰 2 TP4002b-R03 · R05 — 원인 점검): 자동 표시(@abbrAuto)가 있을 때만 다시 짓고, 실행 취소는 표시까지 되돌린다 ---------- */

  const fixSrc = async (id: string, source: string, edits: unknown[]) => req('POST', `/dict-batches/${id}/fixes`, 'tmod', { ifMatch: await rev(id), body: { source, edits } });
  const revalidate = async (id: string) => {
    const rv = await req('POST', `/dict-batches/${id}/revalidate`, 'tmod', { ifMatch: await rev(id), idem: `rv-${id}-${Math.random()}`, body: {} });
    expect(rv.status, rv.raw).toBe(202);
    expect(await work(id)).toBe('ready');
  };
  const abbrs = async (id: string) => (await rows(id)).map((r) => r.values.abbr ?? '');
  const noMarks = async (id: string) => { for (const r of await rows(id)) expect(Object.keys(r.fixed ?? {}).filter((k) => k.startsWith('@'))).toEqual([]); };
  const domHead = ['도메인 그룹', '데이터 타입', '길이', '설명', '도메인명'];

  it('[F-1351][TP4002b-R03] 표시 없는 옛 행(수정 3 이전 — fixed.abbr만)의 사람 약어 NAME_V91은 다시 검증 · 분류 변경 뒤에도 그대로, 자동 NM_V92는 분류를 수량으로 바꾸면 QTY_V92', async () => {
    const id = await up('tmod', 'domain', domHead, [['명', 'V', '91', '옛 행', '명V91'], ['명', 'V', '92', '자동', '명V92']]);
    expect(await abbrs(id)).toEqual(['NM_V91', 'NM_V92']);
    // 수정 3 이전에 사람이 넣은 약어 — 보정 기록에 파일 값만 있고 표시가 없다
    await O(`update intake.dict_batch_rows set abbr = 'NAME_V91', fixed = '{"abbr":"NM_V91"}'::jsonb where batch_id = $1 and n = 1`, [id]);
    await revalidate(id);
    expect(await abbrs(id)).toEqual(['NAME_V91', 'NM_V92']);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }, { n: 2, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['NAME_V91', 'QTY_V92']);
    await revalidate(id);
    expect(await abbrs(id)).toEqual(['NAME_V91', 'QTY_V92']);
    await noMarks(id);
  });

  it('[F-1351][TP4002b-R05] 자동 NM_V91 → NAME_V91로 고침 → 실행 취소(앞 값 NM_V91) → 분류를 수량으로 바꾸면 QTY_V91(다시 검증 worker도 같은 값)', async () => {
    const id = await up('tmod', 'domain', domHead, [['명', 'V', '91', '실행 취소', '명V91']]);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { abbr: 'NAME_V91' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['NAME_V91']);
    expect((await fixSrc(id, 'undo', [{ n: 1, values: { abbr: 'NM_V91' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['NM_V91']);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    await revalidate(id);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    await noMarks(id);
  });

  it('[F-1351][TP4002b-R05] 사람 값 AA_V91 → 다른 사람 값 BB_V91 → 실행 취소(AA_V91) → 분류를 바꿔도 사람 값 AA_V91 유지(다시 검증도)', async () => {
    const id = await up('tmod', 'domain', domHead, [['명', 'V', '91', '사람 값', '명V91']]);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { abbr: 'AA_V91' } }])).status).toBe(200);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { abbr: 'BB_V91' } }])).status).toBe(200);
    expect((await fixSrc(id, 'undo', [{ n: 1, values: { abbr: 'AA_V91' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['AA_V91']);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['AA_V91']);
    await revalidate(id);
    expect(await abbrs(id)).toEqual(['AA_V91']);
    await noMarks(id);
  });

  it('[F-1351][TP4002b-R05] 분류를 바꿔 다시 지은 약어(QTY_V91)를 실행 취소(분류 · 약어 앞 값을 함께 보냄 — 화면 inverseEdit, 계산 칸 도메인명은 빼고) — 자동 표시가 남아 다시 분류를 바꾸면 그 분류로', async () => {
    const id = await up('tmod', 'domain', domHead, [['명', 'V', '91', '분류 되돌림', '명V91']]);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    expect((await fixSrc(id, 'undo', [{ n: 1, values: { dg: '명', abbr: 'NM_V91' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['NM_V91']);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
  });

  /* ---------- 수정 4(재리뷰 3 TP4002b-R06): 편집 전 상태 기록 상한 = 화면 되돌리기 상한(DICT_BATCH_UNDO_MAX = 50) ---------- */

  it.each([21, DICT_BATCH_UNDO_MAX])('[F-1351][TP4002b-R06] 자동 NM_V91을 %i번 고친 뒤 화면처럼 모두 실행 취소(앞 값을 차례로 보냄) — 자동 표시가 남아 분류를 수량으로 바꾸면 QTY_V91(다시 검증도)', async (k) => {
    const id = await up('tmod', 'domain', domHead, [['명', 'V', '91', `되돌림 ${k}`, '명V91']]);
    const vals = ['NM_V91'];
    for (let i = 1; i <= k; i += 1) {
      vals.push(`X${i}_V91`);
      expect((await fixSrc(id, 'cell', [{ n: 1, values: { abbr: vals[i] } }])).status).toBe(200);
    }
    expect(await abbrs(id)).toEqual([`X${k}_V91`]);
    for (let i = k; i >= 1; i -= 1) expect((await fixSrc(id, 'undo', [{ n: 1, values: { abbr: vals[i - 1] } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['NM_V91']);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    await revalidate(id);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    await noMarks(id);
  }, 120_000);

  /* ---------- 수정 5(재리뷰 4 TP4002b-R06): 화면 이력에 없는 저장(다시 계산한 이름 제안 — 구성 칸 지금 값을 다시 보냄)은 서버 기록 칸을 쓰지 않는다 ---------- */

  it.each([['앞', 0], ['중간', 25], ['끝', DICT_BATCH_UNDO_MAX]])('[F-1351][TP4002b-R06] 자동 NM_V91을 50번 고치고 화면 이력에 없는 저장 1회(%s) — 50개 모두 실행 취소하면 자동 표시가 남아 분류를 수량으로 바꾸면 QTY_V91(다시 검증도)', async (_w, at) => {
    const id = await up('tmod', 'domain', domHead, [['명', 'V', '91', `화면 이력 밖 ${at}`, '명V91']]);
    const vals = ['NM_V91'];
    // 화면의 이름 다시 계산 제안(suggestFix send)처럼 구성 칸 지금 값을 다시 보낸다 — 화면은 되돌리기 기록에 넣지 않는다
    const unrec = async () => expect((await fixSrc(id, 'suggest', [{ n: 1, values: { dg: '명' } }])).status).toBe(200);
    for (let i = 1; i <= DICT_BATCH_UNDO_MAX; i += 1) {
      if (at === i - 1) await unrec();
      vals.push(`X${i}_V91`);
      expect((await fixSrc(id, 'cell', [{ n: 1, values: { abbr: vals[i] } }])).status).toBe(200);
    }
    if (at === DICT_BATCH_UNDO_MAX) await unrec();
    expect(await abbrs(id)).toEqual([`X${DICT_BATCH_UNDO_MAX}_V91`]);
    for (let i = DICT_BATCH_UNDO_MAX; i >= 1; i -= 1) expect((await fixSrc(id, 'undo', [{ n: 1, values: { abbr: vals[i - 1] } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['NM_V91']);
    expect((await fixSrc(id, 'cell', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    await revalidate(id);
    expect(await abbrs(id)).toEqual(['QTY_V91']);
    await noMarks(id);
  }, 180_000);

  /* ---------- T-P4-002c(F-1390 · D-138): 이름 다시 계산 제안 적용 · 087 새 항목으로도 되돌린다(목업 excel-import.html 412 · 690 · 723) ---------- */

  it('[F-1390][BH-excel-import-086] 목업 5행 — 이름 다시 계산 제안 적용 CNT_N5 → QTY_N5 → 실행 취소(앞 이름 · 약어) → 건수N5 · CNT_N5 · D-NAMERULE · 자동 표시', async () => {
    // 수정 1(TP4002c-01): DB를 고쳐 상태를 만들지 않고 업로드부터 — 첫 판정이 파일 이름 건수N5를 덮어쓰지 않고 목업 5행 상태(D-NAMERULE)를 만든다.
    //   도메인 파일 양식에는 영문약어명 열이 없어 약어는 적힌 이름의 분류 단어(건수 = CNT, beforeAll)로 짓는다 — CNT_N5
    const id = await up('tmod', 'domain', domHead, [['수량', 'N', '5', '5자리 건수', '건수N5']]);
    const f0 = (await rows(id))[0]!;
    expect([f0.values.name, f0.values.abbr, f0.st, f0.rule, f0.bad]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE', 'name']);
    expect(f0.why).toBe("도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'");
    const sug = await fixSrc(id, 'suggest', [{ n: 1, values: { dg: '수량' } }]);
    expect(sug.status, sug.raw).toBe(200);
    const a = (await rows(id))[0]!;
    expect([a.values.name, a.values.abbr]).toEqual(['수량N5', 'QTY_N5']);
    // 이 시험 DB에는 도메인분류가 없어 다시 계산한 이름도 분류 없음(D-NAMERULE)이다 — 사유의 분류가 바뀐 것으로 본다
    expect(a.why).toContain('수량');
    // 화면 되돌리기 본문(inverseEdit — 구성 칸은 그대로라 앞 이름 · 약어)
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { name: '건수N5', abbr: 'CNT_N5' } }]);
    expect(un.status, un.raw).toBe(200);
    const b = (await rows(id))[0]!;
    expect([b.values.name, b.values.abbr, b.st, b.rule]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    expect(b.why).toContain('건수');
    expect(b.fixed?.name).toBeUndefined();
    expect(b.fixed?.abbr).toBeUndefined();
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect(st['@abbrAuto']).toBe('1');
    expect(st['@abbrPrev']).toBeUndefined();
    // 신청 준비(전체 재판정)도 되살린 이름 그대로 본다 — 판정 변경으로 막지 않는다
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    expect(plan.status, plan.raw).toBe(200);
    expect((plan.body.blocks as string[]).join(' / ')).not.toMatch(/판정이 바뀐 행/);
    // 다시 검증(worker)도 되살린 이름 · 약어를 다시 계산하지 않는다(API와 같은 규칙)
    await revalidate(id);
    const c = (await rows(id))[0]!;
    expect([c.values.name, c.values.abbr, c.st, c.rule]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    // 자동 표시가 남아 제안을 다시 적용하면 또 QTY_N5, 기록에 없는 이름의 되돌리기는 계산 칸이라 건너뜀
    expect((await fixSrc(id, 'suggest', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect(await abbrs(id)).toEqual(['QTY_N5']);
    const bad = await fixSrc(id, 'undo', [{ n: 1, values: { name: '다른N5' } }]);
    expect(bad.status, bad.raw).toBe(200);
    expect(bad.body.skipped).toEqual([{ n: 1, why: '계산 칸은 고치지 않습니다' }]);
    // 칸 고치기(실행 취소가 아님)의 도메인명은 그대로 거부
    expect(((await fixSrc(id, 'cell', [{ n: 1, values: { name: '건수N5' } }])).body.skipped as unknown[]).length).toBe(1);
  });

  it('[F-1390][BH-excel-import-087] ‘ID 지우고 새 항목으로’ → 실행 취소(원래 ID를 보냄) — 원래 ID · 버전 · X-DUPID(짝 행도)로 돌아가고 다시 새 항목으로 바꿀 수 있다, 다른 ID는 400', async () => {
    const sg = dictRowSig('it-sig-key', { baselineId: 'BL-20261201-0900', itemId: 'W-3', ver: 1 });
    const head = ['단어명', '영문약어', '영문명', '단어설명', '항목 ID', '버전', '기준본', '행 서명'];
    const id = await up('tmod', 'word', head, [['산출물', 'DLVRBL', 'deliverable', '원본', 'W-3', '1', 'BL-20261201-0900', sg], ['산출물', 'DLVRBL', 'deliverable', '복사', 'W-3', '1', 'BL-20261201-0900', sg]]);
    const before = await rows(id);
    expect(before.map((r) => [r.itemId, r.itemVer, r.rule])).toEqual([['W-3', 1, 'X-DUPID'], ['W-3', 1, 'X-DUPID']]);
    expect((await fixSrc(id, 'choice', [{ n: 2, itemId: null }])).status).toBe(200);
    expect((await rows(id)).map((r) => [r.itemId, r.rule])).toEqual([['W-3', null], [null, 'X-NAMEDUP']]);
    // 원래 ID가 아닌 ID로는 되살리지 않는다
    expect((await fixSrc(id, 'undo', [{ n: 2, itemId: 'W-1' }])).status).toBe(400);
    const un = await fixSrc(id, 'undo', [{ n: 2, itemId: 'W-3' }]);
    expect(un.status, un.raw).toBe(200);
    const after = await rows(id);
    expect(after.map((r) => [r.itemId, r.itemVer, r.st, r.rule])).toEqual(before.map((r) => [r.itemId, r.itemVer, r.st, r.rule]));
    expect(after[1]!.fixed?.id).toBeUndefined();
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 2`, [id])).rows[0].fixed as Record<string, string> | null;
    expect(Object.keys(st ?? {}).filter((k) => k.startsWith('@'))).toEqual([]);
    // 다시 X-DUPID라 새 항목으로 바꿀 수 있다
    expect((await fixSrc(id, 'choice', [{ n: 2, itemId: null }])).status).toBe(200);
    expect((await rows(id)).map((r) => [r.itemId, r.rule])).toEqual([['W-3', null], [null, 'X-NAMEDUP']]);
  });

  /* ---------- T-P4-002c 수정 1(리뷰 1 TP4002c-02 · 03 · 04) ---------- */

  it('[TP4002c-02][BH-excel-import-087][BH-excel-import-088] 버전 1 W-3 복사 행: 새 항목으로 → 기존 항목(W-3) 변경으로 → 두 번 되돌리기 — 양쪽 행 W-3 · 버전 1 · X-DUPID', async () => {
    const sg = dictRowSig('it-sig-key', { baselineId: 'BL-20261201-0900', itemId: 'W-3', ver: 1 });
    const head = ['단어명', '영문약어', '영문명', '단어설명', '항목 ID', '버전', '기준본', '행 서명'];
    const id = await up('tmod', 'word', head, [['산출물', 'DLVRBL', 'deliverable', '원본', 'W-3', '1', 'BL-20261201-0900', sg], ['산출물', 'DLVRBL', 'deliverable', '복사', 'W-3', '1', 'BL-20261201-0900', sg]]);
    const before = await rows(id);
    expect(before.map((r) => [r.itemId, r.itemVer, r.rule])).toEqual([['W-3', 1, 'X-DUPID'], ['W-3', 1, 'X-DUPID']]);
    expect((await fixSrc(id, 'choice', [{ n: 2, itemId: null }])).status).toBe(200);
    expect((await rows(id))[1]!.dupOf).toBe('W-3');
    const chg = await fixSrc(id, 'choice', [{ n: 2, itemId: 'W-3' }]);
    expect(chg.status, chg.raw).toBe(200);
    // 되돌리기 1(088 → ID 지움), 되돌리기 2(087 → 원래 ID · 버전)
    const u1 = await fixSrc(id, 'undo', [{ n: 2, itemId: null }]);
    expect(u1.status, u1.raw).toBe(200);
    expect((await rows(id))[1]!.itemId).toBeNull();
    const u2 = await fixSrc(id, 'undo', [{ n: 2, itemId: 'W-3' }]);
    expect(u2.status, u2.raw).toBe(200);
    const after = await rows(id);
    expect(after.map((r) => [r.itemId, r.itemVer, r.st, r.rule])).toEqual([['W-3', 1, 'err', 'X-DUPID'], ['W-3', 1, 'err', 'X-DUPID']]);
    expect(after.map((r) => [r.itemId, r.itemVer, r.st, r.rule])).toEqual(before.map((r) => [r.itemId, r.itemVer, r.st, r.rule]));
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 2`, [id])).rows[0].fixed as Record<string, string> | null;
    expect(Object.keys(st ?? {}).filter((k) => k.startsWith('@') || k === 'id')).toEqual([]);
  });

  it('[TP4002c-03][F-1390] 제안 되돌리기로 건수N5 · CNT_N5 복원 → 길이 5→6 → 되돌리기 — 이름 · 약어 · 이름 유지 상태까지 건수N5 · CNT_N5 · D-NAMERULE(다시 검증도)', async () => {
    const id = await up('tmod', 'domain', domHead, [['수량', 'N', '5', '5자리 건수', '건수N5']]);
    expect((await fixSrc(id, 'suggest', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect((await fixSrc(id, 'undo', [{ n: 1, values: { name: '건수N5', abbr: 'CNT_N5' } }])).status).toBe(200);
    const a = (await rows(id))[0]!;
    expect([a.values.name, a.values.abbr, a.rule]).toEqual(['건수N5', 'CNT_N5', 'D-NAMERULE']);
    // 길이 5 → 6: 구성 칸 편집이라 이름 · 약어를 다시 계산
    expect((await fix(id, [{ n: 1, values: { len: '6' } }])).status).toBe(200);
    const b = (await rows(id))[0]!;
    expect([b.values.name, b.values.abbr]).toEqual(['수량N6', 'QTY_N6']);
    // 화면 되돌리기 본문(inverseEdit — 구성 칸 앞 값 + 바뀐 이름 · 약어)
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { len: '5', name: '건수N5', abbr: 'CNT_N5' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const c = (await rows(id))[0]!;
    expect([c.values.len, c.values.name, c.values.abbr, c.st, c.rule]).toEqual(['5', '건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    expect(c.why).toBe("도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'");
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect([st['@nameKeep'], st['@abbrAuto'], st['@abbrPrev']]).toEqual(['1', '1', undefined]);
    await revalidate(id);
    const d = (await rows(id))[0]!;
    expect([d.values.len, d.values.name, d.values.abbr, d.rule]).toEqual(['5', '건수N5', 'CNT_N5', 'D-NAMERULE']);
    // 기록이 없는 구성 칸 되돌리기(이름이 기록에 없음)는 이름을 빼고 구성 칸만 되돌려 다시 계산한다
    expect((await fix(id, [{ n: 1, values: { len: '7' } }])).status).toBe(200);
    const un2 = await fixSrc(id, 'undo', [{ n: 1, values: { len: '6', name: '없는N6' } }]);
    expect(un2.status, un2.raw).toBe(200);
    expect(un2.body.skipped).toEqual([]);
    expect([(await rows(id))[0]!.values.len, (await rows(id))[0]!.values.name]).toEqual(['6', '수량N6']);
  });

  it('[TP4002c-R02][F-1390] 제안 되돌리기로 건수N5(분류 수량) 복원 → 분류 수량→건수(표시 이름 그대로) → 되돌리기 — 분류 수량 · 건수N5 · CNT_N5 · D-NAMERULE · 이름 유지(다시 검증도)', async () => {
    const id = await up('tmod', 'domain', domHead, [['수량', 'N', '5', '5자리 건수', '건수N5']]);
    expect((await fixSrc(id, 'suggest', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    expect((await fixSrc(id, 'undo', [{ n: 1, values: { name: '건수N5', abbr: 'CNT_N5' } }])).status).toBe(200);
    expect((await rows(id))[0]!.values.name).toBe('건수N5');
    // 분류 수량 → 건수: 다시 계산한 이름이 건수N5로 같다 — 이름 유지 상태만 꺼진다
    expect((await fix(id, [{ n: 1, values: { dg: '건수' } }])).status).toBe(200);
    const a = (await rows(id))[0]!;
    expect([a.values.dg, a.values.name, a.values.abbr]).toEqual(['건수', '건수N5', 'CNT_N5']);
    const s1 = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect(s1['@nameKeep']).toBeUndefined();
    // 화면 되돌리기 본문(inverseEdit — 분류 앞 값 + 앞 이름, 이름은 같아도 싣는다)
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '수량', name: '건수N5' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const b = (await rows(id))[0]!;
    expect([b.values.dg, b.values.name, b.values.abbr, b.st, b.rule]).toEqual(['수량', '건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    expect(b.why).toBe("도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'");
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect([st['@nameKeep'], st['@abbrPrev']]).toEqual(['1', undefined]);
    await revalidate(id);
    const c = (await rows(id))[0]!;
    expect([c.values.dg, c.values.name, c.values.abbr, c.rule]).toEqual(['수량', '건수N5', 'CNT_N5', 'D-NAMERULE']);
  });

  it('[TP4002c-04][F-1390] 제안 적용으로 결재 중 신규 항목과 같은 이름(결재 대기)이 된 행도 서버 기록과 맞는 되돌리기는 받는다 — 다른 값 되돌리기는 그대로 건너뜀', async () => {
    // 결재 중인 신규 도메인 수량N5(다른 묶음 신청) — 신청이 통과하도록 도메인분류 ‘수량’을 둔다(시험 준비 자료 — 다른 통합 시험과 같은 방식)
    await O(`insert into dict.domain_groups (id, src, name) values ('G-QT', 'org', '시험수량그룹') on conflict do nothing`);
    await O(`insert into dict.domain_classes (id, src, group_id, name) values ('DC-QT', 'org', 'G-QT', '수량') on conflict do nothing`);
    const a =await up('tmod', 'domain', domHead, [['수량', 'N', '5', '먼저 신청', '']]);
    expect((await rows(a))[0]!.values.name).toBe('수량N5');
    const plan = await req('GET', `/dict-batches/${a}/plan`, 'tmod');
    expect(plan.status, plan.raw).toBe(200);
    const s = await req('POST', `/dict-batches/${a}/submit`, 'tmod', { ifMatch: await rev(a), idem: `s-${a}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(s.status, s.raw).toBe(201);
    const id = await up('tmod', 'domain', domHead, [['수량', 'N', '5', '5자리 건수', '건수N5']]);
    expect((await rows(id))[0]!.rule).toBe('D-NAMERULE');
    expect((await fixSrc(id, 'suggest', [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    const w = (await rows(id))[0]!;
    expect([w.values.name, w.st]).toEqual(['수량N5', expect.stringMatching(/^wait(Same|Diff)$/)]);
    // 기록에 없는 값 되돌리기는 결재 대기 행이라 건너뜀
    const no = await fixSrc(id, 'undo', [{ n: 1, values: { desc: '다른 설명' } }]);
    expect(no.body.skipped).toEqual([{ n: 1, why: '결재 대기 · 충돌 · 빠짐 행의 값은 고치지 않습니다' }]);
    // 기록과 맞는 이름에 다른 값(설명 · 다른 약어 · 후보 선택)을 함께 실어도 결재 대기 제한을 넘지 못한다(TP4002c-R03)
    const wait = '결재 대기 · 충돌 · 빠짐 행의 값은 고치지 않습니다';
    for (const extra of [{ values: { name: '건수N5', abbr: 'CNT_N5', desc: '다른 설명' } }, { values: { name: '건수N5', abbr: 'ZZZ_N5' } }, { values: { name: '건수N5', abbr: 'CNT_N5' }, choice: 'keep' }]) {
      const mix = await fixSrc(id, 'undo', [{ n: 1, ...extra }]);
      expect(mix.status, mix.raw).toBe(200);
      expect(mix.body.skipped).toEqual([{ n: 1, why: wait }]);
    }
    const m = (await rows(id))[0]!;
    expect([m.values.name, m.values.abbr, m.values.desc, m.st]).toEqual(['수량N5', 'QTY_N5', '5자리 건수', w.st]);
    const un =await fixSrc(id, 'undo', [{ n: 1, values: { name: '건수N5', abbr: 'CNT_N5' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const b = (await rows(id))[0]!;
    expect([b.values.name, b.values.abbr, b.st, b.rule]).toEqual(['건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
  });

  /* ---------- T-P4-002c 수정 3(재리뷰 2 TP4002c-R04 · R03 남은 몫): 편집 전 상태 덩어리와 정확히 같은 되돌리기만 결재 대기 행에서 받는다 ---------- */

  /** 다른 묶음으로 결재 중인 신규 도메인(분류 수량)을 둔다 — 시험 준비 자료(04와 같은 방식) */
  async function pendingDomain(len: string): Promise<void> {
    await O(`insert into dict.domain_groups (id, src, name) values ('G-QT', 'org', '시험수량그룹') on conflict do nothing`);
    await O(`insert into dict.domain_classes (id, src, group_id, name) values ('DC-QT', 'org', 'G-QT', '수량') on conflict do nothing`);
    const a = await up('tmod', 'domain', domHead, [['수량', 'N', len, '먼저 신청', '']]);
    expect((await rows(a))[0]!.values.name).toBe(`수량N${len}`);
    const plan = await req('GET', `/dict-batches/${a}/plan`, 'tmod');
    expect(plan.status, plan.raw).toBe(200);
    const s = await req('POST', `/dict-batches/${a}/submit`, 'tmod', { ifMatch: await rev(a), idem: `s-${a}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(s.status, s.raw).toBe(201);
  }
  const waitWhy = '결재 대기 · 충돌 · 빠짐 행의 값은 고치지 않습니다';

  it('[TP4002c-R04][TP4002c-R03] 분류 수량 · 이름 건수N5(D-NAMERULE) 행의 길이 5→6이 결재 중 수량N6과 겹쳐 결재 대기 — 화면 되돌리기(앞 길이 · 이름 · 약어)는 길이 5 · 건수N5 · CNT_N5 · D-NAMERULE로, 덩어리와 다른 요청은 건너뜀', async () => {
    await pendingDomain('6');
    const id = await up('tmod', 'domain', domHead, [['수량', 'N', '5', '5자리 건수', '건수N5']]);
    const r0 = (await rows(id))[0]!;
    expect([r0.values.len, r0.values.name, r0.values.abbr, r0.st, r0.rule]).toEqual(['5', '건수N5', 'CNT_N5', 'err', 'D-NAMERULE']);
    expect((await fix(id, [{ n: 1, values: { len: '6' } }])).status).toBe(200);
    const w = (await rows(id))[0]!;
    expect([w.values.len, w.values.name, w.values.abbr, w.st]).toEqual(['6', '수량N6', 'QTY_N6', expect.stringMatching(/^wait(Same|Diff)$/)]);
    // 덩어리와 다른 되돌리기(설명 · 다른 약어 · 다른 길이 · 길이 빠짐 · 이름 빠짐 · 선택)는 결재 대기 제한 그대로(TP4002c-R03)
    for (const extra of [
      { values: { len: '5', name: '건수N5', abbr: 'CNT_N5', desc: '다른 설명' } },
      { values: { len: '5', name: '건수N5', abbr: 'ZZZ_N5' } },
      { values: { len: '7', name: '건수N5', abbr: 'CNT_N5' } },
      { values: { name: '건수N5', abbr: 'CNT_N5' } },
      { values: { len: '5', abbr: 'CNT_N5' } },
      { values: { len: '5', name: '건수N5', abbr: 'CNT_N5' }, choice: 'keep' },
    ]) {
      const mix = await fixSrc(id, 'undo', [{ n: 1, ...extra }]);
      expect(mix.status, mix.raw).toBe(200);
      expect(mix.body.skipped).toEqual([{ n: 1, why: waitWhy }]);
    }
    const m = (await rows(id))[0]!;
    expect([m.values.len, m.values.name, m.values.abbr, m.values.desc, m.st]).toEqual(['6', '수량N6', 'QTY_N6', '5자리 건수', w.st]);
    // 화면 되돌리기 본문(inverseEdit — 구성 칸 앞 값 + 앞 이름 + 바뀐 약어)
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { len: '5', name: '건수N5', abbr: 'CNT_N5' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const b = (await rows(id))[0]!;
    expect([b.values.len, b.values.name, b.values.abbr, b.values.desc, b.st, b.rule]).toEqual(['5', '건수N5', 'CNT_N5', '5자리 건수', 'err', 'D-NAMERULE']);
    expect(b.why).toBe("도메인명 '건수N5' ≠ 분류+타입+길이 '수량N5'");
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect([st['@nameKeep'], st['@abbrAuto'], st['@abbrPrev']]).toEqual(['1', '1', undefined]);
    await revalidate(id);
    const c = (await rows(id))[0]!;
    expect([c.values.len, c.values.name, c.values.abbr, c.rule]).toEqual(['5', '건수N5', 'CNT_N5', 'D-NAMERULE']);
  });

  it('[TP4002c-R04] 분류 편집(건수 → 수량)으로 결재 중 수량N7과 겹쳐 결재 대기 — 화면 되돌리기(앞 분류 · 약어)는 건수 · 건수N7 · CNT_N7로', async () => {
    await pendingDomain('7');
    const id = await up('tmod', 'domain', domHead, [['건수', 'N', '7', '7자리 건수', '']]);
    const r0 = (await rows(id))[0]!;
    expect([r0.values.dg, r0.values.name, r0.values.abbr]).toEqual(['건수', '건수N7', 'CNT_N7']);
    expect((await fix(id, [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    const w = (await rows(id))[0]!;
    expect([w.values.dg, w.values.name, w.values.abbr, w.st]).toEqual(['수량', '수량N7', 'QTY_N7', expect.stringMatching(/^wait(Same|Diff)$/)]);
    const mix = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '건수', abbr: 'CNT_N7', desc: '다른 설명' } }]);
    expect(mix.body.skipped).toEqual([{ n: 1, why: waitWhy }]);
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '건수', abbr: 'CNT_N7' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const b = (await rows(id))[0]!;
    expect([b.values.dg, b.values.name, b.values.abbr, b.values.desc, b.st, b.rule]).toEqual(['건수', '건수N7', 'CNT_N7', '7자리 건수', r0.st, r0.rule]);
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect(st['@abbrPrev']).toBeUndefined();
  });

  it('[TP4002c-R03] 분류 편집(건수 → 수량)으로 결재 대기(이름 유지 꺼짐) — 앞 분류 · 약어에 이력에 없는 이름을 섞은 되돌리기는 건너뛰고 행 · 기록 그대로', async () => {
    await pendingDomain('8');
    const id = await up('tmod', 'domain', domHead, [['건수', 'N', '8', '8자리 건수', '']]);
    expect((await fix(id, [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    const w = (await rows(id))[0]!;
    expect([w.values.dg, w.values.name, w.values.abbr, w.st]).toEqual(['수량', '수량N8', 'QTY_N8', expect.stringMatching(/^wait(Same|Diff)$/)]);
    const fx0 = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed;
    for (const name of ['엉뚱N8', '수량N8', '']) {
      const mix = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '건수', abbr: 'CNT_N8', name } }]);
      expect(mix.status, mix.raw).toBe(200);
      expect(mix.body.skipped).toEqual([{ n: 1, why: waitWhy }]);
    }
    const m = (await rows(id))[0]!;
    expect([m.values.dg, m.values.name, m.values.abbr, m.values.desc, m.st]).toEqual(['수량', '수량N8', 'QTY_N8', '8자리 건수', w.st]);
    expect((await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed).toEqual(fx0);
    // 덩어리와 같은 화면 되돌리기는 그대로 받는다
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '건수', abbr: 'CNT_N8' } }]);
    expect(un.body.skipped).toEqual([]);
    expect([(await rows(id))[0]!.values.dg, (await rows(id))[0]!.values.name]).toEqual(['건수', '건수N8']);
  });

  it('[TP4002c-R05] 사람 약어(CNTX_N9) 그대로인 분류 편집으로 결재 대기 — 앞 분류만 보내는 되돌리기는 복원하고 검증에 쓴 기록 칸도 꺼낸다(다음 되돌리기로 기록이 비워진다)', async () => {
    await pendingDomain('9');
    const id = await up('tmod', 'domain', domHead, [['건수', 'N', '9', '9자리 건수', '']]);
    expect((await fix(id, [{ n: 1, values: { abbr: 'CNTX_N9' } }])).status).toBe(200);
    expect((await fix(id, [{ n: 1, values: { dg: '수량' } }])).status).toBe(200);
    const w = (await rows(id))[0]!;
    expect([w.values.dg, w.values.name, w.values.abbr, w.st]).toEqual(['수량', '수량N9', 'CNTX_N9', expect.stringMatching(/^wait(Same|Diff)$/)]);
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '건수' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const b = (await rows(id))[0]!;
    expect([b.values.dg, b.values.name, b.values.abbr]).toEqual(['건수', '건수N9', 'CNTX_N9']);
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    // 남는 칸 = 약어 편집 전 상태 하나(분류 편집 칸은 꺼냈다)
    expect(JSON.parse(st['@abbrPrev']!)).toEqual([['CNT_N9', 1, null, 0, ['건수N9', '건수', 'N', '9', '', 0]]]);
    const un2 = await fixSrc(id, 'undo', [{ n: 1, values: { abbr: 'CNT_N9' } }]);
    expect(un2.body.skipped).toEqual([]);
    const c = (await rows(id))[0]!;
    expect([c.values.dg, c.values.name, c.values.abbr]).toEqual(['건수', '건수N9', 'CNT_N9']);
    const st2 = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect([st2['@abbrPrev'], st2['@abbrAuto']]).toEqual([undefined, '1']);
  });

  it('[TP4002c-R06] 분류 편집(건수 → 수량)과 함께 자동 약어 CNT_N4를 사람 값으로 저장해 결재 대기 — 앞 분류만 보내는 되돌리기는 자동 표시까지 되살리고 기록 칸을 꺼낸다', async () => {
    await pendingDomain('4');
    const id = await up('tmod', 'domain', domHead, [['건수', 'N', '4', '4자리 건수', '']]);
    const r0 = (await rows(id))[0]!;
    expect([r0.values.dg, r0.values.name, r0.values.abbr]).toEqual(['건수', '건수N4', 'CNT_N4']);
    const st0 = ((await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed ?? {}) as Record<string, string>;
    expect(st0['@abbrAuto'] ?? '1').toBe('1');
    expect((await fix(id, [{ n: 1, values: { dg: '수량', abbr: 'CNT_N4' } }])).status).toBe(200);
    const w = (await rows(id))[0]!;
    expect([w.values.dg, w.values.name, w.values.abbr, w.st]).toEqual(['수량', '수량N4', 'CNT_N4', expect.stringMatching(/^wait(Same|Diff)$/)]);
    const stw = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    expect(stw['@abbrAuto']).toBe('0');
    const un = await fixSrc(id, 'undo', [{ n: 1, values: { dg: '건수' } }]);
    expect(un.status, un.raw).toBe(200);
    expect(un.body.skipped).toEqual([]);
    const b = (await rows(id))[0]!;
    expect([b.values.dg, b.values.name, b.values.abbr, b.st, b.rule]).toEqual(['건수', '건수N4', 'CNT_N4', r0.st, r0.rule]);
    const st = (await O(`select fixed from intake.dict_batch_rows where batch_id = $1 and n = 1`, [id])).rows[0].fixed as Record<string, string>;
    // 꺼낸 칸의 편집 전 상태 = 자동 표시 — 다시 검증해도 자동 약어로 다시 짓는다
    expect([st['@abbrPrev'], st['@abbrAuto']]).toEqual([undefined, '1']);
    await revalidate(id);
    const c = (await rows(id))[0]!;
    expect([c.values.dg, c.values.name, c.values.abbr]).toEqual(['건수', '건수N4', 'CNT_N4']);
  });

  it('[BH-import-excel-089][F-1324] 사전 준비도 — 사용 중 단어 · 용어 수(그중 기관)와 결재 중인 단어 · 용어 추가 문서 수(볼 수 있는 문서만)', async () => {
    const base = await req('GET', '/dict-readiness', 'tmod');
    expect(base.status, base.raw).toBe(200);
    const words = (await O("select count(*)::int n from dict.words where status = 'active'")).rows[0].n as number;
    expect(base.body).toEqual({ words, wordsOrg: words, terms: 0, termsOrg: 0, pendAdds: expect.any(Number) });
    const p0 = base.body.pendAdds as number;
    // tmod가 단어 추가 신청 — 신청자 · 결재선(DA)은 센다, 다른 모델러(결재 중 문서를 볼 수 없음)는 세지 않는다
    const id = await up('tmod', 'word', ['단어명', '영문약어', '영문명', '단어설명'], [['준비도', 'RDNS', 'readiness', '']]);
    const plan = await req('GET', `/dict-batches/${id}/plan`, 'tmod');
    const s = await req('POST', `/dict-batches/${id}/submit`, 'tmod', { ifMatch: await rev(id), idem: `s-${id}`, body: { token: plan.body.token, why: '신청', ackWarn: true } });
    expect(s.status, s.raw).toBe(201);
    expect((await req('GET', '/dict-readiness', 'tmod')).body.pendAdds).toBe(p0 + 1);
    expect((await req('GET', '/dict-readiness', 'tda')).body.pendAdds).toBeGreaterThanOrEqual(1);
    const other = (await req('GET', '/dict-readiness', 'tmod2')).body.pendAdds as number;
    expect(other).toBe(0);
  });
});
