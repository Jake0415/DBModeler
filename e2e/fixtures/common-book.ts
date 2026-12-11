// 공통표준 새 판 원본(xlsx) 만들기(T-P3-604) — 운영 시드(packages/db/seed-data, 2025.11 판)를 행정안전부 원본과 같은 세 시트로 쓰고 줄을 더하거나 바꾼다.
// 열은 packages/domain COMMON_HEADER_SPECS의 머리글. 저장 형식 · 표현 형식(용어)은 시드에 값이 없어 뺀다(원본에 없는 칸은 견주지 않는다).
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';

type Row = Record<string, unknown>;
type Packed = { tables: Record<string, { cols: string[]; rows: unknown[][] }> };
export type Cell = string | number | null | undefined;
export interface BookRows { word: Cell[][]; domain: Cell[][]; term: Cell[][] }

const HEAD = {
  word: ['제정차수', '공통표준단어명', '공통표준단어영문약어명', '공통표준단어 영문명', '공통표준단어 설명', '형식단어 여부', '공통표준도메인분류명', '이음동의어 목록', '금칙어 목록'],
  domain: ['제정차수', '공통표준도메인그룹명', '공통표준도메인분류명', '공통표준도메인명', '공통표준도메인설명', '데이터타입', '데이터길이', '데이터소수점길이', '저장 형식', '표현 형식', '단위', '허용값'],
  term: ['제정차수', '공통표준용어명', '공통표준용어설명', '공통표준용어영문약어명', '공통표준도메인명', '허용값', '행정표준코드명', '소관기관명', '용어 이음동의어 목록'],
} as const;

/** 지금 판(시드) 그대로의 세 시트 */
export function seedRows(): BookRows {
  const p = JSON.parse(readFileSync(resolve(__dirname, '../../packages/db/seed-data/common-2025.11.json'), 'utf8')) as Packed;
  const of = (k: string): Row[] => p.tables[k]!.rows.map((r) => Object.fromEntries(p.tables[k]!.cols.map((c, i) => [c, r[i]])));
  const named = (k: string) => new Map(of(k).map((x) => [x.id, x]));
  const cls = named('domainClasses'), grp = named('domainGroups'), dom = named('domains'), code = named('codes');
  const name = (m: Map<unknown, Row>, id: unknown) => (m.get(id)?.name ?? '') as string;
  const list = (v: unknown) => (v as string[]).join(', ');
  const c = (v: unknown) => v as Cell;
  return {
    word: of('words').map((w) => [c(w.enactRound), c(w.name), c(w.abbr), c(w.eng), c(w.description), w.isFormat ? 'Y' : 'N', name(cls, w.domainClassId), list(w.synonyms), list(w.forbidden)]),
    domain: of('domains').map((x) => [c(x.enactRound), name(grp, x.groupId), name(cls, x.classId), c(x.name), c(x.description), c(x.dataType), c(x.length), c(x.scale), c(x.storeFmt), c(x.showFmt), c(x.unit), c(x.allowed)]),
    term: of('terms').map((t) => [c(t.enactRound), c(t.name), c(t.description), c(t.abbr), name(dom, t.domainId), c(t.allowed), name(code, t.codeId) || '-', c(code.get(t.codeId)?.orgName) ?? '', list(t.synonyms)]),
  };
}

export async function bookXlsx(r: BookRows): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('안내').addRow(['시험 표본 — T-P3-604']);
  for (const [sheet, head, rows] of [['공통표준단어', HEAD.word, r.word], ['공통표준도메인', HEAD.domain, r.domain], ['공통표준용어', HEAD.term, r.term]] as const) {
    const ws = wb.addWorksheet(sheet);
    ws.addRow([...head]);
    for (const x of rows) ws.addRow(x);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export const wordRow = (round: string, name: string, abbr: string, desc = '시험 단어'): Cell[] => [round, name, abbr, `${abbr} word`, desc, 'N', '', '', ''];
export const termRow = (round: string, name: string, abbr: string, dom: string): Cell[] => [round, name, '시험 용어', abbr, dom, '', '-', '', ''];
