// 통합(T4) — T-P3-102 사전 엑셀 일괄 검증 작업: 업로드 파일 → 스트리밍 읽기 → 행별 판정 → dict_batch_rows 묶음 INSERT → 진행률 · 마감 · 다시 검증 · 보류 해제.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb, saveRulePolicy, writeOutbox, type Db } from '@neodb/db';
import { DICT_BATCH_FILE_EXTS, DICT_BATCH_LIMITS, IMPORT_ISSUE_CODES, defaultCheckPolicy, defaultPolicyBody, dictBatchTokenBody } from '@neodb/domain';
import { PgBoss } from 'pg-boss';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { runtimeBossOptions } from '../../src/boss.js';
import { installWorkerSchema } from '../../src/install.js';
import { createIntakeOutboxHandler, createIntakeReadJob } from '../../src/intake/read-model-def.js';
import { createRegistry, type JobDefinition } from '../../src/jobs/registry.js';
import { createLogger } from '../../src/log.js';
import { createDictBatchDbs, createDictBatchJob, DICT_BATCH_JOB, enqueueDictBatch, runDictBatch, type DictBatchDeps, type DictBatchJobData } from '../../src/jobs/dict-batch.js';
import { WORKER_DEFAULTS } from '../../src/config.js';
import { dispatchOutbox } from '../../src/jobs/outbox.js';
import { createNotifyHandlers } from '../../src/notify/handlers.js';
import { releaseHoldsForDoc } from '../../src/jobs/dict-batch-holds.js';
import { dictRowSig } from '../../src/jobs/dict-batch-judge.js';
import { tmpDir, writeBigBook, writeBook } from '../xlsx-helpers.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
type Conn = { db: Db; pool: Pool };
let pg: RolePg;
let owner: Conn;
let app: Conn;
const t = tmpDir('neodb-dictbatch-');
const KEY = 'it-row-sig-key';
const BL = 'BL-20261201-0900';
const quiet = { info: () => {}, warn: () => {} };
let no = 0;

const deps = (o: Partial<DictBatchDeps> = {}): DictBatchDeps => ({ db: app.db, filesDir: t.dir, sigKey: KEY, log: quiet, ...o });
const sig = (id: string, ver: number) => dictRowSig(KEY, { baselineId: BL, itemId: id, ver });
const q = async <T = Record<string, unknown>>(s: string, p: unknown[] = []) => (await owner.pool.query(s, p)).rows as T[];

/** 파일을 저장 뿌리에 두고 reading 묶음을 만든다 */
async function newBatch(file: string, o: { kind?: string; fileType?: string; encoding?: string | null; baselineId?: string | null; mode?: string } = {}): Promise<string> {
  const id = randomUUID();
  const key = `uploads/${path.basename(file)}`;
  fs.mkdirSync(path.join(t.dir, 'uploads'), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, path.join(t.dir, key));
  const bytes = fs.existsSync(file) ? fs.statSync(file).size : 0;
  const sha = createHash('sha256').update(fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0)).digest('hex');
  const ft = o.fileType ?? 'xlsx';
  await app.pool.query(`insert into intake.dict_batches (id, no, kind, mode, status, by, file_name, file_key, file_sha256, file_bytes, file_type, encoding, baseline_id)
    values ($1, $2, $3, $4, 'reading', 'tmod', $5, $6, $7, $8, $9, $10, $11)`,
  [id, `UP-2026-${String(++no).padStart(4, '0')}`, o.kind ?? 'term', o.mode ?? 'roundtrip', path.basename(file), key, sha, bytes, ft, ft === 'csv' ? (o.encoding ?? 'utf8') : null, o.baselineId ?? null]);
  return id;
}
const batch = async (id: string) => (await q('select * from intake.dict_batches where id = $1', [id]))[0]!;
const rows = async (id: string) => q<Record<string, unknown>>('select * from intake.dict_batch_rows where batch_id = $1 order by n', [id]);
const holds = async (id: string) => q<Record<string, unknown>>('select n, reason, wait_doc, wait_word, released_at from intake.dict_batch_holds where batch_id = $1 order by n', [id]);

beforeAll(async () => {
  pg = await startRolePg();
  owner = createDb(pg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(pg.uri('neodb_app'), 4);
  await q("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test'), ('treq', '신청자', 'treq@example.test')");
  await q("insert into types.logical_types (ab, name, arg, kind) values ('V', '문자(가변)', 'n', 'add'), ('C', '문자(고정)', 'n', 'add') on conflict do nothing");
  await q("insert into dict.domain_groups (id, src, name) values ('G-1', 'org', '문자')");
  await q(`insert into dict.domain_classes (id, src, group_id, name) values ('DC-1', 'org', 'G-1', '명'), ('DC-2', 'org', 'G-1', '일자'), ('DC-3', 'org', 'G-1', '번호'), ('DC-4', 'org', 'G-1', '코드')`);
  await q(`insert into dict.words (id, src, name, abbr, chosung, is_format, domain_class_id) values
    ('W-1', 'org', '고객', 'CUST', 'ㄱ', false, null), ('W-2', 'org', '번호', 'NO', 'ㅂ', true, 'DC-3'), ('W-3', 'org', '일자', 'YMD', 'ㅇ', true, 'DC-2'),
    ('W-4', 'org', '주문', 'ORDR', 'ㅈ', false, null), ('W-5', 'org', '명', 'NM', 'ㅁ', true, 'DC-1'), ('W-6', 'org', '코드', 'CD', 'ㅋ', true, 'DC-4')`);
  await q(`insert into dict.domains (id, src, name, chosung, data_type, length) values ('D-1', 'org', '번호V20', 'ㅂ', 'VARCHAR', 20), ('D-2', 'org', '일자C8', 'ㅇ', 'CHAR', 8), ('D-3', 'org', '코드C2', 'ㅋ', 'CHAR', 2)`);
  await q(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, description, ver) values
    ('T-1', 'org', '고객번호', 'CUST_NO', 'ㄱ', 'D-1', '고객 0012 번호', 1), ('T-2', 'org', '주문일자', 'ORDR_YMD', 'ㅈ', 'D-2', '주문한 날', 2), ('T-3', 'org', '주문번호', 'ORDR_NO', 'ㅈ', 'D-1', '', 1)`);
  await q("insert into dict.codes (id, src, name, abbr, chosung, domain_id) values ('C-1', 'org', '성별코드', 'SEX_CD', 'ㅅ', 'D-3')");
  await q("insert into dict.code_values (code_id, value, meaning, sort) values ('C-1', '01', '남', 1), ('C-1', '02', '여', 2)");
  // 기준본 — T-1(V1) · T-3(V1, 파일에서 빠짐)
  await q(`insert into intake.dict_baselines (id, kind, by, file_name, items_n) values ($1, 'term', 'tmod', '용어.xlsx', 2)`, [BL]);
  await q(`insert into intake.dict_baseline_items (baseline_id, item_id, ver) values ($1, 'T-1', 1), ($1, 'T-3', 1)`, [BL]);
  // T-2 수정 예약 — 결재 중 문서 DR-1(올린 사람 tmod는 볼 수 없다)
  await q(`insert into appr.documents (id, type, line, req, key, why) values ('DR-1', 'dict', '{da}', 'treq', 'dict:dr1', '시험')`);
  await q(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, after) values ('DR-1', 'k1', 1, 'term', 'change', 'T-2', 2, '주문일자', 'ORDR_YMD', '{"description":"딴 설명"}')`);
  await q(`insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ('DR-1', 'k1', 'edit', 'term', 'T-2', 2)`);
});
afterAll(async () => {
  for (const c of [app, owner]) await c?.pool.end();
  await pg?.container.stop();
  t.clean();
});

const TERM_HEAD = ['용어명', '도메인명', '설명', '용어 영문약어명', '항목 ID', '버전', '기준본', '행 서명'];

