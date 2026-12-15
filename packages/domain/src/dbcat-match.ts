/**
 * DB 카탈로그(dbcat) C2 — 모델 비교 · 제외 규칙 · ALTER 초안 · DB 기준 표준 준수 · 결과 CSV(T-P5-202).
 * 기준: docs/ux/review/customer-feedback-1201/05-c2-contract.md §3 ~ §6 · §10 ~ §12(C2X-01 ~ 13 · C2V-01 ~ 03) · 목업 assets/dbcat.js C2 절.
 * 모델 · 사전 값은 **호출하는 쪽이 읽어 넘긴다**(서버: model 투영 · dictionary 서비스, 화면: 응답) — 이 파일은 DB · 저장소를 모른다.
 */
import { dbcatTypeText, type DbcatColumn, type DbcatData, type DbcatDbms } from './dbcat.js';

const SEP = '\u0001';

// ───────────────────────── 비교 제외 규칙(§4 · CAT-12) ─────────────────────────

export interface DbcatExRules { tables: string[]; cols: string[]; views: boolean }
/** 기본값 — 백업 · 임시 테이블 패턴 · 시스템 컬럼 네 개(모델 화면 시스템 컬럼 세트) · 뷰 제외 */
export const DBCAT_EX_DEFAULT: Readonly<DbcatExRules> = Object.freeze({ tables: ['*_BAK', '*_TMP', 'TMP_*', '*_YYYYMMDD'], cols: ['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID'], views: true });

/** 원천에 저장된 규칙(없거나 칸이 빠지면 기본값) */
export function dbcatExRules(ex: Partial<DbcatExRules> | null | undefined): DbcatExRules {
  const e = ex ?? {};
  return {
    tables: Array.isArray(e.tables) ? e.tables.slice() : DBCAT_EX_DEFAULT.tables.slice(),
    cols: Array.isArray(e.cols) ? e.cols.slice() : DBCAT_EX_DEFAULT.cols.slice(),
    views: typeof e.views === 'boolean' ? e.views : DBCAT_EX_DEFAULT.views,
  };
}
export const dbcatExIsDefault = (ex: DbcatExRules): boolean =>
  ex.tables.join('|') === DBCAT_EX_DEFAULT.tables.join('|') && ex.cols.join('|') === DBCAT_EX_DEFAULT.cols.join('|') && ex.views === DBCAT_EX_DEFAULT.views;

