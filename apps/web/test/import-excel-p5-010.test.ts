// @vitest-environment jsdom
// T-P5-010 — 엑셀 정의서 가져오기 화면 결함(T-P5-106이 찾은 것): [행 보기] · [검사 결과 표시된 엑셀 내려받기] · 막는 오류 사유 끝 안내 ·
// 컬럼 카드(이미 있지 않은 테이블 전부) · 기존 부모 연결 테이블 배지 · 완료 목록(기존 부모 연결 · 다른 영역 참조 엔터티 · 관계명 안내).
// 기준(목업 = 사양): docs/ux/mockups/import-excel.html 96(③ 머리) · 411 · 416(foot) · 449(cols) · 464 ~ 465(Z-10 행 보기) · 471 ~ 473(t.link) ·
//   660(완료 목록) · 799 ~ 808(결과 파일 · 토스트).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { ImportIssue, PlanRelation, SheetMapping } from '@neodb/api-client';
import { MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import { mapHeaders } from '@neodb/rules';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, issue, planOf, ptable, uploadFetch, type FakeImports } from './modelImportServer';
import { countsOf, footOf, relCounts, summaryCards, tableCheck } from '../src/pages/import-excel/importRules';
import { doneLine } from '../src/pages/import-excel/Done';
import { readXlsx, resultBook, resultFileName, rowValues, type RawSheet } from '../src/pages/import-excel/resultFile';
import { xlsxBook } from '../src/pages/model-confirm/xlsxLite';
import { NS as BOOK_NS, bookZip, colLetters, deflateZip, dense, denseBook, independentCells, sheetOf, zipMethods } from './import-excel-raw';

const LABELS = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
const mapOf = (sheet: string, headers: string[], data = true): SheetMapping => {
  const m = mapHeaders(headers, MODEL_DEF_HEADER_SPEC);
  return { sheet, data, columns: m.columns, missing: m.missing, req: m.req, legacy: m.legacy };
};
/** 양식 한 행(키 → 값) → 머리글 순서 배열 */
const rowOf = (v: Partial<Record<(typeof MODEL_DEF_HEADER_SPEC.keys)[number], string>>) => MODEL_DEF_HEADER_SPEC.keys.map((k) => v[k] ?? '');

