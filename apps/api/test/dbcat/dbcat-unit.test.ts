import { describe, expect, it } from 'vitest';
import { dbcatCsvRows, dbcatParse, type DbcatCsvRow } from '@neodb/domain';
import { checkSchemasInput, parseIfMatch, systemCodeOf } from '../../src/dbcat/dbcat-sources.service.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeFiles, pageQuery, previewDto, PREVIEW_TTL_MS, readCsvFile } from '../../src/dbcat/dbcat-collect.service.js';
import { readCsvBounded as workerCsv } from '../../../worker/src/dbcat/read-preview.js';
import { fileLockName as workerLock } from '../../../worker/src/dbcat/purge.js';
import { CsvRowCounter, fileLockName, readCsvBounded } from '../../src/dbcat/dbcat-files.js';
import { CsvRowCounter as WorkerCounter } from '../../../worker/src/dbcat/csv-count.js';
import { cp949Decode as apiDecode, cp949Table as apiTable } from '../../src/dbcat/cp949.js';
import { cp949Decode as workerDecode, cp949Table as workerTable } from '../../../worker/src/dbcat/cp949.js';
import { csvRowsOrNull, dbcatNumBlocks, INSERT_CHUNK } from '../../src/dbcat/dbcat-data.js';
import { contentLengthTooLarge, dbcatUploadLimits, extOf } from '../../src/dbcat/dbcat-upload.js';
import { throwGate } from '../../src/dbcat/dbcat-access.js';
import { judgeFiles as workerJudge, numBlocks as workerNum } from '../../../worker/src/dbcat/judge.js';

// T-P5-203 — dbcat 순수 함수: 정수 칸 검사(F-1555) · Content-Length 상한(F-1556) · 행 상한 주입 · 입력 검사 · 쓰기 판정 오류 모양 · api/worker 사본 같음.
const SRC = { id: 'SRC-RQMS-OP', dbms: 'Oracle' as const, schemas: ['RQMS'] };
const T = 'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS\nRQMS,RQRM_M,TABLE,요구사항\nRQMS,RQRM_D,TABLE,상세\n';
const C = (id = '1') => `SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,NULLABLE\nRQMS,RQRM_M,${id},RQ_ID,VARCHAR2,20,N\nRQMS,RQRM_D,1,RQ_ID,VARCHAR2,20,N\n`;
const K = 'SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION\nRQMS,RQRM_M,PK_RQRM_M,P,RQ_ID,1\n';
const files = (c = C()) => [{ name: 't.csv', size: T.length, text: T }, { name: 'c.csv', size: c.length, text: c }, { name: 'k.csv', size: K.length, text: K }];
const errOf = (f: () => unknown) => { try { f(); } catch (e) { return e as { getStatus(): number; getResponse(): { code: string; field?: string; detail?: unknown } }; } throw new Error('던지지 않음'); };

