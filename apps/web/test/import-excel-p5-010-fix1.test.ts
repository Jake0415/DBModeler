// @vitest-environment jsdom
/**
 * T-P5-010 수정 1 — 리뷰 1 높음 4(TP5010-01 ~ 04): 원본 읽기 상한 · 좌표 · 결과 파일 압축 · 표시값(숫자 서식) 보존.
 * 기대 근거: 설계 §13.7(압축 해제 크기 · 셀 수 상한 — MODEL_DEF_LIMITS) · 목업 import-excel.html 781(10MB) · 787(raw:false — 보이는 글자) · 799 ~ 808(결과 파일).
 */
import { describe, expect, it } from 'vitest';
import { MODEL_DEF_HEADER_SPEC, MODEL_DEF_LIMITS } from '@neodb/domain';
import { mapHeaders } from '@neodb/rules';
import type { SheetMapping } from '@neodb/api-client';
import { issue } from './modelImportServer';
import { formatNumber, general } from '../src/pages/import-excel/numFmt';
import { READ_LIMITS, XlsxLimitError, makeResult, readXlsx, resultBook, resultXlsx, rowValues } from '../src/pages/import-excel/resultFile';
import { xlsxBook } from '../src/pages/model-confirm/xlsxLite';
import { NS, bookZip, dense, deflateZip, sheetOf, zipMethods } from './import-excel-raw';

const str = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
const num = (ref: string, v: number | string, s?: number) => `<c r="${ref}"${s === undefined ? '' : ` s="${s}"`}><v>${v}</v></c>`;

