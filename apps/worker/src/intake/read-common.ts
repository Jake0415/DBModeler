// 공통표준 원본(행정안전부 공공데이터 공통표준 xlsx) 읽기(T-P3-602a) — 시트 셋(domain COMMON_SHEETS)을 스트리밍으로 읽어 판 비교 입력(CommonFileItem)으로.
// 코드(행정표준코드)는 용어 시트에서 만든다(시드 원본 std-codes와 같은 규칙): 행정표준코드명마다 첫 용어의 영문약어(_CD 뺌) · 도메인 · 제정차수 · 허용값 · 소관기관.
// 원본에 없는 칸은 싣지 않는다(null이 아니라 생략 — 비교하지 않음, 05 §4-10). 코드값의 상위 값 · 유효기간도 원본에 열이 없어 생략한다.
import { COMMON_HEADER_SPECS, COMMON_LIMITS, COMMON_SHEETS, IMPORT_ISSUE_CODES, type CommonCodeValueIn, type CommonFileItem, type CommonSheet, type CommonValue, type HeaderSpec } from '@neodb/domain';
import { mapHeaders, parseCodeLines, pickRow, type HeaderMap } from '@neodb/rules';
import { countXlsxRows, denseCells, streamXlsxRows, type ReadLimits } from './xlsx-reader.js';

const SHEET_NAME: Readonly<Record<CommonSheet, string>> = { word: '단어', domain: '도메인', term: '용어' };
/** 머리글을 찾는 범위 — 표 위에 제목 줄이 있을 수 있다 */
const HEAD_ROWS = 10;
/** 진행 건수를 알리는 간격(행) */
const PROGRESS_ROWS = 1000;

export class CommonFileError extends Error {
  constructor(readonly code: 'HEADER_MISSING' | 'FILE_TOO_MANY_ROWS', msg: string) { super(msg); }
}

/** 계약 명세의 정식 머리글도 이름으로 잇는다(rules mapHeaders는 aliases만 본다) */
export const commonHeaderSpec = (sheet: CommonSheet): HeaderSpec => {
  const s = COMMON_HEADER_SPECS[sheet];
  return { ...s, aliases: { ...Object.fromEntries(Object.entries(s.labels).map(([k, label]) => [label, k])), ...s.aliases } };
};

const fill = (tpl: string, p: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k: string) => p[k] ?? m);
const missing = (label: string) => new CommonFileError('HEADER_MISSING', fill(IMPORT_ISSUE_CODES.HEADER_MISSING.msg, { label }));

/** 빈 칸 표시 ‘-’는 없음으로(소관기관은 원문 그대로) */
const text = (v: string | undefined): string => (v === undefined || v === '-' ? '' : v);
const list = (v: string | undefined): string[] => [...new Set(text(v).split(/[,，;\n]/u).map((x) => x.trim()).filter(Boolean))];
const num = (v: string | undefined): number | null => {
  const s = text(v).replace(/,/g, '');
  return s !== '' && Number.isInteger(Number(s)) ? Number(s) : null;
};
const retiredRound = (round: string): boolean => /\(폐기\)/u.test(round);

/** 허용값 글 → 코드값(첫 값이 이긴다). 하나라도 코드값으로 읽히지 않으면(설명 글 · 긴 식별자) 빈 목록 — 시드 원본과 같다. partial = 일부만 실음(…) */
export function codeValuesOf(allowed: string): { values: CommonCodeValueIn[]; partial: boolean } {
  const partial = /…|\.{3}/u.test(allowed);
  const body = allowed.replace(/\s*(?:…|\.{3})\s*/gu, ' ').trim();
  const r = parseCodeLines(body, ':');
  if (!body || r.bad.length || r.values.some((v) => !/^[0-9A-Za-z_-]{1,10}$/u.test(v.value))) return { values: [], partial };
  const seen = new Set<string>();
  const values: CommonCodeValueIn[] = [];
  for (const v of r.values) {
    if (seen.has(v.value)) continue;
    seen.add(v.value);
    values.push({ value: v.value, meaning: v.meaning, sort: values.length + 1, status: v.status });
  }
  return { values, partial };
}

type Row = Record<string, string>;
/** 한 줄의 값 — 파일에 열이 있는 칸만 */
function valuesOf(sheet: CommonSheet, r: Row): Record<string, CommonValue> {
  const out: Record<string, CommonValue> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === 'name' || k === 'abbr' || (sheet === 'term' && k === 'orgName')) continue;
    out[k] = k === 'synonyms' || k === 'forbidden' ? list(v) : k === 'isFormat' ? /^(y|yes|예|o|true)$/iu.test(v) : k === 'length' || k === 'scale' ? num(v) : text(v);
  }
  return out;
}