describe('정수 칸 검사(F-1555)', () => {
  it('domain dbcatParse만으로는 COLUMN_ID=1.5가 통과한다(판 저장 때 정수 칸에서 거부되던 원인)', () => {
    expect(dbcatParse(files(C('1.5')), SRC).ok).toBe(true);
  });
  it('미리보기 판정은 COLUMN_ID=1.5를 파일 · 행 번호 · 열과 함께 막는다', () => {
    const j = judgeFiles(files(C('1.5')), SRC);
    expect(j.result.ok).toBe(false);
    expect(j.result.blocks).toEqual(['c.csv(컬럼): 정수가 아니거나 범위를 벗어난 값 1건 — 2행 COLUMN_ID=1.5']);
  });
  it('int4 범위 밖 · 앞 5건 + 외 n · 숫자가 아닌 글자는 domain처럼 빈 값(막지 않음)', () => {
    const head = ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME', 'DATA_TYPE', 'DATA_PRECISION'];
    const rows: DbcatCsvRow[] = [{ n: 1, v: head, q: false }, ...Array.from({ length: 7 }, (_, i) => ({ n: i + 2, v: ['S', 'T', String(i + 1), `C${i}`, 'NUMBER', i === 6 ? 'abc' : '2147483648'], q: false }))];
    const b = dbcatNumBlocks([{ name: 'c.csv', rows }]);
    expect(b).toEqual(['c.csv(컬럼): 정수가 아니거나 범위를 벗어난 값 6건 — 2행 DATA_PRECISION=2147483648, 3행 DATA_PRECISION=2147483648, 4행 DATA_PRECISION=2147483648, 5행 DATA_PRECISION=2147483648, 6행 DATA_PRECISION=2147483648 외 1']);
  });
  it('정상 파일 · 음수 소수 자릿수(정수) · 큰 NUM_ROWS(bigint)는 막지 않는다', () => {
    const t = 'SCHEMA_NAME,TABLE_NAME,NUM_ROWS\nRQMS,RQRM_M,9007199254740991\nRQMS,RQRM_D,3\n';
    const c = 'SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_SCALE\nRQMS,RQRM_M,1,RQ_ID,NUMBER,-2\nRQMS,RQRM_D,1,RQ_ID,NUMBER,\n';
    const j = judgeFiles([{ name: 't.csv', size: 1, text: t }, { name: 'c.csv', size: 1, text: c }, { name: 'k.csv', size: 1, text: K }], SRC);
    expect(j.result.blocks).toEqual([]);
    expect(j.result.ok).toBe(true);
    expect(j.data.columns.find((x) => x.t === 'RQRM_M')!.sc).toBe(-2);
  });
  it('worker 사본(judge.ts)이 같은 입력에 같은 결과를 낸다', () => {
    for (const f of [files(), files(C('1.5')), files(C('x'))]) expect(workerJudge(f, SRC)).toEqual(judgeFiles(f, SRC));
    const rows = csvRowsOrNull(C('2.5'))!;
    expect(workerNum([{ name: 'c.csv', rows }])).toEqual(dbcatNumBlocks([{ name: 'c.csv', rows }]));
  });
});

describe('상한(R-08 · F-1556) · 행 상한 주입', () => {
  it('Content-Length는 파일 합계 상한 + 머리 여유까지 받는다 — 합계가 정확히 상한인 파일의 multipart 본문은 413이 아니다', () => {
    const L = { ...dbcatUploadLimits, bytes: 1000, headroom: 300 };
    expect(contentLengthTooLarge('1000', L)).toBe(false);
    expect(contentLengthTooLarge('1250', L)).toBe(false);
    expect(contentLengthTooLarge('1300', L)).toBe(false);
    expect(contentLengthTooLarge('1301', L)).toBe(true);
    expect(contentLengthTooLarge(undefined, L)).toBe(false);
    expect(dbcatUploadLimits.bytes).toBe(100 * 1024 * 1024);
  });
  it('행 상한(주입)은 원본 데이터 행 수로 — 같으면 통과, 넘으면 그 파일을 막는다(빈 줄은 세지 않음)', () => {
    const c3 = 'SCHEMA_NAME,TABLE_NAME,COLUMN_NAME,DATA_TYPE\nRQMS,RQRM_M,A,V\n\nRQMS,RQRM_M,B,V\nRQMS,RQRM_D,A,V\n';
    const f = [{ name: 't.csv', size: 1, text: T }, { name: 'c.csv', size: 1, text: c3 }, { name: 'k.csv', size: 1, text: K }];
    expect(judgeFiles(f, SRC, 3).result.blocks).toEqual([]);
    expect(judgeFiles(f, SRC, 2).result.blocks).toEqual(['c.csv(컬럼): 데이터 행이 상한(2행)을 넘습니다 — 3행']);
    expect(workerJudge(f, SRC, 2)).toEqual(judgeFiles(f, SRC, 2));
  });
  it('파일 종류는 이름 끝 .csv · .xlsx만(대소문자 무시)', () => {
    expect([extOf('a.CSV'), extOf('b.xlsx'), extOf('c.xls'), extOf('d.zip'), extOf('csv')]).toEqual(['csv', 'xlsx', null, null, null]);
  });
  it('판 행은 매개변수 상한 안에서 묶어 넣는다', () => {
    expect(INSERT_CHUNK * 13).toBeLessThan(65535);
  });
});

