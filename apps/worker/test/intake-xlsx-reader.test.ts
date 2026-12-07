import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import ExcelJS from 'exceljs';
import { afterAll, describe, expect, it } from 'vitest';
import StreamZip from 'node-stream-zip';
import { makeGuard, readEntryText, readModelDefXlsx, sheetNames, XlsxReadError, type ReadLimits } from '../src/intake/xlsx-reader.js';

// T-P2-302 xlsx 스트리밍 읽기 — 상한 주입(작은 상한), 시험 파일은 시험 안에서 만든다(바이너리 커밋 금지).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-xlsx-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const BIG: ReadLimits = { unzippedBytes: 100 * 1024 * 1024, rows: 100_000, cells: 2_000_000, readMs: 120_000 };
let k = 0;
const file = () => path.join(dir, `f${++k}.xlsx`);

async function book(sheets: Record<string, unknown[][]>): Promise<string> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) { const ws = wb.addWorksheet(name); for (const r of rows) ws.addRow(r); }
  const f = file();
  await wb.xlsx.writeFile(f);
  return f;
}

/** 직접 만든 zip — fakeSize면 중앙 디렉터리 · 지역 머리의 압축 해제 크기를 속인다 */
function makeZip(entries: Array<{ name: string; data: Buffer; fakeSize?: number }>): string {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  for (const e of entries) {
    const comp = zlib.deflateRawSync(e.data), name = Buffer.from(e.name), size = e.fakeSize ?? e.data.length;
    const crc = zlib.crc32(e.data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(size, 22); lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(size, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const f = file();
  fs.writeFileSync(f, Buffer.concat([...locals, cd, end]));
  return f;
}
const SKELETON = [
  { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
  { name: 'xl/workbook.xml', data: Buffer.from('<workbook><sheets/></workbook>') },
];

const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof XlsxReadError ? e.code : `other:${String(e)}`; } };

describe('readModelDefXlsx', () => {
  it('[RV-R02] 시트 · 행 읽기 — 워크북 순서, 빈 행 건너뜀(행 번호 유지), 수식은 저장된 결과값만(없으면 빈칸)', async () => {
    const f = await book({
      '테이블 설계': [['테이블 물리명', '컬럼 물리명', '컬럼 논리명'], ['T_A', { formula: '"C"&"1"', result: 'C1' }], [], ['T_B', { formula: 'A2&"X"' }], ['한글 테이블', 3.5, true]],
      인덱스: [['IX']],
    });
    const seen: number[] = [];
    const r = await readModelDefXlsx(f, { limits: BIG, onProgress: (p) => seen.push(p) });
    expect(r.sheets.map((s) => s.name)).toEqual(['테이블 설계', '인덱스']);
    expect(r.sheets[0]!.rows).toEqual([
      { n: 1, cells: ['테이블 물리명', '컬럼 물리명', '컬럼 논리명'] },
      { n: 2, cells: ['T_A', 'C1'] },
      { n: 4, cells: ['T_B', null] },
      { n: 5, cells: ['한글 테이블', '3.5', 'TRUE'] },
    ]);
    expect(r.rows).toBe(5);
    expect(seen.length).toBeGreaterThan(0);
    expect(Math.max(...seen)).toBeLessThanOrEqual(99);
  });

  it('[RV-R02] zip이 아니면 FILE_UNREADABLE', async () => {
    const f = file();
    fs.writeFileSync(f, 'PK\x03\x04 이건 zip이 아님');
    expect(await code(readModelDefXlsx(f, { limits: BIG }))).toBe('FILE_UNREADABLE');
  });

  it('[RV-R02] 통합 문서 구조 없음 · 매크로 있음 = FILE_UNREADABLE', async () => {
    expect(await code(readModelDefXlsx(makeZip([{ name: 'a.txt', data: Buffer.from('x') }]), { limits: BIG }))).toBe('FILE_UNREADABLE');
    expect(await code(readModelDefXlsx(makeZip([...SKELETON, { name: 'xl/vbaProject.bin', data: Buffer.from('m') }]), { limits: BIG }))).toBe('FILE_UNREADABLE');
  });

  it('[RV-R02] 압축 해제 합계가 상한을 넘으면 FILE_UNZIP_TOO_LARGE(선언 값)', async () => {
    const f = makeZip([...SKELETON, { name: 'xl/worksheets/sheet1.xml', data: Buffer.alloc(200_000) }]);
    expect(await code(readModelDefXlsx(f, { limits: { ...BIG, unzippedBytes: 100_000 } }))).toBe('FILE_UNZIP_TOO_LARGE');
  });

  it('[RV-R02] 중앙 디렉터리 크기를 속인 파일은 막는다 — 선언 크기까지만 풀려 CRC가 어긋남(FILE_UNREADABLE), 실제로 푼 바이트도 센다', async () => {
    const f = makeZip([...SKELETON, { name: 'xl/worksheets/sheet1.xml', data: Buffer.alloc(500_000), fakeSize: 10 }]);
    expect(await code(readModelDefXlsx(f, { limits: { ...BIG, unzippedBytes: 100_000 } }))).toBe('FILE_UNREADABLE');
    // 선언은 상한 안(작은 항목 여럿)이지만 실제 합계가 넘는 경우 — 실제 바이트 계수기가 막는다
    const g = makeZip([...SKELETON, ...Array.from({ length: 3 }, (_, i) => ({ name: `xl/media/m${i}.bin`, data: Buffer.alloc(40_000) }))]);
    expect(await code(readModelDefXlsx(g, { limits: { ...BIG, unzippedBytes: 100_000 } }))).toBe('FILE_UNZIP_TOO_LARGE');
  });

  it('[RV-R02] 행 · 셀 수가 상한을 넘으면 FILE_TOO_MANY_CELLS', async () => {
    const rows = [['a', 'b'], ...Array.from({ length: 20 }, (_, i) => [`T${i}`, 'x'])];
    const f = await book({ S: rows });
    expect(await code(readModelDefXlsx(f, { limits: { ...BIG, rows: 10 } }))).toBe('FILE_TOO_MANY_CELLS');
    expect(await code(readModelDefXlsx(f, { limits: { ...BIG, cells: 15 } }))).toBe('FILE_TOO_MANY_CELLS');
  });

  it('[RV-R02] 처리 시간 상한(주입 시계) · 중단 신호 = FILE_READ_TIMEOUT', async () => {
    const f = await book({ S: [['a'], ['b'], ['c']] });
    let t = 0;
    expect(await code(readModelDefXlsx(f, { limits: { ...BIG, readMs: 5 }, now: () => (t += 3) }))).toBe('FILE_READ_TIMEOUT');
    const ac = new AbortController();
    ac.abort();
    expect(await code(readModelDefXlsx(f, { limits: BIG, signal: ac.signal }))).toBe('FILE_READ_TIMEOUT');
  });
});

/** 시트 하나짜리 통합 문서(워크북 · rels · 시트 XML 직접) — 셀 주소를 마음대로 쓴다 */
function rawBook(sheetXml: string): string {
  return makeZip([
    { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
    { name: 'xl/workbook.xml', data: Buffer.from('<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/></Relationships>') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(`<worksheet><sheetData>${sheetXml}</sheetData></worksheet>`) },
  ]);
}

describe('[TP2302-01] 열 주소 · 셀 폭탄 — 배열에 쓰기 전에 막는다', () => {
  it('[RV-R02] 엑셀 상한(XFD = 16,384열)을 넘는 열 주소는 FILE_UNREADABLE', async () => {
    const f = rawBook('<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c><c r="ZZZZZZZ1" t="inlineStr"><is><t>x</t></is></c></row>');
    expect(await code(readModelDefXlsx(f, { limits: BIG }))).toBe('FILE_UNREADABLE');
  });

  it('[RV-R02] 큰 열 주소(XFD)는 빈칸을 채우지 않는다 — 데이터 행은 머리글로 연결된 열만 보관(머리글 없는 먼 열은 셀 수에만 셈)', async () => {
    const r = await readModelDefXlsx(rawBook('<row r="1"><c r="A1" t="inlineStr"><is><t>테이블 물리명</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>T_A</t></is></c><c r="XFD2" t="inlineStr"><is><t>far</t></is></c></row>'), { limits: BIG });
    expect(r.sheets[0]!.rows[1]).toEqual({ n: 2, cells: ['T_A'] });
    expect(r.sheets[0]!.rows[1]!.cells.length).toBe(1);
    expect(r.cells).toBe(3);
  });

  it('[RV-R02][TP2302-R1-01] 300번째 열에 필수 머리글이 있어도 정상으로 읽는다(열 개수로 버리지 않음 · 데이터 행은 희소)', async () => {
    const col = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
    const c = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
    const heads: Array<[number, string, string]> = [[0, '테이블 물리명', 'T_A'], [1, '컬럼 물리명', 'C1'], [2, '컬럼 논리명', '하나'], [299, '컬럼 타입', 'VARCHAR2']];
    const xml = `<row r="1">${heads.map(([i, h]) => c(`${col(i)}1`, h)).join('')}</row><row r="2">${heads.map(([i, , v]) => c(`${col(i)}2`, v)).join('')}</row>`;
    const r = await readModelDefXlsx(rawBook(xml), { limits: BIG });
    const [head, data] = r.sheets[0]!.rows;
    expect(head!.cells[299]).toBe('컬럼 타입');
    expect(data!.cells[299]).toBe('VARCHAR2');
    expect(data!.cells[0]).toBe('T_A');
    expect(Object.keys(data!.cells).length).toBe(4); // 빈칸을 채우지 않는다
    const { checkModelDef } = await import('@neodb/rules');
    const chk = checkModelDef(r.sheets);
    expect(chk.issues.filter((x) => x.code === 'HEADER_MISSING')).toEqual([]);
    expect(chk.draft.tables[0]!.columns[0]).toMatchObject({ phys: 'C1', t: 'VARCHAR2' });
  });

  it('[RV-R02][TP2302-R2-01] 1행이 비고 2행부터 값이 있는 시트 + 정상 시트 = HEADER_MISSING으로 파일 전체 막음(빈 시트로 건너뛰지 않음)', async () => {
    const wb = new ExcelJS.Workbook();
    const ok = wb.addWorksheet('테이블 설계');
    ok.addRow(['테이블 물리명', '컬럼 물리명', '컬럼 논리명', '컬럼 타입']);
    ok.addRow(['T_A', 'C1', '하나', 'VARCHAR2']);
    const nohead = wb.addWorksheet('B');
    nohead.getCell('A2').value = 'T_B';
    nohead.getCell('B2').value = 'C2';
    nohead.getCell('C3').value = '둘';
    wb.addWorksheet('빈'); // 값 0 — 건너뜀
    const f = file();
    await wb.xlsx.writeFile(f);
    const r = await readModelDefXlsx(f, { limits: BIG });
    expect(r.sheets.map((x) => [x.name, x.valueCells])).toEqual([['테이블 설계', 8], ['B', 3], ['빈', 0]]);
    const { checkModelDef } = await import('@neodb/rules');
    const chk = checkModelDef(r.sheets);
    const miss = chk.issues.filter((x) => x.code === 'HEADER_MISSING');
    expect(miss.length).toBeGreaterThan(0);
    expect(miss.every((x) => x.sheet === 'B' && x.whole && x.lv === 'err')).toBe(true);
    expect(chk.issues.some((x) => x.sheet === '빈')).toBe(false);
    expect(chk.sheets.map((x) => x.sheet)).toEqual(['테이블 설계', 'B']);
  });

  it('[RV-R02] 한 행에 셀이 상한을 넘으면 행 끝까지 가지 않고 FILE_TOO_MANY_CELLS', async () => {
    const cells = Array.from({ length: 50 }, (_, i) => `<c r="${String.fromCharCode(65 + (i % 26))}${i < 26 ? '' : 'A'}1" t="inlineStr"><is><t>v</t></is></c>`).join('');
    expect(await code(readModelDefXlsx(rawBook(`<row r="1">${cells}</row>`), { limits: { ...BIG, cells: 10 } }))).toBe('FILE_TOO_MANY_CELLS');
  });
});

describe('[TP2302-02] 마감 · 중단 신호 — 스트림 안에서 바로 끊는다', () => {
  const bigEntry = () => makeZip([...SKELETON, { name: 'xl/media/big.bin', data: Buffer.from(Array.from({ length: 2_000_000 }, (_, i) => (i * 7919) % 251)) }]);
  it('[RV-R02] 압축 검사 중 한 항목을 읽는 동안 마감이 지나면 FILE_READ_TIMEOUT(항목 사이에서만 보지 않음)', async () => {
    let t = 0;
    expect(await code(readModelDefXlsx(bigEntry(), { limits: { ...BIG, readMs: 10 }, now: () => t++ }))).toBe('FILE_READ_TIMEOUT');
  });
  it('[RV-R02] 읽는 중 중단 신호가 오면 진행 중 스트림을 끊고 성공으로 끝나지 않는다', async () => {
    const ac = new AbortController();
    let calls = 0;
    expect(await code(readModelDefXlsx(bigEntry(), { limits: BIG, signal: ac.signal, now: () => { if (++calls === 3) ac.abort(); return 0; } }))).toBe('FILE_READ_TIMEOUT');
  });
  it('[RV-R02] 공유 문자열을 읽는 동안에도 마감을 본다', async () => {
    const si = Array.from({ length: 30_000 }, (_, i) => `<si><t>문자열${i}</t></si>`).join('');
    const f = makeZip([
      { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
      { name: 'xl/workbook.xml', data: Buffer.from('<workbook><sheets/></workbook>') },
      { name: 'xl/sharedStrings.xml', data: Buffer.from(`<sst>${si}</sst>`) },
    ]);
    let t = 0, phase = 0;
    const r = readModelDefXlsx(f, { limits: { ...BIG, readMs: 1000 }, now: () => (phase ? (t += 100) : t), onProgress: () => { phase = 1; } });
    expect(await code(r)).toBe('FILE_READ_TIMEOUT');
  });
});

describe('[TP2302-R1-02] 메타데이터(워크북 · 관계) 읽기도 공통 마감 · 중단', () => {
  it('[RV-R02] 압축 항목 읽기 도중 중단 신호 → 그 자리에서 실패하고 끝까지 읽지 않는다', async () => {
    const big = Buffer.from(`<workbook><sheets>${'<!-- 메타데이터 -->'.repeat(200_000)}</sheets></workbook>`);
    const f = makeZip([{ name: '[Content_Types].xml', data: Buffer.from('<Types/>') }, { name: 'xl/workbook.xml', data: big }]);
    const ac = new AbortController();
    const g = makeGuard({ limits: BIG, signal: ac.signal });
    const zip = new StreamZip.async({ file: f });
    let read = 0;
    try {
      const p = readEntryText(zip, 'xl/workbook.xml', g, (n) => { read += n; if (read > 0) ac.abort(); });
      expect(await code(p)).toBe('FILE_READ_TIMEOUT');
      expect(read).toBeLessThan(big.length);
    } finally { g.dispose(); await zip.close(); }
  });
});

describe('도우미', () => {
  it('[RV-R02] sheetNames — 시트 파일 번호 → 이름(엔터티 풀기)', () => {
    expect(sheetNames('<sheets><sheet name="A &amp; B" sheetId="1" r:id="rId2"/></sheets>', '<Relationship Id="rId2" Type="x" Target="worksheets/sheet7.xml"/>')).toEqual([{ no: '7', name: 'A & B' }]);
  });
});