describe('[BH-import-excel-053][BH-import-excel-064] readXlsx — 고른 파일을 화면에서 다시 읽는다', () => {
  it('저장(0) ZIP — 시트 차례 · 값 그대로 · 빈 칸은 ""', async () => {
    const bytes = xlsxBook([
      { name: '테이블 설계', rows: [['테이블 물리명', '컬럼 물리명'], ['EMP_M', 'EMP_NO'], ['', 'X']] },
      { name: '메모', rows: [['a']] },
    ]);
    expect(denseBook(await readXlsx(bytes))).toEqual([
      { name: '테이블 설계', rows: [['테이블 물리명', '컬럼 물리명'], ['EMP_M', 'EMP_NO'], ['', 'X']] },
      { name: '메모', rows: [['a']] },
    ]);
  });
  it('deflate(8) ZIP · 공유 문자열(서식 글자 · 윗주 제외) · 숫자 · 참/거짓 · 건너뛴 칸 · 건너뛴 행 · 절대 경로 rels', async () => {
    const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    const zip = deflateZip([
      ['xl/workbook.xml', `<workbook ${NS}><sheets><sheet name="테이블 설계" sheetId="1" r:id="rId1"/><sheet name="둘" sheetId="2" r:id="rId2"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/s2.xml"/></Relationships>'],
      ['xl/sharedStrings.xml', `<sst ${NS}><si><t>사원</t></si><si><r><t>부</t></r><r><t>서</t></r><rPh><t>ぶしょ</t></rPh></si></sst>`],
      ['xl/worksheets/sheet1.xml', `<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="B3"><v>10</v></c><c r="C3" t="b"><v>1</v></c><c r="D3" t="inlineStr"><is><t>인라인</t></is></c></row></sheetData></worksheet>`],
      ['xl/worksheets/s2.xml', `<worksheet ${NS}><sheetData><row><c t="str"><v>식</v></c></row></sheetData></worksheet>`],
    ]);
    expect(denseBook(await readXlsx(zip))).toEqual([
      { name: '테이블 설계', rows: [['사원', '', '부서'], [], ['', '10', 'TRUE', '인라인']] },
      { name: '둘', rows: [['식']] },
    ]);
  });
  it('xlsx가 아니면 실패(행 보기 · 결과 파일 없이 둔다)', async () => {
    await expect(readXlsx(new TextEncoder().encode('PK'))).rejects.toThrow();
  });
});

describe('[BH-import-excel-064][BH-import-excel-065] 결과 파일 — 이름 · 시트', () => {
  it('‘<원본>_검사결과.xlsx’ — 결과 파일을 다시 올려도 겹쳐 붙지 않는다(대소문자 확장자도)', () => {
    expect(resultFileName('인사.xlsx')).toBe('인사_검사결과.xlsx');
    expect(resultFileName('인사_검사결과.xlsx')).toBe('인사_검사결과.xlsx');
    expect(resultFileName('인사.XLSX')).toBe('인사_검사결과.xlsx');
  });
  it('원본 시트 값 그대로 + 데이터 시트 끝 ‘검사 결과’ 열(폭 맞춤 · 행마다 ‘[구분] 열: 내용’ · 같은 행 여럿은 ‘ / ’) · 데이터 아닌 시트 그대로 · 앞 ‘검사 요약’은 버리고 마지막에 새 요약', () => {
    const raw: RawSheet[] = [
      sheetOf('테이블 설계', [['테이블 물리명', '컬럼 물리명', '컬럼 타입'], ['A_M', 'A_ID'], ['B_M', 'B_ID', '']]),
      sheetOf('메모', [['메모'], ['원본']]),
      sheetOf('검사 요약', [['구분'], ['옛것']]),
    ];
    const iss: ImportIssue[] = [
      issue({ lv: 'err', row: 3, col: '컬럼 타입', msg: '컬럼 타입이 비어 있습니다' }),
      issue({ lv: 'warn', row: 3, col: 'PK', msg: 'B_M에 PK가 없습니다', n: 2 }),
      issue({ lv: 'skip', row: 2, col: '테이블', msg: 'A_M — 이미 있음', n: 3 }),
      issue({ lv: 'excluded', row: 0, sheet: '', col: '', msg: '파일 오류', n: 4 }),
    ];
    expect(denseBook(resultBook(raw, new Set(['테이블 설계']), iss))).toEqual([
      {
        name: '테이블 설계',
        rows: [
          ['테이블 물리명', '컬럼 물리명', '컬럼 타입', '검사 결과'],
          ['A_M', 'A_ID', '', '[건너뜀] 테이블: A_M — 이미 있음'],
          ['B_M', 'B_ID', '', '[오류] 컬럼 타입: 컬럼 타입이 비어 있습니다 / [경고] PK: B_M에 PK가 없습니다'],
        ],
      },
      { name: '메모', rows: [['메모'], ['원본']] },
      {
        name: '검사 요약',
        rows: [
          ['구분', '시트', '행', '열', '내용'],
          ['오류', '테이블 설계', '3', '컬럼 타입', '컬럼 타입이 비어 있습니다'],
          ['경고', '테이블 설계', '3', 'PK', 'B_M에 PK가 없습니다'],
          ['건너뜀', '테이블 설계', '2', '테이블', 'A_M — 이미 있음'],
          ['오류', '', '0', '', '파일 오류'],
        ],
      },
    ]);
    // 원본은 바꾸지 않는다
    expect(dense(raw[0]!)).toEqual([['테이블 물리명', '컬럼 물리명', '컬럼 타입'], ['A_M', 'A_ID'], ['B_M', 'B_ID']]);
  });
  it('1행에 문제가 있는 시트는 데이터 시트가 아니어도 결과 열을 붙이고 머리글 뒤에 적는다(문제 없는 행의 결과 칸은 비움)', () => {
    const out = resultBook([sheetOf('인덱스', [['인덱스명', '컬럼'], ['IX', 'A']])], new Set(), [issue({ sheet: '인덱스', row: 1, col: '', msg: '인덱스 시트는 가져오지 않습니다' })]);
    expect(dense(out[0]!)).toEqual([['인덱스명', '컬럼', '검사 결과 — [경고] 인덱스 시트는 가져오지 않습니다'], ['IX', 'A', '']]);
    expect(out[0]!.rows.get(2)!.has(2)).toBe(true);
  });
});

describe('[BH-import-excel-053] rowValues — 그 행의 채워진 칸을 양식 열 순서로 ‘열 이름 값’', () => {
  const head = ['컬럼 물리명', '테이블 물리명', '담당자', '컬럼 논리명', '컬럼 타입', '길이'];
  const raw: RawSheet[] = [sheetOf('테이블 설계', [head, ['LOG_ID', 'LOG_M', '홍길동', '기록아이디', 'VARCHAR2', ' 10 '], ['', '', '', '', '', '']])];
  const map = [mapOf('테이블 설계', head)];
  it('매핑된 열만 · 양식 순서 · 빈 칸 · 가져오지 않는 열(담당자)은 뺀다', () => {
    expect(rowValues(raw, map, '테이블 설계', 2)).toEqual([['테이블 물리명', 'LOG_M'], ['컬럼 물리명', 'LOG_ID'], ['컬럼 논리명', '기록아이디'], ['컬럼 타입', 'VARCHAR2'], ['길이', '10']]);
  });
  it('머리글 행 · 없는 행 · 빈 행 · 데이터 아닌 시트 · 모르는 시트 → null(버튼 없음)', () => {
    expect(rowValues(raw, map, '테이블 설계', 1)).toBeNull();
    expect(rowValues(raw, map, '테이블 설계', 0)).toBeNull();
    expect(rowValues(raw, map, '테이블 설계', 9)).toBeNull();
    expect(rowValues(raw, map, '테이블 설계', 3)).toBeNull();
    expect(rowValues(raw, [{ ...map[0]!, data: false }], '테이블 설계', 2)).toBeNull();
    expect(rowValues(raw, map, '없음', 2)).toBeNull();
  });
});

describe('[BH-import-excel-049] 컬럼 카드 — 이미 있지 않은 테이블 전부의 컬럼 수(목업 449 cols)', () => {
  it('추가 · 되살림 · 제외(오류 · 중복) 테이블의 컬럼을 모두 세고, 이미 있음(건너뜀)만 뺀다 — 같은 물리명 컬럼은 하나', () => {
    const p = planOf({ tables: [ptable({ phys: 'A_M' }), ptable({ phys: 'B_M', action: 'skip' }), ptable({ phys: 'C_M', action: 'exclude' }), ptable({ phys: 'D_M', action: 'revive' })], summary: { columns: 2 } });
    p.draft.tables[2]!.columns.push({ ...p.draft.tables[2]!.columns[1]!, phys: 'nm' });
    const c = countsOf(p, []);
    expect(c.cols).toBe(6);
    expect(summaryCards('ok', c).find((x) => x.k === '컬럼')).toEqual({ k: '컬럼', v: 6 });
    // 막힌 동안에도 같다
    expect(summaryCards('needChoice', countsOf({ ...p, commitGate: 'needChoice' }, [])).find((x) => x.k === '컬럼')!.v).toBe(6);
  });
});

describe('[BH-import-excel-061] 막는 오류(파일 형식) 사유 끝 — ‘[검사 결과 표시된 엑셀 내려받기]로 위치를 확인할 수 있습니다’(목업 411)', () => {
  const base = { canEdit: true, canCreate: true, sysOff: '' };
  it('파일 형식 오류 → 꼬리 붙음 · 시스템 테이블명 중복 → 꼬리 없음', () => {
    const c = countsOf(planOf({ tables: [], gate: 'blocked', summary: { blocking: 1 } }), []);
    expect(footOf({ ...base, target: 'new_area', gate: 'blocked', c }).why).toBe('막는 오류 1건(파일 형식)을 엑셀에서 고친 뒤 다시 올리세요 — [검사 결과 표시된 엑셀 내려받기]로 위치를 확인할 수 있습니다');
    const s = countsOf(planOf({ gate: 'blocked', summary: { blocking: 1 } }), [issue({ code: 'SYSTEM_TABLE_TAKEN', tablePhys: 'EMP_M', msg: 'x' })]);
    expect(footOf({ ...base, target: 'new_area', gate: 'blocked', c: s }).why).not.toContain('검사 결과 표시된');
  });
});

describe('[BH-import-excel-054] 테이블 탭 점검 — 대상 영역 기존 부모를 잇는 정상 테이블은 ‘정상’ 없이 ‘기존 부모 참조(연결)’ 하나(목업 471 ~ 473)', () => {
  it('link면 점검 배지 없음(null) — 추가만, 되살림 · 건너뜀 · 제외 · 새로 추가(되살리기 후보)는 그대로', () => {
    expect(tableCheck(ptable({ phys: 'A' }), false, true, [], true)).toBeNull();
    expect(tableCheck(ptable({ phys: 'A' }), false, false, [], true)).toBeNull();
    expect(tableCheck(ptable({ phys: 'A' }), false, true, [], false)).toEqual({ t: '정상', cls: 'b-success' });
    expect(tableCheck(ptable({ phys: 'A', action: 'skip' }), false, true, [], true)).toEqual({ t: '건너뜀 — 이미 있음', cls: '' });
    expect(tableCheck(ptable({ phys: 'A', action: 'exclude' }), false, true, [], true)).toEqual({ t: '오류 — 제외', cls: 'b-danger' });
    const rev = ptable({ phys: 'A', action: 'add', revive: { source: 'deleted', entityId: 'e', ver: null } as never });
    expect(tableCheck(rev, false, true, [], true)).toEqual({ t: '새로 추가 — DROP/CREATE 주의', cls: 'b-warning' });
  });
});

const rel = (o: Partial<PlanRelation>): PlanRelation => ({ child: 'C_M', columns: [{ col: 'P_ID', parentCol: 'P_ID' }], parentAreaId: null, parentEntityId: null, parentKind: 'file', parentPhys: 'P_M', status: 'new', take: true, ...o }) as PlanRelation;

describe('[BH-import-excel-073] 완료 목록 — 기존 부모 연결 · 다른 영역 참조 엔터티 · ‘가져온 테이블’ 보기(목업 660)', () => {
  it('relCounts — 기존 부모 연결 = 대상 영역 부모 관계(new · take), 참조 엔터티 = 가져오는 다른 영역 부모(같은 부모는 하나)', () => {
    const p = planOf({
      relations: [
        rel({ parentKind: 'target', parentEntityId: 'e1' }),
        rel({ parentKind: 'target', parentEntityId: 'e1', status: 'skip' }),
        rel({ parentKind: 'other', parentAreaId: 'o', parentEntityId: 'x', parentPhys: 'O_M' }),
        rel({ parentKind: 'other', parentAreaId: 'o', parentEntityId: 'x', parentPhys: 'o_m', child: 'D_M' }),
        rel({ parentKind: 'other', parentAreaId: 'o', parentEntityId: 'y', parentPhys: 'Q_M', take: false }),
        rel({ parentKind: 'other', parentAreaId: 'o', parentEntityId: null, parentPhys: 'Z_M', take: false }),
        rel({}),
      ],
    });
    expect(relCounts(p)).toEqual({ link: 1, refs: 1 });
  });
  it('doneLine — ‘… · 만든 관계 n(기존 부모 연결 n) · 다른 영역 참조 엔터티 n · ‘가져온 테이블’ 보기’, 0이면 괄호 · 참조 줄 없음', () => {
    expect(doneLine({ isNew: false, tables: 2, revived: 0, skipped: ['A_M'], excluded: ['B_M'], relations: 1, link: 1, refs: 0 })).toBe(
      '추가만 · 테이블 2개 추가 · 이미 있어 건너뜀 1(A_M) · 막혀서 뺀 테이블 1(B_M) — 고친 파일을 이 영역에 다시 올리면 남은 것만 더합니다 · 만든 관계 1(기존 부모 연결 1) · ‘가져온 테이블’ 보기',
    );
    expect(doneLine({ isNew: true, tables: 1, revived: 0, skipped: [], excluded: [], relations: 1, link: 0, refs: 1 })).toBe('새 업무 영역 · 테이블 1개 추가 · 만든 관계 1 · 다른 영역 참조 엔터티 1 · ‘가져온 테이블’ 보기');
    expect(doneLine({ isNew: true, tables: 3, revived: 1, skipped: [], excluded: [], relations: 0, link: 0, refs: 0 })).toBe('새 업무 영역 · 테이블 3개 추가(그중 원래 엔터티로 되살림 1) · 만든 관계 0 · ‘가져온 테이블’ 보기');
  });
});

/* ---------- 화면 — 실제 xlsx 파일을 고르고 ③까지 ---------- */
const HEAD = LABELS;
const FILE_ROWS = [HEAD, rowOf({ table_name: 'OK_M', table_logical_name: '정상', column_name: 'OK_ID', column_logical_name: '정상아이디', data_type: 'VARCHAR2', pk_yn: 'Y' }), rowOf({ table_name: 'LOG_M', table_logical_name: '기록', column_name: 'LOG_ID', column_logical_name: '기록아이디', data_type: 'VARCHAR2', length: '10' })];
let saved: Array<{ name: string; blob: Blob }> = [];
const blobBytes = (b: Blob) =>
  new Promise<Uint8Array>((r) => {
    const f = new FileReader();
    f.onload = () => r(new Uint8Array(f.result as ArrayBuffer));
    f.readAsArrayBuffer(b);
  });

beforeEach(() => {
  saved = [];
  let blob: Blob;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => ((blob = b), 'blob:x'), revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) saved.push({ name: this.download, blob });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(prep: (f: FakeImports) => void) {
  const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], [area({ id: 'e_hr', name: '인사관리' })]);
  const imp = fakeImports(cat.responder);
  imp.sheets = [mapOf('테이블 설계', HEAD), mapOf('작성가이드', [], false)];
  imp.plan = planOf({ tables: [ptable({ phys: 'OK_M' }), ptable({ phys: 'LOG_M' })], summary: { warns: 1 } });
  imp.issues = [issue({ lv: 'warn', row: 3, col: 'PK', msg: 'LOG_M에 PK가 없습니다' }), issue({ lv: 'warn', row: 0, sheet: '', col: '', msg: '파일 전체 알림', n: 2 })];
  prep(imp);
  vi.stubGlobal('fetch', uploadFetch(imp.responder));
  renderApp('/import-excel?system=ERP', imp.responder);
  return imp;
}
const $ = (s: string) => document.querySelector<HTMLElement>(s);
async function toPreview(file: File) {
  const input = await waitFor(() => {
    const el = $('#xi-file') as HTMLInputElement | null;
    if (!el) throw new Error('파일 칸 없음');
    return el;
  });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
  await waitFor(() => expect($('#steps [aria-current="step"]')?.textContent).toContain('가져올 위치'));
  fireEvent.click($('#xi-next')!);
  await waitFor(() => expect($('#steps [aria-current="step"]')?.textContent).toContain('검사 · 미리보기'));
}
const realFile = (name = '인사.xlsx') => new File([xlsxBook([{ name: '테이블 설계', rows: FILE_ROWS }, { name: '작성가이드', rows: [['안내']] }])], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

describe('[BH-import-excel-053] 문제 탭 [행 보기] — 화면', () => {
  it('데이터 행 문제에만 버튼(접근 가능한 이름 ‘<시트> <행>행 값 보기’) · 누르면 그 행 값이 펼쳐지고 ‘접기’ · 다시 누르면 접힘', async () => {
    setup(() => undefined);
    await toPreview(realFile());
    const btn = await waitFor(() => {
      const b = document.querySelector<HTMLButtonElement>('#xi-iss button[aria-label="테이블 설계 3행 값 보기"]');
      if (!b) throw new Error('행 보기 없음');
      return b;
    });
    expect(document.querySelectorAll('#xi-iss button[data-rowv]')).toHaveLength(1); // 파일 전체 알림(행 0)에는 버튼 없음
    expect(btn.textContent).toBe('행 보기');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    const d = document.getElementById(btn.getAttribute('aria-controls')!)!;
    expect(d.hidden).toBe(true);
    expect([...d.querySelectorAll('.xi-rowv > span')].map((s) => s.textContent)).toEqual(['테이블 물리명 LOG_M', '테이블 논리명 기록', '컬럼 물리명 LOG_ID', '컬럼 논리명 기록아이디', '컬럼 타입 VARCHAR2', '길이 10']);
    expect(d.querySelector('.xi-rowv > span > b')!.textContent).toBe('LOG_M');
    fireEvent.click(btn);
    expect(btn.textContent).toBe('접기');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(d.hidden).toBe(false);
    fireEvent.click(btn);
    expect(btn.textContent).toBe('행 보기');
    expect(d.hidden).toBe(true);
    // 문제 표는 6칸(목업 464 — 마지막 칸 = 행 보기)
    expect(document.querySelectorAll('#xp-iss thead th')).toHaveLength(6);
  });
  it('읽을 수 없는 파일이면 버튼 없이 문제 목록만', async () => {
    setup(() => undefined);
    await toPreview(new File(['PK'], '인사.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    await waitFor(() => expect($('#xi-iss')!.textContent).toContain('LOG_M에 PK가 없습니다'));
    expect(document.querySelectorAll('#xi-iss button[data-rowv]')).toHaveLength(0);
  });
});

describe('[BH-import-excel-064] ③ 머리 [검사 결과 표시된 엑셀 내려받기] — 화면', () => {
  it('[BH-import-excel-064] 결과 파일에 정상 행의 빈 문자열 셀과 문제 행의 안내를 쓰고 성공 토스트를 띄운다', async () => {
    setup(() => undefined);
    await toPreview(realFile('인사_검사결과.xlsx'));
    const b = await waitFor(() => {
      const x = [...document.querySelectorAll<HTMLButtonElement>('#xi-h3 ~ button')].find((y) => y.textContent === '검사 결과 표시된 엑셀 내려받기');
      if (!x) throw new Error('버튼 없음');
      return x;
    });
    await waitFor(() => expect(document.querySelector('#xi-iss button[data-rowv]')).not.toBeNull()); // 원본을 다 읽은 뒤
    fireEvent.click(b);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toBe('인사_검사결과.xlsx');
    const bytes = await blobBytes(saved[0]!.blob);
    expect(new Set(zipMethods(bytes))).toEqual(new Set([8])); // 압축(deflate) — TP5010-03
    const book = denseBook(await readXlsx(bytes));
    expect(book.map((s) => s.name)).toEqual(['테이블 설계', '작성가이드', '검사 요약']);
    expect(book[0]!.rows[0]).toEqual([...HEAD, '검사 결과']);
    expect(book[0]!.rows[2]![HEAD.length]).toBe('[경고] PK: LOG_M에 PK가 없습니다');
    // TP5010-06 — 독립 리더로 머리글, 정상 행의 빈 문자열 셀, 문제 행의 안내를 확인한다.
    const RC = colLetters(HEAD.length);
    const cells = independentCells(bytes, 1);
    expect(cells.get(`${RC}1`)).toBe('검사 결과');
    expect(cells.get('A2')).toBe(FILE_ROWS[1]![0]); // 2행은 있다(원본 값)
    expect(cells.has(`${RC}2`)).toBe(true);
    expect(cells.get(`${RC}2`)).toBe('');
    expect(cells.get(`${RC}3`)).toBe('[경고] PK: LOG_M에 PK가 없습니다');
    expect([...cells.keys()].filter((k) => k.replace(/\d+$/, '') === RC)).toEqual([`${RC}1`, `${RC}2`, `${RC}3`]);
    expect(book[1]!.rows).toEqual([['안내']]);
    expect(book[2]!.rows).toEqual([['구분', '시트', '행', '열', '내용'], ['경고', '테이블 설계', '3', 'PK', 'LOG_M에 PK가 없습니다'], ['경고', '', '0', '', '파일 전체 알림']]);
    expect($('#toasts')!.textContent).toContain('각 시트 끝에 ‘검사 결과’ 열을 붙인 파일을 내려받았습니다 — 고친 뒤 [다른 파일 올리기](검사 결과 열 · 요약 시트는 무시합니다)');
  });
  it('원본을 읽지 못했으면 파일 없이 빨간 토스트(문제 탭 위치를 보라는 안내)', async () => {
    setup(() => undefined);
    await toPreview(new File(['PK'], '인사.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const b = await waitFor(() => {
      const x = [...document.querySelectorAll<HTMLButtonElement>('#xi-h3 ~ button')].find((y) => y.textContent === '검사 결과 표시된 엑셀 내려받기');
      if (!x) throw new Error('버튼 없음');
      return x;
    });
    await new Promise((r) => setTimeout(r, 30));
    fireEvent.click(b);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('원본 파일을 읽지 못해 결과 파일을 만들 수 없습니다 — 문제 탭의 위치를 보고 고치세요'));
    expect(saved).toHaveLength(0);
  });

  /* TP5010-03 — 압축해도 10MB(올리기 상한 — 목업 781)를 넘으면 다시 올릴 수 없으므로 내려받지 않고 이유 · 만들다 실패하면 이유 */
  const errxButton = () =>
    waitFor(() => {
      const x = [...document.querySelectorAll<HTMLButtonElement>('#xi-h3 ~ button')].find((y) => y.textContent === '검사 결과 표시된 엑셀 내려받기');
      if (!x) throw new Error('버튼 없음');
      return x;
    });
  it('결과 파일이 10MB를 넘으면 파일 없이 빨간 토스트(다시 올릴 수 없는 크기)', async () => {
    setup(() => undefined);
    await toPreview(realFile());
    const b = await errxButton();
    await waitFor(() => expect(document.querySelector('#xi-iss button[data-rowv]')).not.toBeNull());
    // 압축 결과가 항목마다 11MB가 되는 압축기
    vi.stubGlobal(
      'CompressionStream',
      class {
        readable: ReadableStream;
        writable: WritableStream;
        constructor() {
          const t = new TransformStream({ transform() {}, flush: (c) => c.enqueue(new Uint8Array(11 * 1024 * 1024)) });
          this.readable = t.readable;
          this.writable = t.writable;
        }
      },
    );
    fireEvent.click(b);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('결과 파일이 10MB를 넘어 내려받지 않았습니다 — 다시 올릴 수 없는 크기입니다. 문제 탭의 위치를 보고 고치세요'));
    expect(saved).toHaveLength(0);
    expect($('#toasts')!.textContent).not.toContain('각 시트 끝에');
  });
  it('결과 파일을 만들다 실패하면 파일 없이 빨간 토스트', async () => {
    setup(() => undefined);
    await toPreview(realFile());
    const b = await errxButton();
    await waitFor(() => expect(document.querySelector('#xi-iss button[data-rowv]')).not.toBeNull());
    vi.stubGlobal(
      'CompressionStream',
      class {
        constructor() {
          throw new Error('압축기 없음');
        }
      },
    );
    fireEvent.click(b);
    await waitFor(() => expect($('#toasts')!.textContent).toContain('결과 파일을 만들지 못했습니다 — 문제 탭의 위치를 보고 고치세요'));
    expect(saved).toHaveLength(0);
  });
});

describe('[BH-import-excel-053][BH-import-excel-064] TP5010-04 서식 있는 원본 — 행 보기 · 내려받은 결과 파일에 보이던 글자 그대로(목업 787 raw:false)', () => {
  const K = MODEL_DEF_HEADER_SPEC.keys;
  const at = (k: (typeof K)[number]) => K.indexOf(k);
  const col = (c: number) => {
    let s = '';
    for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const t = (r: number, c: number, v: string) => `<c r="${col(c)}${r}" t="inlineStr"><is><t>${v}</t></is></c>`;
  const n = (r: number, c: number, v: number) => `<c r="${col(c)}${r}" s="1"><v>${v}</v></c>`;
  const STYLES = `<styleSheet ${BOOK_NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="00000"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`;
  const formatted = () => {
    const rows = [
      `<row r="1">${HEAD.map((h, c) => t(1, c, h)).join('')}</row>`,
      `<row r="2">${t(2, at('table_name'), 'OK_M')}${t(2, at('column_name'), 'OK_ID')}${t(2, at('column_logical_name'), '정상아이디')}${t(2, at('data_type'), 'VARCHAR2')}${t(2, at('pk_yn'), 'Y')}</row>`,
      `<row r="3">${t(3, at('table_name'), 'LOG_M')}${t(3, at('column_name'), 'LOG_ID')}${t(3, at('column_logical_name'), '기록아이디')}${t(3, at('data_type'), 'VARCHAR2')}${n(3, at('length'), 10)}${n(3, at('default_value'), 123)}</row>`,
    ];
    return new File([bookZip(rows.join(''), { styles: STYLES }) as Uint8Array<ArrayBuffer>], '서식.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };
  it('서식 00000의 10 · 123 → 행 보기 ‘길이 00010’ · ‘기본값 00123’, 결과 파일도 00010 · 00123(다시 올려도 같은 글자)', async () => {
    setup(() => undefined);
    await toPreview(formatted());
    const btn = await waitFor(() => {
      const x = document.querySelector<HTMLButtonElement>('#xi-iss button[aria-label="테이블 설계 3행 값 보기"]');
      if (!x) throw new Error('행 보기 없음');
      return x;
    });
    const d = document.getElementById(btn.getAttribute('aria-controls')!)!;
    const spans = [...d.querySelectorAll('.xi-rowv > span')].map((s) => s.textContent);
    expect(spans).toContain('길이 00010');
    expect(spans).toContain('기본값 00123');
    fireEvent.click((await waitFor(() => [...document.querySelectorAll<HTMLButtonElement>('#xi-h3 ~ button')].find((y) => y.textContent === '검사 결과 표시된 엑셀 내려받기')!))!);
    await waitFor(() => expect(saved).toHaveLength(1));
    const again = await readXlsx(await blobBytes(saved[0]!.blob));
    const row3 = dense(again[0]!)[2]!;
    expect(row3[at('length')]).toBe('00010');
    expect(row3[at('default_value')]).toBe('00123');
    expect(row3[HEAD.length]).toBe('[경고] PK: LOG_M에 PK가 없습니다');
  });
});

describe('[BH-import-excel-073] 완료 목록 — 화면(가져온 계획의 기존 부모 연결 · 다른 영역 참조 엔터티 수가 완료 상자까지)', () => {
  it('기존 영역 · 대상 부모 관계 1 · 다른 영역 부모 1 → ‘만든 관계 2(기존 부모 연결 1) · 다른 영역 참조 엔터티 1 · ‘가져온 테이블’ 보기’ + 관계명 안내 줄', async () => {
    setup((f) => {
      f.plan = planOf({
        tables: [ptable({ phys: 'OK_M' }), ptable({ phys: 'LOG_M' })],
        relations: [rel({ child: 'OK_M', parentKind: 'target', parentEntityId: 'e1', parentPhys: 'DEPT_M' }), rel({ child: 'LOG_M', parentKind: 'other', parentAreaId: 'o', parentEntityId: 'x', parentPhys: 'O_M' })],
        summary: { relations: 2 },
      });
      f.issues = [];
      f.commitResult = { ...f.commitResult, created: { ...f.commitResult.created, relations: 2 } };
    });
    await toPreview(realFile());
    fireEvent.click($('#xi-next')!);
    await waitFor(() => expect($('#steps [aria-current="step"]')?.textContent).toContain('완료'));
    const lis = [...document.querySelectorAll('#xi-done .xi-ul li')].map((li) => li.textContent);
    expect(lis[0]).toBe('새 업무 영역 · 테이블 2개 추가 · 만든 관계 2(기존 부모 연결 1) · 다른 영역 참조 엔터티 1 · ‘가져온 테이블’ 보기');
    expect(lis[lis.length - 1]).toBe('관계명은 비어 있습니다 — ERD 관계 패널에서 명사로 입력하세요(소속 · 담당)');
  });
});