describe('입력 검사 · 오류 모양', () => {
  it('If-Match — 없으면 400 필수(field If-Match), 따옴표 · W/는 벗기고, 정수가 아니면 400 VALIDATION_MALFORMED', () => {
    expect(parseIfMatch('W/"3"')).toBe(3);
    expect(errOf(() => parseIfMatch(undefined)).getResponse()).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
    expect(errOf(() => parseIfMatch('x')).getResponse()).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'If-Match' });
  });
  it('스키마 — Oracle은 대문자로 다듬고, 비면 400 필수, 시스템 스키마 · 규칙 위반은 400 형식(detail.why)', () => {
    expect(checkSchemasInput('Oracle', [' rqms ', 'RQMS'])).toEqual(['RQMS']);
    expect(checkSchemasInput('PostgreSQL', ['Sales'])).toEqual(['Sales']);
    expect(errOf(() => checkSchemasInput('Oracle', ['  '])).getResponse()).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'schemas' });
    const sys = errOf(() => checkSchemasInput('Oracle', ['SYS'])).getResponse();
    expect(sys).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schemas' });
    expect((sys.detail as { why: string }).why).toContain('시스템 스키마');
    expect(errOf(() => checkSchemasInput('MySQL', ['Sales', 'sales'])).getResponse()).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schemas' });
    expect(errOf(() => checkSchemasInput('Oracle', 'RQMS')).getResponse()).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'schemas' });
  });
  it('시스템 코드 형식이 틀리면 404', () => {
    expect(systemCodeOf('RQMS')).toBe('RQMS');
    expect(errOf(() => systemCodeOf('rqms')).getStatus()).toBe(404);
  });
  it('쓰기 판정 — forbidden = 403 FORBIDDEN_STALE_PERMISSION, 잠금 = 409 DBCAT_WRITE_LOCKED(detail.reason · why)', () => {
    expect(() => throwGate({ ok: true }, '저장')).not.toThrow();
    expect(errOf(() => throwGate({ ok: false, reason: 'forbidden', why: 'x' }, '저장')).getResponse().code).toBe('FORBIDDEN_STALE_PERMISSION');
    const e = errOf(() => throwGate({ ok: false, reason: 'sys_off', why: '사용 중지한 시스템입니다' }, '판을 저장'));
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toMatchObject({ code: 'DBCAT_WRITE_LOCKED', detail: { reason: 'sys_off', why: '사용 중지한 시스템입니다' } });
  });
  it('목록 질의 — limit 1 ~ 200(기본 50), 커서 형식이 틀리면 400 VALIDATION_MALFORMED', () => {
    expect(pageQuery({}, /^\d+$/)).toEqual({ limit: 50, cursor: null });
    expect(pageQuery({ limit: '200', cursor: '3' }, /^\d+$/)).toEqual({ limit: 200, cursor: '3' });
    expect(errOf(() => pageQuery({ limit: '0' }, /^\d+$/)).getResponse().code).toBe('VALIDATION_MALFORMED');
    expect(errOf(() => pageQuery({ cursor: 'x' }, /^\d+$/)).getResponse()).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
  });
  it('미리보기 응답 — reading이면 ok · counts · diff가 null, ready면 결과 그대로(파일 메타는 name · size · sha256만)', () => {
    const at = new Date('2026-12-15T00:00:00Z');
    const base = { id: '5c1e7a2b-9d40-4f6e-8a13-2b7c9e0d4f61', sourceId: 'SRC-RQMS-OP', fingerprint: 'SRC-RQMS-OP|RQMS', files: [{ name: 'a.xlsx', size: 1, sha256: 'a'.repeat(64), key: 'uploads/x' }], errorCode: null, createdAt: at, createdBy: 'u1', updatedAt: at, expiresAt: new Date(at.getTime() + PREVIEW_TTL_MS), data: null };
    const r = previewDto({ ...base, status: 'reading', result: null });
    expect(r).toMatchObject({ status: 'reading', ok: null, counts: null, diff: null, prevSnapshotId: null, blocks: [], warns: [], kinds: {}, expiresAt: '2026-12-15T01:00:00.000Z' });
    expect(r.files).toEqual([{ name: 'a.xlsx', size: 1, sha256: 'a'.repeat(64) }]);
    const ok = previewDto({ ...base, status: 'ready', result: { ok: true, blocks: [], warns: [], counts: { t: 1, c: 2, k: 1 }, kinds: { tables: 't.csv' }, prevSnapshotId: null, diff: null } });
    expect(ok).toMatchObject({ ok: true, counts: { t: 1, c: 2, k: 1 }, kinds: { tables: 't.csv' } });
  });
});

