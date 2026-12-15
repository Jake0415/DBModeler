/**
 * T-P5-101 DDL 파서(D-159 ③ — 의존성 없는 자체 파서). Oracle · Tibero(Oracle 호환) · PostgreSQL · MySQL.
 * 읽는 것: CREATE TABLE(컬럼 · 타입 · 길이 · NULL · DEFAULT · 인라인 제약) · 표 수준 제약(PK · FK · UNIQUE · CHECK) ·
 * ALTER TABLE … ADD [CONSTRAINT] 제약 · COMMENT ON TABLE/COLUMN(MySQL은 COMMENT 절) · CREATE INDEX(MySQL은 표 안 KEY/INDEX도).
 * 모르는 문장은 경고 줄(줄 번호 · 문장 앞부분), 문법 오류는 오류 줄 — 오류가 난 문장만 빼고 계속 읽는다(목업 import.html preview).
 * 프런트(104) · 서버(102) · C3(208)가 같은 함수를 쓴다. 순수 계산(DOM · DB 없음).
 *
 * checkDdl = 파서 결과를 엑셀 정의서와 같은 검사(checkModelDef)에 넣어 같은 초안 · 문제를 만든다(W-1 · S-20 ‘엑셀과 같은 규칙’) —
 * 문제 행 번호는 DDL 줄 번호로 바꿔 돌려준다.
 */
import { DDL_LIMITS, DDL_NOTE_CODES, DDL_SHEET, MODEL_DEF_HEADER_SPEC, ddlLogical, ddlNoteMsg } from '@neodb/domain';
import type {
  DdlDialect, DdlNote, DdlNoteCode, DdlNoteParams, DdlParseResult, DdlParsedColumn, DdlParsedFk, DdlParsedIndex, DdlParsedKey, DdlParsedTable,
  ModelDefDraft,
} from '@neodb/domain';
import { checkModelDef, lowName, makeIssue, type ModelDefIssue, type SheetRows } from './model-def-check.js';

// ---- 1. 낱말 나누기

type TokType = 'id' | 'qid' | 'str' | 'num' | 'p' | 'end';
interface Tok {
  t: TokType;
  /** id = 원문, qid · str = 벗긴 값, p = 글자 */
  v: string;
  s: number;
  e: number;
  line: number;
  /** 같은 줄 뒤 `--` 주석(목업: 컬럼 줄 뒤 한글명) */
  trail?: string;
  /** Oracle · Tibero 줄 하나에 `/`만 있음 — 문장 끝(PL/SQL 블록 끝) */
  slash?: boolean;
}

interface LexError { line: number; what: string }

