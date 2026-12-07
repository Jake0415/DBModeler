// 엑셀 정의서(테이블 설계 양식) 파일을 시험 실행 중에 만든다 — T-P2-303 E2E(e2e/behaviors/import-excel.spec.ts).
// 잠금 파일에 이미 있는 exceljs만 쓴다(새 의존성 없음). 머리글 = domain MODEL_DEF_HEADER_SPEC 라벨(사양 문자열을 시험에 다시 적지 않는다).
// 데이터는 파일 → 화면 · API로만 들어간다(DB 직접 삽입 없음). 테이블 물리명은 E2E303 접두어 — 사례마다 달라 시스템 테이블명 유일 검사에 서로 걸리지 않는다.
import ExcelJS from 'exceljs';
import { MODEL_DEF_HEADER_SPEC } from '../../packages/domain/src/intake';

type Key = (typeof MODEL_DEF_HEADER_SPEC.keys)[number];
export type DefRow = Partial<Record<Key, string>>;
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** 시트 ‘테이블 설계’ 한 장(1행 머리글) — extraSheets: 다른 시트(예: 인덱스) */
export async function defXlsx(rows: DefRow[], extraSheets: Array<{ name: string; aoa: string[][] }> = []): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('테이블 설계');
  const keys = MODEL_DEF_HEADER_SPEC.keys;
  ws.addRow(keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]));
  for (const r of rows) ws.addRow(keys.map((k) => r[k] ?? ''));
  for (const s of extraSheets) {
    const x = wb.addWorksheet(s.name);
    for (const a of s.aoa) x.addRow(a);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });

/** 정상 파일 — 부서 · 사원(사원.부서코드 → 부서.부서코드 관계) */
export const okRows = (p = 'E2E303'): DefRow[] => [
  col(`${p}_DEPT_M`, '부서', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_DEPT_M`, '부서', 'DEPT_NM', '부서명', 'VARCHAR2', { length: '100' }),
  col(`${p}_EMP_M`, '사원', 'EMP_NO', '사원번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_EMP_M`, '사원', 'EMP_NM', '사원명', 'VARCHAR2', { length: '100' }),
  col(`${p}_EMP_M`, '사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${p}_DEPT_M`, fk_ref_column: 'DEPT_CD' }),
];

/** 막는 오류가 있는 파일 — 정상 테이블 1 + 필수 칸(컬럼 타입) 빈 테이블 1 + 컬럼 물리명이 겹치는 테이블 1 */
export const badRows = (p = 'E2E303B'): DefRow[] => [
  col(`${p}_OK_M`, '정상', 'OK_ID', '정상아이디', 'NUMBER', { length: '10', pk_yn: 'Y' }),
  col(`${p}_NOTYPE_M`, '타입빈', 'NT_ID', '타입빈아이디', '', { pk_yn: 'Y' }),
  col(`${p}_DUP_M`, '중복', 'DUP_ID', '중복아이디', 'NUMBER', { length: '10', pk_yn: 'Y' }),
  col(`${p}_DUP_M`, '중복', 'DUP_ID', '중복아이디2', 'NUMBER', { length: '10' }),
];

/** 기존 영역 추가만 — 이미 있는 테이블(같은 물리명) 1 + 새 테이블 1 */
export const addRows = (existing: string, p = 'E2E303A'): DefRow[] => [
  col(existing, '부서', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col(`${p}_NEW_M`, '신규', 'NEW_ID', '신규아이디', 'NUMBER', { length: '10', pk_yn: 'Y' }),
];