describe('CSV 행 상한은 읽는 중에 센다(TP5203-04 — 메모리 상한)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat-csv-'));
  const put = (name: string, text: string | Buffer) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
  // 데이터 5행: 따옴표 안 줄바꿈 1건(한 행) · 빈 줄 · 공백 줄은 세지 않음 · 마지막 행은 줄바꿈 없이 끝남
  const BIG = 'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS\r\nRQMS,A1,TABLE,"두 줄\r\n코멘트"\r\n\r\nRQMS,A2,TABLE,"따옴표 ""안"""\r\n   \r\nRQMS,A3,TABLE,\r\nRQMS,A4,TABLE,\r\nRQMS,A5,TABLE,끝';
  it('상한을 넘으면 머리 + 상한 + 1행까지만 모으고, 실제 데이터 행 수(over)를 세어 judgeFiles가 같은 글로 막는다', async () => {
    const f = put('big.csv', BIG);
    const r = await readCsvFile({ tmpPath: f, name: 't.csv', size: BIG.length }, 2);
    expect(r.over).toBe(5);
    expect(r.text).toContain('RQMS,A3,TABLE,');
    expect(r.text).not.toContain('A4');
    expect(judgeFiles([r], SRC, 2).result.blocks[0]).toBe('t.csv(테이블): 데이터 행이 상한(2행)을 넘습니다 — 5행');
  });
  it('상한 안이면 글 전체 · over 없음(따옴표 안 줄바꿈은 행이 아니다)', async () => {
    const f = put('ok.csv', BIG);
    const r = await readCsvFile({ tmpPath: f, name: 't.csv', size: BIG.length }, 5);
    expect(r.over).toBeUndefined();
    expect(r.text).toContain('RQMS,A5,TABLE,끝');
  });
  it('여러 조각(64KB 넘는 파일)에서도 같은 셈 · CP949도 바이트로 센다 · api/worker 사본이 같다', async () => {
    const rows = Array.from({ length: 30000 }, (_, i) => `RQMS,T${i},TABLE,코멘트${i}`).join('\n');
    const f = put('many.csv', `SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS\n${rows}\n`);
    const r = await readCsvFile({ tmpPath: f, name: 't.csv', size: 1 }, 100);
    expect(r.over).toBe(30000);
    expect(r.text!.split('\n').filter(Boolean)).toHaveLength(102);
    expect(await workerCsv(f, 100)).toEqual({ text: r.text, over: 30000 });
    expect(fileLockName('uploads/a.csv')).toBe(workerLock('uploads/a.csv')); // 주기 정리 · 올리기 · 버리기가 같은 권고 잠금
    const cp = put('cp.csv', Buffer.from([...Buffer.from('SCHEMA_NAME,TABLE_NAME\nRQMS,'), 0xb0, 0xa1, 0x0a, ...Buffer.from('RQMS,B\n')]));
    expect(await readCsvFile({ tmpPath: cp, name: 't.csv', size: 1 }, 1)).toMatchObject({ text: 'SCHEMA_NAME,TABLE_NAME\nRQMS,가\nRQMS,B\n', over: 2 });
  });
});