/** 저장 전 검사(C2X-11) — 다듬기(공백 · 대문자 · 중복 제거) + 글자 규칙 */
export function dbcatExCheck(ex: { tables?: readonly unknown[]; cols?: readonly unknown[]; views?: unknown }): { ok: true; ex: DbcatExRules } | { ok: false; why: string; field: 'tables' | 'cols' } {
  const clean = (a: readonly unknown[] | undefined) => [...new Set((a ?? []).map((x) => String(x ?? '').trim().toUpperCase()).filter(Boolean))];
  const e: DbcatExRules = { tables: clean(ex.tables), cols: clean(ex.cols), views: !!ex.views };
  const badT = e.tables.filter((x) => !/^[A-Z0-9_$#*]{1,128}$/.test(x));
  if (badT.length) return { ok: false, why: `테이블 패턴은 영문 · 숫자 · _ $ # 와 * 만 씁니다 — ${badT.join(', ')}`, field: 'tables' };
  const badC = e.cols.filter((x) => !/^[A-Z0-9_$#]{1,128}$/.test(x));
  if (badC.length) return { ok: false, why: `시스템 컬럼은 이름을 그대로 씁니다(영문 · 숫자 · _ $ #) — ${badC.join(', ')}`, field: 'cols' };
  return { ok: true, ex: e };
}
/** 감사 글(이전 → 이후) */
export const dbcatExText = (e: DbcatExRules): string => `테이블 ${e.tables.join(', ') || '없음'} · 컬럼 ${e.cols.join(', ') || '없음'} · 뷰 ${e.views ? '제외' : '포함'}`;

/** 패턴: * = 아무 글자, YYYYMMDD = 숫자 8자리, 대소문자 무시 */
const patRe = (p: string) => new RegExp('^' + String(p).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/YYYYMMDD/gi, '\\d{8}').replace(/\*/g, '.*') + '$', 'i');
export function dbcatExMatcher(ex: DbcatExRules): { table: (t: string) => string; col: (c: string) => string } {
  const tr = ex.tables.map((p) => [p, patRe(p)] as const), cs = new Set(ex.cols.map((x) => String(x).toUpperCase()));
  return {
    table: (t) => { const h = tr.find(([, r]) => r.test(t)); return h ? `테이블 패턴 ${h[0]}` : ''; },
    col: (c) => (cs.has(String(c).toUpperCase()) ? '시스템 컬럼' : ''),
  };
}

// ───────────────────────── 타입 정규화(§3 · C2X-04 · C2X-08) ─────────────────────────

const ALIAS: Readonly<Record<string, string>> = { 'CHARACTER VARYING': 'VARCHAR', CHARACTER: 'CHAR', 'TIMESTAMP WITHOUT TIME ZONE': 'TIMESTAMP', NUMERIC: 'NUMBER', DECIMAL: 'NUMBER', INTEGER: 'INT', 'DOUBLE PRECISION': 'DOUBLE' };
export const dbcatNormType = (dt: unknown): string => { const x = String(dt ?? '').trim().toUpperCase().replace(/\s+/g, ' '); return Object.hasOwn(ALIAS, x) ? ALIAS[x]! : x; };
const isNumT = (dt: string) => /^(NUMBER|FLOAT|DOUBLE|REAL)$/.test(dt);
const isCharT = (dt: string) => /CHAR|BINARY|RAW|BIT/.test(dt);
/** 타입 글 → { dt, len, sc } — 인수 보존(TIMESTAMP(6) WITH TIME ZONE · NUMBER(*,2) · VARCHAR2(100 BYTE)) */
export function dbcatParseType(s: unknown): { dt: string; len: number | null; sc: number | null } {
  const m = /^\s*([A-Za-z][A-Za-z0-9 ]*?)\s*(?:\(\s*(\d+|\*)\s*(?:,\s*(-?\d+)\s*)?(?:BYTE|CHAR)?\s*\))?(\s+[A-Za-z][A-Za-z ]*)?\s*$/.exec(String(s ?? ''));
  if (!m) return { dt: dbcatNormType(s), len: null, sc: null };
  const tail = (m[4] ?? '').trim();
  return { dt: dbcatNormType(m[1]! + (tail ? ' ' + tail : '')), len: m[2] && m[2] !== '*' ? +m[2] : null, sc: m[3] != null ? +m[3] : null };
}
export interface DbcatShape { dt: string; len: number | null; sc: number | null }
/** 비교용 모양 — 숫자 = 정밀도 · 소수점(정밀도가 있으면 소수점 없음 = 0), 문자 = 길이(소수점 없음), 그 밖 = 인수 그대로 */
export function dbcatShape(dt: string, len: number | null | undefined, sc: number | null | undefined): DbcatShape {
  const d = dbcatNormType(dt), L = len == null ? null : +len, C = sc == null ? null : +sc;
  if (isNumT(d)) return { dt: d, len: L, sc: L == null && C == null ? null : C || 0 };
  return { dt: d, len: L, sc: isCharT(d) ? null : C };
}
export const dbcatShapeText = (x: DbcatShape): string => (x.len == null ? x.dt : `${x.dt}(${x.len}${x.sc ? ',' + x.sc : ''})`);
/** 판 컬럼의 비교 모양 — DATA_TYPE 안 인수가 먼저, 아니면 숫자 = 정밀도 · 소수점, 문자 = 길이. 날짜 등의 DATA_LENGTH(내부 바이트)는 쓰지 않는다 */
export function dbcatDbShape(c: Pick<DbcatColumn, 'dt' | 'len' | 'p' | 'sc'>): DbcatShape {
  const pt = dbcatParseType(c.dt);
  if (pt.len != null || /\(/.test(String(c.dt ?? ''))) return dbcatShape(pt.dt, pt.len, pt.sc);
  return isNumT(pt.dt) ? dbcatShape(pt.dt, c.p, c.sc) : isCharT(pt.dt) ? dbcatShape(pt.dt, c.len, null) : dbcatShape(pt.dt, null, null);
}

// ───────────────────────── 모델-DB 비교(§3 · dbcatMatch) ─────────────────────────

/** 모델 쪽 입력 — 서버가 업무 영역(확정본 또는 작업본, 작업본은 areaView 열람 판정 결과)에서 읽어 넘긴다 */
export interface DbcatModelColumn { c: string; n?: string; raw: string; pk: boolean; nn: boolean; fk: boolean }
export interface DbcatModelTable { t: string; n?: string; cols: DbcatModelColumn[] }
export interface DbcatModelArea {
  area: string; name: string; ver: number | null;
  /** 실제 기준 글 — ‘v3 확정본’ · ‘v1 확정본 (v2 결재 중 · 열람 제한) — 결재 중 사본은 열람 제한이라 확정본으로 비교’(C2X-01) */
  label: string;
  /** 실제 비교본 — areaView 판정 결과(작업본 열람 제한이면 확정본). 없으면 요청 기준 */
  basis?: DbcatBasis;
  /** 작업본 변경 시퀀스(model 작업본의 (ver, seq)의 seq) — 실제 비교본이 작업본이면 필수, 확정본이면 null */
  seq?: number | null;
  tables: DbcatModelTable[];
}
export interface DbcatModelInput { areas: DbcatModelArea[]; /** 확정본 기준에서 확정본이 없어 빠진 영역 이름 */ noConf: string[] }
export type DbcatBasis = 'conf' | 'work';
export type DbcatMatchKind = 'same' | 'diff' | 'model' | 'db' | 'ex';
export type DbcatMatchItem = '타입' | '길이' | '정밀도' | '소수점' | 'NULL' | 'PK' | 'FK';
interface Side extends DbcatShape { c: string; raw: string; nl: 'Y' | 'N'; pk: boolean; fk: boolean; cm?: string; n?: string }
export interface DbcatMatchRow {
  area: string | null; areaName: string; t: string; s: string; c: string;
  m: Side | null; d: Side | null; mt: string; dt: string; items: DbcatMatchItem[]; kind: DbcatMatchKind; why?: string;
}
export interface DbcatMatchTable {
  area: string | null; areaName: string; t: string; s: string; dbt: string; side: 'both' | 'model' | 'db'; same: number; total: number; ex: string; rate: number | null; mcols: Side[];
}
export interface DbcatMatchArea { area: string | null; name: string; ver?: number | null; label?: string; tables: number; same: number; total: number; rate: number | null }
export interface DbcatMatchResult {
  rows: DbcatMatchRow[]; tables: DbcatMatchTable[]; areas: DbcatMatchArea[];
  sys: { same: number; total: number; rate: number | null };
  counts: Record<DbcatMatchKind, number>;
  ex: { tables: string[]; cols: number; views: string[]; rules: DbcatExRules; isDefault: boolean };
  noConf: string[]; dup: Array<{ t: string; keep: string; skip: string }>; dbDup: string[];
  basis: DbcatBasis; used: DbcatRunRef[];
  snap: string; src: string; dbms: DbcatDbms;
}

/** 비교에 실제로 쓴 영역 하나 — 재사용 키(dbcatMatchRunKey)의 입력 */
export interface DbcatRunRef { area: string; name?: string; ver: number | null; label?: string; basis: DbcatBasis; seq: number | null }

/**
 * 비교 실행 재사용 키(05-c2 §3 · TP5202-03) — 판 × 요청 기준 × 제외 규칙 rev × 영역마다 실제 비교본(areaView 결과 — 확정본 · 작업본) · 버전 · 작업본 변경 시퀀스.
 * 같은 버전에서 작업본을 더 고치면 seq가 달라 새로 비교한다. 작업본인데 seq가 없으면 키를 만들지 않는다(오래된 결과 재사용 방지).
 * types = 모델 물리 타입 글을 정하는 입력(논리 타입 세대 · 이 시스템 타입 매핑 rev — TP5204-02). 서버는 늘 넘긴다(비교와 같은 스냅샷에서 읽음).
 * 빠지면 그 칸이 키에 없다(옛 키 모양 — 계약 · DB 시험 예시), 빈 글이면 거부.
 * 영역 순서를 보존한다(수정 2 TP5202-08) — 같은 물리 테이블이 두 영역에 있으면 앞 영역의 모델로 비교하므로(dup) 순서가 결과를 바꾼다. 순서만 다른 요청은 다른 실행.
 * BE는 dbcat.match_runs.input_key에 이 값을 넣고 (snapshot_id, kind, input_key) 하나로 다시 쓴다(유일 색인은 DB가 계산한 키 해시 input_hash).
 */
export function dbcatMatchRunKey(i: { basis: DbcatBasis; exRev: number; used: readonly DbcatRunRef[]; types?: string }): string {
  const refs = i.used.map((u) => {
    if (u.basis === 'work' && (u.seq == null || !Number.isInteger(u.seq) || u.seq < 0)) throw new TypeError(`작업본 비교에는 변경 시퀀스가 필요합니다(영역 ${u.area})`);
    return u.basis === 'work' ? `${u.area}:work:v${u.ver ?? '-'}:s${u.seq}` : `${u.area}:conf:v${u.ver ?? '-'}`;
  });
  if (i.types !== undefined && !String(i.types).trim()) throw new TypeError('타입 세대 표시가 비었습니다');
  return `match|${i.basis}|ex${i.exRev}|${i.types !== undefined ? `types:${i.types}|` : ''}${refs.join(',')}`;
}
/** 준수 실행 재사용 키 — 판 × 제외 규칙 rev × 사전 세대(BE가 정한 표준 사전 판 표시) */
export function dbcatConformRunKey(i: { exRev: number; dict: string }): string {
  return `conform|ex${i.exRev}|dict:${i.dict}`;
}

const pct = (a: number, b: number) => (b ? +((a / b) * 100).toFixed(1) : null);
const colText = (x: Side | null) => (!x ? '' : `${x.raw || dbcatShapeText(x)}${x.nl === 'N' ? ' NOT NULL' : ''}${x.pk ? ' PK' : ''}${x.fk ? ' FK' : ''}`);

/**
 * 모델-DB 비교 — 짝 = 물리 테이블 · 컬럼 이름 대문자 비교 키, 판 철자는 그대로 보임. DB 객체는 스키마까지 식별(C2X-02):
 * 같은 이름이 여러 스키마에 있으면 원천 스키마 순서의 첫 스키마와 짝짓고 나머지는 ‘DB에만’(스키마.이름).
 * 일치율 = 일치 ÷ (모델 ∪ DB 컬럼, 제외 뺌). DB에만 있는 테이블 = ‘영역 미배정’(시스템 단위만, CAT-13).
 */
export function dbcatMatch(
  snap: { id: string; data: DbcatData },
  src: { id: string; dbms: DbcatDbms; schemas: readonly string[]; ex?: Partial<DbcatExRules> | null },
  model: DbcatModelInput,
  basis: DbcatBasis = 'conf',
): DbcatMatchResult {
  const ex = dbcatExRules(src.ex), X = dbcatExMatcher(ex), D = snap.data, schOrder = src.schemas.map(String);
  // 모델 테이블 — 물리명이 있고(‘—’ 아님) 앞 영역 우선(두 영역 같은 테이블은 알림)
  const mt = new Map<string, { area: string; areaName: string; t: string; cols: Side[] }>(), dup: DbcatMatchResult['dup'] = [];
  for (const a of model.areas) {
    for (const e of a.tables) {
      const p = String(e.t ?? '').trim();
      if (!p || p === '—') continue;
      const key = p.toUpperCase();
      const had = mt.get(key);
      if (had) { dup.push({ t: p, keep: had.areaName, skip: a.name }); continue; }
      const cols = e.cols.filter((x) => x.c && String(x.c).trim() !== '—').map((x): Side => {
        const ty = dbcatParseType(x.raw);
        return { c: String(x.c).trim(), n: x.n ?? '', raw: String(x.raw ?? '').trim(), nl: x.pk || x.nn ? 'N' : 'Y', pk: !!x.pk, fk: !!x.fk, ...dbcatShape(ty.dt, ty.len, ty.sc) };
      });
      mt.set(key, { area: a.area, areaName: a.name, t: p, cols });
    }
  }
  const tk = (s: string, t: string) => s + SEP + t, ck = (s: string, t: string, c: string) => s + SEP + t + SEP + String(c).toUpperCase();
  const pkS = new Set<string>(), fkS = new Set<string>();
  for (const k of D.cons) { if (k.ty === 'P') pkS.add(ck(k.s, k.t, k.c)); if (k.ty === 'R') fkS.add(ck(k.s, k.t, k.c)); }
  const dbCols = new Map<string, Side[]>();
  for (const c of D.columns) {
    const k = tk(c.s, c.t);
    if (!dbCols.has(k)) dbCols.set(k, []);
    dbCols.get(k)!.push({ c: c.c, cm: c.cm || '', raw: dbcatTypeText(c), nl: c.nl === 'N' ? 'N' : 'Y', pk: pkS.has(ck(c.s, c.t, c.c)), fk: fkS.has(ck(c.s, c.t, c.c)), ...dbcatDbShape(c) });
  }
  const byName = new Map<string, DbcatData['tables']>();
  for (const t of D.tables) { const n = t.t.toUpperCase(); if (!byName.has(n)) byName.set(n, []); byName.get(n)!.push(t); }
  const rank = (s: string) => { const i = schOrder.indexOf(s); return i < 0 ? 999 : i; };
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const dbDup: string[] = [], pairs: Array<{ m: ReturnType<typeof mt.get> | null; d: DbcatData['tables'][number] | null; multi: boolean }> = [];
  for (const n of [...new Set([...mt.keys(), ...byName.keys()])].sort(cmp)) {
    const m = mt.get(n) ?? null;
    const L = (byName.get(n) ?? []).slice().sort((a, b) => rank(a.s) - rank(b.s) || cmp(a.s, b.s) || cmp(a.t, b.t));
    if (L.length > 1) dbDup.push(`${n} — ${L.map((t) => t.s).join(' · ')}`);
    if (m) { pairs.push({ m, d: L[0] ?? null, multi: L.length > 1 }); for (const d of L.slice(1)) pairs.push({ m: null, d, multi: true }); }
    else for (const d of L) pairs.push({ m: null, d, multi: L.length > 1 });
  }
  const rows: DbcatMatchRow[] = [], tables: DbcatMatchTable[] = [], counts: Record<DbcatMatchKind, number> = { same: 0, diff: 0, model: 0, db: 0, ex: 0 }, exT: string[] = [], views: string[] = [];
  let exCols = 0;
  for (const { m, d, multi } of pairs) {
    const name = m ? m.t : multi ? `${d!.s}.${d!.t}` : d!.t;
    const area = m ? m.area : null, areaName = m ? m.areaName : '영역 미배정';
    const tWhy = X.table(m ? m.t : d!.t) || (ex.views && d && d.ty !== 'TABLE' ? (d.ty === 'VIEW' ? '뷰' : '구체화 뷰') : '');
    const tr: DbcatMatchTable = { area, areaName, t: name, s: d ? d.s : schOrder[0] ?? '', dbt: d ? d.t : m!.t, side: m && d ? 'both' : m ? 'model' : 'db', same: 0, total: 0, ex: tWhy, rate: null, mcols: m ? m.cols : [] };
    const mc = new Map((m?.cols ?? []).map((x) => [x.c.toUpperCase(), x])), dc = new Map(((d && dbCols.get(tk(d.s, d.t))) ?? []).map((x) => [x.c.toUpperCase(), x]));
    for (const c of new Set([...mc.keys(), ...dc.keys()])) {
      const mm = mc.get(c) ?? null, dd = dc.get(c) ?? null, col = mm ? mm.c : dd!.c, why = tWhy || X.col(col);
      const r: DbcatMatchRow = { area, areaName, t: name, s: tr.s, c: col, m: mm, d: dd, mt: colText(mm), dt: colText(dd), items: [], kind: 'same' };
      if (why) { r.kind = 'ex'; r.why = why; counts.ex++; exCols++; rows.push(r); continue; }
      if (!mm) r.kind = 'db';
      else if (!dd) r.kind = 'model';
      else {
        if (mm.dt !== dd.dt) r.items.push('타입');
        else { if (mm.len !== dd.len) r.items.push(isNumT(mm.dt) ? '정밀도' : '길이'); if (mm.sc !== dd.sc) r.items.push('소수점'); }
        if (mm.nl !== dd.nl) r.items.push('NULL');
        if (mm.pk !== dd.pk) r.items.push('PK');
        if (mm.fk !== dd.fk) r.items.push('FK');
        r.kind = r.items.length ? 'diff' : 'same';
      }
      counts[r.kind]++;
      tr.total++;
      if (r.kind === 'same') tr.same++;
      rows.push(r);
    }
    if (tWhy) { if (/뷰/.test(tWhy)) views.push(name); else exT.push(`${name}(${tWhy})`); }
    tr.rate = pct(tr.same, tr.total);
    tables.push(tr);
  }
  const areaMap = new Map<string, DbcatMatchArea>();
  for (const u of model.areas) areaMap.set(u.area, { area: u.area, name: u.name, ver: u.ver, label: u.label, tables: 0, same: 0, total: 0, rate: null });
  const un: DbcatMatchArea = { area: null, name: '영역 미배정', tables: 0, same: 0, total: 0, rate: null };
  for (const t of tables) {
    if (t.ex) continue;
    const a = t.area ? areaMap.get(t.area) : un;
    if (!a) continue;
    a.tables++; a.same += t.same; a.total += t.total;
  }
  const areas = [...areaMap.values(), ...(un.tables ? [un] : [])].map((a) => ({ ...a, rate: pct(a.same, a.total) }));
  const total = counts.same + counts.diff + counts.model + counts.db;
  return {
    rows, tables, areas, sys: { same: counts.same, total, rate: pct(counts.same, total) }, counts,
    ex: { tables: exT, cols: exCols, views, rules: ex, isDefault: dbcatExIsDefault(ex) },
    noConf: model.noConf.slice(), dup, dbDup, basis,
    used: model.areas.map((a) => { const b = a.basis ?? basis; return { area: a.area, name: a.name, ver: a.ver, label: a.label, basis: b, seq: b === 'work' ? (a.seq ?? null) : null }; }),
    snap: snap.id, src: src.id, dbms: src.dbms,
  };
}

// ───────────────────────── ALTER 초안(§5 · CAT-14) ─────────────────────────

const oneLine = (v: unknown) => String(v ?? '').replace(/[\r\n]+/g, ' ');
/**
 * 모델 기준으로 DB를 맞추는 초안 글(BOM 없음, 실행하지 않음). DROP은 주석만. 기존 객체는 판의 원래 이름 그대로 인용(C2V-01) · 스키마 붙임 ·
 * 모델 타입 글 그대로(C2X-08) · Oracle · Tibero LOB/LONG ↔ 다른 타입은 실행문 없이 주의(C2V-02) · 신규 테이블은 모델 전체 컬럼 · PK(C2X-10).
 * 식별자: Oracle · Tibero = 대문자 일반 이름 + 예약어 아님이면 그대로, PostgreSQL · MySQL = 늘 인용(C2V-03).
 * opt.now = 머리에 쓰는 만든 시각(호출 쪽이 넘김 — 함수는 시각을 읽지 않는다), opt.isReserved = Oracle 예약어 판정(rules ddl 예약어 목록)
 */
export function dbcatAlter(res: DbcatMatchResult, opt: { dbms?: DbcatDbms; now?: string; isReserved?: (upperName: string) => boolean } = {}): string {
  const d = opt.dbms ?? res.dbms, ora = d === 'Oracle' || d === 'Tibero';
  const rsv = (s: string) => { if (!ora || !opt.isReserved) return false; try { return !!opt.isReserved(s.toUpperCase()); } catch { return false; } };
  const q = (x: unknown) => { const s = String(x); return ora && /^[A-Z][A-Z0-9_$#]{0,127}$/.test(s) && !rsv(s) ? s : d === 'MySQL' ? '`' + s.replace(/`/g, '``') + '`' : '"' + s.replace(/"/g, '""') + '"'; };
  const tn = (t: DbcatMatchTable) => (t.s ? q(t.s) + '.' : '') + q(t.dbt);
  const ty = (m: Side) => m.raw || dbcatShapeText(m), nn = (m: Side) => (m.nl === 'N' ? ' NOT NULL' : '');
  /** 모델 컬럼의 물리 타입을 못 구함(작업본 타입 매핑 없음 등) — 그 컬럼이 든 실행문은 만들지 않고 경고 주석(TP5204-05 · 05-c2 §5) */
  const unk = (m: Side) => !String(ty(m)).trim();
  const MAP_HINT = '타입 매핑을 확인하세요';
  const L = [
    '-- NeoDB DB 카탈로그 ALTER 초안 — 모델 기준으로 DB를 맞추는 글 (실행 전 DBA 검토 필수)',
    `-- 원천 ${oneLine(res.src)} · 판 ${oneLine(res.snap)} · 기준 모델 ${oneLine(res.used.map((u) => `${u.name} ${u.label || 'v' + u.ver}`).join(', '))} · ${oneLine(opt.now ?? '')}`,
    `-- DBMS ${d}${ora ? '' : ' — 모델 타입 글을 그대로 썼습니다. 이 DBMS의 타입인지 확인하세요'}`,
    '-- 지우는 문장(DROP)과 바로 바꿀 수 없는 변환은 만들지 않고 주석으로만 남깁니다.',
    '',
  ];
  const C = (s: string) => L.push('-- ' + oneLine(s));
  const byT = new Map<string, DbcatMatchRow[]>();
  for (const r of res.rows) { if (r.kind === 'ex' || r.kind === 'same') continue; if (!byT.has(r.t)) byT.set(r.t, []); byT.get(r.t)!.push(r); }
  for (const t of res.tables.filter((x) => !x.ex && (byT.has(x.t) || x.side === 'model'))) {
    const R = byT.get(t.t) ?? [], T = tn(t);
    if (t.side === 'model') {
      const cols = t.mcols, pk = cols.filter((c) => c.pk).map((c) => q(c.c));
      C(`모델에만 있는 테이블 (${t.areaName}) — 제외 규칙과 상관없이 모델의 모든 컬럼`);
      const stmt = [`CREATE TABLE ${T} (`, ...cols.map((c, i) => `  ${q(c.c)} ${ty(c)}${nn(c)}${i < cols.length - 1 || pk.length ? ',' : ''}`), ...(pk.length ? [`  CONSTRAINT ${q(String(t.t).split('.').pop() + '_PK')} PRIMARY KEY (${pk.join(', ')})`] : []), ');'];
      const bad = cols.filter(unk);
      if (bad.length) { C(`경고: 물리 타입을 알 수 없는 컬럼(${bad.map((c) => c.c).join(', ')})이 있어 실행문을 만들지 않았습니다 — ${MAP_HINT}`); stmt.forEach(C); } else L.push(...stmt);
      L.push('');
      continue;
    }
    if (t.side === 'db') { C(`검토: DB에만 있는 테이블 ${t.t}(영역 미배정) — 모델로 가져오거나 쓰지 않으면 DROP을 검토`); C(`DROP TABLE ${T};`); L.push(''); continue; }
    C(`${t.t} (${t.areaName})`);
    for (const r of R) {
      const m = r.m, dd = r.d, c = q(dd ? dd.c : m!.c);
      if ((r.kind === 'model' || r.kind === 'diff') && m && unk(m)) { C(`경고: ${r.c}의 물리 타입을 알 수 없어 실행문을 만들지 않았습니다 — ${MAP_HINT}`); if (r.kind === 'model') continue; }
      if (r.kind === 'model') { L.push(ora ? `ALTER TABLE ${T} ADD (${c} ${ty(m!)}${nn(m!)});` : `ALTER TABLE ${T} ADD COLUMN ${c} ${ty(m!)}${nn(m!)};`); continue; }
      if (r.kind === 'db') { C(`검토: DB에만 있는 컬럼 ${r.c} — ALTER TABLE ${T} DROP COLUMN ${c};`); continue; }
      const M = m!, DD = dd!;
      const tyCh = r.items.some((x) => /타입|길이|정밀도|소수점/.test(x)), nlCh = r.items.includes('NULL');
      const isL = (x: string) => /LOB$|^LONG/.test(x), lob = ora && tyCh && isL(DD.dt) !== isL(M.dt);
      if (unk(M)) { /* 타입 미확정 — 위 경고 주석만(TP5204-05) */ } else if (lob) C(`주의: ${r.c} ${DD.raw} → ${ty(M)} — LOB · LONG과 다른 타입 사이는 MODIFY로 바꿀 수 없습니다. 새 컬럼을 만들어 옮긴 뒤 바꾸세요(실행문을 만들지 않음)`);
      else {
        if (tyCh && M.dt !== DD.dt) C(`주의: ${r.c} 타입을 ${DD.raw} → ${ty(M)}로 바꿈 — 기존 데이터가 바뀌는지 먼저 확인하세요`);
        else if (tyCh && ((M.len != null && DD.len != null && M.len < DD.len) || (M.sc != null && DD.sc != null && M.sc < DD.sc))) C(`주의: ${r.c} 길이 · 정밀도 · 소수점을 줄임(${DD.raw} → ${ty(M)}) — 기존 데이터가 들어가는지 먼저 확인하세요`);
        if (tyCh || nlCh) {
          if (ora) L.push(`ALTER TABLE ${T} MODIFY (${c}${tyCh ? ' ' + ty(M) : ''}${nlCh ? (M.nl === 'N' ? ' NOT NULL' : ' NULL') : ''});`);
          else if (d === 'PostgreSQL') {
            if (tyCh) L.push(`ALTER TABLE ${T} ALTER COLUMN ${c} TYPE ${ty(M)};`);
            if (nlCh) L.push(`ALTER TABLE ${T} ALTER COLUMN ${c} ${M.nl === 'N' ? 'SET' : 'DROP'} NOT NULL;`);
          } else L.push(`ALTER TABLE ${T} MODIFY COLUMN ${c} ${ty(M)}${nn(M)};`);
        }
      }
      for (const x of r.items.filter((i) => i === 'PK' || i === 'FK')) {
        const f = x === 'PK' ? 'pk' : 'fk';
        C(`검토: ${r.c}의 ${x}가 모델(${M[f] ? '있음' : '없음'})과 DB(${DD[f] ? '있음' : '없음'})에서 다름 — 제약을 손으로 맞추세요`);
      }
    }
    L.push('');
  }
  if (byT.size === 0) C('모델과 DB가 같습니다(제외 빼고). 바꿀 것이 없습니다.');
  return L.join('\n') + '\n';
}

// ───────────────────────── DB 기준 표준 준수(§6 · CAT-15) ─────────────────────────

/** 사전 입력 — 사용 중인 표준 용어(영문약어 · 공통/기관 · 그 도메인의 이 시스템 물리 타입 글, 못 구하면 null)와 단어 영문약어 */
export interface DbcatDictInput {
  terms: Array<{ name: string; abbr: string; src: 'common' | 'org'; dom: string; domType: string | null }>;
  words: string[];
}
export type DbcatConformStatus = 'ok' | 'dom' | 'term' | 'word' | 'ex';
export interface DbcatConformRow {
  s: string; t: string; c: string; type: string; cm: string; st: DbcatConformStatus; why?: string;
  term?: { name: string; abbr: string; src: 'common' | 'org'; dom: string }; termType?: string; nomap?: boolean; cmHit?: boolean; miss?: string[];
}
export interface DbcatConformResult {
  rows: DbcatConformRow[]; counts: Record<DbcatConformStatus, number>; judged: number; okCommon: number;
  /** org = 전체 사전 기준(공통 + 기관), common = 그중 공통표준 — 분모는 둘 다 판정 수(제외 뺌) */
  rate: { org: number | null; common: number | null };
  tables: Array<{ s: string; t: string; ok: number; n: number; rate: number | null }>;
  rules: DbcatExRules;
}
/**
 * 판의 컬럼 → 표준 · 도메인 다름 · 용어 미등록 · 단어 미등록 · 제외. 같은 영문약어 용어가 둘이면 기관 용어가 먼저.
 * 도메인 물리 타입을 구하지 못하면 ‘도메인 다름 — 도메인 타입을 알 수 없음’(표준으로 세지 않음, C2X-05). 모델이 없는 시스템도 판만으로 진단.
 */
export function dbcatConform(snap: { data: DbcatData }, ex: Partial<DbcatExRules> | null | undefined, dict: DbcatDictInput): DbcatConformResult {
  const rules = dbcatExRules(ex), X = dbcatExMatcher(rules), D = snap.data;
  const terms = new Map<string, DbcatDictInput['terms'][number]>();
  for (const x of dict.terms.slice().sort((a, b) => (a.src === 'org' ? 0 : 1) - (b.src === 'org' ? 0 : 1))) { const a = String(x.abbr ?? '').toUpperCase(); if (a && !terms.has(a)) terms.set(a, x); }
  const words = new Set(dict.words.filter(Boolean).map((w) => String(w).toUpperCase()));
  const tty = new Map(D.tables.map((t) => [t.s + SEP + t.t, t.ty]));
  const rows: DbcatConformRow[] = [], counts: Record<DbcatConformStatus, number> = { ok: 0, dom: 0, term: 0, word: 0, ex: 0 };
  const tab = new Map<string, { s: string; t: string; ok: number; n: number; rate: number | null }>();
  for (const c of D.columns) {
    const ty = tty.get(c.s + SEP + c.t) ?? 'TABLE', C = String(c.c).toUpperCase();
    const r: DbcatConformRow = { s: c.s, t: c.t, c: c.c, type: dbcatTypeText(c), cm: c.cm || '', st: 'ex' };
    const why = X.table(c.t) || (rules.views && ty !== 'TABLE' ? (ty === 'VIEW' ? '뷰' : '구체화 뷰') : '') || X.col(c.c);
    if (why) { r.st = 'ex'; r.why = why; }
    else {
      const term = terms.get(C);
      if (term) {
        const want = term.domType ? dbcatParseType(term.domType) : null, ws = want ? dbcatShape(want.dt, want.len, want.sc) : null, have = dbcatDbShape(c);
        r.term = { name: term.name, abbr: term.abbr, src: term.src, dom: term.dom };
        r.termType = ws ? dbcatShapeText(ws) : '';
        if (!ws) { r.st = 'dom'; r.nomap = true; r.termType = '도메인 타입을 알 수 없음'; }
        else r.st = ws.dt === have.dt && ws.len === have.len && ws.sc === have.sc ? 'ok' : 'dom';
        r.cmHit = !!r.cm && r.cm.replace(/\s/g, '') === String(term.name).replace(/\s/g, '');
      } else {
        const miss = C.split('_').filter(Boolean).filter((p) => !words.has(p));
        r.st = miss.length ? 'word' : 'term';
        if (miss.length) r.miss = miss;
      }
    }
    counts[r.st]++;
    rows.push(r);
    if (r.st !== 'ex') {
      const k = r.s + SEP + r.t;
      if (!tab.has(k)) tab.set(k, { s: r.s, t: r.t, ok: 0, n: 0, rate: null });
      const tb = tab.get(k)!;
      tb.n++;
      if (r.st === 'ok') tb.ok++;
    }
  }
  const judged = counts.ok + counts.dom + counts.term + counts.word;
  const okCommon = rows.filter((r) => r.st === 'ok' && r.term?.src === 'common').length;
  return {
    rows, counts, judged, okCommon, rate: { org: pct(counts.ok, judged), common: pct(okCommon, judged) },
    tables: [...tab.values()].map((t) => ({ ...t, rate: pct(t.ok, t.n) })), rules,
  };
}

// ───────────────────────── 내려받기 글 ─────────────────────────

/** CSV 칸 — 수식으로 읽힐 수 있는 칸(= + - @ 탭 CR로 시작)은 앞에 ' 를 붙여 글자로(C2X-06), 쉼표 · 따옴표 · 줄바꿈은 따옴표로 묶음 */
export function dbcatCsvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
/** 결과 CSV(엑셀용 BOM · CRLF) */
export function dbcatCsv(head: readonly unknown[], rows: ReadonlyArray<readonly unknown[]>): string {
  return '\uFEFF' + [head, ...rows].map((r) => r.map(dbcatCsvCell).join(',')).join('\r\n') + '\r\n';
}

const KIND_TEXT: Readonly<Record<DbcatMatchKind, string>> = { same: '일치', diff: '다름', model: '모델에만', db: 'DB에만', ex: '제외' };
const CONF_TEXT: Readonly<Record<DbcatConformStatus, string>> = { ok: '표준', dom: '도메인 다름', term: '용어 미등록', word: '단어 미등록', ex: '제외' };
/** 모델 비교 결과 CSV — 열: 업무 영역 · 스키마 · 테이블 · 컬럼 · 구분 · 모델 · DB · 다른 항목 · 제외 이유 */
export function dbcatMatchCsv(res: DbcatMatchResult): string {
  return dbcatCsv(['업무 영역', '스키마', '테이블', '컬럼', '구분', '모델', 'DB', '다른 항목', '제외 이유'], res.rows.map((r) => [r.areaName, r.s, r.t, r.c, KIND_TEXT[r.kind], r.mt, r.dt, r.items.join(' · '), r.why ?? '']));
}
/** 표준 준수 결과 CSV — 열: 스키마 · 테이블 · 컬럼 · DB 타입 · 판정 · 표준 용어 · 구분 · 도메인 타입 · 코멘트 · 코멘트 일치 · 없는 단어 · 제외 이유 */
export function dbcatConformCsv(res: DbcatConformResult): string {
  return dbcatCsv(
    ['스키마', '테이블', '컬럼', 'DB 타입', '판정', '표준 용어', '구분', '도메인 타입', '코멘트', '코멘트 일치', '없는 단어', '제외 이유'],
    res.rows.map((r) => [r.s, r.t, r.c, r.type, CONF_TEXT[r.st], r.term ? `${r.term.name}(${r.term.abbr})` : '', r.term ? (r.term.src === 'common' ? '공통' : '기관') : '', r.termType ?? '', r.cm, r.cmHit ? 'Y' : '', (r.miss ?? []).join(' · '), r.why ?? '']),
  );
}
/** 내려받기 파일 이름(BH-db-catalog-049 · 050 · 053) */
export function dbcatFileName(kind: 'match' | 'conform' | 'alter', snapId: string, basis: DbcatBasis = 'conf'): string {
  if (kind === 'alter') return `neodb-alter-${snapId}.sql`;
  return kind === 'match' ? `neodb-model-db-match-${snapId}-${basis}.csv` : `neodb-db-conform-${snapId}.csv`;
}
