/**
 * 엑셀 정의서 최소 검증 — 목업 import-excel.html fromSheets()(234 ~ 254줄) · check()(305 ~ 361줄) 중 **파일만 보고 정하는 부분**의 이식(T-P2-302, M-2).
 * 순수 계산 — worker(첫 읽기)가 부르고, 결과(초안 · 파일 문제)는 intake.model_drafts · batch_issues에 저장된다.
 * 대상(새 영역 · 기존 영역) · 시스템(DBMS · 타입 매핑) · 다른 영역에 따라 달라지는 판정(시스템 테이블명 유일 · 이미 있음 · 되살리기 · 타입 매핑 ·
 * 이름 길이 · 예약어 · 참조 → 관계)은 model-def-plan.ts — api가 적용 직전 같은 함수로 다시 계산한다(두 구현 금지).
 *
 * 막음(그 테이블 제외 대상) = 필수 칸 빔 · 테이블명 반복 안 함 · 첫 테이블명 빔 · 파일 안 이름 중복 · 대소문자만 다름.
 * 경고 = 논리명 · 설명 다름 · 길이 숫자 아님 · 길이 없음 · Y/빈칸 아님 · PK 없음. 파일 자체(머리글 · 데이터 없음) = 전체 막음.
 */
import { IMPORT_ISSUE_CODES, MODEL_DEF_DRAFT_VER, MODEL_DEF_HEADER_SPEC, MODEL_DEF_INDEX_SHEET, MODEL_DEF_SKIP_SHEETS } from '@neodb/domain';
import type { ImportIssueDef, ModelDefDraft, ModelDefDraftColumn, ModelDefDraftTable, SourceAt } from '@neodb/domain';
import { josa } from './dict-check.js';
import { mapHeaders, normalizeHeader, pickRow, type HeaderColumn } from './header-map.js';

/** ‘관계 없이 컬럼만’ 꼬리(목업 279줄 NOREL) */
export const NOREL = '관계 없이 컬럼만 가져옵니다(모델 검증에서 ‘관계 없는 FK 후보’로 다시 봅니다)';

/**
 * domain IMPORT_ISSUE_CODES에 없는 목업 문구(조정자 판단 2026-12-08 — domain으로 옮기는 일은 F-396, 계약 담당).
 * 이름은 domain 코드와 겹치지 않는다(시험이 본다). 모두 경고 — 참조 문제는 관계 없이 컬럼만 가져오고 fkCand를 남긴다(목업 374 ~ 397줄).
 */
export const MODEL_DEF_EXTRA_ISSUES = {
  NO_PK_TABLE: { lv: 'warn', whole: false, msg: '{table}에 PK가 없습니다', basis: 'mockups/import-excel.html 333줄' },
  REF_PAIR_INCOMPLETE: { lv: 'warn', whole: false, msg: `참조 테이블과 참조 컬럼을 함께 입력하세요 — ${NOREL}`, basis: 'mockups/import-excel.html 374줄' },
  REF_TABLE_NOT_FOUND: { lv: 'warn', whole: false, msg: `참조 테이블 {table} 이 파일에도{inTarget} 같은 시스템의 다른 영역에도 없습니다 — ${NOREL}`, basis: 'mockups/import-excel.html 376줄 — table = ‘이름’ + 조사, inTarget = 기존 영역이면 ‘ 대상 영역에도’' },
  REF_COLUMN_NOT_FOUND: { lv: 'warn', whole: false, msg: `참조 컬럼 {column} ‘{parent}’에 없습니다 — ${NOREL}`, basis: 'mockups/import-excel.html 377줄 — column = ‘이름’ + 조사' },
  REF_NOT_PK: { lv: 'warn', whole: false, msg: `참조 대상 {ref} PK가 아닙니다 — ${NOREL}`, basis: 'mockups/import-excel.html 378줄 — ref = ‘표.컬럼’ + 조사' },
  REF_TYPE_MISMATCH: { lv: 'warn', whole: false, msg: `참조 컬럼과 타입이 맞지 않습니다({type} / {parentType}) — ${NOREL}`, basis: 'mockups/import-excel.html 379줄' },
  REF_TYPE_UNKNOWN: { lv: 'warn', whole: false, msg: `참조 컬럼과 타입 계열을 판정할 수 없습니다({type} / {parentType}) — ${NOREL}`, basis: 'mockups/import-excel.html 380줄(R2-16)' },
  REF_PARTIAL_PK: { lv: 'warn', whole: false, msg: `‘{parent}’의 PK {count}개 중 일부만 참조합니다(빠진 키: {missing}) — ${NOREL}`, basis: 'mockups/import-excel.html 384줄(Z-07)' },
  REF_OTHER_UNAVAILABLE: { lv: 'warn', whole: false, msg: `{why} — ${NOREL}`, basis: 'mockups/import-excel.html 368 · 390줄 — 다른 영역 확정본 없음' },
  REF_OTHER_NOT_TAKEN: { lv: 'warn', whole: false, msg: `{area} › {parent}을(를) 참조로 가져오지 않습니다 — ${NOREL}`, basis: 'mockups/import-excel.html 391줄' },
} as const satisfies Record<string, ImportIssueDef>;

