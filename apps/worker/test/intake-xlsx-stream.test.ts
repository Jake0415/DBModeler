import { afterAll, describe, expect, it } from 'vitest';
import { MODEL_DEF_LIMITS } from '@neodb/domain';
import { denseCells, readModelDefXlsx, sheetNames, streamXlsxRows, XlsxReadError, type ReadLimits, type XlsxRow } from '../src/intake/xlsx-reader.js';
import { tmpDir, writeBigBook, writeBook, writePrefixedBook, writeZip } from './xlsx-helpers.js';

// T-P3-102 — 정의서 읽기 F-424(네임스페이스 접두 · 작은따옴표) · F-418 ②(행 상한 = 데이터 행) · F-977(머리글 1 + 데이터 100,000 경계) · 사전 일괄 스트리밍 읽기.
const t = tmpDir('neodb-xlsx-p3-');
afterAll(() => t.clean());
const BIG: ReadLimits = { unzippedBytes: 100 * 1024 * 1024, rows: 100_000, cells: 2_000_000, readMs: 120_000 };
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof XlsxReadError ? e.code : `other:${String(e)}`; } };
const collect = async (f: string, limits: ReadLimits = BIG) => {
  const rows: XlsxRow[] = [];
  const r = await streamXlsxRows(f, { limits }, (x) => { rows.push(x); });
  return { r, rows };
};

describe('F-424 — 네임스페이스 접두 · 작은따옴표 속성', () => {
  it('[F-424] sheetNames — 접두가 붙은 sheet · Relationship, 작은따옴표 속성, 다른 관계 접두(rel:id) · 절대 경로 Target', () => {
    const wb = `<x:workbook xmlns:x='m' xmlns:rel='r'><x:sheets><x:sheet name='정의 &amp; 목록' sheetId='1' rel:id='rId7'/><x:sheet name="둘" sheetId="2" r:id="rId8"/></x:sheets></x:workbook>`;
    const rels = `<pr:Relationships><pr:Relationship Id='rId7' Target='/xl/worksheets/sheet3.xml'/><Relationship Id="rId8" Target="worksheets/sheet1.xml"/></pr:Relationships>`;
    expect(sheetNames(wb, rels)).toEqual([{ no: '3', name: '정의 & 목록' }, { no: '1', name: '둘' }]);
  });

  it('[F-424] 접두 붙은 시트 파일을 정의서 읽기가 빈 정의서로 버리지 않는다(행 · 셀 그대로)', async () => {
    const f = writePrefixedBook(t.file(), '테이블', [['테이블명', '컬럼명'], ['고객', '고객번호']]);
    const r = await readModelDefXlsx(f, { limits: BIG });
    expect(r.sheets.map((s) => s.name)).toEqual(['테이블']);
    expect(r.sheets[0]!.rows[0]!.cells).toEqual(['테이블명', '컬럼명']);
    expect(r.rows).toBe(2);
    expect(r.cells).toBe(4);
  });

  it('[F-424] 사전 일괄 스트리밍 읽기도 접두 붙은 시트를 읽는다', async () => {
    const f = writePrefixedBook(t.file(), '용어', [['용어명', '도메인명'], ['고객번호', '번호N10']]);
    const { r, rows } = await collect(f);
    expect(r.sheet).toBe('용어');
    expect(rows.map((x) => [x.n, x.cells])).toEqual([[1, ['용어명', '도메인명']], [2, ['고객번호', '번호N10']]]);
  });
});

describe('F-418 ② — 정의서 행 상한은 데이터 행 기준(머리글 제외)', () => {
  it('[F-418] 머리글 1 + 데이터 = 상한이면 통과, 상한 + 1이면 FILE_TOO_MANY_CELLS', async () => {
    const make = (n: number) => writeBook(t.file(), { S: [['테이블명', '컬럼명'], ...Array.from({ length: n }, (_, i) => [`T${i}`, 'x'])] });
    expect(await code(readModelDefXlsx(await make(3), { limits: { ...BIG, rows: 3 } }))).toBe('ok');
    expect(await code(readModelDefXlsx(await make(4), { limits: { ...BIG, rows: 3 } }))).toBe('FILE_TOO_MANY_CELLS');
  });

  it('[F-977] 머리글 1 + 데이터 100,000행은 통과, 100,001행은 막는다(MODEL_DEF_LIMITS)', async () => {
    const f = await writeBigBook(t.file(), 'S', ['테이블명', '컬럼명'], MODEL_DEF_LIMITS.rows + 1, (i) => [`T${i}`, 'x']);
    const limits: ReadLimits = { ...MODEL_DEF_LIMITS, readMs: 300_000 };
    expect(await code(readModelDefXlsx(f, { limits }))).toBe('FILE_TOO_MANY_CELLS');
    const ok = await writeBigBook(t.file(), 'S', ['테이블명', '컬럼명'], MODEL_DEF_LIMITS.rows, (i) => [`T${i}`, 'x']);
    const r = await readModelDefXlsx(ok, { limits });
    expect(r.rows).toBe(MODEL_DEF_LIMITS.rows + 1);
  }, 240_000);
});