describe('사전 일괄 검증 — 용어 파일(왕복)', () => {
  let id = '';
  it('[T-P3-102] 판정 → 행 · 보류 · 집계 · 토큰 · ready · 30일 보관 — 신규 · 앞자리 0 · 같은 항목 변경 예약 보류 · 미등록 단어 · 빠진 항목 · 서명 틀린 숨김 ID', async () => {
    const f = await writeBook(t.file(), {
      '작성 안내': [['이 시트는 읽지 않습니다']],
      용어: [
        TERM_HEAD,
        ['주문고객번호', '번호V20', '', '', '', '', '', ''],
        ['고객번호', '번호V20', '고객 12 번호', 'CUST_NO', 'T-1', 1, BL, sig('T-1', 1)],
        ['주문일자', '일자C8', '바꾼 설명', 'ORDR_YMD', 'T-2', 2, BL, sig('T-2', 2)],
        ['미지일자', '일자C8', '', '', '', '', '', ''],
        ['주문명', '번호V20', '', '', 'T-3', 1, BL, 'f'.repeat(64)],
      ],
    });
    id = await newBatch(f, { baselineId: BL });
    const writes: Array<[number, number]> = [];
    expect(await runDictBatch(deps({ onProgressWrite: (d, n) => writes.push([d, n]) }), id)).toBe('ready');
    const b = await batch(id);
    expect([b.status, b.rows_total, b.rows_done, b.error_code]).toEqual(['ready', 6, 6, null]);
    expect(b.counts).toEqual({ new: 2, chg: 0, same: 0, waitSame: 0, waitDiff: 1, conflict: 0, pick: 0, pre: 0, err: 2, missing: 1 });
    const gen = Number((await q<{ gen: string }>("select gen from model.judge_gens where kind = 'dict'"))[0]!.gen);
    expect([Number(b.dict_rev), b.check_ver]).toEqual([gen, defaultCheckPolicy().ver]);
    const tok = createHash('sha256').update(dictBatchTokenBody({ fileSha256: String(b.file_sha256), kind: 'term', mode: 'roundtrip', baselineId: BL, checkVer: defaultCheckPolicy().ver, dictRev: gen, fixRev: 0 })).digest('hex');
    expect(b.token).toBe(tok);
    const days = (new Date(String(b.expires_at)).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
    expect((b.header_map as { columns: Array<{ key: string | null }> }).columns.map((c) => c.key)).toEqual(['name', 'dom', 'desc', 'abbr', '_id', '_ver', '_bl', '_sig']);
    expect(writes.at(-1)).toEqual([5, 5]);

    const r = await rows(id);
    expect(r.map((x) => [x.n, x.r, x.st, x.rule, x.bad])).toEqual([
      [1, 2, 'new', null, null],
      [2, 3, 'err', 'X-ZERO', 'desc'],
      [3, 4, 'waitDiff', null, null],
      [4, 5, 'err', 'T-UNKWORD', 'name'],
      [5, 6, 'new', null, null],
      [6, null, 'missing', null, null],
    ]);
    expect(r[0]!.abbr).toBe('ORDR_CUST_NO');
    expect(r[1]!.why).toBe("엑셀이 '고객 0012 번호'를 '고객 12 번호'로 바꾼 흔적");
    expect([r[1]!.item_id, r[1]!.item_ver]).toEqual(['T-1', 1]);
    // 서명이 틀린 숨김 ID는 믿지 않는다 — 짝 없이 신규
    expect([r[4]!.item_id, r[4]!.item_ver]).toEqual([null, null]);
    // 같은 항목 변경 예약 — 화면 번호는 볼 수 없어 null, 보류 해제용 문서 ID는 보류 행에
    expect([r[2]!.doc, r[2]!.descr]).toEqual([null, '바꾼 설명']);
    expect([r[5]!.item_id, r[5]!.name]).toEqual(['T-3', '주문번호']);
    expect(await holds(id)).toEqual([{ n: 3, reason: 'waitDiff', wait_doc: 'DR-1', wait_word: null, released_at: null }]);
  });

  it('[T-P3-102] 다시 검증 — 보정한 칸(fixed · 보정 값)과 선택(빠짐 미사용 · 사유)을 순번으로 이어 받고 판정을 새로 한다', async () => {
    await q("update intake.dict_batch_rows set descr = '고객 0012 번호', fixed = '{\"desc\":\"고객 12 번호\"}' where batch_id = $1 and n = 2", [id]);
    await q("update intake.dict_batch_rows set choice = 'unuse', unuse_why = '안 씀' where batch_id = $1 and n = 6", [id]);
    await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [id]);
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const r = await rows(id);
    expect([r[1]!.st, r[1]!.descr, r[1]!.fixed]).toEqual(['same', '고객 0012 번호', { desc: '고객 12 번호' }]);
    expect([r[5]!.st, r[5]!.choice, r[5]!.unuse_why]).toEqual(['missing', 'unuse', '안 씀']);
    const b = await batch(id);
    expect((b.counts as Record<string, number>).same).toBe(1);
    expect(await holds(id)).toHaveLength(1);
    // reading이 아니면 아무것도 하지 않는다(멱등)
    expect(await runDictBatch(deps(), id)).toBe('skipped');
  });

  it('[T-P3-102] 보류 해제 — 기다리던 문서가 결재 중이면 그대로, 회수되면 보류 행을 다시 판정해 변경으로 · released_at · 집계 갱신', async () => {
    expect(await releaseHoldsForDoc(app.db, 'DR-1')).toEqual({ batches: 0, rejudged: 0, released: 0 });
    await q("update appr.documents set step = 'withdrawn', done_at = now() where id = 'DR-1'");
    await q("delete from dict.item_reservations where doc_id = 'DR-1'");
    expect(await releaseHoldsForDoc(app.db, 'DR-1')).toEqual({ batches: 1, rejudged: 1, released: 1 });
    const r = await rows(id);
    expect([r[2]!.st, r[2]!.why]).toEqual(['chg', '변경']);
    expect((await holds(id))[0]!.released_at).not.toBeNull();
    expect((await batch(id)).counts).toMatchObject({ waitDiff: 0, chg: 1 });
    // 다시 와도 풀린 보류는 다시 보지 않는다
    expect(await releaseHoldsForDoc(app.db, 'DR-1')).toEqual({ batches: 0, rejudged: 0, released: 0 });
  });
});

describe('사전 일괄 검증 — 다른 종류 · 파일 오류', () => {
  it('[T-P3-102] 코드값 — 숫자 셀 앞자리 0(X-ZERO) · 한 코드 안 같은 값(CV-DUP) · 값 이름 변경 · 동일', async () => {
    const f = await writeBook(t.file(), { 코드값: [['코드', '코드값', '코드값명', '순서'], ['성별코드', '01', '남', 1], ['성별코드', '02', '여자', 2], ['성별코드', 3, '기타', 3], ['성별코드', '04', '넷', 4], ['성별코드', '04', '넷2', 5]] });
    const id = await newBatch(f, { kind: 'code' });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await rows(id)).map((x) => [x.st, x.rule, x.v])).toEqual([['same', null, '01'], ['chg', null, '02'], ['err', 'X-ZERO', '3'], ['new', null, '04'], ['err', 'CV-DUP', '04']]);
  });

  it('[MD-31] 코드값(T-P3-902) — 자체 규격 · VARCHAR 도메인 길이 · 허용값을 worker 판정도 본다', async () => {
    await q("insert into dict.domains (id, src, name, chosung, data_type, length, allowed) values ('D-91', 'org', '상태V3', '', 'VARCHAR', 3, ''), ('D-92', 'org', '여부C1', '', 'CHAR', 1, 'Y:예, N:아니오')");
    await q("insert into dict.codes (id, src, name, abbr, chosung, domain_id, own_type, own_length) values ('C-91', 'org', '자체코드', 'OWN_CD', '', null, 'CHAR', 2), ('C-92', 'org', '상태코드', 'V3_CD', '', 'D-91', null, null), ('C-93', 'org', '허용코드', 'YN_CD', '', 'D-92', null, null)");
    const csv = t.file('.csv');
    fs.writeFileSync(csv, ['코드,코드값,코드값명,순서', '자체코드,01,하나,1', '자체코드,001,셋,2', '상태코드,1,하나,1', '상태코드,1234,넷,2', '허용코드,Y,예,1', '허용코드,Z,모름,2'].join('\n'));
    const id = await newBatch(csv, { kind: 'code', fileType: 'csv', mode: 'init' });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const r = await rows(id);
    expect(r.map((x) => [x.v, x.st])).toEqual([['01', 'new'], ['001', 'err'], ['1', 'new'], ['1234', 'err'], ['Y', 'new'], ['Z', 'err']]);
    expect([r[1]!.why, r[3]!.why, r[5]!.why].every((w) => String(w).length > 0)).toBe(true);
  });

  it('[T-P3-102] CSV(CP949) 단어 파일 — 인코딩대로 읽고 판정', async () => {
    const f = t.file('.csv');
    // CP949 바이트 — 시험 안에서 euc-kr 디코더를 뒤집어 만든다(한글 2바이트)
    const table = new Map<string, number[]>();
    const dec = new TextDecoder('euc-kr');
    for (let hi = 0xb0; hi <= 0xc8; hi++) for (let lo = 0xa1; lo <= 0xfe; lo++) table.set(dec.decode(Uint8Array.from([hi, lo])), [hi, lo]);
    const enc = (x: string) => Buffer.from([...x].flatMap((ch) => table.get(ch) ?? [...Buffer.from(ch)]));
    fs.writeFileSync(f, Buffer.concat([enc('단어명,영문약어명,영문명\n'), enc('배송,DLVR,Delivery\n')]));
    const id = await newBatch(f, { kind: 'word', fileType: 'csv', encoding: 'cp949' });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await rows(id)).map((x) => [x.st, x.name, x.abbr])).toEqual([['new', '배송', 'DLVR']]);
  });

  it('[T-P3-102] 파일 오류 = failed · error_code · error_msg — 필수 열 없음 · 상한 초과(데이터 행) · 깨진 CSV · xls · 파일 없음', async () => {
    const cases: Array<[string, Promise<string>, string, Partial<DictBatchDeps>]> = [];
    const noName = await writeBook(t.file(), { 단어: [['영문약어명', '영문명'], ['X', 'x']] });
    cases.push(['HEADER_MISSING', newBatch(noName, { kind: 'word' }), '필수 열 ‘단어명’이 없습니다 — 1행 머리글을 양식대로 두세요', {}]);
    const many = await writeBook(t.file(), { 용어: [TERM_HEAD, ...Array.from({ length: 4 }, (_, i) => [`고객번호${i}`, '번호V20'])] });
    cases.push(['FILE_TOO_MANY_ROWS', newBatch(many), '올릴 수 없습니다 — 4행', { limits: { ...DICT_BATCH_LIMITS, rows: 3 } }]);
    const broken = t.file('.csv');
    fs.writeFileSync(broken, Buffer.from([0xb4, 0xdc, 0x2c, 0x0a]));
    cases.push(['CSV_ENCODING_BROKEN', newBatch(broken, { kind: 'word', fileType: 'csv', encoding: 'utf8' }), '글자가 깨졌습니다', {}]);
    const xls = t.file('.xls');
    fs.writeFileSync(xls, 'old');
    cases.push(['FILE_UNREADABLE', newBatch(xls, { fileType: 'xls' }), '파일을 읽을 수 없습니다', {}]);
    cases.push(['FILE_UNREADABLE', newBatch(`${t.dir}/none.xlsx`), '파일을 읽을 수 없습니다', {}]);
    for (const [code, idP, msg, o] of cases) {
      const id = await idP;
      expect(await runDictBatch(deps(o), id)).toBe('failed');
      const b = await batch(id);
      expect([b.status, b.error_code]).toEqual(['failed', code]);
      expect(String(b.error_msg)).toContain(msg);
    }
    // 머리글 1 + 데이터 = 상한은 통과(F-418 — 데이터 행 기준)
    const edge = await writeBook(t.file(), { 용어: [TERM_HEAD, ...Array.from({ length: 3 }, (_, i) => [`고객번호${i}`, '번호V20'])] });
    expect(await runDictBatch(deps({ limits: { ...DICT_BATCH_LIMITS, rows: 3 } }), await newBatch(edge))).toBe('ready');
  });

  it('[F-998] 옛 엑셀(.xls, OLE 머리) — 올리기는 받고(확장자 목록), worker 읽기는 FILE_UNREADABLE + 도메인 안내 문구 그대로(.xlsx로 저장 안내)', async () => {
    // 기존 의존성(exceljs)에 BIFF 읽기가 없어 .xls 스트리밍 읽기는 하지 않는다 — 안내 문구 · 오류 코드만 고정한다
    expect(DICT_BATCH_FILE_EXTS).toContain('.xls');
    const xls = t.file('.xls');
    fs.writeFileSync(xls, Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(504)]));
    const id = await newBatch(xls, { fileType: 'xls' });
    expect(await runDictBatch(deps(), id)).toBe('failed');
    const b = await batch(id);
    expect([b.status, b.error_code, b.error_msg]).toEqual(['failed', 'FILE_UNREADABLE', IMPORT_ISSUE_CODES.FILE_UNREADABLE.msg]);
    expect(String(b.error_msg)).toContain('.xlsx로 저장해 다시 올리세요');
  });

  it('[T-P3-102] 서명 키가 없으면 숨김 항목 ID를 믿지 않고 이름+약어로 짝짓는다', async () => {
    const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['고객번호', '번호V20', '고객 0012 번호', 'CUST_NO', 'T-1', 1, BL, sig('T-1', 1)], ['주문번호', '번호V20', '', 'ZZ', 'T-3', 1, BL, sig('T-3', 1)]] });
    const id = await newBatch(f);
    expect(await runDictBatch(deps({ sigKey: null }), id)).toBe('ready');
    const r = await rows(id);
    // 이름+약어가 맞는 행은 같은 항목(동일), 약어가 다른 행은 짝이 없어 신규 → 사전에 같은 이름(X-NAMEDUP)
    expect(r.map((x) => [x.st, x.item_id, x.item_ver])).toEqual([['same', 'T-1', null], ['err', null, null]]);
  });
});