export type ModelDefIssueCode = keyof typeof IMPORT_ISSUE_CODES | keyof typeof MODEL_DEF_EXTRA_ISSUES;

export function modelDefIssueDef(code: ModelDefIssueCode): ImportIssueDef {
  return (IMPORT_ISSUE_CODES as Record<string, ImportIssueDef>)[code] ?? (MODEL_DEF_EXTRA_ISSUES as Record<string, ImportIssueDef>)[code]!;
}

/** 문구 채우기 — `{이름}` 자리표시를 params로(없는 값은 빈칸) */
export function modelDefIssueMsg(code: ModelDefIssueCode, params: Readonly<Record<string, unknown>>): string {
  return modelDefIssueDef(code).msg.replace(/\{(\w+)\}/g, (_m, k: string) => (params[k] == null ? '' : String(params[k])));
}

/** 문제 하나(번호 · 단계 조정 전). tables = 이 문제가 막는 테이블(행 단위 오류 · 중복 — 파일에서 쓴 물리명) */
export interface ModelDefIssue {
  code: ModelDefIssueCode;
  lv: 'err' | 'warn' | 'skip';
  whole: boolean;
  sheet: string;
  row: number;
  col: string;
  params: Record<string, string | number>;
  tablePhys: string | null;
  tables: string[];
}

export function makeIssue(code: ModelDefIssueCode, at: { sheet: string; row: number }, col: string, params: Record<string, string | number> = {}, tables: string[] = []): ModelDefIssue {
  const d = modelDefIssueDef(code);
  return { code, lv: d.lv === 'excluded' ? 'err' : d.lv, whole: d.whole, sheet: at.sheet, row: at.row, col, params, tablePhys: tables[0] ?? null, tables };
}

/** 시트 한 장 — rows[i].n = 1부터 행 번호(빈 행은 빠져도 된다), cells = 열 순서 값(수식은 저장된 결과값 — xlsx 읽기가 정한다) */
export interface SheetRows {
  name: string;
  rows: Array<{ n: number; cells: ReadonlyArray<string | null> }>;
  /**
   * 원본 시트의 값 있는 셀 수(TP2302-R2-01) — xlsx 읽기는 머리글로 연결된 열만 보관하므로 rows만으로는 ‘빈 시트’인지 알 수 없다.
   * 있으면 이 값으로 빈 시트를 가린다(값이 있는데 필수 머리글이 없으면 HEADER_MISSING). 없으면 rows의 남은 칸으로 판단.
   */
  valueCells?: number;
}

