/**
 * T-P5-208 DB 카탈로그 C3 — DDL 파일(.sql · .ddl) → 형식 v1 판(12-c3-contract §2 · 목업 assets/dbcat.js dbcatDdlParse).
 * 파서를 새로 만들지 않는다: T-P5-101 자체 파서(parseDdl · ddlParenIssues)를 그대로 부르고, 그 결과를 CSV 읽기(domain dbcatParse)와 같은 모양으로 바꾼다.
 * - 이름(§2-3): 따옴표 이름은 그대로, 따옴표 없는 이름은 DBMS가 접는 대로(Oracle · Tibero 대문자 · PostgreSQL 소문자 · MySQL 그대로).
 *   스키마 없는 이름은 원천 첫 스키마(경고). 원천 스키마 밖 테이블은 빼고 저장(경고), 모두 밖이면 막음.
 * - 타입: NUMBER · NUMERIC · DECIMAL(p, s) → 정밀도 · 소수점(Oracle · Tibero는 NUMBER로), 문자형 (n [BYTE|CHAR]) → 길이 · 단위, 그 밖 인수는 타입 글에.
 * - 이름 없는 제약 <테이블>_PK · _UK n · _FK n(경고), FK 참조 컬럼이 없으면 부모 PK 컬럼.
 * - 막음(§2-4)은 ‘<파일> <줄>행: 이유’ — 파서 오류 줄 + 괄호 짝 · 타입 인수 · 같은 컬럼 두 번 · 파일 사이 같은 테이블 · 스키마 밖 · 100MB · CSV와 함께.
 * 순수 계산(DOM · DB 없음). 화면(210) · 서버(209)가 같은 함수를 쓴다.
 */
import {
  DBCAT_MIXED_FORMAT_WHY, dbcatCounts, dbcatFileFormat, dbcatFingerprint, dbcatSchemaKey, dbcatSizeBlock,
  type DbcatColumn, type DbcatCons, type DbcatData, type DbcatDdlParsed, type DbcatInputFile, type DbcatSourceInput, type DbcatTable, type DdlParsedColumn,
  type DdlParsedTable,
} from '@neodb/domain';
import { ddlParenIssues, parseDdlFiles } from './ddl-parse.js';
import { lowName } from './model-def-check.js';

const SEP = '\u0000';
const NUMT = /^(NUMBER|NUMERIC|DECIMAL|DEC)$/;
const CHART = /^(VARCHAR2|NVARCHAR2|VARCHAR|NVARCHAR|CHAR|NCHAR|CHARACTER VARYING|CHARACTER|RAW|VARBINARY|BINARY|BIT VARYING|BIT)$/;
const INT = /^[+-]?\d+$/;
const STR = /^'(?:[^']|'')*'$/;