/** 용어 줄들 → 행정표준코드 */
function codesOf(terms: readonly Row[]): CommonFileItem[] {
  const first = new Map<string, Row>();
  for (const t of terms) {
    const name = text(t.code);
    if (name && !retiredRound(t.enactRound ?? '') && !first.has(name)) first.set(name, t);
  }
  return [...first].map(([name, t]) => {
    const allowed = text(t.allowed);
    const { values } = codeValuesOf(allowed);
    return {
      kind: 'code', name, abbr: (t.abbr ?? '').replace(/_CD$/u, ''), retired: false,
      values: { domain: text(t.domain), enactRound: text(t.enactRound), allowedRaw: allowed, ...(t.orgName === undefined ? {} : { orgName: t.orgName }), ...(values.length ? { values } : {}) },
    };
  });
}

export interface CommonFile { items: CommonFileItem[]; /** 데이터 행 수(세 시트) */ rows: number }

export async function readCommonFile(file: string, o: { limits: ReadLimits; signal?: AbortSignal; maxRows?: number; /** 진행 — (읽은 데이터 행, 세 시트의 행 수 — 머리글 · 빈 행 포함). 처음에 0으로 한 번 */ onRows?: (n: number, total: number) => void | Promise<void> }): Promise<CommonFile> {
  const items: CommonFileItem[] = [];
  const seen = new Set<string>();
  const terms: Row[] = [];
  const maxRows = o.maxRows ?? COMMON_LIMITS.rows;
  const sheetAt = (names: string[], sheet: CommonSheet) => names.findIndex((n) => n.includes(SHEET_NAME[sheet]));
  const base = { limits: o.limits, ...(o.signal ? { signal: o.signal } : {}) };
  const all = o.onRows ? await countXlsxRows(file, { ...base, sheets: (names) => COMMON_SHEETS.map((x) => sheetAt(names, x)) }) : 0;
  await o.onRows?.(0, all);
  let total = 0;
  // 진행 분자(F-1243 · TP3053-02) — 분모(all)와 같은 기준: 세 시트에서 지나간 행(머리글 · 빈 행 포함). total은 이름 있는 데이터 행(상한 · 결과 rows)
  let visited = 0;
  for (const sheet of COMMON_SHEETS) {
    const spec = commonHeaderSpec(sheet);
    let map: HeaderMap | null = null, best: HeaderMap | null = null, tried = 0;
    await streamXlsxRows(file, { ...base, sheet: (names) => sheetAt(names, sheet) }, (r) => {
      visited += 1;
      const tick = visited % PROGRESS_ROWS === 0 ? o.onRows?.(Math.min(visited, all), all) : undefined;
      if (!map) {
        if (tried >= HEAD_ROWS) return tick;
        tried += 1;
        const m = mapHeaders(denseCells(r.cells), spec);
        if (!m.missing.length) map = m;
        else if (!best || m.missing.length < best.missing.length) best = m;
        return tick;
      }
      const row = pickRow(r.cells, map);
      const name = (row.name ?? '').trim();
      if (!name) return tick;
      total += 1;
      if (total > maxRows) throw new CommonFileError('FILE_TOO_MANY_ROWS', fill(IMPORT_ISSUE_CODES.FILE_TOO_MANY_ROWS.msg, { rows: `${maxRows.toLocaleString('en-US')}+`, size: '—' }));
      const abbr = text(row.abbr), retired = retiredRound(row.enactRound ?? '');
      if (sheet === 'term') terms.push(row);
      // 같은 이름 · 약어가 두 번 나오면 첫 줄(폐기된 줄과 다시 제정된 줄은 따로)
      const key = `${sheet}\u0000${name}\u0000${abbr}\u0000${retired}`;
      if (!seen.has(key)) {
        seen.add(key);
        items.push({ kind: sheet, name, abbr, retired, values: valuesOf(sheet, row) });
      }
      return tick;
    });
    if (!map) throw missing(best ? spec.labels[(best as HeaderMap).missing[0]!] ?? SHEET_NAME[sheet] : `${SHEET_NAME[sheet]} 시트`);
  }
  return { items: [...items, ...codesOf(terms)], rows: total };
}