/** 시트별 머리글 연결(조각 SheetMapping) */
export interface SheetMapping {
  sheet: string;
  data: boolean;
  legacy: boolean;
  req: string;
  missing: string[];
  columns: HeaderColumn[];
}

export interface ModelDefCheckResult {
  draft: ModelDefDraft;
  issues: ModelDefIssue[];
  sheets: SheetMapping[];
}

// ---- 값 도우미(목업 그대로)

export const lowName = (s: string): string => s.normalize('NFC').trim().toLowerCase();
/** 타입 이름의 바탕(괄호 · 공백 뺀 대문자) — 목업 base() */
export const baseType = (t: string | null | undefined): string => String(t ?? '').replace(/\(.*$/, '').trim().toUpperCase();
/** ‘이름’ + 조사(목업 jo — F-012) */
export function quoteJosa(w: string, pair: string): string {
  const s = String(w).replace(/[^0-9A-Za-z가-힣]+$/, '');
  const last = s.slice(-1).toUpperCase();
  // 라틴 글자 · 숫자는 읽는 소리로(엘 · 엠 · 엔 · 알, 영 · 일 · 삼 · 육 · 칠 · 팔 — 받침 있음), 한글은 받침으로(rules josa)
  const latin = /[A-Z0-9]/.test(last) ? ('LMNR013678'.includes(last) ? 0 : 1) : -1;
  const [a, b] = pair.split('/');
  return `‘${w}’${latin < 0 ? josa(s || String(w), pair).slice((s || String(w)).length) : latin === 0 ? a : b}`;
}

const YES = ['Y', '예', 'O', '1', 'TRUE', 'YES'];
const NO = ['', 'N', '아니오', 'X', '0', 'FALSE', 'NO'];
/** [값, 잘못 씀] — Y/빈칸 아님은 ‘아님’으로 읽고 경고(Z-11) */
export function ynFlag(v: string | null | undefined): [boolean, boolean] {
  const s = String(v ?? '').trim().toUpperCase();
  if (YES.includes(s)) return [true, false];
  if (NO.includes(s)) return [false, false];
  return [false, true];
}

/** 길이 칸 — 빈칸 null, 숫자면 숫자 문자열, 아니면 원본(문자열 그대로 — bad) */
function lenCell(x: string | undefined): { v: string | null; bad: boolean } {
  const s = String(x ?? '').trim();
  if (!s) return { v: null, bad: false };
  return /^\d+$/.test(s) ? { v: String(Number(s)), bad: false } : { v: s, bad: true };
}

/** ‘NUMBER(5,2)’ 한 칸은 나눠 넣고, 길이 · 소수점 칸이 있으면 그것이 이긴다(M-2 splitType) */
export function splitType(dt: string, len: string | undefined, sc: string | undefined): { t: string; len: string | null; scale: string | null; bad: boolean } {
  const m = String(dt || '').match(/^\s*([^(]+?)\s*\(\s*([^,)]*?)\s*(?:,\s*([^)]*?)\s*)?\)\s*$/);
  const l = lenCell(len || (m ? m[2] : undefined));
  const s = lenCell(sc || (m ? m[3] : undefined));
  return { t: m ? m[1]!.trim() : String(dt || '').trim(), len: l.v, scale: s.v, bad: l.bad || s.bad };
}

/** 길이가 있어야 하는 타입(목업 LEN_REQ) */
export const LEN_REQUIRED = /^(VARCHAR|CHAR|NVARCHAR|NCHAR|NUMBER|NUMERIC|DECIMAL)/;

const rowsTxt = (rs: SourceAt[]): string => {
  const multi = new Set(rs.map((r) => r.sheet)).size > 1;
  return rs.map((r) => `${multi ? `${r.sheet} ` : ''}${r.row}행`).join(' · ');
};

const nonEmpty = (cells: ReadonlyArray<string | null>): boolean => cells.some((v) => v != null && String(v).trim() !== '');