describe('[BH-import-excel-053][BH-import-excel-064] TP5010-01 압축 해제 상한 — 청크마다 항목 · 누적 해제량, 넘으면 그 자리에서 멈춤', () => {
  it('상한은 서버와 같은 MODEL_DEF_LIMITS(파일 10MiB · 해제 100MiB · 셀 200만)', () => {
    expect(READ_LIMITS).toEqual({ fileBytes: MODEL_DEF_LIMITS.fileBytes, unzippedBytes: MODEL_DEF_LIMITS.unzippedBytes, cells: MODEL_DEF_LIMITS.cells });
  });
  it('압축 폭탄(기본 상한 100MiB를 넘게 풀리는 시트 — 작은 파일) → XlsxLimitError로 멈추고 안내(행 보기 · 결과 파일 없음)', async () => {
    const bomb = new Uint8Array(MODEL_DEF_LIMITS.unzippedBytes + 1024 * 1024).fill(0x20);
    const zip = bookZip('', { sheetBody: bomb });
    expect(zip.length).toBeLessThan(MODEL_DEF_LIMITS.fileBytes); // 올리기 상한 안의 파일
    const t0 = Date.now();
    await expect(readXlsx(zip)).rejects.toBeInstanceOf(XlsxLimitError);
    expect(Date.now() - t0).toBeLessThan(10_000);
  });
  it('누적 — 항목 하나하나는 상한 안이어도 합이 넘으면 멈춘다', async () => {
    const half = '<!--' + ' '.repeat(600 * 1024) + '-->';
    const zip = deflateZip([
      ['xl/workbook.xml', `<workbook ${NS}><sheets><sheet name="가" sheetId="1" r:id="rId1"/><sheet name="나" sheetId="2" r:id="rId2"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="a.xml"/><Relationship Id="rId2" Target="b.xml"/></Relationships>'],
      ['xl/a.xml', `<worksheet ${NS}>${half}<sheetData/></worksheet>`],
      ['xl/b.xml', `<worksheet ${NS}>${half}<sheetData/></worksheet>`],
    ]);
    await expect(readXlsx(zip, { limits: { unzippedBytes: 1024 * 1024 } })).rejects.toBeInstanceOf(XlsxLimitError);
    await expect(readXlsx(zip, { limits: { unzippedBytes: 2 * 1024 * 1024 } })).resolves.toHaveLength(2);
  });
  it('항목 — 중앙 디렉터리에 적은 해제 크기보다 더 풀리면 멈춘다 · 적은 크기가 상한을 넘으면 풀지 않는다', async () => {
    const body = `<worksheet ${NS}><sheetData><row r="1">${str('A1', '가')}</row></sheetData></worksheet>`;
    await expect(readXlsx(bookZip('', { sheetBody: body, declared: 10 }))).rejects.toBeInstanceOf(XlsxLimitError);
    await expect(readXlsx(bookZip('', { sheetBody: body, declared: MODEL_DEF_LIMITS.unzippedBytes + 1 }))).rejects.toBeInstanceOf(XlsxLimitError);
    expect(dense((await readXlsx(bookZip('', { sheetBody: body })))[0]!)).toEqual([['가']]);
  });
  it('파일 크기 상한(10MiB)을 넘으면 읽지 않는다', async () => {
    const zip = bookZip(`<row r="1">${str('A1', '가')}</row>`);
    await expect(readXlsx(zip, { limits: { fileBytes: zip.length - 1 } })).rejects.toBeInstanceOf(XlsxLimitError);
  });
  it('다른 파일을 고르면(취소 신호) 읽던 것을 그 자리에서 멈춘다 — AbortError', async () => {
    const zip = bookZip('', { sheetBody: new Uint8Array(50 * 1024 * 1024).fill(0x20) });
    const ac = new AbortController();
    const p = readXlsx(zip, { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    const ac2 = new AbortController();
    ac2.abort();
    await expect(readXlsx(zip, { signal: ac2.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('[BH-import-excel-053][BH-import-excel-064] TP5010-02 좌표 · 셀 수 — 검증 먼저, 빈 구간은 희소하게', () => {
  it('XFD1048576(시트 끝 칸)과 A1만 있는 시트 — 빈 구간을 채우지 않고 칸 2개만', async () => {
    const t0 = Date.now();
    const [s] = await readXlsx(bookZip(`<row r="1">${str('A1', '처음')}</row><row r="1048576">${str('XFD1048576', '끝')}</row>`));
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect([...s!.rows.keys()]).toEqual([1, 1048576]);
    expect([...s!.rows.get(1048576)!]).toEqual([[16383, '끝']]);
  });
  it('간격 큰 데이터 시트 — 행 보기 · 결과 파일(검사 결과 열은 가장 넓은 폭 다음 열)도 칸 수만큼만', async () => {
    const raw = await readXlsx(bookZip(`<row r="1">${str('A1', '테이블 물리명')}${str('B1', '컬럼 물리명')}</row><row r="900000">${str('A900000', 'FAR_M')}${str('B900000', 'FAR_ID')}</row>`));
    const map: SheetMapping[] = [{ sheet: '테이블 설계', data: true, ...mapHeaders(['테이블 물리명', '컬럼 물리명'], MODEL_DEF_HEADER_SPEC) }];
    expect(rowValues(raw, map, '테이블 설계', 900000)).toEqual([['테이블 물리명', 'FAR_M'], ['컬럼 물리명', 'FAR_ID']]);
    expect(rowValues(raw, map, '테이블 설계', 5)).toBeNull();
    const book = resultBook(raw, new Set(['테이블 설계']), [issue({ row: 900000, col: 'PK', msg: 'FAR_M에 PK가 없습니다' }), issue({ row: 900001, col: '', msg: '마지막 행 너머', n: 2 })]);
    expect([...book[0]!.rows.get(900000)!]).toEqual([[0, 'FAR_M'], [1, 'FAR_ID'], [2, '[경고] PK: FAR_M에 PK가 없습니다']]);
    expect(book[0]!.rows.size).toBe(2); // 마지막 행 너머 문제는 시트에 쓰지 않는다(목업 804 — 시트 행만)
    const bytes = await resultXlsx(book);
    expect(bytes.length).toBeLessThan(4096);
    const again = await readXlsx(bytes);
    expect(again[0]!.rows.get(900000)!.get(2)).toBe('[경고] PK: FAR_M에 PK가 없습니다');
  });
  it('시트 밖 주소(XFE1 · A1048577) · 시트 밖 행 번호(r=1048577 · r=0) → 읽지 않음(실패)', async () => {
    for (const row of [`<row r="1">${str('XFE1', 'x')}</row>`, `<row r="1">${str('A1048577', 'x')}</row>`, `<row r="1048577">${str('A1', 'x')}</row>`, `<row r="0"><c t="inlineStr"><is><t>x</t></is></c></row>`])
      await expect(readXlsx(bookZip(row)), row).rejects.toThrow(/시트 밖/);
  });
  it('주소 없는 칸이 XFD를 넘어가도 실패', async () => {
    await expect(readXlsx(bookZip(`<row r="1">${str('XFD1', 'x')}<c t="inlineStr"><is><t>y</t></is></c></row>`))).rejects.toThrow(/시트 밖/);
  });
  it('셀 수 상한(통합 문서 전체 — 채워진 칸) → XlsxLimitError · 빈 칸은 세지 않는다', async () => {
    const zip = bookZip(`<row r="1">${str('A1', 'a')}${str('B1', 'b')}<c r="C1"/></row><row r="2">${str('A2', 'c')}${str('B2', 'd')}</row>`);
    await expect(readXlsx(zip, { limits: { cells: 3 } })).rejects.toBeInstanceOf(XlsxLimitError);
    expect(dense((await readXlsx(zip, { limits: { cells: 4 } }))[0]!)).toEqual([['a', 'b'], ['c', 'd']]);
  });
  it('결과 열을 붙일 자리가 없으면(이미 XFD까지 찬 데이터 시트) 결과 파일을 만들지 못함', async () => {
    const raw = await readXlsx(bookZip(`<row r="1">${str('A1', '테이블 물리명')}${str('XFD1', '끝')}</row>`));
    expect(await makeResult(raw, new Set(['테이블 설계']), [])).toEqual({ ok: false, why: 'fail' });
    expect((await makeResult(raw, new Set(), [])).ok).toBe(true); // 데이터 시트가 아니면 그대로
  });
});

describe('[BH-import-excel-064][BH-import-excel-065] TP5010-03 결과 파일 — 공유 문자열 + deflate 압축, 10MB를 넘으면 만들지 않음', () => {
  const big = Array.from({ length: 4000 }, (_, i) => [`TABLE_${i}_M`, `COLUMN_${i}_ID`, '컬럼 논리명이 길게 이어지는 설명 칸', 'VARCHAR2', '100', 'Y', 'N', '기본값']);
  it('모든 항목이 deflate(8) — 같은 시트를 무압축(xlsxLite)으로 쓴 것보다 훨씬 작고, 다시 읽으면 값이 같다(065 재업로드)', async () => {
    const book = [sheetOf('테이블 설계', big)];
    const bytes = await resultXlsx(book);
    expect(new Set(zipMethods(bytes))).toEqual(new Set([8]));
    const stored = xlsxBook([{ name: '테이블 설계', rows: big }]);
    expect(bytes.length * 5).toBeLessThan(stored.length);
    expect(dense((await readXlsx(bytes))[0]!)).toEqual(big);
  });
  it('makeResult — 크기 상한을 넘으면 why=big(파일 없음) · 넘지 않으면 bytes', async () => {
    const raw = [sheetOf('테이블 설계', big)];
    const ok = await makeResult(raw, new Set(['테이블 설계']), []);
    expect(ok.ok).toBe(true);
    const n = ok.ok ? ok.bytes.length : 0;
    expect(await makeResult(raw, new Set(['테이블 설계']), [], n - 1)).toEqual({ ok: false, why: 'big' });
    expect((await makeResult(raw, new Set(['테이블 설계']), [], n)).ok).toBe(true);
  });
  it('XML에 쓸 수 없는 글자 · 특수 문자도 그대로 다시 읽힌다', async () => {
    const bytes = await resultXlsx([sheetOf('A&B <시트>', [['a<b>&"c"', 'x\u0001y']])]);
    expect((await readXlsx(bytes)).map((s) => ({ name: s.name, rows: dense(s) }))).toEqual([{ name: 'A&B <시트>', rows: [['a<b>&"c"', 'xy']] }]);
  });
});

describe('[BH-import-excel-053][BH-import-excel-064] TP5010-04 표시값 보존 — 숫자 서식(목업 787 raw:false)', () => {
  it.each([
    ['00000', 123, '00123'],
    ['0', 2.5, '3'],
    ['0.0', 2, '2.0'],
    ['0.0', -1.25, '-1.3'],
    ['#.##', 0.5, '.5'],
    ['#,##0', 1234567, '1,234,567'],
    ['#,##0.00', 1234.5, '1,234.50'],
    ['#,##0,', 1500000, '1,500'],
    ['0.00%', 0.125, '12.50%'],
    ['000-0000', 1234567, '123-4567'],
    ['"KRW "#,##0', 1500, 'KRW 1,500'],
    ['#,##0.0"원"', 12, '12.0원'],
    ['#,##0;(#,##0)', -1500, '(1,500)'],
    ['[Red]0;[Blue]-0', -7, '-7'],
    ['0;-0;"없음"', 0, '없음'],
    ['0.00E+00', 12345, '1.23E+04'],
    ['\\#0', 5, '#5'],
    ['0_);(0)', 5, '5 '],
    ['yyyy-mm-dd', 45000, '2023-03-15'],
    ['m/d/yy', 45000, '3/15/23'],
    ['yyyy"년" m"월" d"일"', 45000.25, '2023년 3월 15일'],
    ['d-mmm-yy', 45000, '15-Mar-23'],
    ['dddd, mmmm d', 45000, 'Wednesday, March 15'],
    ['hh:mm:ss', 0.5, '12:00:00'],
    ['h:mm AM/PM', 0.75, '6:00 PM'],
    ['m/d/yy h:mm', 45000.5, '3/15/23 12:00'],
    ['[h]:mm:ss', 0.25, '6:00:00'],
    ['@', 123, '123'],
    ['General', 0.1 + 0.2, '0.3'],
    ['# ?/?', 0.5, '0.5'],
    ['[>100]0;0.0', 5, '5'],
  ])('%s · %s → %s', (code, v, out) => {
    expect(formatNumber(v, code)).toBe(out);
  });
  it('1904 날짜 체계 · 1900 체계의 60 이전 날짜', () => {
    expect(formatNumber(0, 'yyyy-mm-dd', true)).toBe('1904-01-01');
    expect(formatNumber(1, 'yyyy-mm-dd')).toBe('1900-01-01');
  });
  it('일반 — 정수 그대로 · 소수는 유효 숫자 11자리', () => {
    expect(general(10)).toBe('10');
    expect(general(1 / 3)).toBe('0.33333333333');
  });

  const STYLES = `<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="164" formatCode="00000"/><numFmt numFmtId="165" formatCode="#,##0.0&quot;원&quot;"/></numFmts><cellXfs count="7"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="3"/><xf numFmtId="10"/><xf numFmtId="14"/><xf numFmtId="49"/><xf numFmtId="165"/></cellXfs></styleSheet>`;
  const SHEET =
    `<row r="1">${str('A1', '테이블 물리명')}${str('B1', '컬럼 물리명')}${str('C1', '길이')}${str('D1', '기본값')}</row>` +
    `<row r="2">${str('A2', 'EMP_M')}<c r="B2" t="s" s="1"><v>0</v></c>${num('C2', 10, 1)}${num('D2', 1234567, 2)}${num('E2', 0.125, 3)}${num('F2', 45000, 4)}${num('G2', 123, 5)}${num('H2', 12, 6)}<c r="I2" t="n" s="1"><v>7</v></c>${num('J2', 0.30000000000000004)}<c r="K2" t="e"><v>#N/A</v></c><c r="L2" t="b"><v>0</v></c></row>`;
  it('readXlsx — styles.xml 서식(사용자 · 기본 번호)을 입혀 보이는 글자로 · 글자 칸은 서식이 있어도 그대로 · 오류 · 참/거짓', async () => {
    const [s] = await readXlsx(bookZip(SHEET, { shared: ['00999'], styles: STYLES }));
    expect(dense(s!)[1]).toEqual(['EMP_M', '00999', '00010', '1,234,567', '12.50%', '3/15/23', '123', '12.0원', '00007', '0.3', '#N/A', 'FALSE']);
  });
  it('styles.xml이 없거나 모르는 서식 번호면 일반', async () => {
    const [s] = await readXlsx(bookZip(`<row r="1">${num('A1', 10, 1)}${num('B1', 0.5, 9)}</row>`, { styles: `<styleSheet ${NS}><cellXfs><xf numFmtId="0"/><xf numFmtId="999"/></cellXfs></styleSheet>` }));
    expect(dense(s!)).toEqual([['10', '0.5']]);
    const [t] = await readXlsx(bookZip(`<row r="1">${num('A1', 10, 1)}</row>`));
    expect(dense(t!)).toEqual([['10']]);
  });
  it('workbookPr date1904 — 1904 체계로 날짜', async () => {
    const [s] = await readXlsx(bookZip(`<row r="1">${num('A1', 0, 1)}</row>`, { workbookPr: '<workbookPr date1904="1"/>', styles: `<styleSheet ${NS}><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>` }));
    expect(dense(s!)).toEqual([['1/1/04']]);
  });
  it('행 보기 · 결과 파일 · 재업로드 — 00010 · 1,234,567이 그대로(123 · 1234567로 바뀌지 않음)', async () => {
    const raw = await readXlsx(bookZip(SHEET, { shared: ['00999'], styles: STYLES }));
    const map: SheetMapping[] = [{ sheet: '테이블 설계', data: true, ...mapHeaders(['테이블 물리명', '컬럼 물리명', '길이', '기본값'], MODEL_DEF_HEADER_SPEC) }];
    expect(rowValues(raw, map, '테이블 설계', 2)).toEqual([['테이블 물리명', 'EMP_M'], ['컬럼 물리명', '00999'], ['길이', '00010'], ['기본값', '1,234,567']]);
    const r = await makeResult(raw, new Set(['테이블 설계']), [issue({ row: 2, col: '길이', msg: '확인' })]);
    if (!r.ok) throw new Error('결과 파일 없음');
    const again = await readXlsx(r.bytes);
    expect(dense(again[0]!)[1]!.slice(0, 4)).toEqual(['EMP_M', '00999', '00010', '1,234,567']);
    expect(dense(again[0]!)[1]![12]).toBe('[경고] 길이: 확인');
    expect(rowValues(again, map, '테이블 설계', 2)).toEqual([['테이블 물리명', 'EMP_M'], ['컬럼 물리명', '00999'], ['길이', '00010'], ['기본값', '1,234,567']]);
  });
});
