import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_LOGICAL_TYPES, EXPORT_PRIVACY_HEADERS } from '@neodb/domain';
import { domainSecurityLookup } from '@neodb/rules';
import { sheetName, tableDefSheets, TABLE_DEF_HEADERS, TABLE_DEF_LIST_SHEET, writeTableDefXlsx, type TableDefModel } from '../../src/outputs/table-def.js';

const ctx = { dbms: 'Oracle', systemCode: 'ERP', types: DEFAULT_LOGICAL_TYPES, typeMap: {}, domainName: (d: string) => (d === 'DOM_PII' ? '주민등록번호' : null),
  privacy: domainSecurityLookup([{ id: 'DOM_PII', name: '주민등록번호', personal: true, encrypted: true, encryptMethod: '양방향(ARIA)', privacyKind: 'unique' }]) };
const MODEL: TableDefModel = {
  entities: [
    { id: 'e2', name: '사원', phys: 'EMP', desc: '사원 기본', attrs: [
      { id: 'a1', name: '사원번호', phys: 'EMP_NO', type: 'N', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '식별자' },
      { id: 'a2', name: '주민번호', phys: 'RRN', type: 'V', len: 13, scale: null, pk: false, nn: true, dom: 'DOM_PII', desc: '' },
      { id: 'a3', name: '지운 칸', phys: 'GONE', type: 'V', len: 1, scale: null, pk: false, nn: false, desc: '', del: { at: 'x' } },
      { id: 'a4', name: '메모', phys: '', type: 'X', len: null, scale: null, pk: false, nn: false, dom: '모르는도메인', desc: '' },
    ] },
    { id: 'e1', name: '부서', phys: 'DEPT', desc: '', attrs: [{ id: 'b1', name: '부서번호', phys: 'DEPT_NO', type: 'N', len: 4, scale: null, pk: true, nn: true, desc: '' }] },
    { id: 'e3', name: '이름없음', phys: '', desc: '', attrs: [] },
    { id: 'r1', name: '참조', phys: 'REF_T', desc: '', ref: { area: 'x', id: 'y' }, attrs: [] },
    { id: 'd1', name: '지운 표', phys: 'OLD_T', desc: '', del: { at: 'x' }, attrs: [] },
  ],
  extra: { attrs: { a1: { def: '0' } } },
};