interface RowIn { at: SourceAt; v: Record<string, string>; legacy: boolean }
interface ColWork extends ModelDefDraftColumn { nameKey: string; blankLogical: boolean }
interface TableWork {
  phys: string; n0: string; logical: string; desc: string; first: SourceAt; blocks: SourceAt[];
  all: ColWork[]; cols: ColWork[]; xn: Map<string, SourceAt>; xd: Map<string, SourceAt>; dup: boolean;
}

/** ① 시트 → 행(목업 fromSheets) */
function readSheets(sheets: readonly SheetRows[], issues: ModelDefIssue[]): { rows: RowIn[]; mapping: SheetMapping[] } {
  const rows: RowIn[] = [];
  const mapping: SheetMapping[] = [];
  const tableAlias = new Set(Object.entries(MODEL_DEF_HEADER_SPEC.aliases).filter(([, k]) => k === 'table_name').map(([a]) => normalizeHeader(a)));
  for (const sh of sheets) {
    const head = sh.rows.find((r) => r.n === 1)?.cells ?? [];
    const hasTableHead = head.some((v) => v != null && tableAlias.has(normalizeHeader(String(v))));
    if ((MODEL_DEF_SKIP_SHEETS as readonly string[]).includes(sh.name) && !hasTableHead) continue;
    const hasValue = sh.valueCells != null ? sh.valueCells > 0 : sh.rows.some((r) => nonEmpty(r.cells));
    if (!hasValue) continue;
    if (sh.name === MODEL_DEF_INDEX_SHEET) {
      issues.push(makeIssue('SHEET_INDEX_SKIPPED', { sheet: sh.name, row: 1 }, ''));
      continue;
    }
    const map = mapHeaders(head, MODEL_DEF_HEADER_SPEC);
    const sm: SheetMapping = { sheet: sh.name, data: false, legacy: map.legacy, req: map.req, missing: map.missing, columns: map.columns };
    mapping.push(sm);
    if (map.missing.length) {
      for (const k of map.missing) {
        const label = MODEL_DEF_HEADER_SPEC.labels[k as keyof typeof MODEL_DEF_HEADER_SPEC.labels];
        issues.push(makeIssue('HEADER_MISSING', { sheet: sh.name, row: 1 }, label, { label }));
      }
      continue;
    }
    sm.data = true;
    if (map.legacy) issues.push(makeIssue('LEGACY_TEMPLATE', { sheet: sh.name, row: 1 }, ''));
    for (const r of sh.rows) {
      if (r.n <= 1 || !nonEmpty(r.cells)) continue;
      rows.push({ at: { sheet: sh.name, row: r.n }, v: pickRow(r.cells, map), legacy: map.legacy });
    }
  }
  if (!issues.some((x) => x.whole) && !rows.length) issues.push(makeIssue('NO_DATA', { sheet: '', row: 0 }, ''));
  return { rows, mapping };
}

const L = MODEL_DEF_HEADER_SPEC.labels;

/**
 * 엑셀 정의서 검증 — 시트 → 초안(ModelDefDraft) + 파일 문제 + 시트별 머리글 연결.
 * 같은 입력 = 같은 결과(순서 포함). 초안에는 막힌 테이블도 들어 있다(계획이 빼고 문제 번호로 이유를 단다).
 */
