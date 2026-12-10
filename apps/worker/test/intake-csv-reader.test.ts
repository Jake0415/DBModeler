import fs from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { CsvReadError, detectCsvEncoding, streamCsvRows, type CsvRow } from '../src/intake/csv-reader.js';
import { tmpDir } from './xlsx-helpers.js';

// T-P3-102 — CSV 스트리밍 읽기(07 E2 왕복 계약: UTF-8 · CP949 자동 판별, 깨진 글자면 막음 — IMPORT_ISSUE_CODES CSV_ENCODING_BROKEN)
const t = tmpDir('neodb-csv-');
afterAll(() => t.clean());
const LIM = { cells: 1_000, readMs: 60_000 };
const put = (b: Buffer | string) => { const f = t.file('.csv'); fs.writeFileSync(f, b); return f; };
const read = async (f: string, encoding: 'utf8' | 'utf8bom' | 'cp949', o: { chunk?: number } = {}) => {
  const rows: CsvRow[] = [];
  const r = await streamCsvRows(f, { encoding, limits: LIM, ...(o.chunk ? { chunkBytes: o.chunk } : {}) }, (x) => { rows.push(x); });
  return { r, rows };
};
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof CsvReadError ? e.code : `other:${String(e)}`; } };
// CP949 '고객번호' — 한 글자 2바이트
const CP949_GOGAEK = Buffer.from([0xb0, 0xed, 0xb0, 0xb4, 0xb9, 0xf8, 0xc8, 0xa3]);

describe('detectCsvEncoding', () => {
  it('[T-P3-102] BOM = utf8bom, 올바른 UTF-8 = utf8, 그 밖 = cp949', () => {
    expect(detectCsvEncoding(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('용어명')]))).toBe('utf8bom');
    expect(detectCsvEncoding(Buffer.from('용어명,도메인명\n'))).toBe('utf8');
    expect(detectCsvEncoding(CP949_GOGAEK)).toBe('cp949');
    // 앞부분만 보고 자른 끝(여러 바이트 글자의 중간)은 UTF-8로 본다
    expect(detectCsvEncoding(Buffer.from('용어명').subarray(0, 4))).toBe('utf8');
  });
});

describe('streamCsvRows', () => {
  it('[T-P3-102] 따옴표 · 칸 안 쉼표 · 줄바꿈 · 겹따옴표, CRLF, 빈 줄 건너뜀(행 번호 = 레코드 시작 줄)', async () => {
    const f = put('용어명,설명\r\n고객번호,"번호, ""고객""\n둘째 줄"\r\n\r\n주문일자,\n');
    const { r, rows } = await read(f, 'utf8', { chunk: 3 });
    expect(rows).toEqual([
      { n: 1, cells: ['용어명', '설명'] },
      { n: 2, cells: ['고객번호', '번호, "고객"\n둘째 줄'] },
      { n: 5, cells: ['주문일자', null] },
    ]);
    expect(r.rows).toBe(3);
    expect(r.cells).toBe(5);
  });

  it('[T-P3-102] BOM은 첫 칸에 들어가지 않는다 · CP949 파일을 cp949로 읽는다(조각 경계에서 글자가 깨지지 않음)', async () => {
    const bom = put(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('용어명\n고객\n')]));
    expect((await read(bom, 'utf8bom')).rows[0]!.cells).toEqual(['용어명']);
    const cp = put(Buffer.concat([CP949_GOGAEK, Buffer.from(',x\n')]));
    expect((await read(cp, 'cp949', { chunk: 3 })).rows[0]!.cells).toEqual(['고객번호', 'x']);
  });

  it('[T-P3-102] 깨진 글자 = CSV_ENCODING_BROKEN — UTF-8로 올렸는데 CP949 바이트 · 이미 깨진 대체 문자(U+FFFD)', async () => {
    expect(await code(read(put(Buffer.concat([Buffer.from('a,'), CP949_GOGAEK])), 'utf8'))).toBe('CSV_ENCODING_BROKEN');
    expect(await code(read(put('용어명\n고객�번호\n'), 'utf8'))).toBe('CSV_ENCODING_BROKEN');
  });

  it('[T-P3-102] 셀 상한 · 처리 시간 · 파일 없음 · 닫히지 않은 따옴표', async () => {
    const many = put(Array.from({ length: 30 }, () => 'a,b,c').join('\n'));
    expect(await code(streamCsvRows(many, { encoding: 'utf8', limits: { cells: 10, readMs: 60_000 } }, () => {}))).toBe('FILE_TOO_MANY_CELLS');
    let tick = 0;
    expect(await code(streamCsvRows(many, { encoding: 'utf8', limits: { cells: 1_000, readMs: 5 }, now: () => (tick += 10), chunkBytes: 4 }, () => {}))).toBe('FILE_READ_TIMEOUT');
    expect(await code(streamCsvRows(`${t.dir}/none.csv`, { encoding: 'utf8', limits: LIM }, () => {}))).toBe('FILE_UNREADABLE');
    expect(await code(read(put('a,"b\n'), 'utf8'))).toBe('FILE_UNREADABLE');
  });

  it('[T-P3-102] 행 처리기 오류는 그대로 · 처리기를 기다린다(역압)', async () => {
    const f = put('a\nb\nc\n');
    const seen: string[] = [];
    await streamCsvRows(f, { encoding: 'utf8', limits: LIM }, async (x) => { seen.push(`in${x.n}`); await new Promise((r) => setTimeout(r, 3)); seen.push(`out${x.n}`); });
    expect(seen).toEqual(['in1', 'out1', 'in2', 'out2', 'in3', 'out3']);
    const boom = new Error('db');
    await expect(streamCsvRows(f, { encoding: 'utf8', limits: LIM }, () => { throw boom; })).rejects.toBe(boom);
  });

  it('[T-P3-102] 중단 신호 = FILE_READ_TIMEOUT', async () => {
    const ac = new AbortController();
    ac.abort();
    expect(await code(streamCsvRows(put('a\n'), { encoding: 'utf8', limits: LIM, signal: ac.signal }, () => {}))).toBe('FILE_READ_TIMEOUT');
  });
});