/** 따옴표(' · " · `) 밖 · 괄호 밖의 쉼표로 나눈다 — 빈 칸도 남긴다(NUMBER(10,) 검사) */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  let dep = 0, q = '', cur = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i]!;
    if (q) { cur += c; if (c === q) { if (q === "'" && s[i + 1] === "'") { cur += "'"; i += 1; } else q = ''; } continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue; }
    if (c === '(') dep += 1;
    else if (c === ')') dep -= 1;
    if (c === ',' && dep === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** 타입 원문 → 바탕 이름 · 첫 괄호 인수 · 괄호 뒤 낱말(따옴표 안 괄호는 건너뜀) */
function typeParts(text: string): { nm: string; args: string[] | null; tail: string } {
  const open = text.indexOf('(');
  const up = (x: string) => x.toUpperCase().replace(/\s+/g, ' ').trim();
  if (open < 0) return { nm: up(text), args: null, tail: '' };
  let dep = 0, q = '', close = -1;
  for (let i = open; i < text.length; i += 1) {
    const c = text[i]!;
    if (q) { if (c === q) { if (q === "'" && text[i + 1] === "'") i += 1; else q = ''; } continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '(') dep += 1;
    else if (c === ')') { dep -= 1; if (dep === 0) { close = i; break; } }
  }
  const inner = text.slice(open + 1, close < 0 ? text.length : close);
  return { nm: up(text.slice(0, open)), args: inner.trim() === '' ? [] : splitArgs(inner), tail: close < 0 ? '' : up(text.slice(close + 1)) };
}

/** 타입 인수를 읽을 수 없는 이유(§2-4) — 없으면 null(목업 colOf와 같은 규칙) */
function typeArgsWhy(nm: string, args: string[] | null): string | null {
  if (args == null) return null;
  if (!args.length) return '괄호 안이 비었습니다';
  if (args.some((x) => !x)) return '빈 인수가 있습니다';
  const a0 = args[0]!;
  if (NUMT.test(nm)) return args.length > 2 || (a0 !== '*' && !INT.test(a0)) || (args[1] != null && !INT.test(args[1])) ? '정밀도 · 소수점은 정수여야 합니다' : null;
  if (CHART.test(nm)) return args.length > 1 || !/^\d+\s*(BYTE|CHAR)?$/i.test(a0) ? '길이는 정수(필요하면 BYTE · CHAR)여야 합니다' : null;
  return args.some((x) => !INT.test(x) && !STR.test(x)) ? '인수는 정수나 따옴표 글이어야 합니다' : null;
}

interface TableAt { tb: DbcatTable; file: string; line: number; src: DdlParsedTable; colOf: Map<string, string> }
interface FkTodo { child: TableAt; k: string; cols: string[]; rs: string; rt: string; refCols: string[] | null; dr: string }

/**
 * DDL 파일들 → 형식 v1 판(저장하지 않는다). 결과 모양은 domain dbcatParse와 같고 method = 'ddl', kinds.ddl = 파일 이름.
 * 막음(blocks)이 있으면 ok=false — 화면은 [판으로 저장] 흐림, 서버 판 저장은 422 DBCAT_DDL_INVALID(detail.blocks).
 */
export function dbcatDdlParse(files: readonly DbcatInputFile[], src: DbcatSourceInput): DbcatDdlParsed {
  const blocks: string[] = [];
  const W = new Map<string, { n: number | null; s: string[]; tot: number }>();
  const warn = (k: string, n: number | null, samples: readonly string[]) => {
    let w = W.get(k);
    if (!w) { w = { n: 0, s: [], tot: 0 }; W.set(k, w); }
    w.n = n == null ? null : (w.n ?? 0) + n;
    for (const x of samples) { w.tot += 1; if (w.s.length < 5) w.s.push(x); }
  };
  const bind = { src: src.id, sch: src.schemas.join('|'), fingerprint: dbcatFingerprint(src) };
  const done = (data: DbcatData): DbcatDdlParsed => ({
    ok: !blocks.length, blocks,
    warns: [...W.entries()].map(([k, w]) => ({ k, n: w.n, sample: w.s.join(', ') + (w.tot > 5 ? ` 외 ${w.tot - 5}` : '') })),
    data, counts: dbcatCounts(data), kinds: { ddl: files.map((x) => x.name).join(', ') }, bind, method: 'ddl',
  });
  const empty: DbcatData = { tables: [], columns: [], cons: [] };
  if (!files.length) { blocks.push('파일을 고르세요'); return done(empty); }
  const sizeBlock = dbcatSizeBlock(files.reduce((n, x) => n + (x.size || 0), 0));
  if (sizeBlock) { blocks.push(sizeBlock); return done(empty); }
  if (files.some((x) => dbcatFileFormat(x.name) !== 'ddl')) { blocks.push(DBCAT_MIXED_FORMAT_WHY); return done(empty); }

  const dbms = src.dbms;
  const sch0 = src.schemas[0] ?? '';
  const schSet = new Set(src.schemas.map((x) => dbcatSchemaKey(dbms, x)));
  // 이름(§2-3): 파서가 따옴표 없는 이름을 DBMS가 접는 대로 접어 준다(foldNames) — 여기서는 다시 접지 않고 접은 철자로 비교한다.
  // MySQL은 접지 않고 대소문자 무시로 비교(파서와 같은 규칙).
  const nk = dbms === 'MySQL' ? lowName : (x: string) => x;
  const T = new Map<string, TableAt>();
  const byKey = new Map<string, TableAt>(); // 스키마 · 이름 비교 열쇠 → 판 테이블
  const C: DbcatColumn[] = [];
  const K: DbcatCons[] = [];
  const FK: FkTodo[] = [];
  let noSch = 0;
  const anon: string[] = [], idx: string[] = [], chk: string[] = [], unk: string[] = [], altMiss: string[] = [], cmMiss: string[] = [], refMiss: string[] = [], colMiss: string[] = [], fkCnt: string[] = [];
  const tKey = (s: string, t: string) => nk(s) + SEP + nk(t);
  const at = (file: string, line: number) => `${file} ${line}행`;

  // 업로드 전체를 한 번에 읽는다(§2-1 · §2-2 — ALTER · COMMENT가 다른 파일에 있어도 대상 테이블을 찾음). 줄 번호는 파일별.
  const srcs: Array<{ name: string; text: string }> = [];
  const parensOf = new Map<string, ReturnType<typeof ddlParenIssues>>();
  for (const file of files) {
    if (file.err) { blocks.push(`${file.name}: 읽지 못했습니다 — ${file.err}`); continue; }
    const text = file.text ?? '';
    const parens = ddlParenIssues(text, dbms);
    for (const p of parens) blocks.push(`${at(file.name, p.line)}: 괄호가 맞지 않습니다(${p.why}) — ${p.head}`);
    parensOf.set(file.name, parens);
    srcs.push({ name: file.name, text });
  }
  const inParen = (file: string, line: number) => (parensOf.get(file) ?? []).some((p) => line >= p.from && line <= p.to);
  const r = parseDdlFiles(srcs, dbms, { foldNames: true, ...(sch0 ? { defaultSchema: sch0 } : {}) }); // 스키마 생략 = 원천 첫 스키마(TP5208-02)
  for (const n of r.notes) {
    const atN = (line: number) => at(n.file, line);
    if (n.lv === 'err') {
      if (n.code === 'DDL_NO_TABLE') continue; // 전체에 테이블이 없을 때만 한 번 막는다(아래)
      if (n.code === 'DDL_SYNTAX' && inParen(n.file, n.line)) continue; // 같은 문장의 괄호 문제로 이미 막음
      const ff = n.params.firstFile;
      if (n.code === 'DDL_DUP_TABLE' && ff != null && ff !== n.file) blocks.push(`${atN(n.line)}: 같은 테이블 ${String(n.params.table)}을(를) 두 번 만듭니다 — ${at(String(ff), Number(n.params.first))}`);
      else blocks.push(`${atN(n.line)}: ${n.msg}`);
      continue;
    }
    const what = String(n.params.what ?? '');
    if (n.code === 'DDL_UNKNOWN_STATEMENT') unk.push(`${atN(n.line)} ${n.head.split(' ').slice(0, 3).join(' ')}`);
    else if (n.code === 'DDL_UNSUPPORTED') (what.includes('인덱스') ? idx : unk).push(`${atN(n.line)} ${what}`);
    else if (n.code === 'DDL_TARGET_MISSING') {
      const tgt = `${atN(n.line)} ${String(n.params.table ?? '')}`;
      if (what.startsWith('COMMENT')) cmMiss.push(tgt);
      else if (what.startsWith('FOREIGN KEY')) refMiss.push(tgt);
      else if (what.includes('INDEX')) idx.push(tgt);
      else altMiss.push(tgt);
    } else if (n.code === 'DDL_COLUMN_MISSING') colMiss.push(`${atN(n.line)} ${String(n.params.table ?? '')}.${String(n.params.column ?? '')}`);
    else if (n.code === 'DDL_FK_COLS_MISMATCH') fkCnt.push(`${atN(n.line)} ${String(n.params.table ?? '')}`);
  }
  for (const ix of r.indexes) idx.push(`${at(ix.file ?? '', ix.line)} ${ix.table}`);

  { // 테이블 → 판 행(파일 순 → 줄 순)
    for (const t of r.tables) {
      const atT = (line: number) => at(t.file, line);
      const s = t.schema != null ? t.schema : (noSch += 1, sch0);
      const tn = t.name;
      const key = tKey(s, tn);
      const prev = T.get(key);
      if (prev) { blocks.push(`${atT(t.line)}: 같은 테이블 ${tn}을(를) 두 번 만듭니다 — ${prev.file} ${prev.line}행`); continue; }
      const tb: DbcatTable = { s, t: tn, ty: 'TABLE', cm: t.comment ?? '', rows: null, an: '', pt: t.partitioned ? 'Y' : 'N' };
      const rec: TableAt = { tb, file: t.file, line: t.line, src: t, colOf: new Map() };
      T.set(key, rec);
      byKey.set(key, rec);
      t.columns.forEach((c: DdlParsedColumn, ci: number) => {
        const cn = c.name;
        // 같은 컬럼 두 번 — 테이블별 집합(F-1643)
        if (rec.colOf.has(nk(cn))) { blocks.push(`${atT(c.line)}: ${tn}에 같은 컬럼 ${cn}가 두 번 있습니다`); return; }
        if (!c.type || !c.typeText) { blocks.push(`${atT(c.line)}: ${tn}.${cn}의 타입을 읽을 수 없습니다`); return; }
        const { nm, args, tail } = typeParts(c.typeText);
        const why = typeArgsWhy(nm, args);
        if (why) { blocks.push(`${atT(c.line)}: ${tn}.${cn}의 타입을 읽을 수 없습니다 — ${c.typeText} · ${why}`); return; }
        rec.colOf.set(nk(cn), cn);
        const o: DbcatColumn = { s, t: tn, i: ci + 1, c: cn, dt: c.type, len: null, cu: '', p: null, sc: null, nl: c.notNull || c.pk ? 'N' : 'Y', df: c.defaultValue ?? '', cm: c.comment ?? '' };
        const a0 = args?.[0];
        if (NUMT.test(nm)) {
          o.dt = dbms === 'Oracle' || dbms === 'Tibero' ? 'NUMBER' : nm === 'DEC' ? 'DECIMAL' : nm;
          if (a0 && a0 !== '*') o.p = Number(a0);
          if (args?.[1] != null) o.sc = Number(args[1]);
        } else if (CHART.test(nm)) {
          o.dt = nm + (tail ? ` ${tail}` : '');
          const m = /^(\d+)\s*(BYTE|CHAR)?$/i.exec(a0 ?? '');
          if (m) { o.len = Number(m[1]); o.cu = m[2] ? (m[2].toUpperCase() === 'CHAR' ? 'C' : 'B') : /CHAR/.test(nm) && dbms !== 'PostgreSQL' && dbms !== 'MySQL' ? 'B' : ''; }
        } else if (args && args.length) o.dt = `${nm}(${args.join(',')})${tail ? ` ${tail}` : ''}`;
        C.push(o);
      });
      // 제약 이름 · 컬럼도 파서가 접은 철자 그대로(따옴표 "CamelKey"는 그대로) — 컬럼은 이 테이블의 철자로 맞춘다
      const colName = (x: string) => rec.colOf.get(nk(x)) ?? x;
      const seq = { U: 0, R: 0 };
      if (t.pk) {
        const k = t.pk.name ?? `${tn}_PK`;
        if (!t.pk.name) anon.push(`${tn}.${k}`);
        t.pk.cols.forEach((c, i) => K.push({ s, t: tn, k, ty: 'P', c: colName(c), pos: i + 1, rs: '', rt: '', rc: '', dr: '' }));
      }
      for (const u of t.uniques) {
        seq.U += 1;
        const k = u.name ?? `${tn}_UK${seq.U}`;
        if (!u.name) anon.push(`${tn}.${k}`);
        u.cols.forEach((c, i) => K.push({ s, t: tn, k, ty: 'U', c: colName(c), pos: i + 1, rs: '', rt: '', rc: '', dr: '' }));
      }
      for (const ck of t.checks) chk.push(`${tn} ${at((ck as { file?: string }).file ?? t.file, ck.line)}`);
      for (const fk of t.fks) {
        seq.R += 1;
        const k = fk.name ?? `${tn}_FK${seq.R}`;
        if (!fk.name) anon.push(`${tn}.${k}`);
        if (fk.refSchema == null) noSch += 1;
        FK.push({
          child: rec, k, cols: fk.cols.map(colName), rs: fk.refSchema ?? sch0, rt: fk.refTable,
          refCols: fk.refCols, dr: fk.onDelete ? fk.onDelete.toUpperCase().replace(/\s+/g, ' ') : 'NO ACTION',
        });
      }
    }
  }
  // FK — 부모는 업로드 전체에서 접은 이름(DBMS 규칙)으로 찾고, 참조 컬럼이 없으면 부모 PK 컬럼
  for (const f of FK) {
    const parent = byKey.get(tKey(f.rs, f.rt));
    const rt = parent ? parent.tb.t : f.rt;
    const rs = parent ? parent.tb.s : f.rs;
    const rc = f.refCols
      ? f.refCols.map((x) => parent?.colOf.get(nk(x)) ?? x)
      : K.filter((x) => parent && x.s === parent.tb.s && x.t === parent.tb.t && x.ty === 'P').sort((a, b) => a.pos - b.pos).map((x) => x.c);
    f.cols.forEach((c, i) => K.push({ s: f.child.tb.s, t: f.child.tb.t, k: f.k, ty: 'R', c, pos: i + 1, rs, rt, rc: rc[i] ?? '', dr: f.dr }));
  }
  if (!T.size && !blocks.length) blocks.push('CREATE TABLE 문이 없습니다 — 테이블 정의(DDL) 파일인지 확인하세요');
  // 원천 스키마 밖(CSV와 같은 규칙)
  const inS = (s: string) => schSet.has(dbcatSchemaKey(dbms, s));
  const all = [...T.values()].map((x) => x.tb);
  const outT = all.filter((x) => !inS(x.s));
  if (outT.length) warn('원천 스키마 밖 테이블(빼고 저장)', outT.length, outT.map((x) => `${x.s}.${x.t}`));
  const tables = all.filter((x) => inS(x.s));
  const keep = new Set(tables.map((x) => x.s + SEP + x.t));
  const columns = C.filter((x) => keep.has(x.s + SEP + x.t));
  const cons = K.filter((x) => keep.has(x.s + SEP + x.t));
  if (T.size && !tables.length && !blocks.length) blocks.push(`저장할 테이블이 없습니다 — 모든 테이블이 원천 스키마(${src.schemas.join(', ')}) 밖입니다`);
  if (noSch) warn(`스키마 없는 이름 — 원천 첫 스키마 ${sch0}(으)로 봄`, noSch, []);
  if (anon.length) warn('이름 없는 제약 — 이름을 붙여 저장(<테이블>_PK · _UK n · _FK n)', anon.length, anon);
  if (idx.length) warn('CREATE INDEX · 인덱스 정의(카탈로그 형식에 인덱스가 없어 넣지 않음)', idx.length, idx);
  if (chk.length) warn('CHECK 제약(컬럼을 정할 수 없어 넣지 않음)', chk.length, chk);
  if (unk.length) warn('읽지 않은 문장(넣지 않음 — 뷰 · 시퀀스 · 권한 등)', unk.length, unk);
  if (altMiss.length) warn('없는 테이블에 대한 ALTER(넣지 않음)', altMiss.length, altMiss);
  if (cmMiss.length) warn('대상이 없는 COMMENT(넣지 않음)', cmMiss.length, cmMiss);
  if (colMiss.length) warn('없는 컬럼에 대한 문장(넣지 않음)', colMiss.length, colMiss);
  if (refMiss.length) warn('참조 테이블이 이 DDL에 없는 FK(스키마를 적은 참조 — 넣지 않음)', refMiss.length, refMiss);
  if (fkCnt.length) warn('참조 컬럼 수가 FK 컬럼 수와 다른 FK(참조 컬럼 일부 빔)', fkCnt.length, fkCnt);
  warn('DDL에는 행 수 · 통계가 없습니다(행 수 칸은 비어 있음)', null, [files.map((x) => x.name).join(', ')]);
  const pkT = new Set(cons.filter((x) => x.ty === 'P').map((x) => x.s + SEP + x.t));
  const noPk = tables.filter((x) => !pkT.has(x.s + SEP + x.t)).map((x) => x.t);
  if (noPk.length) warn('PK 없는 테이블', noPk.length, noPk);
  const fkBad = [...new Set(cons.filter((x) => x.ty === 'R' && inS(x.rs) && !keep.has(x.rs + SEP + x.rt)).map((x) => `${x.k} → ${x.rt}`))];
  if (fkBad.length) warn('참조 테이블이 이 DDL에 없는 FK', fkBad.length, fkBad);
  const noCm = tables.filter((x) => !x.cm).map((x) => x.t);
  if (noCm.length) warn('코멘트 없는 테이블', noCm.length, noCm);
  return done({ tables, columns, cons });
}
