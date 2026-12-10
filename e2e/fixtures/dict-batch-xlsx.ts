// 사전 엑셀 일괄(SC-13 · SC-15) 시험 파일 표본 만들기 — T-P3-109. e2e/behaviors/excel-import*.spec.ts · uploads*.spec.ts · e2e/perf/dict-batch-perf.spec.ts가 쓴다.
// - 파일은 시험 실행 중에만 만든다(큰 xlsx를 저장소에 넣지 않는다 — 03-test-plan 98줄). 큰 파일은 test-results/ 아래 시험 출력 폴더에 쓴다.
// - 잠금 파일에 있는 exceljs만 쓴다(새 의존성 없음). 머리글은 공용 명세(DICT_BATCH_HEADER_SPECS)의 라벨, 다른 이름 머리글은 명세가 허용한 별칭.
// - 작은 파일 = 메모리 Buffer(smallXlsx), 큰 파일 = 흘려 쓰기(WorkbookWriter). 10만 행을 시험 프로세스 메모리에 올리지 않는다.
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080 — Playwright가 시험으로 모으지 않게).
import { randomBytes } from 'node:crypto';
import { mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import ExcelJS from 'exceljs';
import { DICT_BATCH_HEADER_SPECS, DICT_BATCH_LIMITS, type DictBatchKind } from '../../packages/domain/src/dict-batch';

export { XLSX_MIME } from './model-def-data';

type Cell = string | number;

/** 종류의 머리글(공용 명세 라벨) — 숨김 열(_id · _ver · _bl · _sig)은 뺀다 */
export function headerOf(kind: DictBatchKind, keys: readonly string[]): string[] {
  const labels = DICT_BATCH_HEADER_SPECS[kind].labels as Readonly<Record<string, string>>;
  return keys.map((k) => {
    const v = labels[k];
    if (!v) throw new Error(`머리글 명세에 없는 칸: ${kind}.${k}`);
    return v;
  });
}
/** 단어 양식 칸 · 용어 양식 칸(이 시험이 쓰는 순서) */
export const WORD_KEYS = ['name', 'abbr', 'eng', 'desc'] as const;
export const TERM_KEYS = ['name', 'dom', 'desc'] as const;
export const WORD_HEAD = headerOf('word', WORD_KEYS);
export const TERM_HEAD = headerOf('term', TERM_KEYS);
/** 머리글 이름이 다른 파일 — 구 양식 별칭(영문약어 · 단어설명) + 명세에 없는 열(비고). 열 차례도 바꾼다(위치로 연결하지 않음) */
export const WORD_HEAD_ALIAS = ['단어설명', '단어명', '비고', '영문', '영문약어'] as const;

/** 작은 파일 — 안내 시트(건너뜀) + 데이터 시트 한 장. 1행 = 머리글 */
export async function smallXlsx(head: readonly string[], rows: ReadonlyArray<readonly Cell[]>, sheet = '단어'): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('안내').addRow(['시험 표본 — T-P3-109']);
  const ws = wb.addWorksheet(sheet);
  ws.addRow([...head]);
  for (const r of rows) ws.addRow([...r]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** 내려받은 xlsx(편집용 · 보정본 · 오류 가이드 · 반영본) → 시트 이름별 글자 표 */
export async function readXlsx(buf: Buffer): Promise<Record<string, string[][]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const out: Record<string, string[][]> = {};
  wb.eachSheet((ws) => {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let i = 1; i <= ws.columnCount; i++) cells.push(String(row.getCell(i).text ?? ''));
      rows.push(cells);
    });
    out[ws.name] = rows;
  });
  return out;
}

const SYL = '가나다라마바사아자차카타파하';
/** 순번 → 한글 이름(겹치지 않음) */
export function bigName(i: number): string {
  let s = '';
  for (let x = i, k = 0; k < 5; k++, x = Math.floor(x / SYL.length)) s = SYL[x % SYL.length]! + s;
  return `큰표본${s}`;
}
/** 순번 → 영문약어(겹치지 않음, 대문자 6자) */
export function bigAbbr(i: number): string {
  let s = '';
  for (let x = i, k = 0; k < 4; k++, x = Math.floor(x / 26)) s = String.fromCharCode(65 + (x % 26)) + s;
  return `QX${s}`;
}
/** 오류 행(영문약어명이 소문자 — P-CHARS) 간격 */
export const BIG_ERR_EVERY = 50;
export const bigErrors = (rows: number): number => Math.floor(rows / BIG_ERR_EVERY);

/** 큰 파일(단어 양식) — 데이터 rows행. 50행마다 오류 1행(소문자 약어), 나머지는 신규. 반환 = 파일 크기(바이트) */
export async function writeBigWordXlsx(file: string, rows: number): Promise<number> {
  mkdirSync(dirname(file), { recursive: true });
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: file, useStyles: false, useSharedStrings: false });
  const ws = wb.addWorksheet('단어');
  ws.addRow(WORD_HEAD).commit();
  for (let i = 1; i <= rows; i++) {
    const abbr = bigAbbr(i);
    ws.addRow([bigName(i), i % BIG_ERR_EVERY === 0 ? abbr.toLowerCase() : abbr, `big sample ${i}`, `T-P3-109 큰 표본 ${i}행`]).commit();
    // 흘려 쓰기가 디스크를 앞서 메모리에 쌓이지 않게 이벤트 루프에 양보
    if (i % 2_000 === 0) await new Promise((r) => setImmediate(r));
  }
  ws.commit();
  await wb.commit();
  return statSync(file).size;
}

/** 20MB 초과 파일(행은 적음) — 압축되지 않는 글자를 채운 올바른 xlsx. 반환 = 파일 크기(바이트, 상한보다 큼을 확인) */
export async function writeOversizeWordXlsx(file: string): Promise<number> {
  mkdirSync(dirname(file), { recursive: true });
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: file, useStyles: false, useSharedStrings: false, zip: { zlib: { level: 0 } } });
  const ws = wb.addWorksheet('단어');
  ws.addRow(WORD_HEAD).commit();
  // 한 행 약 16KB × 1,400행 ≈ 22MB(압축 안 함)
  for (let i = 1; i <= 1_400; i++) {
    ws.addRow([bigName(i), bigAbbr(i), `oversize ${i}`, randomBytes(8_192).toString('hex')]).commit();
    if (i % 100 === 0) await new Promise((r) => setImmediate(r));
  }
  ws.commit();
  await wb.commit();
  const n = statSync(file).size;
  if (n <= DICT_BATCH_LIMITS.fileBytes) throw new Error(`20MB 초과 표본이 상한보다 작음: ${n}바이트`);
  return n;
}