describe('수정 2 — CSV 읽는 중 셈은 domain 파서(R-01 · R-12)와 같다(TP5203-04 · 12)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat-csv2-'));
  let k = 0;
  const put = (text: string | Buffer) => { const f = path.join(dir, `f${k++}.csv`); fs.writeFileSync(f, text); return f; };
  const H = 'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS';
  const rows = (n: number, eol: string, row = (i: number) => `RQMS,T${i},TABLE,c${i}`) => Array.from({ length: n }, (_, i) => row(i)).join(eol);
  /** api · worker 사본이 같은 답을 내는지 함께 본다 */
  const both = async (text: string | Buffer, max: number) => {
    const f = put(text);
    const a = await readCsvBounded(f, max);
    expect(await workerCsv(f, max)).toEqual(a);
    return a as { text: string; over?: number };
  };
  /** domain judge와 같은 데이터 행 셈(머리 뒤 · 칸 하나뿐인 공백 줄 제외) */
  const dataRows = (t: string) => dbcatCsvRows(t).rows.slice(1).filter((r) => !(r.v.length === 1 && !r.q && r.v[0]!.trim() === '')).length;

  it.each([['CR 단독', '\r'], ['LF', '\n'], ['CRLF', '\r\n']])('%s 줄바꿈 — 상한을 넘으면 머리 + 상한 + 1행까지만 모으고 실제 행 수를 센다', async (_n, eol) => {
    const text = `${H}${eol}${rows(5000, eol)}${eol}`;
    expect(dataRows(text)).toBe(5000);
    const r = await both(text, 10);
    expect(r.over).toBe(5000);
    expect(dataRows(r.text)).toBe(11);
  });
  it('칸 중간 따옴표는 글자 — 뒤 줄바꿈을 따옴표 안으로 보지 않는다', async () => {
    const text = `${H}\n${rows(5000, '\n', (i) => `RQMS,T${i},TA"BLE,c${i}`)}\n`;
    expect(dataRows(text)).toBe(5000);
    const r = await both(text, 10);
    expect(r.over).toBe(5000);
    expect(dataRows(r.text)).toBe(11);
  });
  it('따옴표 칸 안의 "" · CR · LF · CRLF는 한 행', async () => {
    const text = `${H}\r${rows(3000, '\r', (i) => `RQMS,T${i},"a""b\rc\nd\r\ne",""`)}\r`;
    expect(dataRows(text)).toBe(3000);
    const r = await both(text, 10);
    expect(r.over).toBe(3000);
    expect(dataRows(r.text)).toBe(11);
  });
  it('BOM 뒤 첫 빈 줄 · 사이 빈 줄 · 공백 줄 — 정확히 상한은 통과, 상한 + 1은 막음(줄바꿈 세 모양)', async () => {
    const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
    const IDEO_SPACE = String.fromCharCode(0x3000); // 전각 공백 — trim이 지우는 ASCII 밖 공백
    for (const eol of ['\n', '\r\n', '\r']) {
      const body = (n: number) => `${eol}${H}${eol}${eol}  \t${eol}${rows(n, eol)}${eol}${IDEO_SPACE}${eol}${eol}`;
      for (const [n, over] of [[5, undefined], [6, 6]] as const) {
        const text = Buffer.concat([BOM, Buffer.from(body(n))]);
        expect(dataRows(text.toString('utf8'))).toBe(n);
        const r = await both(text, 5);
        expect(r.over, `${JSON.stringify(eol)} ${n}행`).toBe(over);
        expect(dataRows(r.text)).toBe(n);
      }
    }
  });
  it('CP949 전각 공백 줄은 빈 줄 · 풀 수 없는 바이트 줄은 데이터 행 · BOM 조각은 글자(api · worker 셈 같음)', () => {
    const count = (b: number[]) => [CsvRowCounter, WorkerCounter].map((C) => { const c = new C(10); c.feed(Buffer.from(b)); return c.end(); });
    const L = (s: string) => [...Buffer.from(s)];
    expect(count([...L('A,B\n'), 0xa1, 0xa1, 0x0a, ...L('1,2\n'), 0xff, 0x0a])).toEqual([2, 2]);
    expect(count([0xef, 0xbb, 0x0a, ...L('1\n')])).toEqual([1, 1]);
    expect(count([0xef, 0xbb, 0xbf, 0x0a, ...L('A\n1\n')])).toEqual([1, 1]);
  });
  it('[F-1593] 전각 공백만 있는 긴 줄(UTF-8 1,366자 · CP949 3,000자)은 빈 줄 — 파서와 같이 세지 않는다(api · worker)', async () => {
    const count = (b: Buffer) => [CsvRowCounter, WorkerCounter].map((C) => { const c = new C(10); c.feed(b); return c.end(); });
    const IDEO = String.fromCharCode(0x3000);
    const text = `${H}\nRQMS,T1,TABLE,a\n${IDEO.repeat(1366)}\n  ${IDEO.repeat(3000)}\t\n`;
    expect(dataRows(text)).toBe(1);
    expect(count(Buffer.from(text))).toEqual([1, 1]);
    expect((await both(text, 1)).over).toBeUndefined();
    const cp = Buffer.concat([Buffer.from(`${H}\nRQMS,T1,TABLE,a\n`), Buffer.alloc(6000, 0xa1), Buffer.from('\n')]);
    expect(count(cp)).toEqual([1, 1]);
    // 공백이 아닌 글자가 하나라도 섞이면 데이터 행(긴 줄 끝 · 조각 경계를 넘어도)
    const tail = Buffer.concat([Buffer.from(`${H}\n`), Buffer.from(IDEO.repeat(2000) + '가\n')]);
    expect(count(tail)).toEqual([1, 1]);
    const split = [CsvRowCounter, WorkerCounter].map((C) => { const c = new C(10); const b = Buffer.from(`${H}\n${IDEO.repeat(1500)}\n`); c.feed(b.subarray(0, 100)); c.feed(b.subarray(100, 3001)); c.feed(b.subarray(3001)); return c.end(); });
    expect(split).toEqual([0, 0]);
  });
  it('[TP5204-04][F-1593] 파일 전체가 CP949면 UTF-8 공백으로도 풀리는 줄도 CP949 글자 — 한 바이트씩 공급해도 파서와 같은 수(api · worker)', async () => {
    const { dbcatDecode } = await import('@neodb/domain');
    // 머리 · ‘EF BB BF EF BB BF’ 줄(UTF-8 = U+FEFF 두 개 = 공백, CP949 = KS X 1001 글자 ‘癤울뼁’) · ‘B0 A1’(CP949 ‘가’, UTF-8로는 풀 수 없음 → 파일 전체가 CP949)
    // (T-P5-211: 예전 자료 ‘E2 80 80’은 CP949에서 0x80이 Node에서만 C1 글자로 넘어가던 바이트라 지금은 읽기 오류 — 의미가 같은 KS X 1001 바이트로 바꿈)
    const WS2 = [0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf];
    const b = Buffer.concat([Buffer.from(`${H}\n`), Buffer.from([...WS2, 0x0a, 0xb0, 0xa1, 0x0a])]);
    const d = dbcatDecode(new Uint8Array(b));
    expect('enc' in d && d.enc).toBe('cp949');
    const want = dataRows((d as { text: string }).text);
    expect(want).toBe(2);
    const byByte = [CsvRowCounter, WorkerCounter].map((C) => { const c = new C(10); for (const x of b) c.feed(Uint8Array.of(x)); return c.end(); });
    expect(byByte).toEqual([want, want]);
    expect((await both(b, 1)).over).toBe(2);
    // 반대로 파일 전체가 UTF-8이면 같은 줄은 공백 줄(세지 않음)
    const u = Buffer.concat([Buffer.from(`${H}\n`), Buffer.from([...WS2, 0x0a]), Buffer.from('가\n')]);
    const du = dbcatDecode(new Uint8Array(u)) as { text: string; enc: string };
    expect(du.enc).toBe('utf-8');
    expect(dataRows(du.text)).toBe(1);
    expect([CsvRowCounter, WorkerCounter].map((C) => { const c = new C(10); for (const x of u) c.feed(Uint8Array.of(x)); return c.end(); })).toEqual([1, 1]);
    expect((await both(u, 1)).over).toBeUndefined();
  });
  it('[TP5204-04] UTF-8 · CP949 둘 다 풀 수 없는 파일은 행 상한 안이어도 읽기 오류 — 잘라 낸 앞부분(정상 머리)만 파싱하지 않는다(api · worker)', async () => {
    const { dbcatDecode } = await import('@neodb/domain');
    // 머리 · 정상 행 2 · ‘FF’(UTF-8도 CP949도 아님) · 정상 행 1 — 데이터 4행, 상한 10 안
    const b = Buffer.concat([Buffer.from(`${H}\nRQMS,T1,TABLE,a\nRQMS,T2,TABLE,b\n`), Buffer.from([0xff, 0x0a]), Buffer.from('RQMS,T3,TABLE,c\n')]);
    const want = dbcatDecode(new Uint8Array(b));
    expect('err' in want).toBe(true);
    const f = put(b);
    for (const read of [readCsvBounded, workerCsv]) expect(await read(f, 10)).toEqual({ err: (want as { err: string }).err });
    // 상한을 넘는 깨진 파일도 같은 읽기 오류(over를 내지 않음)
    const big = put(Buffer.concat([Buffer.from(`${H}\n${rows(50, '\n')}\n`), Buffer.from([0xff, 0x0a])]));
    for (const read of [readCsvBounded, workerCsv]) expect(await read(big, 10)).toEqual({ err: (want as { err: string }).err });
  });
  it('[TP5204-04] 상한을 넘어 앞부분만 모아도 파일 전체 인코딩(CP949)으로 푼다 — 앞부분이 UTF-8로 풀려도 UTF-8로 읽지 않는다(api · worker)', async () => {
    // 앞부분: 머리 + ‘EF BB BF EF BB BF’ 행(UTF-8 = 공백 줄, CP949 = KS X 1001 글자) 12개 — 상한 10을 넘는 곳에서 자른다. 파일 끝에 CP949 ‘가’(UTF-8로 풀 수 없음)
    const WS2 = [0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf, 0x0a];
    const b = Buffer.concat([Buffer.from(`${H}\n`), Buffer.from(Array.from({ length: 12 }, () => WS2).flat()), Buffer.from([0xb0, 0xa1, 0x0a])]);
    const r = await both(b, 10);
    expect(r.over).toBe(13);
    // 모은 글을 CP949로 풀었으면 WS2 줄은 글자 = 데이터 행 11(UTF-8로 풀었으면 0)
    expect(dataRows(r.text)).toBe(11);
  });
  it('여러 모양을 섞은 파일 — 상한 안이면 글 전체, 셈은 dbcatCsvRows와 같다', async () => {
    const text = `${H}\r\n"RQMS",A1,"x""y",\rRQMS,A2,ab"c,"\n"\n,,,\n"",,,\r\n \r\n` + 'RQMS,A3,TABLE,끝';
    const want = dataRows(text);
    expect(want).toBe(5);
    expect(await both(text, want)).toEqual({ text });
    expect((await both(text, want - 1)).over).toBe(want);
  });
});