let dir: string;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-tdef-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('[OUT-R04] 테이블 정의서 시트 구성(목업 outputs.html 167줄)', () => {
  it('[OUT-R04] 테이블마다 시트 ‘<물리명> <논리명>’ — 참조 · 지운 항목 제외, 물리명 순(없는 것은 뒤), 열 8개 + 개인정보 열 3개 값', () => {
    const s = tableDefSheets(MODEL, ctx);
    expect(s.map((x) => x.name)).toEqual(['DEPT 부서', 'EMP 사원', '— 이름없음']);
    const emp = s[1]!;
    expect(emp.rows).toEqual([
      ['EMP_NO', '사원번호', 'NUMBER(10)', 'Y', 'Y', '0', '—', '식별자', '없음', '없음', '—'],
      ['RRN', '주민번호', 'VARCHAR2(13)', '', 'Y', '', '주민등록번호', '', '고유식별정보', '양방향(ARIA)', '도메인 상속(주민등록번호)'],
      ['—', '메모', 'X', '', '', '', '모르는도메인', '', '없음', '없음', '—'],
    ]);
    expect(TABLE_DEF_HEADERS.slice(8)).toEqual([...EXPORT_PRIVACY_HEADERS]);
  });

  it('[OUT-R04] F-1907 기본값 열은 속성 defaultValue가 먼저 — 같은 속성 id가 두 엔터티에 있어도 각 엔터티 기본값(extra def는 없을 때만)', () => {
    const at = (id: string, phys: string, defaultValue?: string) => ({ id, name: phys, phys, type: 'N', len: 1, scale: null, pk: false, nn: false, desc: '', ...(defaultValue !== undefined ? { defaultValue } : {}) });
    const m: TableDefModel = {
      entities: [
        { id: 'e1', name: '갑', phys: 'A_T', desc: '', attrs: [at('x1', 'C1', '1'), at('x2', 'C2')] },
        { id: 'e2', name: '을', phys: 'B_T', desc: '', attrs: [at('x1', 'C1', '2'), at('x2', 'C2')] },
      ],
      extra: { attrs: { x1: { def: '9' }, x2: { def: '7' } } },
    };
    const s = tableDefSheets(m, ctx);
    expect(s.map((x) => x.rows.map((r) => r[5]))).toEqual([['1', '7'], ['2', '7']]);
  });
  it('[OUT-R04] 시트 이름 — 엑셀 금지 글자는 _, 31자, 같은 이름은 (2)', () => {
    const taken = new Set<string>();
    expect(sheetName('A/B', '[x]', taken)).toBe('A_B _x_');
    const long = 'T'.repeat(40);
    expect(sheetName(long, '', taken)).toHaveLength(31);
    expect(sheetName(long, '', taken)).toBe(`${'T'.repeat(27)} (2)`);
    expect(sheetName('', '목록', new Set())).toBe('— 목록');
  });

  it('[OUT-R04][R-14] 스트리밍으로 쓴 파일을 exceljs로 다시 읽으면 목록 시트 + 테이블 시트 · 머리 · 행이 같다', async () => {
    const file = path.join(dir, 'a.xlsx');
    const sheets = tableDefSheets(MODEL, ctx);
    await writeTableDefXlsx(file, { title: '테이블 정의서 · ERP · v1 확정본', sheets });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    expect(wb.worksheets.map((w) => w.name)).toEqual([TABLE_DEF_LIST_SHEET, 'DEPT 부서', 'EMP 사원', '— 이름없음']);
    const list = wb.getWorksheet(TABLE_DEF_LIST_SHEET)!;
    expect(list.getRow(1).getCell(1).value).toBe('테이블 정의서 · ERP · v1 확정본');
    expect([1, 2, 3, 4].map((c) => list.getRow(3).getCell(c).value)).toEqual([1, 'DEPT', '부서', 1]);
    const emp = wb.getWorksheet('EMP 사원')!;
    expect((emp.getRow(2).values as unknown[]).slice(1)).toEqual([...TABLE_DEF_HEADERS]);
    const cell = (r: number, c: number) => emp.getRow(r).getCell(c).text;
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((c) => cell(4, c))).toEqual(['RRN', '주민번호', 'VARCHAR2(13)', '', 'Y', '', '주민등록번호', '']);
    expect([1, 6, 8].map((c) => cell(3, c))).toEqual(['EMP_NO', '0', '식별자']);
    expect(emp.rowCount).toBe(5);
  });

  it('[OUT-R05] 부록 시트(T-P5-301)는 테이블 시트 뒤에 같은 표지 줄 · 머리 · 행으로 붙는다', async () => {
    const file = path.join(dir, 'apx.xlsx');
    const appendix = [{ name: '부록 A · 미매핑 목록', caption: '1건', headers: ['대상', '물리명', '사유', '비고'], rows: [['부서.부서명', 'DEPT_NM', '미등록', '후보 있음']] }];
    await writeTableDefXlsx(file, { title: '테이블 정의서 · ERP · v1 확정본', sheets: tableDefSheets(MODEL, ctx), appendix });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    expect(wb.worksheets.map((w) => w.name)).toEqual([TABLE_DEF_LIST_SHEET, 'DEPT 부서', 'EMP 사원', '— 이름없음', '부록 A · 미매핑 목록']);
    const ws = wb.getWorksheet('부록 A · 미매핑 목록')!;
    expect(ws.getRow(1).getCell(1).value).toBe('테이블 정의서 · ERP · v1 확정본 · 1건');
    expect((ws.getRow(2).values as unknown[]).slice(1)).toEqual(['대상', '물리명', '사유', '비고']);
    expect((ws.getRow(3).values as unknown[]).slice(1)).toEqual(['부서.부서명', 'DEPT_NM', '미등록', '후보 있음']);
  });

  it('[OUT-R04] 300 테이블 × 30 컬럼 — 시간 · 메모리 한 번 측정(스트리밍)', async () => {
    const big: TableDefModel = {
      entities: Array.from({ length: 300 }, (_, i) => ({
        id: `e${i}`, name: `테이블${i}`, phys: `T_${String(i).padStart(3, '0')}`, desc: '설명',
        attrs: Array.from({ length: 30 }, (_, j) => ({ id: `e${i}a${j}`, name: `컬럼${j}`, phys: `C_${j}`, type: 'V', len: 100, scale: null, pk: j === 0, nn: j < 3, desc: '정의 문장' })),
      })),
    };
    const file = path.join(dir, 'big.xlsx');
    global.gc?.();
    const m0 = process.memoryUsage().heapUsed;
    let peak = m0;
    const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().heapUsed); }, 5);
    const t0 = performance.now();
    await writeTableDefXlsx(file, { title: 'big', sheets: tableDefSheets(big, ctx) });
    const ms = performance.now() - t0;
    clearInterval(timer);
    peak = Math.max(peak, process.memoryUsage().heapUsed);
    const mb = (peak - m0) / 1024 / 1024;
    console.info(`[측정] 테이블 정의서 300 테이블 × 30 컬럼: ${ms.toFixed(0)}ms · 힙 증가 최대 ${mb.toFixed(1)}MiB · 파일 ${(fs.statSync(file).size / 1024).toFixed(0)}KiB`);
    expect(fs.statSync(file).size).toBeGreaterThan(0);
    expect(ms).toBeLessThan(60_000);
    expect(mb).toBeLessThan(512);
  }, 120_000);
});