const ID_START = /[\p{L}_]/u;
const ID_PART = /[\p{L}\p{N}_$#]/u;

function lex(src: string, dialect: DdlDialect): { toks: Tok[]; err: LexError | null } {
  const toks: Tok[] = [];
  const n = src.length;
  const my = dialect === 'MySQL', pg = dialect === 'PostgreSQL', ora = dialect === 'Oracle' || dialect === 'Tibero';
  let i = 0, line = 1, delim = ';';
  let lineStart = true; // 이 줄에 아직 토큰이 없음
  const push = (tk: Tok) => { toks.push(tk); lineStart = false; };
  const lastSig = () => toks[toks.length - 1];
  const nl = () => { line += 1; lineStart = true; };
  while (i < n) {
    const c = src[i]!;
    if (c === '\n') { nl(); i += 1; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v' || c === ' ' || c === '﻿') { i += 1; continue; }
    // MySQL DELIMITER 지시(줄 맨 앞)
    if (my && lineStart && /^delimiter[ \t]/i.test(src.slice(i, i + 10))) {
      const end = src.indexOf('\n', i);
      const rest = src.slice(i + 9, end < 0 ? n : end).trim();
      if (rest) delim = rest;
      i = end < 0 ? n : end;
      continue;
    }
    if (delim !== ';' && src.startsWith(delim, i)) { push({ t: 'end', v: delim, s: i, e: i + delim.length, line }); i += delim.length; continue; }
    // 줄 주석
    if ((c === '-' && src[i + 1] === '-') || (my && c === '#')) {
      const end = src.indexOf('\n', i);
      const text = src.slice(i + (c === '#' ? 1 : 2), end < 0 ? n : end).trim();
      const last = lastSig();
      if (last && last.line === line && text && last.trail === undefined) last.trail = text;
      i = end < 0 ? n : end;
      continue;
    }
    // 여러 줄 주석
    if (c === '/' && src[i + 1] === '*') {
      const start = line;
      const end = src.indexOf('*/', i + 2);
      if (end < 0) return { toks, err: { line: start, what: '여러 줄 주석' } };
      for (let k = i; k < end; k += 1) if (src[k] === '\n') nl();
      i = end + 2;
      continue;
    }
    // Oracle · Tibero 줄에 `/` 하나
    if (ora && c === '/' && lineStart) {
      const end = src.indexOf('\n', i);
      if (src.slice(i + 1, end < 0 ? n : end).trim() === '') { push({ t: 'end', v: '/', s: i, e: i + 1, line, slash: true }); i += 1; continue; }
    }
    // 문자열(N'…' · E'…' 앞 글자 포함)
    if (c === "'" || ((c === 'N' || c === 'n' || c === 'E' || c === 'e') && src[i + 1] === "'" && !(toks.length && lastSig()!.e === i))) {
      const start = line, s = i;
      i += c === "'" ? 1 : 2;
      let v = '';
      for (;;) {
        if (i >= n) return { toks, err: { line: start, what: '문자열' } };
        const d = src[i]!;
        if (d === "'" && src[i + 1] === "'") { v += "'"; i += 2; continue; }
        if (d === "'") { i += 1; break; }
        if (my && d === '\\' && i + 1 < n) { v += src[i + 1]; i += 2; continue; }
        if (d === '\n') nl();
        v += d;
        i += 1;
      }
      toks.push({ t: 'str', v, s, e: i, line: start });
      lineStart = false;
      continue;
    }
    // 따옴표 식별자
    if (c === '"' || c === '`') {
      const start = line, s = i;
      i += 1;
      let v = '';
      for (;;) {
        if (i >= n) return { toks, err: { line: start, what: c === '"' ? '따옴표 식별자' : '역따옴표 식별자' } };
        const d = src[i]!;
        if (d === c && src[i + 1] === c) { v += c; i += 2; continue; }
        if (d === c) { i += 1; break; }
        if (d === '\n') nl();
        v += d;
        i += 1;
      }
      toks.push({ t: 'qid', v, s, e: i, line: start });
      lineStart = false;
      continue;
    }
    // PostgreSQL 달러 따옴표 $$ · $tag$
    if (pg && c === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(src.slice(i, i + 64));
      if (m) {
        const tag = m[0], start = line, s = i;
        const end = src.indexOf(tag, i + tag.length);
        if (end < 0) return { toks, err: { line: start, what: '달러 따옴표 문자열' } };
        for (let k = i; k < end; k += 1) if (src[k] === '\n') nl();
        toks.push({ t: 'str', v: src.slice(i + tag.length, end), s, e: end + tag.length, line: start });
        lineStart = false;
        i = end + tag.length;
        continue;
      }
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^[0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?|^[0-9]+\.?/.exec(src.slice(i, i + 64))!;
      push({ t: 'num', v: m[0], s: i, e: i + m[0].length, line });
      i += m[0].length;
      continue;
    }
    if (ID_START.test(c)) {
      let j = i + 1;
      while (j < n && ID_PART.test(src[j]!)) j += 1;
      push({ t: 'id', v: src.slice(i, j), s: i, e: j, line });
      i = j;
      continue;
    }
    if (c === ';' && delim === ';') { push({ t: 'end', v: ';', s: i, e: i + 1, line }); i += 1; continue; }
    push({ t: 'p', v: c, s: i, e: i + 1, line });
    i += 1;
  }
  return { toks, err: null };
}

// ---- 2. 문장 나누기

interface Stmt { toks: Tok[]; line: number; s: number; e: number; endTok: Tok | null }

const kw = (t: Tok | undefined, ...ws: string[]): boolean => !!t && t.t === 'id' && ws.includes(t.v.toUpperCase());
const BLOCK_KINDS = ['PROCEDURE', 'FUNCTION', 'TRIGGER', 'PACKAGE', 'TYPE', 'EVENT', 'LIBRARY', 'JAVA'];

/** PL/SQL 블록(Oracle · Tibero: CREATE [OR REPLACE] [EDITIONABLE] PROCEDURE … · BEGIN · DECLARE) — `/` 줄까지 한 문장 */
function isOraBlock(ts: Tok[]): boolean {
  if (kw(ts[0], 'BEGIN', 'DECLARE')) return true;
  if (!kw(ts[0], 'CREATE')) return false;
  for (let k = 1; k < Math.min(ts.length, 6); k += 1) {
    if (kw(ts[k], ...BLOCK_KINDS)) return true;
    if (!kw(ts[k], 'OR', 'REPLACE', 'EDITIONABLE', 'NONEDITIONABLE', 'AND', 'COMPILE', 'RESOLVE', 'NOFORCE', 'FORCE')) return false;
  }
  return false;
}

function splitStatements(toks: Tok[], dialect: DdlDialect): Stmt[] {
  const out: Stmt[] = [];
  const ora = dialect === 'Oracle' || dialect === 'Tibero';
  let cur: Tok[] = [];
  const flush = (end: Tok | null) => {
    if (cur.length) out.push({ toks: cur, line: cur[0]!.line, s: cur[0]!.s, e: cur[cur.length - 1]!.e, endTok: end });
    cur = [];
  };
  for (const tk of toks) {
    if (tk.t !== 'end') { cur.push(tk); continue; }
    if (ora && !tk.slash && cur.length && isOraBlock(cur)) { cur.push({ ...tk, t: 'p' }); continue; }
    flush(tk);
  }
  flush(null);
  return out;
}

// ---- 3. 문장 읽기

class SyntaxErr extends Error {
  constructor(readonly line: number, readonly expected: string, readonly got: string) { super(`${expected} / ${got}`); }
}

class Cur {
  i = 0;
  constructor(readonly ts: Tok[], readonly endLine: number) {}
  peek(k = 0): Tok | undefined { return this.ts[this.i + k]; }
  next(): Tok | undefined { const t = this.ts[this.i]; if (t) this.i += 1; return t; }
  done(): boolean { return this.i >= this.ts.length; }
  isP(v: string, k = 0): boolean { const t = this.peek(k); return !!t && t.t === 'p' && t.v === v; }
  isKw(...ws: string[]): boolean { return kw(this.peek(), ...ws); }
  /** 낱말들이 차례로 있으면 먹고 true */
  eatKw(...ws: string[]): boolean {
    for (let k = 0; k < ws.length; k += 1) if (!kw(this.peek(k), ws[k]!)) return false;
    this.i += ws.length;
    return true;
  }
  eatP(v: string): boolean { if (this.isP(v)) { this.i += 1; return true; } return false; }
  fail(expected: string): never {
    const t = this.peek();
    throw new SyntaxErr(t ? t.line : this.endLine, expected, t ? (t.t === 'str' ? `'${t.v}'` : t.t === 'qid' ? `"${t.v}"` : t.v) : '문장 끝');
  }
  expectP(v: string): Tok { const t = this.peek(); if (!this.eatP(v)) this.fail(`‘${v}’`); return t!; }
  expectKw(w: string): void { if (!this.eatKw(w)) this.fail(w); }
  ident(what: string): Tok {
    const t = this.peek();
    if (!t || (t.t !== 'id' && t.t !== 'qid')) this.fail(what);
    this.i += 1;
    return t;
  }
  /** a.b.c — 각 부분 */
  name(what: string): Tok[] {
    const parts = [this.ident(what)];
    while (this.isP('.') && this.peek(1) && (this.peek(1)!.t === 'id' || this.peek(1)!.t === 'qid')) { this.i += 1; parts.push(this.next()!); }
    return parts;
  }
  /** 괄호 묶음 하나를 건너뛴다(여는 괄호에서 시작) — 닫는 괄호 토큰을 돌려준다 */
  skipGroup(): Tok {
    const open = this.expectP('(');
    let depth = 1;
    for (;;) {
      const t = this.next();
      if (!t) throw new SyntaxErr(this.endLine, '‘)’', '문장 끝');
      if (t.t === 'p' && t.v === '(') depth += 1;
      else if (t.t === 'p' && t.v === ')') { depth -= 1; if (depth === 0) return t; }
      void open;
    }
  }
  /** 깊이 0에서 ‘,’ 또는 ‘)’ 앞까지 건너뜀 */
  skipItem(): void {
    while (!this.done() && !this.isP(',') && !this.isP(')')) {
      if (this.isP('(')) this.skipGroup();
      else this.i += 1;
    }
  }
}

interface Pending {
  kind: 'pk' | 'unique' | 'fk' | 'check' | 'comment_table' | 'comment_column' | 'index';
  what: string;
  table: string;
  schema: string | null;
  column?: string;
  key?: DdlParsedKey;
  fk?: DdlParsedFk;
  check?: { name: string | null; expr: string; line: number };
  text?: string;
  index?: DdlParsedIndex;
  line: number;
  head: string;
}

/** 컬럼 옵션 · 타입이 끝나는 낱말 */
const COL_OPT = new Set([
  'NOT', 'NULL', 'DEFAULT', 'CONSTRAINT', 'PRIMARY', 'UNIQUE', 'REFERENCES', 'CHECK', 'COMMENT', 'AUTO_INCREMENT', 'GENERATED', 'COLLATE', 'IDENTITY',
  'ENABLE', 'DISABLE', 'ON', 'AS', 'VISIBLE', 'INVISIBLE', 'ENCRYPT', 'SORT', 'KEY', 'NOVALIDATE', 'VALIDATE', 'USING', 'CHARSET', 'SERIAL', 'STORAGE',
  'COLUMN_FORMAT', 'SRID', 'DEFERRABLE', 'INITIALLY',
]);
const TABLE_ITEM = new Set(['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'KEY', 'INDEX', 'FULLTEXT', 'SPATIAL', 'LIKE', 'EXCLUDE', 'PERIOD', 'SUPPLEMENTAL']);

interface Ctx {
  src: string;
  dialect: DdlDialect;
  notes: DdlNote[];
  tables: DdlParsedTable[];
  pending: Pending[];
}

const headOf = (src: string, st: Stmt): string => {
  const t = src.slice(st.s, st.e).replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > DDL_LIMITS.headChars ? `${t.slice(0, DDL_LIMITS.headChars)}…` : t;
};

function note(ctx: Ctx, line: number, code: DdlNoteCode, head: string, params: DdlNoteParams = {}): void {
  ctx.notes.push({ line, code, lv: DDL_NOTE_CODES[code].lv, head, params, msg: ddlNoteMsg(code, params) });
}

const tname = (parts: Tok[]): { schema: string | null; name: string } => ({ schema: parts.length > 1 ? parts[parts.length - 2]!.v : null, name: parts[parts.length - 1]!.v });

/** (a, b DESC, c(10)) — 컬럼 이름만 */
function colList(c: Cur): string[] {
  c.expectP('(');
  const cols: string[] = [];
  for (;;) {
    const t = c.peek();
    if (t && (t.t === 'id' || t.t === 'qid')) cols.push(c.next()!.v);
    else if (c.isP('(')) c.skipGroup(); // 식 인덱스 — 이름 없음
    else c.fail('컬럼 이름');
    c.skipItem();
    if (c.eatP(',')) continue;
    c.expectP(')');
    return cols;
  }
}

/** 원문 조각(시작 토큰 ~ 끝 토큰) */
const slice = (src: string, a: Tok, b: Tok): string => src.slice(a.s, b.e);

/** REFERENCES t [(cols)] [ON DELETE x] [ON UPDATE x] [MATCH …] [DEFERRABLE …] */
function references(c: Cur, cols: string[], name: string | null, line: number): DdlParsedFk {
  c.expectKw('REFERENCES');
  const rt = tname(c.name('참조 테이블 이름'));
  const refCols = c.isP('(') ? colList(c) : null;
  let onDelete: string | null = null;
  for (;;) {
    if (c.eatKw('ON', 'DELETE')) onDelete = refAction(c);
    else if (c.eatKw('ON', 'UPDATE')) refAction(c);
    else if (c.isKw('MATCH', 'DEFERRABLE', 'NOT', 'INITIALLY', 'ENABLE', 'DISABLE', 'VALIDATE', 'NOVALIDATE', 'RELY', 'NORELY')) c.next();
    else break;
  }
  return { name, cols, refSchema: rt.schema, refTable: rt.name, refCols, onDelete, line };
}
function refAction(c: Cur): string {
  const words: string[] = [];
  while (c.isKw('CASCADE', 'SET', 'NULL', 'DEFAULT', 'RESTRICT', 'NO', 'ACTION')) {
    words.push(c.next()!.v.toUpperCase());
    if (words[0] !== 'SET' && words[0] !== 'NO') break;
    if (words.length === 2) break;
  }
  if (!words.length) c.fail('참조 동작(CASCADE · SET NULL · RESTRICT · NO ACTION)');
  return words.join(' ');
}

interface Constraint { kind: 'pk' | 'unique' | 'fk' | 'check' | 'index'; key?: DdlParsedKey; fk?: DdlParsedFk; check?: { name: string | null; expr: string; line: number }; index?: { name: string | null; cols: string[]; line: number } }

/** 표 수준 제약 하나(CONSTRAINT 이름 뒤 또는 PRIMARY/UNIQUE/FOREIGN/CHECK/KEY/INDEX에서) — 남은 옵션은 건너뛴다 */
function tableConstraint(ctx: Ctx, c: Cur): Constraint {
  let name: string | null = null;
  const first = c.peek()!;
  if (c.eatKw('CONSTRAINT')) {
    if (!c.isKw('PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK')) name = c.ident('제약 이름').v;
  }
  const line = first.line;
  let out: Constraint;
  if (c.eatKw('PRIMARY')) {
    c.expectKw('KEY');
    if (c.isKw('USING')) { c.next(); c.next(); }
    out = { kind: 'pk', key: { name, cols: colList(c), line } };
  } else if (c.eatKw('UNIQUE')) {
    if (c.isKw('KEY', 'INDEX')) c.next();
    if (!c.isP('(') && !c.isKw('USING')) { const n = c.ident('‘(’').v; name = name ?? n; }
    if (c.isKw('USING')) { c.next(); c.next(); }
    out = { kind: 'unique', key: { name, cols: colList(c), line } };
  } else if (c.eatKw('FOREIGN')) {
    c.expectKw('KEY');
    if (!c.isP('(')) { const n = c.ident('‘(’').v; name = name ?? n; }
    const cols = colList(c);
    out = { kind: 'fk', fk: references(c, cols, name, line) };
  } else if (c.eatKw('CHECK')) {
    const open = c.peek();
    const close = c.skipGroup();
    out = { kind: 'check', check: { name, expr: slice(ctx.src, c.ts[c.ts.indexOf(open!) + 1]!, c.ts[c.ts.indexOf(close) - 1]!).trim(), line } };
  } else if (c.isKw('KEY', 'INDEX', 'FULLTEXT', 'SPATIAL')) {
    if (c.isKw('FULLTEXT', 'SPATIAL')) c.next();
    if (c.isKw('KEY', 'INDEX')) c.next();
    let iname: string | null = null;
    if (!c.isP('(') && !c.isKw('USING')) iname = c.ident('‘(’').v;
    if (c.isKw('USING')) { c.next(); c.next(); }
    out = { kind: 'index', index: { name: iname, cols: colList(c), line } };
  } else c.fail('제약(PRIMARY KEY · UNIQUE · FOREIGN KEY · CHECK)');
  c.skipItem();
  return out;
}

/** 타입: 낱말들 + 괄호 묶음 하나(+ 배열 []) */
function columnType(ctx: Ctx, c: Cur): Pick<DdlParsedColumn, 'type' | 'typeText' | 'len' | 'scale'> {
  const words: string[] = [];
  let first: Tok | null = null, last: Tok | null = null, len: string | null = null, scale: string | null = null, seenArgs = false, arr = false;
  for (;;) {
    const t = c.peek();
    if (!t) break;
    if (t.t === 'id') {
      const u = t.v.toUpperCase();
      if (words.length && (COL_OPT.has(u) || (u === 'CHARACTER' && kw(c.peek(1), 'SET')))) break;
      if (!words.length && COL_OPT.has(u) && u !== 'SERIAL') break;
      words.push(u);
      first = first ?? t;
      last = c.next()!;
      continue;
    }
    if (t.t === 'p' && t.v === '(' && words.length) {
      const openIdx = c.i;
      const close = c.skipGroup();
      if (!seenArgs) {
        seenArgs = true;
        const inner = c.ts.slice(openIdx + 1, c.ts.indexOf(close));
        const args: Tok[][] = [[]];
        for (const x of inner) { if (x.t === 'p' && x.v === ',') args.push([]); else args[args.length - 1]!.push(x); }
        const a0 = args[0]![0], a1 = args[1]?.[0];
        len = a0 && a0.t === 'num' ? a0.v : null;
        scale = a1 && a1.t === 'num' ? a1.v : a1 && a1.t === 'p' && a1.v === '-' && args[1]![1]?.t === 'num' ? `-${args[1]![1]!.v}` : null;
      }
      last = close;
      continue;
    }
    if (t.t === 'p' && t.v === '[' && words.length) {
      c.next();
      if (c.peek()?.t === 'num') c.next();
      last = c.expectP(']');
      arr = true;
      continue;
    }
    break;
  }
  if (!words.length) return { type: null, typeText: null, len: null, scale: null };
  return { type: `${words.join(' ')}${arr ? '[]' : ''}`, typeText: slice(ctx.src, first!, last!), len, scale };
}

/** DEFAULT 식 — 첫 토큰(+ 괄호) 다음, 컬럼 옵션 낱말 · ‘,’ · ‘)’ 앞까지 */
function defaultExpr(ctx: Ctx, c: Cur): string {
  const a = c.peek();
  if (!a || (a.t === 'p' && (a.v === ',' || a.v === ')'))) c.fail('기본값');
  let last = c.next()!;
  if (last.t === 'p' && last.v === '(') { c.i -= 1; last = c.skipGroup(); }
  for (;;) {
    const t = c.peek();
    if (!t || (t.t === 'p' && (t.v === ',' || t.v === ')'))) break;
    if (t.t === 'id' && COL_OPT.has(t.v.toUpperCase())) break;
    if (t.t === 'p' && t.v === '(') { last = c.skipGroup(); continue; }
    last = c.next()!;
  }
  return slice(ctx.src, a, last);
}

function columnDef(ctx: Ctx, c: Cur, table: DdlParsedTable): void {
  const nameTok = c.ident('컬럼 이름');
  const col: DdlParsedColumn = { name: nameTok.v, ...columnType(ctx, c), notNull: false, defaultValue: null, comment: null, note: null, pk: false, line: nameTok.line };
  let cname: string | null = null;
  for (;;) {
    const t = c.peek();
    if (!t || (t.t === 'p' && (t.v === ',' || t.v === ')'))) break;
    if (c.eatKw('NOT', 'NULL')) { col.notNull = true; continue; }
    if (c.eatKw('NULL')) continue;
    if (c.eatKw('DEFAULT')) { col.defaultValue = defaultExpr(ctx, c); continue; }
    if (c.eatKw('CONSTRAINT')) { cname = c.ident('제약 이름').v; continue; }
    if (c.eatKw('PRIMARY')) {
      c.expectKw('KEY');
      col.pk = true;
      if (!table.pk) table.pk = { name: cname, cols: [col.name], line: t.line };
      cname = null;
      continue;
    }
    if (c.eatKw('UNIQUE')) { c.eatKw('KEY'); table.uniques.push({ name: cname, cols: [col.name], line: t.line }); cname = null; continue; }
    if (c.isKw('REFERENCES')) { table.fks.push(references(c, [col.name], cname, t.line)); cname = null; continue; }
    if (c.eatKw('CHECK')) {
      const openIdx = c.i;
      const close = c.skipGroup();
      table.checks.push({ name: cname, expr: slice(ctx.src, c.ts[openIdx + 1]!, c.ts[c.ts.indexOf(close) - 1]!).trim(), line: t.line });
      cname = null;
      continue;
    }
    if (c.eatKw('COMMENT')) { const s = c.peek(); if (s?.t !== 'str') c.fail('설명 문자열'); col.comment = c.next()!.v; continue; }
    if (c.eatKw('CHARACTER', 'SET') || c.eatKw('CHARSET') || c.eatKw('COLLATE')) { c.next(); continue; }
    if (c.eatKw('ON', 'UPDATE')) { defaultExpr(ctx, c); continue; }
    // 그 밖의 옵션(AUTO_INCREMENT · GENERATED … AS IDENTITY · ENABLE · VISIBLE …)은 건너뛴다(괄호 포함)
    if (c.isP('(')) c.skipGroup();
    else c.next();
  }
  table.columns.push(col);
}

/** 항목(컬럼 · 제약)의 같은 줄 뒤 주석 — 항목 토큰 또는 바로 뒤 ‘,’의 trail */
function trailOf(ts: Tok[], from: number, to: number): string | null {
  for (let k = from; k <= to && k < ts.length; k += 1) if (ts[k]!.trail) return ts[k]!.trail!;
  return null;
}

function createTable(ctx: Ctx, c: Cur, st: Stmt, head: string): void {
  c.eatKw('IF', 'NOT', 'EXISTS');
  const parts = c.name('테이블 이름');
  const { schema, name } = tname(parts);
  const nameTok = parts[parts.length - 1]!;
  if (c.isKw('AS') || c.isKw('PARTITION', 'OF') || c.isKw('OF')) { note(ctx, st.line, 'DDL_UNSUPPORTED', head, { what: c.isKw('AS') ? 'CREATE TABLE … AS SELECT' : 'CREATE TABLE … OF', head }); return; }
  const open = c.expectP('(');
  const table: DdlParsedTable = {
    schema, name, comment: null, note: open.trail ?? nameTok.trail ?? null, columns: [], pk: null, uniques: [], checks: [], fks: [], errLines: [], line: st.line,
  };
  const indexes: Array<{ name: string | null; cols: string[]; line: number }> = [];
  let unsupported = false;
  for (;;) {
    if (c.done()) throw new SyntaxErr(st.endTok ? st.endTok.line : c.endLine, '‘)’', '문장 끝');
    const itemStart = c.i;
    try {
      const t = c.peek()!;
      if (t.t === 'p' && t.v === ')') {
        if (table.columns.length || table.pk) break;
        c.fail('컬럼 이름');
      }
      if (t.t === 'id' && TABLE_ITEM.has(t.v.toUpperCase())) {
        if (kw(t, 'LIKE', 'EXCLUDE', 'PERIOD', 'SUPPLEMENTAL')) { unsupported = true; note(ctx, t.line, 'DDL_UNSUPPORTED', head, { what: `CREATE TABLE … ${t.v.toUpperCase()}`, head }); c.skipItem(); }
        else {
          const k = tableConstraint(ctx, c);
          if (k.kind === 'pk') {
            table.pk = k.key!;
          } else if (k.kind === 'unique') table.uniques.push(k.key!);
          else if (k.kind === 'fk') table.fks.push(k.fk!);
          else if (k.kind === 'check') table.checks.push(k.check!);
          else indexes.push(k.index!);
        }
      } else {
        columnDef(ctx, c, table);
        const col = table.columns[table.columns.length - 1]!;
        col.note = trailOf(c.ts, itemStart, c.i);
      }
    } catch (err) {
      if (!(err instanceof SyntaxErr)) throw err;
      note(ctx, err.line, 'DDL_SYNTAX', head, { expected: err.expected, got: err.got });
      table.errLines.push(err.line);
      c.i = Math.max(c.i, itemStart);
      if (c.isP(',') && c.i === itemStart) { /* 빈 항목 */ } else c.skipItem();
      if (c.done()) throw new SyntaxErr(err.line, '‘)’', '문장 끝');
    }
    if (c.eatP(',')) continue;
    if (c.isP(')')) break;
    if (c.done()) throw new SyntaxErr(st.endTok ? st.endTok.line : c.endLine, '‘)’', '문장 끝');
    c.fail('‘,’ 또는 ‘)’');
  }
  c.expectP(')');
  // 표 옵션 — MySQL COMMENT [=] '…'만 읽고 나머지(TABLESPACE · ENGINE · PARTITION …)는 건너뜀
  while (!c.done()) {
    if (c.eatKw('COMMENT')) { c.eatP('='); const s = c.peek(); if (s?.t === 'str') { table.comment = s.v; c.next(); } continue; }
    if (c.isP('(')) c.skipGroup();
    else c.next();
  }
  if (unsupported && !table.columns.length) return;
  // PK 컬럼 표시 · 같은 테이블 두 번
  const dup = ctx.tables.find((x) => lowName(x.name) === lowName(table.name) && lowName(x.schema ?? '') === lowName(table.schema ?? ''));
  if (dup) { note(ctx, st.line, 'DDL_DUP_TABLE', head, { table: table.name, first: dup.line }); return; }
  markPk(table);
  ctx.tables.push(table);
  for (const ix of indexes) ctx.pending.push({ kind: 'index', what: 'INDEX', table: table.name, schema: table.schema, index: { ...ix, schema: table.schema, table: table.name, unique: false }, line: ix.line, head });
}

function markPk(t: DdlParsedTable): void {
  if (!t.pk) return;
  for (const c of t.columns) if (t.pk.cols.some((k) => lowName(k) === lowName(c.name))) { c.pk = true; c.notNull = true; }
}

function alterTable(ctx: Ctx, c: Cur, st: Stmt, head: string): void {
  c.eatKw('IF', 'EXISTS');
  c.eatKw('ONLY');
  const { schema, name } = tname(c.name('테이블 이름'));
  for (;;) {
    if (c.done()) return;
    const at = c.peek()!;
    if (c.eatKw('ADD')) {
      const paren = c.isP('(') && (kw(c.peek(1), 'CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK'));
      if (paren) c.next();
      if (c.isKw('CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK')) {
        for (;;) {
          const k = tableConstraint(ctx, c);
          const base = { table: name, schema, line: at.line, head };
          if (k.kind === 'pk') ctx.pending.push({ ...base, kind: 'pk', what: 'ALTER TABLE … ADD PRIMARY KEY', key: k.key! });
          else if (k.kind === 'unique') ctx.pending.push({ ...base, kind: 'unique', what: 'ALTER TABLE … ADD UNIQUE', key: k.key! });
          else if (k.kind === 'fk') ctx.pending.push({ ...base, kind: 'fk', what: 'ALTER TABLE … ADD FOREIGN KEY', fk: k.fk! });
          else if (k.kind === 'check') ctx.pending.push({ ...base, kind: 'check', what: 'ALTER TABLE … ADD CHECK', check: k.check! });
          if (paren && c.eatP(',')) continue;
          break;
        }
        if (paren) c.expectP(')');
      } else {
        const what = `ALTER TABLE … ADD${c.isKw('COLUMN') ? ' COLUMN' : ''}`;
        note(ctx, at.line, 'DDL_UNSUPPORTED', head, { what, head });
        c.skipItem();
        if (paren) c.eatP(')');
      }
    } else {
      note(ctx, at.line, 'DDL_UNSUPPORTED', head, { what: `ALTER TABLE … ${at.v.toUpperCase()}`, head });
      c.skipItem();
    }
    if (!c.eatP(',')) {
      if (!c.done()) c.skipItem();
      return;
    }
  }
}

function commentOn(ctx: Ctx, c: Cur, st: Stmt, head: string): void {
  if (c.eatKw('TABLE')) {
    const { schema, name } = tname(c.name('테이블 이름'));
    c.expectKw('IS');
    const s = c.peek();
    if (s?.t !== 'str' && !kw(s, 'NULL')) c.fail('설명 문자열');
    c.next();
    ctx.pending.push({ kind: 'comment_table', what: 'COMMENT ON TABLE', table: name, schema, text: s!.t === 'str' ? s!.v : '', line: st.line, head });
    return;
  }
  if (c.eatKw('COLUMN')) {
    const parts = c.name('컬럼 이름');
    if (parts.length < 2) c.fail('테이블.컬럼');
    const column = parts[parts.length - 1]!.v;
    const { schema, name } = tname(parts.slice(0, -1));
    c.expectKw('IS');
    const s = c.peek();
    if (s?.t !== 'str' && !kw(s, 'NULL')) c.fail('설명 문자열');
    c.next();
    ctx.pending.push({ kind: 'comment_column', what: 'COMMENT ON COLUMN', table: name, schema, column, text: s!.t === 'str' ? s!.v : '', line: st.line, head });
    return;
  }
  note(ctx, st.line, 'DDL_UNSUPPORTED', head, { what: `COMMENT ON ${c.peek()?.v.toUpperCase() ?? ''}`.trim(), head });
}

function createIndex(ctx: Ctx, c: Cur, st: Stmt, head: string, unique: boolean): void {
  c.eatKw('CONCURRENTLY');
  c.eatKw('IF', 'NOT', 'EXISTS');
  let iname: Tok[] | null = null;
  if (!c.isKw('ON')) iname = c.name('인덱스 이름');
  c.expectKw('ON');
  c.eatKw('ONLY');
  const { schema, name } = tname(c.name('테이블 이름'));
  if (c.eatKw('USING')) c.next();
  const cols = colList(c);
  const ix = iname ? tname(iname) : null;
  ctx.pending.push({ kind: 'index', what: 'CREATE INDEX', table: name, schema, index: { name: ix ? ix.name : null, schema: ix ? ix.schema : schema, table: name, cols, unique, line: st.line }, line: st.line, head });
}

function statement(ctx: Ctx, st: Stmt): void {
  const head = headOf(ctx.src, st);
  const c = new Cur(st.toks, st.endTok ? st.endTok.line : st.toks[st.toks.length - 1]!.line);
  try {
    if (c.eatKw('CREATE')) {
      c.eatKw('OR', 'REPLACE');
      while (c.isKw('GLOBAL', 'LOCAL', 'TEMPORARY', 'TEMP', 'UNLOGGED', 'PRIVATE', 'SHARDED', 'DUPLICATED', 'IMMUTABLE', 'BLOCKCHAIN')) c.next();
      if (c.eatKw('TABLE')) return createTable(ctx, c, st, head);
      const unique = c.eatKw('UNIQUE');
      while (c.isKw('BITMAP', 'FULLTEXT', 'SPATIAL', 'MULTIVALUE')) c.next();
      if (c.eatKw('INDEX')) return createIndex(ctx, c, st, head, unique);
      return note(ctx, st.line, 'DDL_UNKNOWN_STATEMENT', head, { head });
    }
    if (c.eatKw('ALTER', 'TABLE')) return alterTable(ctx, c, st, head);
    if (c.eatKw('COMMENT', 'ON')) return commentOn(ctx, c, st, head);
    note(ctx, st.line, 'DDL_UNKNOWN_STATEMENT', head, { head });
  } catch (err) {
    if (!(err instanceof SyntaxErr)) throw err;
    note(ctx, err.line, 'DDL_SYNTAX', head, { expected: err.expected, got: err.got });
  }
}

// ---- 4. 뒤에 붙는 것(ALTER · COMMENT · INDEX) — 순서와 상관없이 테이블에 붙인다

function findTable(ctx: Ctx, p: Pending): DdlParsedTable | undefined {
  const hits = ctx.tables.filter((t) => lowName(t.name) === lowName(p.table));
  return hits.find((t) => p.schema && t.schema && lowName(t.schema) === lowName(p.schema)) ?? hits[0];
}

function applyPending(ctx: Ctx, indexes: DdlParsedIndex[]): void {
  for (const p of ctx.pending) {
    const t = findTable(ctx, p);
    if (!t) { note(ctx, p.line, 'DDL_TARGET_MISSING', p.head, { what: p.what, table: p.table }); continue; }
    const missing = (cols: string[]) => cols.find((k) => !t.columns.some((x) => lowName(x.name) === lowName(k)));
    const colMiss = (k: string) => note(ctx, p.line, 'DDL_COLUMN_MISSING', p.head, { what: p.what, table: t.name, column: k });
    if (p.kind === 'comment_table') { t.comment = p.text ?? null; continue; }
    if (p.kind === 'comment_column') {
      const col = t.columns.find((x) => lowName(x.name) === lowName(p.column!));
      if (!col) { colMiss(p.column!); continue; }
      col.comment = p.text ?? null;
      continue;
    }
    if (p.kind === 'pk') { const m = missing(p.key!.cols); if (m) { colMiss(m); continue; } t.pk = p.key!; markPk(t); continue; }
    if (p.kind === 'unique') { const m = missing(p.key!.cols); if (m) { colMiss(m); continue; } t.uniques.push(p.key!); continue; }
    if (p.kind === 'fk') { const m = missing(p.fk!.cols); if (m) { colMiss(m); continue; } t.fks.push(p.fk!); continue; }
    if (p.kind === 'check') { t.checks.push(p.check!); continue; }
    const m = missing(p.index!.cols);
    if (m) { colMiss(m); continue; }
    indexes.push({ ...p.index!, table: t.name });
  }
}

/** DDL 읽기 — 같은 입력 = 같은 결과(알림 줄은 줄 번호 순, 같은 줄은 나온 순) */
export function parseDdl(src: string, dialect: DdlDialect): DdlParseResult {
  const ctx: Ctx = { src, dialect, notes: [], tables: [], pending: [] };
  const { toks, err } = lex(src, dialect);
  const stmts = splitStatements(toks, dialect);
  // 닫히지 않은 문자열 · 주석이 있으면 그 앞의 끝난 문장만 읽는다(끝나지 않은 마지막 문장은 버림)
  const done = err ? stmts.filter((s) => s.endTok) : stmts;
  for (const st of done) statement(ctx, st);
  const indexes: DdlParsedIndex[] = [];
  applyPending(ctx, indexes);
  if (err) note(ctx, err.line, 'DDL_UNCLOSED', '', { what: err.what });
  if (!ctx.tables.length) note(ctx, 1, 'DDL_NO_TABLE', '');
  const notes = ctx.notes.map((x, k) => ({ x, k })).sort((a, b) => a.x.line - b.x.line || a.k - b.k).map((y) => y.x);
  return {
    dialect,
    tables: ctx.tables,
    indexes,
    notes,
    stats: {
      statements: done.length,
      tables: ctx.tables.length,
      columns: ctx.tables.reduce((s, t) => s + t.columns.length, 0),
      indexes: indexes.length,
      warnings: notes.filter((x) => x.lv === 'warn').length,
      errors: notes.filter((x) => x.lv === 'err').length,
    },
  };
}

// ---- 5. 엑셀과 같은 검사

const SHEET_KEYS = ['table_name', 'table_logical_name', 'column_name', 'column_logical_name', 'data_type', 'length', 'scale', 'pk_yn', 'required', 'default_value', 'fk_ref_table', 'fk_ref_column'] as const;

/**
 * 파서 결과 → 엑셀 정의서 시트 한 장(머리글 = 양식 라벨). 행 번호는 2부터 차례로, lineOfRow[행] = DDL 줄.
 * FK 참조 컬럼을 생략했으면(REFERENCES t) 같은 DDL 안 부모의 PK로 채운다 — 못 채우면 빈칸(계획이 REF_PAIR_INCOMPLETE).
 */
export function ddlSheet(r: DdlParseResult): { sheet: SheetRows; lineOfRow: Record<number, number> } {
  const L = MODEL_DEF_HEADER_SPEC.labels;
  const rows: SheetRows['rows'] = [{ n: 1, cells: SHEET_KEYS.map((k) => L[k]) }];
  const lineOfRow: Record<number, number> = { 1: 1 };
  let n = 1;
  for (const t of r.tables) {
    const tl = ddlLogical(t);
    for (const c of t.columns) {
      n += 1;
      const fk = t.fks.find((f) => f.cols.some((k) => lowName(k) === lowName(c.name)));
      let rt = '', rc = '';
      if (fk) {
        rt = fk.refTable;
        const idx = fk.cols.findIndex((k) => lowName(k) === lowName(c.name));
        const parent = r.tables.find((x) => lowName(x.name) === lowName(fk.refTable));
        rc = fk.refCols?.[idx] ?? parent?.pk?.cols[idx] ?? '';
      }
      rows.push({
        n,
        cells: [t.name, tl === t.name ? '' : tl, c.name, ddlLogical(c), c.type ?? '', c.len ?? '', c.scale ?? '', c.pk ? 'Y' : '', c.notNull || c.pk ? 'Y' : '', c.defaultValue ?? '', rt, rc],
      });
      lineOfRow[n] = c.line;
    }
  }
  return { sheet: { name: DDL_SHEET, rows, valueCells: rows.length > 1 ? (rows.length - 1) * 3 : 0 }, lineOfRow };
}

export interface DdlCheckResult { draft: ModelDefDraft; issues: ModelDefIssue[] }

/**
 * DDL → 엑셀과 같은 초안 · 파일 문제(checkModelDef). 문제의 row · 초안의 at.row = DDL 줄 번호, rows 문구는 ‘n줄’.
 * 더하는 것: 문법 오류가 난 테이블 = DDL_TABLE_SYNTAX(그 테이블만 막음) · 테이블 없음 = DDL_NO_TABLE(전체 막음 — 엑셀 NO_DATA 대신).
 */
export function checkDdl(r: DdlParseResult): DdlCheckResult {
  const { sheet, lineOfRow } = ddlSheet(r);
  if (!r.tables.length) return { draft: checkModelDef([]).draft, issues: [makeIssue('DDL_NO_TABLE', { sheet: DDL_SHEET, row: 1 }, '')] };
  const res = checkModelDef([sheet]);
  const lineOf = (row: number): number => lineOfRow[row] ?? row;
  const issues = res.issues.map((x) => ({
    ...x,
    row: lineOf(x.row),
    params: Object.fromEntries(Object.entries(x.params).map(([k, v]) => [k, k === 'rows' && typeof v === 'string' ? v.replace(/(\d+)행/g, (_m, d: string) => `${lineOf(Number(d))}줄`) : k === 'firstRow' && typeof v === 'number' ? lineOf(v) : v])),
  }));
  for (const t of r.tables) {
    if (!t.errLines.length) continue;
    issues.push(makeIssue('DDL_TABLE_SYNTAX', { sheet: DDL_SHEET, row: t.errLines[0]! }, '', { table: t.name, lines: t.errLines.map((l) => `${l}줄`).join(' · ') }, [t.name]));
  }
  const draft: ModelDefDraft = {
    ...res.draft,
    tables: res.draft.tables.map((t) => ({ ...t, at: { sheet: DDL_SHEET, row: lineOf(t.at.row) }, columns: t.columns.map((c) => ({ ...c, at: { sheet: DDL_SHEET, row: lineOf(c.at.row) } })) })),
  };
  issues.sort((a, b) => a.row - b.row);
  return { draft, issues };
}