describe('수정 1(T-P5-211) — CP949 확장 글자(UHC)를 바르게 읽는다(TP5211-01 · C1 계약 §3)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-dbcat-cp949-'));
  let k = 0;
  const put = (b: Buffer) => { const f = path.join(dir, `f${k++}.csv`); fs.writeFileSync(f, b); return f; };
  const H = 'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS';
  // ‘RQMS,T1,TABLE,똠방각하 갂’ — 똠 8C 63 · 갂 81 41(확장), 방각하(KS X 1001)
  const ROW = [0x52, 0x51, 0x4d, 0x53, 0x2c, 0x54, 0x31, 0x2c, 0x54, 0x41, 0x42, 0x4c, 0x45, 0x2c, 0x8c, 0x63, 0xb9, 0xe6, 0xb0, 0xa2, 0xc7, 0xcf, 0x20, 0x81, 0x41];
  const file = Buffer.concat([Buffer.from(`${H}\r\n`), Buffer.from(ROW), Buffer.from('\r\n')]);
  const text = `${H}\r\nRQMS,T1,TABLE,똠방각하 갂\r\n`;

  it('[TP5211-01] api · worker readCsvBounded — 확장 글자가 든 CP949 파일을 원문대로(읽기 오류 아님)', async () => {
    const f = put(file);
    expect(await readCsvBounded(f, 10)).toEqual({ text });
    expect(await workerCsv(f, 10)).toEqual({ text });
    expect((await readCsvBounded(f, 0)).valueOf()).toMatchObject({ over: 1 });
  });
  it('[TP5211-01] CsvRowCounter(api · worker) — 한 바이트씩 넣어도 enc = euc-kr · decode가 원문', () => {
    for (const C of [CsvRowCounter, WorkerCounter]) {
      const c = new C(10);
      for (const x of file) c.feed(Uint8Array.of(x));
      expect(c.end()).toBe(1);
      expect(c.enc).toBe('euc-kr');
      expect(c.decode(new Uint8Array(file))).toEqual({ text });
    }
  });
  it('[TP5211-01] 0x80 · 정의 없는 두 바이트 · 끝에 남은 앞 바이트는 지금처럼 읽기 오류(api · worker)', async () => {
    for (const bad of [[0x80, 0x41], [0x81, 0x5b], [0xc6, 0x53], [0xb0]]) {
      const f = put(Buffer.concat([Buffer.from(`${H}\nRQMS,T1,TABLE,`), Buffer.from(bad), Buffer.from(bad.length === 1 ? [] : [0x0a])]));
      const want = { err: 'UTF-8로도 CP949(EUC-KR)로도 풀 수 없는 글자가 있습니다' };
      expect(await readCsvBounded(f, 10), bad.join(',')).toEqual(want);
      expect(await workerCsv(f, 10), bad.join(',')).toEqual(want);
    }
  });
  it('[TP5211-01] 세 사본 동치 — 두 바이트 전부(앞 0x81 ~ 0xFE × 뒤 0x41 ~ 0xFE)에서 api · worker cp949Decode · domain dbcatDecode가 같은 글 · 같은 오류', async () => {
    const { dbcatDecode } = await import('@neodb/domain');
    expect(Array.from(workerTable())).toEqual(Array.from(apiTable()));
    const ok: number[] = [];
    let bad = 0;
    for (let lead = 0x81; lead <= 0xfe; lead++) {
      for (let tr = 0x41; tr <= 0xfe; tr++) {
        const b = Uint8Array.of(lead, tr);
        let a: string | null = null;
        try { a = apiDecode(b); } catch { /* 정의 없음 */ }
        let w: string | null = null;
        try { w = workerDecode(b); } catch { /* 정의 없음 */ }
        expect(w).toBe(a);
        // 정의 없는 두 바이트 — domain도 CP949로 풀지 않는다(엄격한 UTF-8로 풀리는 C2 80 같은 바이트만 utf-8)
        if (a === null) { bad++; const d = dbcatDecode(b); expect('err' in d || d.enc === 'utf-8', `${lead.toString(16)}${tr.toString(16)}`).toBe(true); } else ok.push(lead, tr);
      }
    }
    expect(ok.length / 2).toBe(17237); // KS X 1001 8224 + € · ® · ㉾ 3 + UHC 확장 한글 8822 + 사용자 정의 영역(C9 · FE) 188 → PUA(Windows 949 · ICU와 같음)
    const all = new Uint8Array(ok);
    const d = dbcatDecode(all) as { text: string; enc: string };
    expect(d.enc).toBe('cp949');
    expect(d.text).toBe(apiDecode(all));
    expect(bad).toBe(126 * 190 - 17237);
  });
});