/** db 대리 — SQL 문장에 needle이 든 질의 직전에 한 번 hook(트랜잭션 안 질의 포함). 사이에 끼어드는 반영 · 실패를 흉내 낸다 */
/** 그 문장(needle)을 실행할 때마다 seen()을 부르는 db(트랜잭션 안 포함) — 실제로 실행된 횟수를 센다(F-1183) */
function counted(db: Db, needle: string, seen: () => void): Db {
  const dialect = (db as unknown as { dialect: { sqlToQuery(s: unknown): { sql: string } } }).dialect;
  const text = (x: unknown) => { try { return dialect.sqlToQuery(x).sql; } catch { return ''; } };
  const wrap = <T extends object>(t: T): T => new Proxy(t, {
    get(o, p) {
      const v = Reflect.get(o, p, o) as unknown;
      if (p === 'execute') return async (x: unknown) => { const r = await (v as (y: unknown) => Promise<unknown>).call(o, x); if (text(x).includes(needle)) seen(); return r; };
      if (p === 'transaction') return (fn: (tx: object) => unknown, cfg?: unknown) => (v as (f: unknown, c?: unknown) => unknown).call(o, (tx: object) => fn(wrap(tx)), cfg);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(o) : v;
    },
  });
  return wrap(db);
}

function hooked(db: Db, needle: string, hook: () => Promise<void>): Db {
  let fired = false;
  const dialect = (db as unknown as { dialect: { sqlToQuery(s: unknown): { sql: string } } }).dialect;
  const text = (x: unknown) => { try { return dialect.sqlToQuery(x).sql; } catch { return ''; } };
  const wrap = <T extends object>(t: T): T => new Proxy(t, {
    get(o, p) {
      const v = Reflect.get(o, p, o) as unknown;
      if (p === 'execute') return async (x: unknown) => { if (!fired && text(x).includes(needle)) { fired = true; await hook(); } return (v as (y: unknown) => unknown).call(o, x); };
      if (p === 'transaction') return (fn: (tx: object) => unknown, cfg?: unknown) => (v as (f: unknown, c?: unknown) => unknown).call(o, (tx: object) => fn(wrap(tx)), cfg);
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(o) : v;
    },
  });
  return wrap(db);
}
const boom = async () => { throw new Error('마감 실패(시험)'); };
const reserve = async (doc: string, n: number) => {
  await q(`insert into appr.documents (id, type, line, req, key, why) values ($1, 'dict', '{da}', 'treq', $2, '시험')`, [doc, `dict:${doc}`]);
  await q(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, after) values ($1, $2, 1, 'term', 'change', 'T-2', 2, '주문일자', 'ORDR_YMD', '{"description":"딴 설명"}')`, [doc, `k${n}`]);
  await q(`insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ($1, $2, 'edit', 'term', 'T-2', 2)`, [doc, `k${n}`]);
};
const withdraw = async (doc: string) => {
  await q("update appr.documents set step = 'withdrawn', done_at = now() where id = $1", [doc]);
  await q('delete from dict.item_reservations where doc_id = $1', [doc]);
};

describe('사전 일괄 검증 — 수정 1(리뷰 1 높음)', () => {
  it('[T-P3-102] TP3102-02 업로드 기준본이 비어도 서명이 맞는 _bl로 기준본을 서버 기록에서 읽는다 — 빠진 행 · 토큰 · 묶음 baseline_id가 같은 ID, 업로드 값과 다르면 파일 값 + 경고', async () => {
    const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['고객번호', '번호V20', '고객 0012 번호', 'CUST_NO', 'T-1', 1, BL, sig('T-1', 1)]] });
    const id = await newBatch(f);
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const r = await rows(id);
    expect(r.map((x) => [x.n, x.st, x.item_id])).toEqual([[1, 'same', 'T-1'], [2, 'missing', 'T-3']]);
    const b = await batch(id);
    expect(b.baseline_id).toBe(BL);
    const tok = createHash('sha256').update(dictBatchTokenBody({ fileSha256: String(b.file_sha256), kind: 'term', mode: 'roundtrip', baselineId: BL, checkVer: Number(b.check_ver), dictRev: Number(b.dict_rev), fixRev: 0 })).digest('hex');
    expect(b.token).toBe(tok);
    // 업로드 값이 다른 기준본 — 서명이 맞는 파일 값을 쓰고 경고(파일 오류 아님)
    await q(`insert into intake.dict_baselines (id, kind, by, file_name, items_n) values ('BL-20261202-0900', 'term', 'tmod', '용어2.xlsx', 0)`);
    const warns: string[] = [];
    const id2 = await newBatch(f, { baselineId: 'BL-20261202-0900' });
    expect(await runDictBatch(deps({ log: { info: () => {}, warn: (m) => warns.push(m) } }), id2)).toBe('ready');
    expect((await batch(id2)).baseline_id).toBe(BL);
    expect((await rows(id2)).map((x) => x.st)).toEqual(['same', 'missing']);
    expect(warns.join('\n')).toContain('기준본');
  });

  it('[T-P3-102] TP3102-04 사전과 세대를 같은 스냅샷에서 읽는다 — 문맥을 읽는 사이 반영이 끝나도 판정 사전과 dict_rev가 어긋나지 않는다', async () => {
    const gen0 = Number((await q<{ gen: string }>("select gen from model.judge_gens where kind = 'dict'"))[0]!.gen);
    const f = await writeBook(t.file(), { 단어: [['단어명', '영문약어명', '영문명'], ['배달', 'DLVY', 'Delivery']] });
    const id = await newBatch(f, { kind: 'word' });
    // 세대를 읽기 직전에 반영이 끝난다(단어 추가 + 세대 올림 — 한 트랜잭션)
    const db = hooked(app.db, 'judge_gens', async () => {
      await q("with w as (insert into dict.words (id, src, name, abbr, chosung) values ('W-90', 'org', '배달', 'DLVY', 'ㅂ') returning 1) update model.judge_gens set gen = gen + 1 where kind = 'dict'");
    });
    expect(await runDictBatch(deps({ db }), id)).toBe('ready');
    // 반영 전 사전으로 판정했으면 세대도 반영 전 — 신규 · gen0
    expect([Number((await batch(id)).dict_rev), (await rows(id))[0]!.st]).toEqual([gen0, 'new']);
  });

  it('[T-P3-102] TP3102-05 마감이 실패하면 신규 묶음에 행이 남지 않는다(묶음 INSERT가 먼저 커밋되지 않음) — 재시도를 다 쓴 실패도 행 없음', async () => {
    const f = await writeBook(t.file(), { 단어: [['단어명', '영문약어명', '영문명'], ['수령', 'RCV', 'Receive'], ['발송', 'SND', 'Send'], ['반송', 'RTN', 'Return']] });
    const id = await newBatch(f, { kind: 'word' });
    await expect(runDictBatch(deps({ db: hooked(app.db, "status = 'ready'", boom), chunkRows: 1 }), id)).rejects.toThrow('마감 실패');
    expect(await rows(id)).toEqual([]);
    expect((await batch(id)).status).toBe('reading');
    expect(await runDictBatch(deps({ db: hooked(app.db, "status = 'ready'", boom), chunkRows: 1 }), id, { lastTry: true })).toBe('failed');
    expect(await rows(id)).toEqual([]);
  });

  describe('빠진 행 선택 승계 · 다시 검증 실패', () => {
    let id = '';
    it('[T-P3-102] TP3102-07 빠진 행의 미사용 선택 · 사유는 item_id로 이어 받는다 — 보정으로 빠진 항목 목록이 바뀌어도 다른 항목에 붙지 않는다', async () => {
      const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['고객번오', '번호V20', '고객 0012 번호', '', '', '', '', '']] });
      id = await newBatch(f, { baselineId: BL });
      expect(await runDictBatch(deps(), id)).toBe('ready');
      expect((await rows(id)).map((x) => [x.n, x.st, x.item_id])).toEqual([[1, (await rows(id))[0]!.st, null], [2, 'missing', 'T-1'], [3, 'missing', 'T-3']]);
      await q("update intake.dict_batch_rows set choice = 'unuse', unuse_why = '가' where batch_id = $1 and n = 2", [id]);
      await q("update intake.dict_batch_rows set choice = 'unuse', unuse_why = '나' where batch_id = $1 and n = 3", [id]);
      // 1행 이름 · 약어 보정 → T-1과 짝(빠진 항목은 T-3 하나로 줄어 순번 2가 된다)
      await q(`update intake.dict_batch_rows set name = '고객번호', abbr = 'CUST_NO', fixed = '{"name":"고객번오","abbr":""}' where batch_id = $1 and n = 1`, [id]);
      await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [id]);
      expect(await runDictBatch(deps(), id)).toBe('ready');
      const r = await rows(id);
      expect(r.map((x) => [x.n, x.st, x.item_id, x.choice, x.unuse_why])).toEqual([[1, 'same', 'T-1', null, null], [2, 'missing', 'T-3', 'unuse', '나']]);
    });

    it('[T-P3-102] TP3102-05 다시 검증의 마감이 실패하면 이전 결과 · 보정 값 · 선택이 그대로다', async () => {
      // 설명을 보정 — 다시 검증이 성공했다면 1행이 동일 → 변경으로 바뀐다(실패면 이전 판정 그대로)
      await q("update intake.dict_batch_rows set descr = '고친 설명', fixed = fixed || '{\"desc\":\"고객 0012 번호\"}' where batch_id = $1 and n = 1", [id]);
      const before = await rows(id);
      expect(before[0]!.st).toBe('same');
      await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [id]);
      await expect(runDictBatch(deps({ db: hooked(app.db, "status = 'ready'", boom), chunkRows: 1 }), id)).rejects.toThrow('마감 실패');
      expect(await rows(id)).toEqual(before);
    });
  });

  describe('보류 — 마감 때 문서 상태 · 다시 보류', () => {
    let id = '';
    it('[T-P3-102] TP3102-06 결재 종료 알림이 보류 저장보다 먼저 와도 — 마감 때 대기 문서가 이미 끝났으면 바로 다시 판정(보류 해제)', async () => {
      await reserve('DR-2', 2);
      const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['주문일자', '일자C8', '또 바꾼 설명', 'ORDR_YMD', 'T-2', 2, BL, sig('T-2', 2)]] });
      id = await newBatch(f, { baselineId: BL });
      // 보류를 쓰기 직전에 DR-2가 회수되고 알림 처리(보류가 아직 없어 아무것도 못 함)
      const db = hooked(app.db, 'insert into intake.dict_batch_holds', async () => {
        await withdraw('DR-2');
        expect(await releaseHoldsForDoc(app.db, 'DR-2')).toEqual({ batches: 0, rejudged: 0, released: 0 });
      });
      expect(await runDictBatch(deps({ db }), id)).toBe('ready');
      const h = await holds(id);
      expect([h[0]!.wait_doc, h[0]!.released_at == null]).toEqual(['DR-2', false]);
      expect((await rows(id))[0]!.st).toBe('chg');
      expect((await batch(id)).counts).toMatchObject({ waitDiff: 0, chg: 1 });
    });

    it('[T-P3-102] TP3102-06 이미 풀린 같은 순번이 다시 보류되면 wait_doc을 새 문서로 · released_at 비움', async () => {
      // 앞 시험의 보류가 풀린 상태에서 시작(멱등)
      await releaseHoldsForDoc(app.db, 'DR-2');
      expect((await holds(id))[0]!.released_at).not.toBeNull();
      await reserve('DR-3', 3);
      await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [id]);
      expect(await runDictBatch(deps(), id)).toBe('ready');
      expect(await holds(id)).toEqual([{ n: 1, reason: 'waitDiff', wait_doc: 'DR-3', wait_word: null, released_at: null }]);
      await withdraw('DR-3');
      expect(await releaseHoldsForDoc(app.db, 'DR-3')).toEqual({ batches: 1, rejudged: 1, released: 1 });
    });
  });
});

/** n개가 모두 도착할 때까지 기다리는 장벽 */
const barrier = (n: number) => {
  let left = n;
  let open!: () => void;
  const all = new Promise<void>((r) => { open = r; });
  return async () => { left -= 1; if (left <= 0) open(); await all; };
};
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** 시간 안에 끝나지 않으면 교착으로 본다 */
const within = <T>(p: Promise<T>, ms: number): Promise<T> => Promise.race([p, sleep(ms).then(() => { throw new Error(`교착 — ${ms}ms 안에 끝나지 않음`); })]);

describe('사전 일괄 검증 — 수정 2(재리뷰 1 높음 · 교착)', () => {
  it('[T-P3-102] TP3102-R1-01 운영 풀 크기(기본 동시성)로 두 묶음을 동시에 검증해도 진행률 쓰기가 검증 트랜잭션 연결을 기다리지 않고 둘 다 마감된다', async () => {
    const dbs = createDictBatchDbs(pg.uri('neodb_app'), WORKER_DEFAULTS.concurrency);
    try {
      const ids: string[] = [];
      for (let k = 0; k < WORKER_DEFAULTS.concurrency; k++) {
        const f = await writeBook(t.file(), { 용어: [['용어명', '도메인명', '설명'], ...Array.from({ length: 6 }, (_, i) => [`동시${k}고객${i}번호`, '번호V20', ''])] });
        ids.push(await newBatch(f));
      }
      // 두 검증이 모두 트랜잭션 안(첫 묶음 INSERT 뒤)에 들어온 다음에야 첫 진행률을 쓴다 — 연결을 모두 잡은 상태
      const bar = barrier(ids.length);
      const N = 'set rows_done =';
      const run = (id: string) => runDictBatch(deps({ db: hooked(dbs.db, N, bar), progressDb: hooked(dbs.progressDb, N, bar), chunkRows: 1, progressEvery: { ms: 0, pct: 0 } }), id);
      expect(await within(Promise.all(ids.map(run)), 15_000)).toEqual(ids.map(() => 'ready'));
      for (const id of ids) expect((await batch(id)).rows_done).toBe(6);
    } finally {
      await dbs.end();
    }
  }, 30_000);

  it('[T-P3-102] TP3102-R1-02 보류 해제가 ready를 읽은 직후 다시 검증이 시작돼도 — 묶음 잠금 뒤 reading을 보고 건너뛰고, 검증 마감이 끝난 문서를 다시 판정한다', async () => {
    await q("delete from dict.item_reservations where item_id = 'T-2'"); // 홀로 돌려도(앞 시험의 예약 없이) 같은 출발
    await reserve('DR-4', 4);
    const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['주문일자', '일자C8', '또 바꾼 설명', 'ORDR_YMD', 'T-2', 2, BL, sig('T-2', 2)], ['주문고객번호', '번호V20', '', '', '', '', '', ''], ['주문고객일자', '일자C8', '', '', '', '', '', '']] });
    const id = await newBatch(f, { baselineId: BL });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await holds(id)).map((h) => [h.n, h.wait_doc, h.released_at])).toEqual([[1, 'DR-4', null]]);
    await withdraw('DR-4');

    let validated: Promise<string> | undefined;
    const inTx = barrier(2);
    // 검증: 1행을 묶음 INSERT(행 잠금)한 뒤 첫 진행률을 쓰기 전에 — 보류 해제가 묶음 잠금을 잡을 때까지(또는 끝날 때까지) 기다린다
    const valDb = hooked(app.db, 'set rows_done =', async () => { await inTx(); await Promise.race([held, sleep(500)]); });
    // 보류 해제: 묶음 상태(ready)를 읽은 뒤, 묶음 잠금 직전에 — 사용자가 다시 검증을 요청하고 검증이 1행을 잠글 때까지
    const holdDb = hooked(app.db, 'for update', async () => {
      await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [id]);
      validated = runDictBatch(deps({ db: valDb, chunkRows: 1, progressEvery: { ms: 0, pct: 0 } }), id);
      await inTx();
    });
    // 훅은 이 줄 뒤(첫 await 뒤)에 돌아 held를 읽는다
    const held = releaseHoldsForDoc(holdDb, 'DR-4');
    expect(await within(held, 15_000)).toEqual({ batches: 0, rejudged: 0, released: 0 });
    expect(await within(validated!, 15_000)).toBe('ready');
    // 다시 검증이 지금 사전으로 판정 — DR-4가 회수돼 1행은 변경, 보류 없음 · 집계도 그 결과
    expect(await holds(id)).toEqual([]);
    expect((await rows(id))[0]!.st).toBe('chg');
    expect((await batch(id)).counts).toMatchObject({ waitDiff: 0, chg: 1 });
  }, 40_000);

  it('[T-P3-102] TP3102-R1-02 보류 해제가 문맥을 읽은 사이 다시 검증이 끝까지 돌면(회차 fix_rev가 바뀜) — 묶음 잠금 뒤 회차를 보고 문맥을 다시 읽어 새 회차 기준으로 처리', async () => {
    await reserve('DR-5', 5);
    const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['주문일자', '일자C8', '또 바꾼 설명', 'ORDR_YMD', 'T-2', 2, BL, sig('T-2', 2)]] });
    const id = await newBatch(f, { baselineId: BL });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    await withdraw('DR-5');
    const before = Number((await batch(id)).fix_rev);
    const holdDb = hooked(app.db, 'for update', async () => {
      await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [id]);
      expect(await runDictBatch(deps(), id)).toBe('ready');
    });
    // 새 회차는 DR-5가 끝난 뒤라 보류 없이 변경 — 보류 해제는 다시 읽고(묶음 1) 다시 판정할 보류가 없다
    expect(await within(releaseHoldsForDoc(holdDb, 'DR-5'), 15_000)).toEqual({ batches: 1, rejudged: 0, released: 0 });
    expect([Number((await batch(id)).fix_rev), await holds(id), (await rows(id))[0]!.st]).toEqual([before + 1, [], 'chg']);
  }, 40_000);
});

describe('T-P3-302 수정 2 — 실행 중인 검증 작업이 다음 회차를 막지 않는다', () => {
  it('[04] 마감 직후 보류 해제가 다시 검증을 요청하면 — 앞 작업이 아직 실행 중이어도 다음 회차가 큐에 들어가 끝까지 돈다, 같은 회차는 한 번만', async () => {
    const job = createDictBatchJob(() => deps());
    await installWorkerSchema({ ownerUrl: pg.uri('neodb_owner'), appRole: 'neodb_app', registry: createRegistry([job as JobDefinition<never>]), log: createLogger({ write: () => true }) });
    const boss = new PgBoss(runtimeBossOptions(pg.uri('neodb_app')));
    boss.on('error', () => {});
    await boss.start();
    try {
      await q("delete from dict.item_reservations where item_id = 'T-2'"); // 홀로 돌려도 같은 출발
      await reserve('DR-6', 6);
      const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['주문일자', '일자C8', '또 바꾼 설명', 'ORDR_YMD', 'T-2', 2, BL, sig('T-2', 2)]] });
      const id = await newBatch(f, { baselineId: BL });
      const send = async (rev: number) => app.db.transaction((tx) => writeOutbox(tx, { bizKey: `dictbatch:${id}:read:${rev}`, topic: 'intake.read', payload: { dictBatchId: id } }));
      const handlers = { 'intake.read': createIntakeOutboxHandler({ getSender: () => boss, getDb: () => app.db, job: createIntakeReadJob(() => { throw new Error('x'); }), dict: (x) => enqueueDictBatch(app.db, boss, job, x) }) };
      const dispatch = () => dispatchOutbox(app.pool, { handlers });
      /** 이 묶음의 작업 상태 */
      const jobs = async () => (await q<{ state: string }>("select state from pgboss.job where name = $1 and data->>'batchId' = $2 order by created_on", [DICT_BATCH_JOB, id])).map((x) => x.state);
      await send(1);
      await dispatch();
      const [first] = await boss.fetch<DictBatchJobData>(DICT_BATCH_JOB);
      // 판정 뒤 · 마감 전에 — 기다리던 문서가 끝나고 검수 기준이 바뀐다. 마감 직후 보류 해제가 묶음을 다시 읽는 중으로 돌린다
      const db = hooked(app.db, 'insert into intake.dict_batch_holds', async () => {
        await withdraw('DR-6');
        const body = defaultPolicyBody();
        body.fields.code.valueName.max = 90;
        expect(await owner.db.transaction((tx) => saveRulePolicy(tx, { expectVer: 3, body: body as unknown as Record<string, unknown>, changes: [{ k: 'code', f: 'valueName', label: '코드값 이름', from: '', to: '' }], what: '시험', why: '', by: 'tmod', byName: '모델러' }))).toMatchObject({ ok: true, ver: 4 });
      });
      expect(await runDictBatch(deps({ db }), first!.data.batchId)).toBe('ready');
      expect([(await batch(id)).status, await jobs()]).toEqual(['reading', ['active']]);

      await dispatch();
      await enqueueDictBatch(app.db, boss, job, id); // 같은 회차를 다시 받아도(멱등)
      expect(await jobs()).toEqual(['active', 'created']);
      // 앞 회차의 작업이 다시 불려도(재시도) 새 회차를 건드리지 않는다
      await job.handler(first!.data, { signal: new AbortController().signal, retryCount: 1 } as never);
      expect((await batch(id)).status).toBe('reading');
      await boss.complete(DICT_BATCH_JOB, first!.id);
      const [second] = await boss.fetch<DictBatchJobData>(DICT_BATCH_JOB);
      await job.handler(second!.data, { signal: new AbortController().signal, retryCount: 0 } as never);
      await boss.complete(DICT_BATCH_JOB, second!.id);
      const b = await batch(id);
      expect([b.status, b.check_ver, (await rows(id))[0]!.st, await holds(id), await jobs()]).toEqual(['ready', 4, 'chg', [], ['completed', 'completed']]);
    } finally {
      await boss.stop({ graceful: false });
    }
  }, 60_000);
});

describe('[ARCH-13.5] T-P3-702 검증 끝 알림(job.done)', () => {
  const sent = (id: string) => q<{ biz_key: string; payload: unknown }>("select biz_key, payload from outbox.events where topic = 'job.done' and payload->>'id' = $1 order by id", [id]);
  /** 쓴 outbox를 실제 처리기로 전달한 뒤 생긴 알림 행(TP3702-R1-03 — 본문이 파서에서 떨어지면 행이 없다) */
  const delivered = async (id: string) => {
    await dispatchOutbox(app.pool, { handlers: createNotifyHandlers({ getDb: () => app.db }) });
    return q<{ user_id: string; kind: string; title: string }>('select user_id, kind, title from notify.notifications where event_key like $1 order by id', [`job:dict_batch:${id}:%`]);
  };

  it('[ARCH-13.5] 완료 — 올린 사람 · 파일 · 분류별 행 수, 다시 검증하면 또 한 번(업무 키가 다르다). 끝난 묶음을 다시 불러도 늘지 않는다', async () => {
    const f = await writeBook(t.file(), { 단어: [['단어명', '영문약어명', '영문명'], ['알림', 'ALRM', 'Alarm']] });
    const id = await newBatch(f, { kind: 'word' });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const one = await sent(id);
    expect(one).toHaveLength(1);
    const b = await batch(id);
    expect(one[0]!.payload).toEqual({ job: 'dict_batch', id, by: 'tmod', ok: true, name: path.basename(f), run: expect.any(Number), counts: b.counts });
    expect(await delivered(id)).toEqual([{ user_id: 'tmod', kind: 'job', title: expect.stringContaining(path.basename(f)) }]);
    expect((b.counts as Record<string, number>).new).toBe(1);
    expect(await runDictBatch(deps(), id)).toBe('skipped');
    expect(await sent(id)).toHaveLength(1);
    await q("update intake.dict_batches set status = 'reading', rev = rev + 1 where id = $1", [id]);
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const two = await sent(id);
    expect([two.length, new Set(two.map((x) => x.biz_key)).size]).toEqual([2, 2]);
    expect(await delivered(id)).toHaveLength(2);
  });

  it('[ARCH-13.5] 실패 — 화면에 보이는 문구와 함께 한 번', async () => {
    const f = await writeBook(t.file(), { 단어: [['영문약어명'], ['X']] });
    const id = await newBatch(f, { kind: 'word' });
    expect(await runDictBatch(deps(), id)).toBe('failed');
    const b = await batch(id);
    expect((await sent(id)).map((x) => x.payload)).toEqual([{ job: 'dict_batch', id, by: 'tmod', ok: false, name: path.basename(f), run: expect.any(Number), error: b.error_msg }]);
    expect(await delivered(id)).toEqual([{ user_id: 'tmod', kind: 'job', title: expect.stringContaining('실패') }]);
  });

  it('[ARCH-13.5] 마감이 되돌려지면 알림도 없다', async () => {
    const f = await writeBook(t.file(), { 단어: [['단어명', '영문약어명', '영문명'], ['되감', 'RWND', 'Rewind']] });
    const id = await newBatch(f, { kind: 'word' });
    await expect(runDictBatch(deps({ db: hooked(app.db, 'pg_notify', boom) }), id)).rejects.toThrow('마감 실패');
    expect(await sent(id)).toEqual([]);
    expect((await batch(id)).status).toBe('reading');
  });
});

describe('T-P3-111 보류 행 다시 신청 — 신청이 끝난 묶음은 그대로 · 이어 간 묶음은 복사해 온 행만', () => {
  const ORDR = (desc: string) => ['주문일자', '일자C8', desc, 'ORDR_YMD', 'T-2', 2, BL, sig('T-2', 2)];
  /** API 다시 검증 {holds:true}와 같은 복사 — 보류 행을 새 묶음(parent_id)으로, 순번은 1부터 */
  async function carry(parent: string): Promise<string> {
    const id = randomUUID();
    await q(`insert into intake.dict_batches (id, no, kind, mode, status, by, rows_total, file_name, file_key, file_sha256, file_bytes, file_type, encoding, header_map, baseline_id, parent_id)
      select $1, $2, kind, mode, 'reading', by, (select count(*) from intake.dict_batch_holds where batch_id = $3 and released_at is null), file_name, file_key, file_sha256, file_bytes, file_type, encoding, header_map, baseline_id, id
      from intake.dict_batches where id = $3`, [id, `UP-2026-${String(++no).padStart(4, '0')}`, parent]);
    const cols = (await q<{ c: string }>("select column_name as c from information_schema.columns where table_schema = 'intake' and table_name = 'dict_batch_rows' and column_name not in ('batch_id', 'n')")).map((x) => x.c).join(', ');
    await q(`insert into intake.dict_batch_rows (batch_id, n, ${cols}) select $1, row_number() over (order by n), ${cols} from intake.dict_batch_rows
      where batch_id = $2 and n in (select n from intake.dict_batch_holds where batch_id = $2 and released_at is null)`, [id, parent]);
    await q('update intake.dict_batch_holds set released_at = now(), next_batch_id = $1 where batch_id = $2 and released_at is null', [id, parent]);
    await q('update intake.dict_batches set hold_next = $1 where id = $2', [id, parent]);
    return id;
  }
  const submitted = (id: string) => q("update intake.dict_batches set status = 'submitted', submitted_at = now() where id = $1", [id]);
  async function parentOf(doc: string, n: number, desc: string): Promise<string> {
    await q("delete from dict.item_reservations where item_id = 'T-2'");
    await reserve(doc, n);
    const f = await writeBook(t.file(), { 용어: [TERM_HEAD, ['주문고객번호', '번호V20', '', '', '', '', '', ''], ORDR(desc)] });
    const id = await newBatch(f, { baselineId: BL });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await holds(id)).map((h) => [h.n, h.wait_doc])).toEqual([[2, doc]]);
    return id;
  }

  it('[T-P3-111] (가) 알림이 먼저 — 신청이 끝난 묶음의 행 · 집계 · 보류 · rev는 앞선 신청이 끝나도 그대로다', async () => {
    const id = await parentOf('DR-111', 111, '바꾼 설명 가');
    await submitted(id);
    const snap = async () => [await batch(id), await rows(id), await holds(id)];
    const before = await snap();
    await withdraw('DR-111');
    expect(await releaseHoldsForDoc(app.db, 'DR-111')).toEqual({ batches: 0, rejudged: 0, released: 0 });
    expect(await snap()).toEqual(before);
    // 그래서 [보류 행 다시 검증]을 누를 수 있고, 새 묶음에는 보류 행만 — 지금은 변경
    const kid = await carry(id);
    expect(await runDictBatch(deps(), kid)).toBe('ready');
    expect((await rows(kid)).map((r) => [r.n, r.r, r.st, r.name, r.descr])).toEqual([[1, 3, 'chg', '주문일자', '바꾼 설명 가']]);
  });

  it('[T-P3-111] 잠금을 기다리는 사이 신청이 끝나도(ready → submitted) 보류를 건드리지 않는다', async () => {
    const id = await parentOf('DR-112', 112, '바꾼 설명 나');
    await withdraw('DR-112');
    const db = hooked(app.db, 'for update', async () => { await submitted(id); });
    expect(await releaseHoldsForDoc(db, 'DR-112')).toEqual({ batches: 0, rejudged: 0, released: 0 });
    expect((await holds(id))[0]!.released_at).toBeNull();
  });

  it('[T-P3-111] (나) 알림보다 먼저 이어 가도 — 파일 전체가 아니라 복사해 온 행만, 고친 값 · 파일 행 번호 · 열 매핑 유지, 기준본의 빠진 항목을 만들지 않고 파일이 없어도 된다', async () => {
    const id = await parentOf('DR-113', 113, '파일 설명');
    await q("update intake.dict_batch_rows set descr = '고친 설명', fixed = '{\"desc\":\"파일 설명\"}' where batch_id = $1 and n = 2", [id]);
    await submitted(id);
    const kid = await carry(id);
    const map = (await batch(id)).header_map;
    await withdraw('DR-113');
    fs.rmSync(path.join(t.dir, String((await batch(kid)).file_key)));
    expect(await runDictBatch(deps(), kid)).toBe('ready');
    const one = [[1, 3, 'chg', 'T-2', '고친 설명', { desc: '파일 설명' }]];
    const view = async () => (await rows(kid)).map((r) => [r.n, r.r, r.st, r.item_id, r.descr, r.fixed]);
    expect(await view()).toEqual(one);
    expect(await batch(kid)).toMatchObject({ rows_total: 1, rows_done: 1, counts: expect.objectContaining({ chg: 1, new: 0, missing: 0 }), header_map: map });
    // 늦게 온 알림 — 원래 묶음도 새 묶음도 바뀌지 않는다
    expect(await releaseHoldsForDoc(app.db, 'DR-113')).toEqual({ batches: 0, rejudged: 0, released: 0 });
    // 이어 간 묶음의 다음 다시 검증 {holds:false}도 같은 행만
    await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [kid]);
    expect(await runDictBatch(deps(), kid)).toBe('ready');
    expect(await view()).toEqual(one);
  });

  it('[T-P3-111] 앞선 신청이 아직 결재 중이면 새 묶음에서도 보류 — 작성 중이면 자동으로 풀리고, 신청하면 또 이어 간다(사슬)', async () => {
    const id = await parentOf('DR-114', 114, '사슬 설명');
    await submitted(id);
    const kid = await carry(id);
    expect(await runDictBatch(deps(), kid)).toBe('ready');
    expect([(await rows(kid))[0]!.st, await holds(kid)]).toEqual(['waitDiff', [{ n: 1, reason: 'waitDiff', wait_doc: 'DR-114', wait_word: null, released_at: null }]]);
    await submitted(kid);
    const third = await carry(kid);
    expect(await runDictBatch(deps(), third)).toBe('ready');
    expect((await holds(third)).map((h) => [h.n, h.wait_doc, h.released_at])).toEqual([[1, 'DR-114', null]]);
    await withdraw('DR-114');
    expect(await releaseHoldsForDoc(app.db, 'DR-114')).toEqual({ batches: 1, rejudged: 1, released: 1 });
    expect([(await rows(id))[1]!.st, (await rows(kid))[0]!.st, (await rows(third))[0]!.st]).toEqual(['waitDiff', 'waitDiff', 'chg']);
  });

  it('[T-P3-111][TP3111-01] 자동 병합한 값이 다음 검증에서 파일 값이 되지 않는다 — 사전 A → B(병합) → A로 되돌아오면 변경이 아니라 동일', async () => {
    await q("delete from dict.item_reservations where item_id = 'T-1'");
    const was = (await q("select ver, description from dict.terms where id = 'T-1'"))[0]!;
    const dict = (ver: number, d: string) => q("update dict.terms set ver = $1, description = $2 where id = 'T-1'", [ver, d]);
    const bl = 'BL-20261201-0111';
    await q("insert into intake.dict_baselines (id, kind, by, file_name, items_n) values ($1, 'term', 'tmod', '용어.xlsx', 1)", [bl]);
    await q("insert into intake.dict_baseline_items (baseline_id, item_id, ver) values ($1, 'T-1', 1)", [bl]);
    // 기준본 V1의 값 = 반영 이력 before(설명 A)
    await q("insert into appr.documents (id, type, line, req, key, why, step, done_at) values ('DR-116', 'dict', '{da}', 'treq', 'dict:dr116', '시험', 'done', now())");
    await q(`insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, after, before, status) values ('DR-116', 'k1', 1, 'term', 'change', 'T-1', 2, '고객번호', 'CUST_NO', '{}', '{"ver":1,"name":"고객번호","abbr":"CUST_NO","domainId":"D-1","description":"설명 A"}', 'applied')`);
    await dict(2, '설명 B');
    const id = await newBatch(await writeBook(t.file(), { 용어: [TERM_HEAD, ['고객번호', '번호V20', '설명 A', 'CUST_NO', 'T-1', 1, bl, dictRowSig(KEY, { baselineId: bl, itemId: 'T-1', ver: 1 })]] }), { baselineId: bl });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const view = async (x: string) => (await rows(x)).map((r) => [r.st, r.descr]);
    expect(await view(id)).toEqual([['same', '설명 B']]);
    // 이어 간 묶음(복사한 행만 다시 판정)
    await q("insert into intake.dict_batch_holds (batch_id, n, reason, wait_doc) values ($1, 1, 'waitDiff', 'DR-116')", [id]);
    await submitted(id);
    const kid = await carry(id);
    await dict(3, '설명 A');
    expect(await runDictBatch(deps(), kid)).toBe('ready');
    expect(await view(kid)).toEqual([['same', '설명 A']]);
    // 여러 번 바뀌어도, 사람이 다른 칸을 고친 뒤에도
    for (const [ver, d] of [[4, '설명 C'], [5, '설명 A']] as const) {
      await dict(ver, d);
      await q("update intake.dict_batches set status = 'reading', fix_rev = fix_rev + 1 where id = $1", [kid]);
      expect(await runDictBatch(deps(), kid)).toBe('ready');
      expect(await view(kid)).toEqual([['same', d]]);
    }
    await dict(Number(was.ver), String(was.description));
  });

  it('[T-P3-111][TP3111-01] 보류 해제 재판정도 — 병합한 칸은 지금 사전 값, 사람이 고친 칸만 변경(행 칸 · 판정이 함께 저장된다)', async () => {
    await q("delete from dict.item_reservations where item_id = 'T-1'");
    const was = (await q("select ver, description, domain_id from dict.terms where id = 'T-1'"))[0]!;
    const bl = 'BL-20261201-0111';
    await q("update dict.terms set ver = 2, description = '설명 B' where id = 'T-1'");
    await q("insert into appr.documents (id, type, line, req, key, why) values ('DR-117', 'dict', '{da}', 'treq', 'dict:dr117', '시험')");
    await q("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, after) values ('DR-117', 'k1', 1, 'term', 'change', 'T-1', 2, '고객번호', 'CUST_NO', '{}')");
    await q("insert into dict.item_reservations (doc_id, item_key, res, kind, item_id, expected_ver) values ('DR-117', 'k1', 'edit', 'term', 'T-1', 2)");
    // 파일은 도메인만 고침(설명은 그대로 A) — 설명은 B로 병합, 도메인은 파일 값, 같은 항목 결재 중이라 보류
    const id = await newBatch(await writeBook(t.file(), { 용어: [TERM_HEAD, ['고객번호', '일자C8', '설명 A', 'CUST_NO', 'T-1', 1, bl, dictRowSig(KEY, { baselineId: bl, itemId: 'T-1', ver: 1 })]] }), { baselineId: bl });
    expect(await runDictBatch(deps(), id)).toBe('ready');
    const one = async () => { const r = (await rows(id))[0]!; return [r.st, r.dom, r.descr, r.old]; };
    const first = await one();
    expect([first[2], first[1]]).toEqual(['설명 B', '일자C8']);
    await q("insert into intake.dict_batch_holds (batch_id, n, reason, wait_doc) values ($1, 1, 'waitDiff', 'DR-117') on conflict do nothing", [id]);
    await q("update dict.terms set ver = 3, description = '설명 A' where id = 'T-1'");
    await withdraw('DR-117');
    expect(await releaseHoldsForDoc(app.db, 'DR-117')).toMatchObject({ batches: 1, rejudged: 1 });
    expect((await one()).slice(1, 3)).toEqual(['일자C8', '설명 A']);
    await q("update dict.terms set ver = $1, description = $2 where id = 'T-1'", [was.ver, was.description]);
  });

  it('[T-P3-111] 보류 1,200행(쪽 크기보다 많음) — 순번 · 값 · 집계가 모두 이어진다, 충돌 선택도 유지', async () => {
    const id = await parentOf('DR-115', 115, '많은 설명');
    await submitted(id);
    const kid = await carry(id);
    await q(`insert into intake.dict_batch_rows (batch_id, n, r, name, dom, descr, st, choice) select $1, g, g + 1, '묶음' || g || '번호', '번호V20', 'd' || g, 'waitDiff', case when g = 700 then 'file' end from generate_series(2, 1200) g`, [kid]);
    await withdraw('DR-115');
    expect(await runDictBatch(deps({ chunkRows: 500 }), kid)).toBe('ready');
    const r = await rows(kid);
    expect(r.map((x) => x.n)).toEqual(Array.from({ length: 1200 }, (_, i) => i + 1));
    expect([r[0]!.descr, r[699]!.descr, r[699]!.choice, r[1199]!.r, r[1199]!.st]).toEqual(['많은 설명', 'd700', 'file', 1201, 'err']);
    expect(await batch(kid)).toMatchObject({ rows_total: 1200, rows_done: 1200, counts: expect.objectContaining({ chg: 1, err: 1199 }) });
  });
});

describe('T-P3-111 열 매핑 — 머리글을 읽은 즉시 저장', () => {
  it('[T-P3-111] 검증이 끝나기 전(행 판정 전)에 header_map이 보이고 rev는 그대로, 필수 열이 없어 실패해도 읽은 머리글이 남는다', async () => {
    const id = await newBatch(await writeBook(t.file(), { 용어: [['용어명', '도메인명', '설명'], ['주문고객번호', '번호V20', '']] }));
    await q("update intake.dict_batches set header_map = '{\"overrides\":{\"2\":null}}' where id = $1", [id]);
    let mid: Record<string, unknown> = {};
    const db = hooked(app.db, 'set rows_total =', async () => { mid = await batch(id); });
    expect(await runDictBatch(deps({ db }), id)).toBe('ready');
    expect(mid).toMatchObject({ status: 'reading', rev: '1', header_map: { columns: [expect.objectContaining({ key: 'name' }), expect.objectContaining({ key: 'dom' }), expect.anything()], overrides: { 2: null } } });
    expect((await batch(id)).header_map).toEqual(mid.header_map);

    const bad = await newBatch(await writeBook(t.file(), { 용어: [['용어명', '모르는열'], ['주문고객번호', 'x']] }));
    expect(await runDictBatch(deps(), bad)).toBe('failed');
    expect(await batch(bad)).toMatchObject({ error_code: 'HEADER_MISSING', header_map: { missing: ['dom'] } });
  });
});

describe('T-P3-117 코드값 항목 ID · 검증 중 취소', () => {
  it('[T-P3-117] 편집용 코드값 파일(서명된 그룹 ID가 행마다 같음) — X-DUPID가 아니고, 이어 간 묶음(저장 행)도 같다. 같은 값은 CV-DUP', async () => {
    const CB = 'BL-20261201-0917';
    await q(`insert into intake.dict_baselines (id, kind, by, file_name, items_n) values ($1, 'code', 'tmod', '코드값.xlsx', 1)`, [CB]);
    await q(`insert into intake.dict_baseline_items (baseline_id, item_id, ver) values ($1, 'C-1', 1)`, [CB]);
    const s = dictRowSig(KEY, { baselineId: CB, itemId: 'C-1', ver: 1 });
    const line = (v: string, nm: string, ord: number) => ['성별코드', v, nm, ord, 'C-1', 1, CB, s];
    const f = await writeBook(t.file(), { 코드값: [['코드', '코드값', '코드값명', '순서', '항목 ID', '버전', '기준본', '행 서명'], line('01', '남', 1), line('02', '여자', 2), line('09', '모름', 3), line('09', '또', 4)] });
    const id = await newBatch(f, { kind: 'code', baselineId: CB });
    const want = [['same', null], ['chg', null], ['new', null], ['err', 'CV-DUP']];
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await rows(id)).map((x) => [x.st, x.rule])).toEqual(want);
    // 이어 간 묶음 — 저장 행만 다시 판정
    await q("update intake.dict_batches set status = 'reading', parent_id = $2 where id = $1", [id, await newBatch(f, { kind: 'code' })]);
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await rows(id)).map((x) => [x.st, x.rule])).toEqual(want);
  });

  it('[R-28] 코드값 행에 저장하는 항목 = 판정에 쓴 코드(T-P3-902 수정 3 · 규칙 A의 바탕) — 숨김 ID가 다른 코드를 가리켜도 코드 이름으로 찾은 코드, 같은 코드면 버전도 그대로, 없는 코드면 숨김 ID 그대로', async () => {
    const CB = 'BL-20261201-0918';
    await q("insert into dict.codes (id, src, name, abbr, chosung, own_type, own_length) values ('C-95', 'org', '다른코드', 'OTH_CD', '', 'CHAR', 2)");
    await q(`insert into intake.dict_baselines (id, kind, by, file_name, items_n) values ($1, 'code', 'tmod', '코드값.xlsx', 2)`, [CB]);
    await q(`insert into intake.dict_baseline_items (baseline_id, item_id, ver) values ($1, 'C-1', 1), ($1, 'C-95', 1)`, [CB]);
    const line = (grp: string, v: string, itemId: string) => [grp, v, '이름', 1, itemId, 1, CB, dictRowSig(KEY, { baselineId: CB, itemId, ver: 1 })];
    const f = await writeBook(t.file(), { 코드값: [['코드', '코드값', '코드값명', '순서', '항목 ID', '버전', '기준본', '행 서명'], line('성별코드', '01', 'C-95'), line('성별코드', '02', 'C-1'), line('없는코드', '01', 'C-95')] });
    const id = await newBatch(f, { kind: 'code', baselineId: CB });
    const want = [['chg', 'C-1', null], ['chg', 'C-1', 1], ['err', 'C-95', 1]];
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await rows(id)).map((x) => [x.st, x.item_id, x.item_ver])).toEqual(want);
    await q("update intake.dict_batches set status = 'reading', parent_id = $2 where id = $1", [id, await newBatch(f, { kind: 'code' })]);
    expect(await runDictBatch(deps(), id)).toBe('ready');
    expect((await rows(id)).map((x) => [x.st, x.item_id, x.item_ver])).toEqual(want);
  });

  const words = () => writeBook(t.file(), { 단어: [['단어명', '영문약어명', '영문명'], ['수령', 'RCV', 'Receive'], ['발송', 'SND', 'Send'], ['반송', 'RTN', 'Return'], ['회신', 'RPL', 'Reply']] });
  const cancel = (id: string) => async () => { await q("update intake.dict_batches set status = 'discarded', rev = rev + 1 where id = $1", [id]); };

  it('[T-P3-117][BH-excel-import-038] 판정 중 취소 — 다음 묶음 INSERT에서 멈추고(끝까지 돌지 않음) 넣은 행을 모두 되돌린다', async () => {
    const id = await newBatch(await words(), { kind: 'word' });
    const seen: number[] = [];
    const db = hooked(app.db, 'insert into intake.dict_batch_rows', cancel(id));
    expect(await runDictBatch(deps({ db, chunkRows: 1, progressEvery: { ms: 0, pct: 0 }, onProgressWrite: (d) => seen.push(d) }), id)).toBe('skipped');
    expect(seen).toEqual([0]);
    expect(await rows(id)).toEqual([]);
    expect(await batch(id)).toMatchObject({ status: 'discarded', rev: '2' });
  });

  it('[T-P3-117][F-1183] 판정 중 취소 — 이미 넣은 행(INSERT가 실제로 실행됨)도 커밋되지 않고 되돌려지며, 그 뒤 묶음은 더 넣지 않는다', async () => {
    const id = await newBatch(await words(), { kind: 'word' });
    let inserts = 0;
    const db0 = hooked(app.db, 'insert into intake.dict_batch_rows', cancel(id));
    const db = counted(db0, 'insert into intake.dict_batch_rows', () => { inserts++; });
    expect(await runDictBatch(deps({ db, chunkRows: 1, progressEvery: { ms: 0, pct: 0 } }), id)).toBe('skipped');
    // 첫 묶음 INSERT는 실행됐다(취소는 그 직전에 커밋) — 그다음 확인에서 멈춰 4행 중 나머지 묶음은 넣지 않았다
    expect(inserts).toBe(1);
    // 넣은 행은 같은 판정 트랜잭션과 함께 되돌려졌다
    expect(await rows(id)).toEqual([]);
    expect(await batch(id)).toMatchObject({ status: 'discarded' });
  });

  it('[T-P3-117][F-1183] 파일을 읽는 중 취소 — 취소를 본 뒤 남은 행(500행 중)을 읽지 않는다', async () => {
    const many = Array.from({ length: 500 }, (_, i) => [`단어${i}`, `W${i}`, `Word${i}`]);
    const id = await newBatch(await writeBook(t.file(), { 단어: [['단어명', '영문약어명', '영문명'], ...many] }), { kind: 'word' });
    let calls = 0, clock = 0;
    const db = hooked(app.db, 'set header_map =', cancel(id));
    // now()는 읽은 행마다 확인 간격(1초)을 볼 때 불린다 — 시계를 2초씩 밀어 행마다 확인하게: 취소 뒤 끝까지 읽으면 행 수만큼 불린다
    expect(await runDictBatch(deps({ db, now: () => { calls++; return (clock += 2000); } }), id)).toBe('skipped');
    expect(calls).toBeLessThan(10);
    expect(await rows(id)).toEqual([]);
  });

  it('[T-P3-117][BH-excel-import-038] 파일을 읽는 중 취소 — 판정을 시작하지 않는다(읽는 동안에도 1초마다 확인)', async () => {
    const id = await newBatch(await words(), { kind: 'word' });
    const seen: number[] = [];
    let clock = 0;
    const db = hooked(app.db, 'set header_map =', cancel(id));
    expect(await runDictBatch(deps({ db, now: () => (clock += 2000), onProgressWrite: (d) => seen.push(d) }), id)).toBe('skipped');
    expect(seen).toEqual([]);
    expect(await rows(id)).toEqual([]);
    expect((await batch(id)).status).toBe('discarded');
  });
});

describe('사전 일괄 검증 — 10만 행 · 20MB', () => {
  it('[T-P3-102] 데이터 10만 행 — 스트리밍(메모리 상한) · 시간 기록 · 진행률 갱신 간격', async () => {
    // 단어 50개(2음절) — 용어 = 단어 셋 + 번호(형식단어) → 서로 다른 이름 125,000개 중 10만
    const syl = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노도로모보소오조초코토포호구누두루무부수우주추'.split('');
    const words = Array.from({ length: 50 }, (_, i) => `${syl[i]}${syl[(i * 7 + 3) % syl.length]}`);
    const uniq = [...new Set(words)];
    await q(`insert into dict.words (id, src, name, abbr, chosung) select 'WB-' || g, 'org', w, 'B' || g, 'ㄱ' from unnest($1::text[]) with ordinality as x(w, g)`, [uniq]);
    const N = DICT_BATCH_LIMITS.rows;
    const name = (i: number) => `${uniq[i % uniq.length]}${uniq[Math.floor(i / uniq.length) % uniq.length]}${uniq[Math.floor(i / uniq.length ** 2) % uniq.length]}번호`;
    // 설명 = 무작위 한글 84자(압축이 잘 안 되게 — 파일을 상한 20MB 가까이로). 같은 씨앗이면 같은 파일
    let seed = 7;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const desc = () => Array.from({ length: 84 }, () => String.fromCharCode(0xac00 + Math.floor(rnd() * 11172))).join('');
    const f = await writeBigBook(t.file(), '용어', ['용어명', '도메인명', '설명'], N, (i) => [name(i), '번호V20', desc()]);
    const bytes = fs.statSync(f).size;
    expect(bytes).toBeLessThan(DICT_BATCH_LIMITS.fileBytes);
    expect(bytes).toBeGreaterThan(DICT_BATCH_LIMITS.fileBytes * 0.6);
    const id = await newBatch(f);
    global.gc?.();
    const base = process.memoryUsage();
    let peak = base.heapUsed, peakRss = base.rss;
    const timer = setInterval(() => { const m = process.memoryUsage(); peak = Math.max(peak, m.heapUsed); peakRss = Math.max(peakRss, m.rss); }, 50);
    const writes: number[] = [];
    const t0 = Date.now();
    let out: string;
    try { out = await runDictBatch(deps({ onProgressWrite: () => writes.push(Date.now()) }), id); } finally { clearInterval(timer); }
    const ms = Date.now() - t0;
    expect(out).toBe('ready');
    const b = await batch(id);
    expect([b.rows_total, b.rows_done]).toEqual([N, N]);
    const c = b.counts as Record<string, number>;
    expect(Object.values(c).reduce((a, x) => a + x, 0)).toBe(N);
    expect((await q<{ n: string }>('select count(*) as n from intake.dict_batch_rows where batch_id = $1', [id]))[0]!.n).toBe(String(N));
    const heapMB = (peak - base.heapUsed) / 1024 / 1024;
    const gaps = writes.slice(1).map((x, i) => x - writes[i]!);
    console.log(`[10만 행] 파일 ${(bytes / 1024 / 1024).toFixed(1)}MB · 시간 ${ms}ms · 힙 증가 최대 ${heapMB.toFixed(0)}MB · RSS 최대 ${(peakRss / 1024 / 1024).toFixed(0)}MB · 진행률 쓰기 ${writes.length}회 · 최소 간격 ${Math.min(...gaps)}ms · 집계 ${JSON.stringify(c)}`);
    // 진행률: 시작 · 끝 포함, 1초 · 5% 간격으로 줄인다(행마다 쓰지 않음)
    expect(writes.length).toBeGreaterThanOrEqual(2);
    expect(writes.length).toBeLessThanOrEqual(22);
    // 메모리: 행 배열을 들고 있지 않다 — 10만 행 판정 결과(행당 수 KB)를 모두 들면 수백 MB
    expect(heapMB).toBeLessThan(250);
    expect(ms).toBeLessThan(DICT_BATCH_LIMITS.readMs);
  }, 600_000);

  it('[F-977] 머리글 1 + 데이터 100,001행 = FILE_TOO_MANY_ROWS(데이터 행 기준 — 100,000행은 위 시험이 통과)', async () => {
    const f = await writeBigBook(t.file(), '용어', ['용어명', '도메인명'], DICT_BATCH_LIMITS.rows + 1, (i) => [`용어${i}`, '번호V20']);
    const id = await newBatch(f);
    expect(await runDictBatch(deps(), id)).toBe('failed');
    const b = await batch(id);
    expect(b.error_code).toBe('FILE_TOO_MANY_ROWS');
    expect(String(b.error_msg)).toContain('올릴 수 없습니다 — 100,001행 · 상한 10만 행을 넘었습니다');
    expect(await rows(id)).toEqual([]);
  }, 300_000);
});