describe('streamXlsxRows — 사전 일괄(T-P3-102)', () => {
  it('[T-P3-102] 첫 시트를 행마다 넘긴다 — 빈 행 건너뜀(행 번호 유지), 공유 문자열, 숫자 셀은 num 표시(앞자리 0 판정)', async () => {
    const f = await writeBook(t.file(), { 코드값: [['코드', '코드값', '코드값명'], ['성별', 1, '남'], [], ['성별', '02', '여']], 안내: [['무시']] });
    const { r, rows } = await collect(f);
    expect(r.sheet).toBe('코드값');
    expect(rows.map((x) => x.n)).toEqual([1, 2, 4]);
    expect(rows[1]!.cells).toEqual(['성별', '1', '남']);
    expect([...(rows[1]!.num ?? [])]).toEqual([1]);
    expect(rows[2]!.cells).toEqual(['성별', '02', '여']);
    expect(rows[2]!.num?.size ?? 0).toBe(0);
    expect(r.rows).toBe(3);
  });

  it('[T-P3-102] 시트 고르기 · 셀 상한 · 압축 아닌 파일', async () => {
    const f = await writeBook(t.file(), { 안내: [['x']], 단어: [['단어명'], ['고객']] });
    const rows: XlsxRow[] = [];
    const r = await streamXlsxRows(f, { limits: BIG, sheet: (names) => names.indexOf('단어') }, (x) => { rows.push(x); });
    expect(r.sheet).toBe('단어');
    expect(rows.length).toBe(2);
    expect(await code(streamXlsxRows(f, { limits: { ...BIG, cells: 1 }, sheet: () => 1 }, () => {}))).toBe('FILE_TOO_MANY_CELLS');
    const bad = t.file();
    (await import('node:fs')).writeFileSync(bad, 'not a zip');
    expect(await code(streamXlsxRows(bad, { limits: BIG }, () => {}))).toBe('FILE_UNREADABLE');
  });

  it('[T-P3-102] 행 처리기가 기다리는 동안 읽기를 멈춘다(역압 — 다음 행은 앞 행 처리 뒤)', async () => {
    const f = await writeBook(t.file(), { S: [['a'], ['1'], ['2'], ['3']] });
    const seen: string[] = [];
    await streamXlsxRows(f, { limits: BIG }, async (x) => { seen.push(`in${x.n}`); await new Promise((res) => setTimeout(res, 5)); seen.push(`out${x.n}`); });
    expect(seen).toEqual(['in1', 'out1', 'in2', 'out2', 'in3', 'out3', 'in4', 'out4']);
  });

  it('[T-P3-102] 시트가 없으면 sheet null · 행 0', async () => {
    const f = writePrefixedBook(t.file(), 'S', []);
    const { r, rows } = await collect(f);
    expect(r.sheet).toBe('S');
    expect(rows).toEqual([]);
    const none = await streamXlsxRows(f, { limits: BIG, sheet: () => 5 }, () => {});
    expect(none.sheet).toBeNull();
  });
});

/** 칸 참조를 직접 적는 시트(인라인 문자열) — 희소 행(F-996) */
const writeSparseBook = (f: string, rows: Array<Array<[string, string]>>) => {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheet = `<?xml version="1.0"?><worksheet xmlns="${NS}"><sheetData>${rows
    .map((r, ri) => `<row r="${ri + 1}">${r.map(([ref, v]) => `<c r="${ref}${ri + 1}" t="inlineStr"><is><t>${v}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return writeZip(f, [
    { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0"?><workbook xmlns="${NS}" xmlns:r="${RNS}"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RNS}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
  ]);
};

describe('[F-996] 희소 시트 — 값 있는 열만 보관', () => {
  it('[F-996] 셀 수 · 열 위치는 그대로(빈 칸은 읽으면 비어 있음), 머리글 짝짓기 · 행 고르기 결과도 같다', async () => {
    const f = writeSparseBook(t.file(), [[['A', '용어명'], ['C', '도메인명']], [['A', '고객번호'], ['C', '번호N10']]]);
    const { r, rows } = await collect(f);
    expect(r.cells).toBe(4);
    expect(rows.map((x) => [x.n, x.cells[0], x.cells[1] ?? null, x.cells[2]])).toEqual([[1, '용어명', null, '도메인명'], [2, '고객번호', null, '번호N10']]);
    // 값 있는 칸만 들고 있다(빈 B는 null로 채우지 않는다)
    expect(Object.keys(rows[0]!.cells)).toEqual(['0', '2']);
    expect(denseCells(rows[0]!.cells)).toEqual(['용어명', null, '도메인명']);
  });

  it('[F-996] 먼 열(XFD) 하나만 있는 행 — 보관한 칸은 하나, 그 열 번호(16383)에 값', async () => {
    const f = writeSparseBook(t.file(), [[['XFD', '끝']]]);
    const { r, rows } = await collect(f);
    expect(r.cells).toBe(1);
    expect(Object.keys(rows[0]!.cells)).toEqual(['16383']);
    expect(rows[0]!.cells[16383]).toBe('끝');
  });

  it('[F-996] XFD 하나만 있는 행 1,000개를 모두 들고 있어도 힙이 64MB 넘게 늘지 않는다(앞 빈 칸까지 채우면 행마다 128KB — 약 128MB)', async () => {
    const f = writeSparseBook(t.file(), Array.from({ length: 1000 }, () => [['XFD', 'v'] as [string, string]]));
    const before = process.memoryUsage().heapUsed;
    const { rows } = await collect(f);
    const grown = process.memoryUsage().heapUsed - before;
    expect(rows).toHaveLength(1000);
    expect(grown).toBeLessThan(64 * 1024 * 1024);
  });
});