export function checkModelDef(sheets: readonly SheetRows[]): ModelDefCheckResult {
  const issues: ModelDefIssue[] = [];
  const { rows, mapping } = readSheets(sheets, issues);
  const T = new Map<string, TableWork>();
  const byLow = new Map<string, string>();
  const caseDup: Array<[string, string]> = [];
  let cur: string | null = null, curSheet: string | null = null, prevT: string | null = null;
  const E = (r: RowIn, code: ModelDefIssueCode, col: string, params: Record<string, string | number> = {}, tables: string[] = []) => issues.push(makeIssue(code, r.at, col, params, tables));

  for (const r of rows) {
    const v = r.v;
    if (r.at.sheet !== curSheet) { curSheet = r.at.sheet; cur = null; prevT = null; } // Z-05: 이어 쓰기는 시트를 넘지 않는다
    let tn = v.table_name ?? '';
    if (!tn) {
      if (!r.legacy) { E(r, 'TABLE_NAME_NOT_REPEATED', L.table_name); continue; }
      if (!cur) { E(r, 'FIRST_TABLE_NAME_EMPTY', L.table_name); continue; }
      tn = cur;
    }
    const lw = lowName(tn);
    const seen = byLow.get(lw);
    if (seen !== undefined && seen !== tn) {
      if (!caseDup.some((x) => x[0] === tn)) {
        caseDup.push([tn, seen]);
        E(r, 'CASE_ONLY_DIFF', L.table_name, { a: quoteJosa(tn, '과/와'), b: quoteJosa(seen, '이/가') }, [tn, seen]);
      }
    } else byLow.set(lw, tn);
    cur = tn;
    let t = T.get(tn);
    if (!t) {
      const n0 = v.table_logical_name ?? '';
      t = { phys: tn, n0, logical: n0 || tn, desc: v.table_description ?? '', first: r.at, blocks: [r.at], all: [], cols: [], xn: new Map(), xd: new Map(), dup: false };
      T.set(tn, t);
    } else {
      if (prevT !== tn) t.blocks.push(r.at); // M-2: 다른 테이블 뒤(또는 다른 시트)에 같은 이름 = 테이블 중복
      if (v.table_name) {
        const strict = !r.legacy; // Z-05: 새 양식은 빈칸까지 그대로 비교
        const ln = v.table_logical_name ?? '', ds = v.table_description ?? '';
        if ((strict || ln) && ln !== t.n0) {
          if (!t.xn.has(ln)) t.xn.set(ln, r.at);
          E(r, 'TABLE_LOGICAL_DIFFERS', L.table_logical_name, { table: tn, firstRow: t.first.row, first: t.n0 || '빈칸', value: ln || '빈칸' }, []);
        }
        if ((strict || ds) && ds !== t.desc) {
          if (!t.xd.has(ds)) t.xd.set(ds, r.at);
          E(r, 'TABLE_DESC_DIFFERS', L.table_description, { table: tn, firstRow: t.first.row, value: ds || '빈칸' }, []);
        }
      }
    }
    prevT = tn;
    if (!v.column_name) { E(r, 'REQUIRED_CELL_EMPTY', L.column_name, { label: L.column_name }, [tn]); continue; }
    if (!v.column_logical_name) E(r, 'REQUIRED_CELL_EMPTY', L.column_logical_name, { label: L.column_logical_name }, [tn]);
    if (!v.data_type) E(r, 'REQUIRED_CELL_EMPTY', L.data_type, { label: L.data_type }, [tn]);
    const ty = splitType(v.data_type ?? '', v.length, v.scale);
    if (ty.bad) E(r, 'LENGTH_NOT_NUMBER', L.length);
    else if (ty.t && LEN_REQUIRED.test(baseType(ty.t)) && ty.len == null) E(r, 'LENGTH_MISSING', L.length, { type: baseType(ty.t) });
    const [pk, pkBad] = ynFlag(v.pk_yn), [nn, nnBad] = ynFlag(v.required);
    if (pkBad) E(r, 'FLAG_NOT_YN', L.pk_yn, { value: v.pk_yn ?? '', label: L.pk_yn });
    if (nnBad) E(r, 'FLAG_NOT_YN', L.required, { value: v.required ?? '', label: L.required });
    const rt = v.fk_ref_table ?? '', rc = v.fk_ref_column ?? '';
    const col: ColWork = {
      phys: v.column_name, logical: v.column_logical_name || v.column_name, nameKey: lowName(v.column_logical_name || v.column_name), blankLogical: !v.column_logical_name,
      t: ty.t, len: ty.len, scale: ty.scale, pk, required: nn || pk, defaultValue: v.default_value || null, desc: v.description || null,
      fkCand: rt || rc ? { table: rt, column: rc || null } : null, at: r.at,
    };
    t.all.push(col);
    if (!t.cols.some((c) => lowName(c.phys) === lowName(col.phys))) t.cols.push(col);
  }

  for (const t of T.values()) if (!t.cols.some((c) => c.pk)) issues.push(makeIssue('NO_PK_TABLE', t.first, L.pk_yn, { table: t.phys }));

  // M-2: 중복 = 막음 — 무리(행 · 근거)로 한 문제
  const dupOf = (code: 'DUP_TABLE_NAME' | 'DUP_ENTITY_NAME' | 'DUP_ATTR_NAME' | 'DUP_COLUMN_NAME', name: string, why: string, rs: SourceAt[], col: string, ts: TableWork[]) => {
    for (const t of ts) t.dup = true;
    issues.push(makeIssue(code, rs[0]!, col, { name, rows: rowsTxt(rs), why }, ts.map((t) => t.phys)));
  };
  const groups = <X>(xs: X[], key: (x: X) => string): X[][] => {
    const m = new Map<string, X[]>();
    for (const x of xs) { const k = key(x); if (!k) continue; const g = m.get(k); if (g) g.push(x); else m.set(k, [x]); }
    return [...m.values()].filter((g) => g.length > 1);
  };
  for (const [a, b] of caseDup) for (const n of [a, b]) { const t = T.get(n); if (t) t.dup = true; }
  for (const t of T.values()) if (t.blocks.length > 1) dupOf('DUP_TABLE_NAME', t.phys, '물리명 일치', t.blocks, L.table_name, [t]);
  const blankT = (g: TableWork[]) => (g.some((t) => !t.n0) ? ' — 빈 논리명은 물리명으로 저장' : '');
  for (const g of groups([...T.values()], (t) => lowName(t.logical))) {
    dupOf('DUP_ENTITY_NAME', g[0]!.logical, `논리명 일치 · ${g.map((t) => t.phys).join(' / ')}${blankT(g)}`, g.map((t) => t.first), L.table_logical_name, g);
  }
  for (const t of T.values()) {
    const gp = groups(t.all, (c) => lowName(c.phys)), gl = groups(t.all, (c) => c.nameKey);
    const same = (a: ColWork[], b: ColWork[]) => a.length === b.length && a.every((x) => b.includes(x));
    for (const g of gp) {
      const twin = gl.some((h) => same(g, h));
      dupOf('DUP_COLUMN_NAME', `${t.phys}.${g[0]!.phys}${twin ? `(${g[0]!.logical})` : ''}`, twin ? '물리명 · 논리명 일치' : '물리명 일치', g.map((c) => c.at), L.column_name, [t]);
    }
    for (const g of gl.filter((h) => !gp.some((x) => same(x, h)))) {
      const blank = g.some((c) => c.blankLogical) ? ' — 빈 논리명은 물리명으로 저장' : '';
      dupOf('DUP_ATTR_NAME', `${t.logical}.${g[0]!.logical}`, `논리명 일치 · ${g.map((c) => c.phys).join(' / ')}${blank}`, g.map((c) => c.at), L.column_logical_name, [t]);
    }
  }

  const tables: ModelDefDraftTable[] = [...T.values()].map((t) => ({
    phys: t.phys, logical: t.logical, desc: t.desc || null,
    logicalAlts: [...t.xn].map(([value, at]) => ({ value, at })),
    descAlts: [...t.xd].map(([value, at]) => ({ value, at })),
    columns: t.cols.map(({ nameKey: _k, blankLogical: _b, ...c }) => c),
    at: t.first,
  }));
  return { draft: { ver: MODEL_DEF_DRAFT_VER, tables }, issues, sheets: mapping };
}
