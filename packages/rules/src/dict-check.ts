import {
  defaultCheckPolicy,
  isPrivacyKind,
  privacyEncLevel,
  type Dbms,
  type CheckClass,
  type CheckDictEntry,
  type CheckGroup,
  type CheckItem,
  type CheckOpenItem,
  type CheckPolicy,
  type CheckProblem,
  type CheckType,
  type FieldRule,
  type RuleCharClass,
  type RuleLevel,
} from '@neodb/domain';
import { privacyEncText, privacyNeedsEncryption } from './privacy.js';
import { codeSpecOf, codeValueProblems } from './dict-code.js';
import { compoundOf } from './word-split.js';
import { dictScopeProblems, finalDictScope, type DictScope } from './dict-scope.js';

/**
 * 사전 신청 검사(T-P2-201b, D-036) — 목업 assets/app.js 1183줄 checkItem과 같은 판정 · 같은 문구 · 같은 순서.
 * 순수 함수: 사전 · 열린 신청 · 정책 · 분류 · 타입은 ctx로 받는다(DB · DOM 없음). 서버(202 · 203)는 DB에서, 화면(204)은 dictionaryCheckItems 결과로.
 * 대조 시험(packages/rules/test/dict-check.test.ts)이 목업 원본 소스를 그대로 돌린 결과와 사례마다 같은지 본다.
 *
 * 목업과 다른 점(데이터 모양만): 종류 entity → entity-term · 상태 사용/미사용/삭제 보관 → active/retired/archived · 형식단어 'Y' → isFormat ·
 *   코드 적용 범위 '시스템' → codeScope 'system'. 목업 knownDomains의 고정 이름 목록(목업 시드 대용)은 넣지 않는다 — 아는 도메인 = ctx.dict의 반영된 사용 중 도메인.
 */

/**
 * 검사 항목 + 고른 분해(domain CheckItem.parts — T-P3-101 TP3101-02). worktree 접합(node_modules가 main의 domain을 본다) 때문에 rules 쪽에서 한 번 더 적는다 —
 * main 병합 뒤에는 CheckItem과 같다.
 */
export type CheckItemP = CheckItem & { parts?: readonly string[] };

/** 검사 ctx — 서버는 DB에서, 화면은 API 결과로 채운다 */
export interface CheckCtxInput {
  /**
   * 사전 항목 — 판정에 쓰는 것: 단어 전부(분해 · 약어 · 금칙어 · 이음동의어) · 검사할 이름과 같은 이름의 항목(종류 무관) · 도메인 전부(아는 도메인).
   * 서버는 이 범위만 읽어도 결과가 같다.
   */
  dict: readonly CheckDictEntry[];
  /** 결재 진행 중(da · biz · final) 사전 문서의 반려되지 않은 항목 — 자기 문서는 뺀다. 검사하는 사람이 볼 수 없는 문서는 doc: null(canUserSeeDoc) */
  open?: readonly CheckOpenItem[];
  /** 검수 기준 — 없으면 defaultCheckPolicy() */
  policy?: CheckPolicy;
  classes?: readonly CheckClass[];
  groups?: readonly CheckGroup[];
  types?: readonly CheckType[];
  /** 시스템 코드 → 이름(전용 타입 문구) */
  sysName?: Readonly<Record<string, string>>;
  /** 같이 작성 중인 다른 행(바구니 · 표 · 엑셀) — 검사하는 항목 자신(같은 객체)은 빠진다 */
  batch?: readonly CheckItem[];
  /** 변경 검사: 자기 자신(항목 ID)은 비교에서 뺀다 */
  self?: string;
  /**
   * 변경 검사: 원본 항목의 적용 범위 · 대상 시스템(TP3007-01) — 있으면 신청 검사도 반영 재검사와 같은 finalDictScope(신청 칸, 원본)로 판정한다.
   * 항목은 신청이 실은 칸만(codeScope · sys — 원본을 합친 값이 아니라). 없으면 원본에 따라 갈리는 판정은 반영 쪽에 맡긴다.
   */
  orig?: { scope?: DictScope; targetSystem?: string | null };
  /** 공통표준 새 판 신청의 검사(T-P3-601) — 기관 규칙을 빼고 본다 */
  common?: boolean;
  /**
   * 엑셀 문맥(F-1205 · TP6G7C1-RR1-01) — 엑셀 판정(dict-batch)과 그 엑셀 묶음에서 나온 신청 · 조회 · 반영 재검사만 켠다.
   * 켜면 도메인 분류 이름이 활성 그룹 이름뿐이어도(그룹만 연결) 분류 누락이 아니다. 기본(꺼짐) = 일반 신청 — 활성 분류나 같이 쓰는 분류가 있어야 한다(목업 app.js 1237)
   */
  groupRef?: boolean;
}

/* ---------- 문구 도우미 ---------- */

/** 조사 — 마지막 글자에 받침이 있으면 앞 것(목업 josa) */
export function josa(w: string, pair: string): string {
  const s = String(w);
  const c = s.charCodeAt(s.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0;
  const [a, b] = pair.split('/');
  return s + (has ? a : b);
}

const FIELD_LABEL: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  entity: { name: '엔터티명', phys: '테이블명(물리)' },
  attr: { name: '속성명', phys: '컬럼명(물리)' },
  word: { name: '단어명', abbr: '단어 영문약어명', eng: '영문명', desc: '설명' },
  domain: { name: '도메인명', desc: '설명' },
  term: { name: '용어명', abbr: '용어 영문약어명', desc: '설명' },
  code: { abbr: '영문 코드명', name: '코드명', value: '코드값', valueName: '코드값명' },
};
const CHARS: Readonly<Record<RuleCharClass, [string, RegExp]>> = {
  hangul: ['한글', /^[가-힣ㄱ-ㅎㅏ-ㅣ]$/u],
  upper: ['영문 대문자', /^[A-Z]$/u],
  lower: ['영문 소문자', /^[a-z]$/u],
  digit: ['숫자', /^[0-9]$/u],
  space: ['공백', /^ $/u],
};
const isSym = (c: string) => /^[\p{P}\p{S}]$/u.test(c);

/** 규칙을 말로 — "영문 대문자 · 숫자 · 특수문자 _ -"(목업 ruleCharsText) */
export function ruleCharsText(r: FieldRule): string {
  const c = r.chars == null ? ['제한 없음'] : r.chars.map((x) => CHARS[x][0]);
  const s = r.special === 'all' ? '특수문자 전체' : r.special.length ? `특수문자 ${r.special.join(' ')}` : '';
  return [...c, s].filter(Boolean).join(' · ') || '허용 문자 없음';
}

const RESERVED: Readonly<Record<CheckPolicy['dbms'], ReadonlySet<string>>> = {
  oracle: new Set(
    'ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COMMENT COMPRESS CONNECT CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE EXCLUSIVE EXISTS FILE FLOAT FOR FROM GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL LIKE LOCK LONG MAXEXTENTS MINUS MODE MODIFY NOT NULL NUMBER OF OFFLINE ON ONLINE OPTION OR ORDER PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION SET SHARE SIZE SMALLINT START SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE UPDATE USER VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH'.split(' '),
  ),
  postgresql: new Set(
    'ALL ANALYSE ANALYZE AND ANY ARRAY AS ASC ASYMMETRIC BOTH CASE CAST CHECK COLLATE COLUMN CONSTRAINT CREATE CURRENT_DATE CURRENT_ROLE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER DEFAULT DEFERRABLE DESC DISTINCT DO ELSE END EXCEPT FALSE FETCH FOR FOREIGN FROM GRANT GROUP HAVING IN INITIALLY INTERSECT INTO LATERAL LEADING LIMIT LOCALTIME LOCALTIMESTAMP NOT NULL OFFSET ON ONLY OR ORDER PLACING PRIMARY REFERENCES RETURNING SELECT SESSION_USER SOME SYMMETRIC TABLE THEN TO TRAILING TRUE UNION UNIQUE USER USING VARIADIC WHEN WHERE WINDOW WITH'.split(' '),
  ),
};
/** DBMS 예약어(목업 isReserved — 대문자로 비교) */
export const isReservedWord = (v: string, dbms: CheckPolicy['dbms'] = 'oracle'): boolean => RESERVED[dbms].has(String(v).toUpperCase());

/**
 * MySQL / MariaDB 예약어(MySQL 8.0 reserved 표 — T-P2-701 조정자 판단: 목업은 ‘PostgreSQL 아니면 Oracle’, 401이 이미 MySQL 64자로 갈랐으므로 같은 방식).
 */
const MYSQL_RESERVED: ReadonlySet<string> = new Set(
  'ACCESSIBLE ADD ALL ALTER ANALYZE AND AS ASC ASENSITIVE BEFORE BETWEEN BIGINT BINARY BLOB BOTH BY CALL CASCADE CASE CHANGE CHAR CHARACTER CHECK COLLATE COLUMN CONDITION CONSTRAINT CONTINUE CONVERT CREATE CROSS CUBE CUME_DIST CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES DAY_HOUR DAY_MICROSECOND DAY_MINUTE DAY_SECOND DEC DECIMAL DECLARE DEFAULT DELAYED DELETE DENSE_RANK DESC DESCRIBE DETERMINISTIC DISTINCT DISTINCTROW DIV DOUBLE DROP DUAL EACH ELSE ELSEIF EMPTY ENCLOSED ESCAPED EXCEPT EXISTS EXIT EXPLAIN FALSE FETCH FIRST_VALUE FLOAT FLOAT4 FLOAT8 FOR FORCE FOREIGN FROM FULLTEXT FUNCTION GENERATED GET GRANT GROUP GROUPING GROUPS HAVING HIGH_PRIORITY HOUR_MICROSECOND HOUR_MINUTE HOUR_SECOND IF IGNORE IN INDEX INFILE INNER INOUT INSENSITIVE INSERT INT INT1 INT2 INT3 INT4 INT8 INTEGER INTERSECT INTERVAL INTO IO_AFTER_GTIDS IO_BEFORE_GTIDS IS ITERATE JOIN JSON_TABLE KEY KEYS KILL LAG LAST_VALUE LATERAL LEAD LEADING LEAVE LEFT LIKE LIMIT LINEAR LINES LOAD LOCALTIME LOCALTIMESTAMP LOCK LONG LONGBLOB LONGTEXT LOOP LOW_PRIORITY MASTER_BIND MASTER_SSL_VERIFY_SERVER_CERT MATCH MAXVALUE MEDIUMBLOB MEDIUMINT MEDIUMTEXT MIDDLEINT MINUTE_MICROSECOND MINUTE_SECOND MOD MODIFIES NATURAL NOT NO_WRITE_TO_BINLOG NTH_VALUE NTILE NULL NUMERIC OF ON OPTIMIZE OPTIMIZER_COSTS OPTION OPTIONALLY OR ORDER OUT OUTER OUTFILE OVER PARTITION PERCENT_RANK PRECISION PRIMARY PROCEDURE PURGE RANGE RANK READ READS READ_WRITE REAL RECURSIVE REFERENCES REGEXP RELEASE RENAME REPEAT REPLACE REQUIRE RESIGNAL RESTRICT RETURN REVOKE RIGHT RLIKE ROW ROWS ROW_NUMBER SCHEMA SCHEMAS SECOND_MICROSECOND SELECT SENSITIVE SEPARATOR SET SHOW SIGNAL SMALLINT SPATIAL SPECIFIC SQL SQLEXCEPTION SQLSTATE SQLWARNING SQL_BIG_RESULT SQL_CALC_FOUND_ROWS SQL_SMALL_RESULT SSL STARTING STORED STRAIGHT_JOIN SYSTEM TABLE TERMINATED THEN TINYBLOB TINYINT TINYTEXT TO TRAILING TRIGGER TRUE UNDO UNION UNIQUE UNLOCK UNSIGNED UPDATE USAGE USE USING UTC_DATE UTC_TIME UTC_TIMESTAMP VALUES VARBINARY VARCHAR VARCHARACTER VARYING VIRTUAL WHEN WHERE WHILE WINDOW WITH WRITE XOR YEAR_MONTH ZEROFILL'.split(' '),
);
const dbmsOf = (d: Dbms | CheckPolicy['dbms']): Dbms => (d === 'oracle' ? 'Oracle' : d === 'postgresql' ? 'PostgreSQL' : d);
/** DBMS 4종 예약어 — Oracle · Tibero(= Oracle 표) · PostgreSQL · MySQL(MariaDB 포함). 대문자로 비교 */
export function isDbmsReserved(v: string, dbms: Dbms): boolean {
  const u = String(v).toUpperCase();
  if (dbms === 'MySQL') return MYSQL_RESERVED.has(u);
  return RESERVED[dbms === 'PostgreSQL' ? 'postgresql' : 'oracle'].has(u);
}

type RuleKind = keyof CheckPolicy['fields'];

/**
 * 칸 하나의 필드 규칙 판정(목업 ruleProblems) — 끈 규칙(off)은 아무 말도 하지 않는다. 빈 값 · '—'도 말하지 않는다(비어 있음은 checkItem이 따로).
 * 문구 끝에 ‘(검수 기준 vN)’.
 */
export function ruleProblems(k: RuleKind, f: string, value: unknown, pol: CheckPolicy, o: { f?: string; dbms?: CheckPolicy['dbms'] } = {}): CheckProblem[] {
  const r = (pol.fields[k] as Record<string, FieldRule | undefined>)[f];
  return fieldRuleProblems(k, f, r, value, pol.ver, o.f || f, o.dbms || pol.dbms);
}

/**
 * 모델 이름 규칙(엔터티명 · 테이블명(물리) · 속성명 · 컬럼명(물리) — 목업 entRuleProblems · attrRuleProblems, f = 'n' | 'p').
 * 예약어 판정은 DBMS 4종 표(Tibero = Oracle). 게이트 B · 준수율이 쓴다(T-P2-701).
 */
export function modelRuleProblems(kind: 'entity' | 'attr', field: 'name' | 'phys', rule: FieldRule | undefined, value: unknown, ver: number, dbms: Dbms | CheckPolicy['dbms']): CheckProblem[] {
  return fieldRuleProblems(kind, field, rule, value, ver, field === 'phys' ? 'p' : 'n', dbms);
}

function fieldRuleProblems(k: string, f: string, r: FieldRule | undefined, value: unknown, ver: number, fOut: string, dbms: Dbms | CheckPolicy['dbms']): CheckProblem[] {
  const out: CheckProblem[] = [];
  if (!r || r.lvl === 'off') return out;
  const lvl = r.lvl;
  const v = String(value == null ? '' : value).trim().normalize('NFC');
  if (!v || v === '—') return out;
  const L = FIELD_LABEL[k]?.[f] ?? f;
  const tag = `(검수 기준 v${ver})`;
  const P = (rule: string, msg: string) => out.push({ f: fOut, rule: `${k}.${f}.${rule}`, k, field: f, lvl, msg: `${msg}${tag}`, ver });
  const chars = Array.from(v);
  const len = chars.length;
  if (r.max && len > r.max) P('max', `${L} ${len}자 — ${r.max}자 초과`);
  if (r.min && len < r.min) P('min', `${L} ${len}자 — ${r.min}자 이상`);
  if (/\s/u.test(v) && !(r.chars == null || r.chars.includes('space'))) P('space', `${L}에 공백이 있음`);
  const bad = [
    ...new Set(
      chars.filter((c) => !/\s/u.test(c) && (isSym(c) ? !(r.special === 'all' || r.special.includes(c)) : !(r.chars == null || r.chars.some((x) => CHARS[x][1].test(c))))),
    ),
  ];
  if (bad.length) P('chars', `${L}에 허용되지 않은 문자 ${bad.slice(0, 5).join(' ')} — 허용: ${ruleCharsText(r)}`);
  if (r.noLeadDigit && /^[0-9]/u.test(v)) P('lead', `${josa(L, '은/는')} 숫자로 시작할 수 없음`);
  if (r.noDoubleSep) {
    const m = v.match(/([\p{P}\p{S}])\1/u);
    if (m) P('double', `${L}에 특수문자 ${m[0]} 연속`);
  }
  const d = dbmsOf(dbms);
  if (r.noReserved && isDbmsReserved(v, d)) P('reserved', `${L} '${v}'은(는) ${d === 'Tibero' ? 'Oracle' : d} 예약어`);
  return out;
}

/** 항목의 칸 전부 필드 규칙(목업 itemRuleProblems) — 엔터티 용어는 용어 규칙, 도메인분류는 규칙 없음 */
export function itemRuleProblems(it: CheckItem, pol: CheckPolicy): CheckProblem[] {
  const k = it.kind === 'entity-term' ? 'term' : it.kind;
  const F: Partial<Record<RuleKind, Record<string, unknown>>> = {
    word: { name: it.name, abbr: it.abbr, eng: it.eng, desc: it.desc },
    domain: { name: it.name, desc: it.desc },
    term: { name: it.name, abbr: it.abbr, desc: it.desc },
    code: { abbr: it.abbr, name: it.name },
  };
  if (k === 'class') return [];
  const out = Object.entries(F[k]!).flatMap(([f, v]) => ruleProblems(k, f, v, pol));
  if (k === 'code') for (const x of it.vals ?? []) out.push(...ruleProblems('code', 'value', x.v, pol, { f: 'vals' }), ...ruleProblems('code', 'valueName', x.nm, pol, { f: 'vals' }));
  return out;
}

/* ---------- 사전 조회(ctx 위에서) ---------- */

/** 신청 동작(목업 opOf) — 미사용 · 삭제는 그대로, id가 있고 추가가 아니면 변경, 나머지는 추가 */
const opOf = (it: CheckItem) => (it.op === 'retire' || it.op === 'delete' ? it.op : it.id && it.op !== 'add' ? 'change' : 'add');
const isWordEntry = (x: CheckDictEntry) => x.kind === 'word';
const okEntry = (x: CheckDictEntry) => x.ver > 0 && x.status === 'active';

interface WordInfo {
  w: string;
  abbr?: string;
  ok?: boolean;
  cls?: string;
  unknown?: boolean;
}
/** 분해 결과 한 조각 — unknown = 사전 · 신청 · 바구니 어디에도 없는 글자 묶음 */
export type DecomposePart = WordInfo;
export interface DecomposeResult {
  parts: DecomposePart[];
  /** 1음절 분해 의심(명 · 자 제외) */
  sus: boolean;
}

function wordMap(dict: readonly CheckDictEntry[]): Map<string, WordInfo> {
  const map = new Map<string, WordInfo>();
  for (const x of dict) if (isWordEntry(x)) map.set(x.name, { w: x.name, abbr: x.abbr, ok: okEntry(x), cls: x.cls });
  return map;
}

/**
 * 항목 하나를 검사할 때 넘길 결재 중 항목(ctx.open) — 검사 항목과 같은 종류만(F-362 · TPG6F14-03). 화면(GET /dictionary/check-context의 open — 모든 종류)과 서버가 함께 쓴다.
 * checkItem은 충돌을 '같은 이름 · 같은 종류'로 보지만 신청 번호는 같은 이름의 첫 항목에서 고른다 — open 전체를 그대로 넘기면 다른 종류 문서의 번호(볼 수 없는 문서면 번호 없는 문구)가 나온다.
 * 용어 · 엔터티 용어는 같은 종류를 앞에 두고 그 뒤에 신규 단어를 붙인다(분해 입력 — 승인 전 단어, TP2202b-01). 그 밖의 종류는 분해를 하지 않으니 같은 종류만.
 * 순서는 입력 그대로(서버가 준 문서 순서), 입력 배열은 바꾸지 않는다.
 */
export function openForKind<T extends { item: { kind: CheckItem['kind'] } }>(open: readonly T[], kind: CheckItem['kind']): T[] {
  const same = open.filter((o) => o.item.kind === kind);
  return kind === 'term' || kind === 'entity-term' ? [...same, ...open.filter((o) => o.item.kind === 'word')] : same;
}

/**
 * 이름 → 단어 분해(목업 decompose) — 사전 단어 위에 결재 중 신규 단어(승인 전), 그 위에 같이 작성 중인 단어(바구니 — 변경 단어는 바뀐 이름 · 약어,
 * 옛 이름은 빠짐 · 결정 Q1). 앞에서부터 가장 긴 단어, 모르는 글자는 묶어 unknown 한 조각.
 * extra를 주지 않으면 ctx.batch의 단어 행.
 * picked = 고른 분해(MD-09 · TP3101-02): 이어 붙여 name과 같고 조각마다 아는 단어(같은 사전 · 신청 · 바구니 기준)이면 그 분해를 그대로 쓴다 — 아니면 무시.
 */
export function decomposeName(
  name: string,
  ctx: CheckCtxInput,
  extra: readonly CheckItem[] = (ctx.batch ?? []).filter((b) => b.kind === 'word'),
  picked?: readonly string[],
): DecomposeResult {
  const base = wordMap(ctx.dict);
  const baseKeys = [...base.keys()].sort((a, b) => b.length - a.length);
  const ov = new Map<string, WordInfo>();
  const gone = new Set<string>();
  const cur = (n: string) => (ov.has(n) ? ov.get(n) : gone.has(n) ? undefined : base.get(n));
  for (const o of ctx.open ?? []) {
    if (o.item.kind !== 'word' || (o.item.op ?? 'add') !== 'add') continue;
    const c = cur(o.item.name);
    if (!c) ov.set(o.item.name, { w: o.item.name, abbr: o.item.abbr, ok: false });
    else if (!c.ok) ov.set(o.item.name, { ...c });
  }
  for (const x of extra) {
    if (!x) continue;
    const w = x;
    if (x.id && opOf(x) === 'change') {
      const d = ctx.dict.find((y) => y.id === x.id);
      if (!d) continue;
      if (w.name !== d.name) {
        gone.add(d.name);
        ov.delete(d.name);
      }
    }
    if (w.name && w.abbr) ov.set(w.name, { w: w.name, abbr: w.abbr, ok: true });
  }
  const sus = (ps: readonly DecomposePart[]) => ps.some((p) => !p.unknown && p.w.length === 1 && !['명', '자'].includes(p.w));
  if (picked && picked.length && picked.join('') === name) {
    const ps = picked.map((w) => cur(w));
    if (ps.every((p): p is WordInfo => !!p)) return { parts: ps, sus: sus(ps) };
  }
  const okeys = [...ov.keys()].sort((a, b) => b.length - a.length);
  const parts: DecomposePart[] = [];
  let i = 0;
  let unknown = '';
  while (i < name.length) {
    const k1 = okeys.find((w) => name.startsWith(w, i));
    const k2 = baseKeys.find((w) => !gone.has(w) && name.startsWith(w, i));
    const k = !k1 ? k2 : !k2 ? k1 : k2.length > k1.length ? k2 : k1;
    if (k) {
      if (unknown) {
        parts.push({ w: unknown, unknown: true });
        unknown = '';
      }
      parts.push(cur(k)!);
      i += k.length;
    } else {
      unknown += name[i];
      i++;
    }
  }
  if (unknown) parts.push({ w: unknown, unknown: true });
  return { parts, sus: sus(parts) };
}

/** 도메인명 → 분류 · 축약명 · 길이 · 소수점(목업 parseDomName — 축약명은 등록된 타입 중 끝에서 3 ~ 1자, 소수점 구분 ',' 또는 '_') */
export function parseDomName(n: string, types: ReadonlyArray<Pick<CheckType, 'ab'>>): { cls: string; ab: string; len: string; sc: string } | null {
  const m = String(n || '').trim().match(/^(.*?)([A-Z]+)(\d*)(?:[,_](\d+))?$/u);
  if (!m) return null;
  const run = m[2]!;
  const abs = new Set(types.map((t) => t.ab));
  let ab = '';
  for (let k = Math.min(3, run.length); k >= 1; k--)
    if (abs.has(run.slice(-k))) {
      ab = run.slice(-k);
      break;
    }
  if (!ab) return null;
  const cls = (m[1]! + run.slice(0, run.length - ab.length)).trim();
  return cls ? { cls, ab, len: m[3] || '', sc: m[4] || '' } : null;
}

/** 정책의 도메인 소수점 기호 — 없으면 쉼표 */
export const scaleSepOf = (pol: Pick<CheckPolicy, 'naming'> | undefined): ',' | '_' => pol?.naming.scaleSep ?? ',';
/** 도메인명 만들기(목업 domName) — 분류 + 축약명 + 그 타입이 받는 길이[소수점]. 길이를 안 받는 타입 · 모르는 축약명이면 길이를 붙이지 않는다 */
export function domainNameFrom(x: { cls: string; ab: string; len: string; sc: string }, types: ReadonlyArray<Pick<CheckType, 'ab' | 'arg'>>, pol?: Pick<CheckPolicy, 'naming'>): string {
  const arg = types.find((t) => t.ab === x.ab)?.arg ?? '';
  const len = arg === 'n' ? x.len : arg === 'p,s' ? x.len + (x.sc ? scaleSepOf(pol) + x.sc : '') : arg === 'f' && Number(x.len) > 0 ? x.len : '';
  return x.cls + x.ab + len;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** 엔터티 분류어 목록 · 끝 맞춤 정규식(목업 entitySuffixes · entitySuffixRe) — 엔터티 용어 검사 · modelCheck entRule이 같이 쓴다 */
export const entitySuffixes = (pol: CheckPolicy) => pol.model.entitySuffix.filter((x) => x.w);
export const entitySuffixRe = (pol: CheckPolicy) => new RegExp(`(${entitySuffixes(pol).map((x) => escRe(x.w)).join('|') || '\\uFFFF'})$`, 'u');

/**
 * 도메인그룹 칸(= 도메인명 앞부분) 이름 → 연결할 분류 또는 그룹. 판정(checkItem)과 엑셀 반영 저장(api toRequestItems)이 같은 이 함수를 쓴다(F-1205 · TP6G7C1-01 · 03).
 * 활성 분류가 먼저(같은 이름이 여럿이면 첫 것), 없으면 활성 그룹, 둘 다 없으면 null.
 */
export function domainRefOf<C extends { name: string; active: boolean }, G extends { name: string; active: boolean }>(
  name: string, classes: readonly C[], groups: readonly G[],
): { cls: C } | { grp: G } | null {
  if (!name) return null;
  const cls = classes.find((x) => x.active && x.name === name);
  if (cls) return { cls };
  const grp = groups.find((x) => x.active && x.name === name);
  return grp ? { grp } : null;
}

/* ---------- checkItem ---------- */

/**
 * 신청 항목 한 줄 검사 — [{ f, msg, lvl }]. 목업 checkItem과 같은 순서:
 *   이름 비어 있음(여기서 끝) → 필드 규칙(정책) → 같은 이름(사전 · 결재 중 신규) → 바구니 이름 겹침 → 금칙어 → 종류별
 *   (단어: 약어 비어 있음 · 겹침 · 비슷함 · 형식단어 분류 · 이음동의어/금칙어 겹침 / 용어 · 엔터티 용어: 분해 미등록 · 승인 전 · 1음절 · 약어 조합 · 도메인 ·
 *    형식단어 끝 · 분류 · 엔터티 분류어 / 도메인: 도메인명 형식 · 타입 · 분류 · 그룹 / 도메인분류 / 코드).
 * ctx.self = 변경 대상 자신(비교에서 뺌) · ctx.batch = 같이 작성 중인 다른 행(항목 자신은 같은 객체로 빠진다).
 */
export function checkItem(it: CheckItemP, ctx: CheckCtxInput): CheckProblem[] {
  const out: CheckProblem[] = [];
  const pol = ctx.policy ?? defaultCheckPolicy();
  const dict = ctx.dict;
  const batch = (ctx.batch ?? []).filter((b) => b !== it);
  const B = (f: string, msg: string) => out.push({ f, msg, lvl: 'block' });
  const Wn = (f: string, msg: string) => out.push({ f, msg, lvl: 'warn' });
  const LV = (lvl: RuleLevel, f: string, msg: string, rule: string) => {
    if (lvl !== 'off') out.push({ f, msg, lvl, rule, ver: pol.ver });
  };
  const name = (it.name || '').trim();
  const k = it.kind;
  const live = (x: CheckDictEntry) => x.ver > 0 && x.status !== 'archived' && x.id !== ctx.self;
  const openNew = (ctx.open ?? []).filter((x) => opOf(x.item) === 'add');
  const classes = ctx.classes ?? [];
  const groups = ctx.groups ?? [];
  const types = ctx.types ?? [];
  const words = wordMap(dict);
  const formatWords = () => [...new Set([...classes.filter((c) => c.active).map((c) => c.fw), ...dict.filter((x) => isWordEntry(x) && x.isFormat && okEntry(x)).map((x) => x.name)])];
  const classOfFw = (fw: string): CheckClass | undefined => {
    const c = classes.find((x) => x.fw === fw && x.active);
    if (c) return c;
    const w = words.get(fw);
    return w && w.cls ? classes.find((x) => x.name === w.cls && x.active) : undefined;
  };

  if (!name) {
    B('name', '이름이 비어 있음');
    return out;
  }
  if (k !== 'class') out.push(...itemRuleProblems({ ...it, kind: k === 'entity-term' ? 'term' : k }, pol));
  const sameKind = (x: CheckDictEntry) => x.kind === k || (k === 'entity-term' && x.kind === 'term');
  const same = dict.find((x) => sameKind(x) && x.name === name && live(x));
  if (same) B('name', `같은 이름이 사전에 있음(${same.id}) — 변경으로`);
  else if (openNew.some((x) => x.item.name === name && (!x.item.kind || x.item.kind === k))) {
    const doc = openNew.find((x) => x.item.name === name)!.doc;
    B('name', doc ? `${doc}에서 같은 이름을 신청 중` : '같은 이름으로 다른 신청이 진행 중입니다'); // 볼 수 없는 문서는 번호 없이(TP2201b-01)
  }
  if (batch.some((b) => b.kind === k && (b.name || '').trim() === name)) B('name', '같이 작성 중인 행과 이름이 겹침');
  const forb = dict.find((x) => isWordEntry(x) && (x.forbid ?? []).includes(name));
  if (forb) B('name', `금칙어 — '${forb.name}'을(를) 쓰세요`);
  const abbr = (it.abbr || '').trim();

  if (k === 'word') {
    if (!abbr) B('abbr', '영문약어명이 비어 있음');
    else {
      const dup =
        dict.find((x) => isWordEntry(x) && x.abbr === abbr && x.name !== name && live(x)) ?? batch.find((b) => b.kind === 'word' && b.abbr === abbr && b.name !== name);
      if (dup) B('abbr', `약어 ${abbr}${josa(abbr, '을/를').slice(-1)} '${dup.name}'${josa(dup.name, '이/가').slice(-1)} 씀`);
      else {
        const sim = dict.find(
          (x) => isWordEntry(x) && live(x) && x.abbr !== abbr && abbr.length >= 3 && (x.abbr.startsWith(abbr.slice(0, 4)) || abbr.startsWith(x.abbr.slice(0, 4))),
        );
        if (sim) Wn('abbr', `비슷한 약어 ${sim.name} ${sim.abbr} — 다르면 중복 허용 사유`);
      }
    }
    // MD-07 복합어 중복 경고(T-P3-601) — 새 단어가 사용 중인 단어 조합으로 나뉘면 기존 표기를 알린다(막지 않음)
    const combo = opOf(it) === 'add' ? compoundOf(name, (w) => words.get(w)?.ok === true) : null;
    if (combo) LV('warn', 'name', `이미 있는 단어 조합으로 나뉨: ${combo.join(' + ')}(${combo.map((w) => words.get(w)!.abbr).join(pol.naming.sep)}) — 새 단어 대신 기존 단어를 쓰세요`, 'word.compound');
    if (it.isFormat && !it.cls && !classOfFw(name)) Wn('fmt', '형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다');
    for (const s of [...(it.syn ?? []), ...(it.forbid ?? [])])
      if (dict.some((x) => isWordEntry(x) && live(x) && (x.name === s || (x.syn ?? []).includes(s) || (x.forbid ?? []).includes(s)))) B('syn', `동의어 · 금칙어 '${s}'가 다른 단어와 겹침`);
  }

  if (k === 'term' || k === 'entity-term') {
    const { dc, want } = composeTerm(name, k, ctx, batch, it.parts);
    const unk = dc.parts.filter((p) => p.unknown).map((p) => p.w);
    const pend = dc.parts.filter((p) => !p.unknown && !p.ok && !batch.some((b) => b.kind === 'word' && b.name === p.w)).map((p) => p.w);
    if (unk.length) B('name', `미등록 단어: ${unk.join(', ')} — 단어를 같이 작성하세요`);
    if (pend.length) Wn('name', `승인 전 단어: ${pend.join(', ')}`);
    const NL = pol.naming;
    if (dc.sus) LV(NL.splitSuspectLvl, 'name', '1음절 분해 의심 — 단어 구성을 확인하세요', 'naming.splitSuspect');
    if (abbr && !unk.length && abbr !== want) LV(NL.composeLvl, 'abbr', `영문약어명은 단어 약어 조합 ${want}여야 함`, 'naming.compose');
    if (k === 'term') {
      const dm = (it.dom || '').trim();
      const known = new Set(dict.filter((x) => x.kind === 'domain' && okEntry(x)).map((x) => x.name));
      if (!dm) B('dom', '도메인이 비어 있음');
      else if (!known.has(dm) && !batch.some((b) => b.kind === 'domain' && b.name === dm)) B('dom', `도메인 '${dm}'이 사전에 없음`);
      const last = dc.parts[dc.parts.length - 1];
      const fws = formatWords().concat(batch.filter((b) => b.kind === 'word' && b.isFormat).map((b) => b.name));
      if (last && !fws.includes(last.w)) LV(NL.endsWithFormatWordLvl, 'name', `형식단어로 끝나지 않음(끝 단어 '${last.w}')`, 'naming.endsWithFormatWord');
      else if (last && dm) {
        const c = classOfFw(last.w);
        if (c && !dm.startsWith(c.name) && !dm.startsWith(last.w)) Wn('dom', `끝 단어 '${last.w}'의 분류는 '${c.name}' — 도메인 ${dm}과 다름`);
      }
    }
    if (k === 'entity-term' && !entitySuffixRe(pol).test(name))
      LV(pol.model.entitySuffixLvl, 'name', `엔터티 분류어(${entitySuffixes(pol).map((x) => x.w).join(' · ')})로 끝나지 않음`, 'naming.entitySuffix');
  }

  if (k === 'domain') {
    const domainClass = (cls: string | undefined): void => {
      if (!cls) return;
      // 이름 해석은 엑셀 반영 저장(api toRequestItems)과 같은 domainRefOf — 활성 분류 → (같이 쓰는 분류) → 활성 그룹(그룹만 연결, F-1205 · TP6G7C1-01).
      // 그룹만 연결은 엑셀 문맥(ctx.groupRef)에서만 — 일반 신청은 분류 검사 그대로(TP6G7C1-RR1-01)
      const ref = domainRefOf(cls, classes, groups);
      const c: { group?: string } | undefined = (ref && 'cls' in ref ? ref.cls : undefined) ?? batch.find((b) => b.kind === 'class' && b.name === cls);
      if (!c && ctx.groupRef && ref && 'grp' in ref) return;
      if (!c) B('name', `도메인분류 '${cls}'가 없음 — 분류를 같이 작성하세요`);
      else if (it.dg && c.group) {
        const g = groups.find((x) => x.id === c.group);
        if (g && g.name !== it.dg) B('dg', `분류 '${cls}'의 그룹은 '${g.name}'`);
      }
    };
    if (isPrivacyKind(it.privacyKind) && privacyNeedsEncryption({ kind: it.privacyKind, enc: it.encrypted ? 'two' : 'none' })) {
      LV(privacyEncLevel(pol), 'security', privacyEncText(it.privacyKind), 'privacy.enc');
    }
    // 공통표준 신청(T-P3-601) — 도메인명 형식 · 타입은 원본(행안부)이 정한 대로 두고, 분류는 이름에서 뽑지 않고 실린 값(cls)의 참조만 본다
    const pd = ctx.common ? null : parseDomName(name, types);
    if (ctx.common) domainClass(it.cls);
    else if (!pd) B('name', '도메인명은 분류명 + 축약명(데이터 타입 · 축약명에 등록된 것) + 길이[,소수점] — 예: 금액N15, 금액N18,2, 일시T3');
    else {
      const { cls, ab: ty, len, sc } = pd;
      const tt: Partial<CheckType> = types.find((t) => t.ab === ty) ?? {};
      if (tt.active === false) B('name', `축약명 ${ty}(${tt.n})는 사용 중지된 타입입니다`);
      if ((tt.arg === 'n' || tt.arg === 'p,s') && !len) B('name', `${ty} 타입은 길이가 필요`);
      if (sc && tt.arg !== 'p,s') B('name', '소수점은 정밀도 · 소수점(p,s) 타입만');
      if (tt.arg === '' && len) B('name', `${ty} 타입은 길이를 쓰지 않음`);
      if (tt.arg === 'f' && len && +len > 9) B('name', `${ty} 타입의 길이는 초 아래 자릿수 0~9`);
      if (tt.scope && tt.scope !== '공통' && ((it.codeScope === 'system' ? it.sys : undefined) || it.scope || '공통') !== tt.scope) B('name', `${ty}는 ${ctx.sysName?.[tt.scope] ?? tt.scope} 전용 타입 — 도메인도 같은 시스템 전용으로만 만들 수 있음`);
      domainClass(cls);
    }
  }

  if (k === 'class') {
    if (classes.some((x) => x.name === name && x.active)) B('name', '같은 이름의 분류가 있음');
    if (!it.fw) B('fw', '연결 형식단어가 비어 있음');
    else if (!formatWords().includes(it.fw) && !batch.some((b) => b.kind === 'word' && b.name === it.fw && b.isFormat)) B('fw', `'${it.fw}'은 형식단어가 아님`);
    if (!it.group || !groups.some((g) => g.id === it.group && g.active)) B('group', '도메인 그룹을 고르세요');
  }

  if (k === 'code') {
    const vals = it.vals ?? [];
    const dm = (it.dom || '').trim();
    const domain = dict.find((x) => x.kind === 'domain' && x.name === dm && okEntry(x));
    const ownType = it.ownType || null, ownLength = it.ownLength || null;
    if (!abbr) B('abbr', '영문 코드명이 비어 있음');
    // 규격(MD-30 · T-P3-901) — 도메인 아니면 자체 규격. 코드값 검사는 규격과 함께 dict-code 한 곳에서(MD-31)
    if (dm && (ownType || ownLength)) B('dom', '도메인을 고르면 자체 규격은 비우세요');
    else if (!!ownType !== !!ownLength) B('dom', '자체 규격은 타입과 길이를 함께 정하세요');
    else if (dm && !domain && !batch.some((b) => b.kind === 'domain' && b.name === dm)) B('dom', `도메인 '${dm}'이 사전에 없음`);
    else if (!dm && !ownType && opOf(it) === 'add') out.push({ f: 'dom', msg: '도메인도 자체 규격(타입 · 길이)도 없음 — 코드값 길이를 검사하지 않음', lvl: 'warn', rule: 'code.spec' });
    for (const msg of codeValueProblems(vals, codeSpecOf({ dom: dm, domain, ownType, ownLength }))) B('vals', msg);
  }
  if (k !== 'class') {
    // 적용 범위(F-414 · F-801 · TP3007-01) — 반영 재검사와 같은 판정(dict-scope): finalDictScope(신청 칸, 원본) → dictScopeProblems.
    // 신규는 원본 없음(빈 값 = 기관 공통). 변경은 신청에 실린 칸만 after로 넘기고 원본(ctx.orig)을 같이 넘긴다.
    // 대상 생략(undefined) = 원본 유지, 명시적 비움(null) = 대상 없음 — 원본이 있으면 둘을 구분해 after에 싣는다.
    // 변경인데 원본을 모르면(지금 서버 · 클라이언트는 원본을 합친 최종값을 항목으로 넘김) 수정 전 판정 그대로: 범위가 있을 때만 항목 값으로(TP3007-R1-01).
    if (opOf(it) === 'add') out.push(...dictScopeProblems(finalDictScope({ scope: it.codeScope, targetSystem: it.sys }), { kind: k }));
    else if (opOf(it) === 'change') {
      if (ctx.orig !== undefined) {
        const after: Record<string, unknown> = {};
        if (it.codeScope !== undefined) after.scope = it.codeScope;
        if (it.sys !== undefined) after.targetSystem = it.sys;
        out.push(...dictScopeProblems(finalDictScope(after, ctx.orig), { kind: k }));
      } else if (it.codeScope !== undefined) out.push(...dictScopeProblems({ scope: it.codeScope, targetSystem: it.sys?.trim() || null }, { kind: k }));
    }
  }
  // 공통표준 신청(BH-std-common-044) — 기관의 형식 · 명명 규칙(rule이 붙은 줄)은 보지 않는다. 중복 · 참조 · 진행 중 신청은 그대로
  return ctx.common ? out.filter((p) => !p.rule) : out;
}

/**
 * 용어 · 엔터티 용어 분해 + 단어 약어 결합(checkItem naming.compose와 decompSummary가 같이 쓴다) — batch = 같이 작성 중인 다른 행,
 * parts = 고른 분해(CheckItem.parts — 맞으면 그 분해, 아니면 기본 분해).
 */
function composeTerm(name: string, k: CheckItem['kind'], ctx: CheckCtxInput, batch: readonly CheckItem[], parts?: readonly string[]): { dc: DecomposeResult; want: string } {
  const pol = ctx.policy ?? defaultCheckPolicy();
  const dc = decomposeName(k === 'entity-term' ? name.replace(entitySuffixRe(pol), '') : name, ctx, batch.filter((b) => b.kind === 'word'), parts);
  const sep = pol.naming.sep;
  const sfx = k === 'entity-term' ? entitySuffixes(pol).find((x) => name.endsWith(x.w))?.a : '';
  return { dc, want: dc.parts.map((p) => p.abbr || '?').join(sep) + (sfx ? sep + sfx : '') };
}

/** 분해 결과(F-373 — 미리 검사 응답 decomp): 조각(단어 · 약어 · 승인된 단어인가) · 결합 약어(모르는 조각은 ?) · 모르는 글자 묶음 · 1음절 분해 의심 */
export interface DecompSummary {
  parts: Array<{ w: string; abbr: string; ok: boolean }>;
  abbr: string;
  unknown: string[];
  sus: boolean;
}

/** 용어 · 엔터티 용어의 분해 요약 — 그 밖의 종류 · 빈 이름은 null. ctx.batch(같이 작성 중인 행)의 단어도 쓴다(checkItems와 같음) */
export function decompSummary(it: CheckItemP, ctx: CheckCtxInput): DecompSummary | null {
  const name = (it.name || '').trim();
  if ((it.kind !== 'term' && it.kind !== 'entity-term') || !name) return null;
  const { dc, want } = composeTerm(name, it.kind, ctx, (ctx.batch ?? []).filter((b) => b !== it), it.parts);
  return {
    parts: dc.parts.filter((p) => !p.unknown).map((p) => ({ w: p.w, abbr: p.abbr ?? '', ok: !!p.ok })),
    abbr: want,
    unknown: dc.parts.filter((p) => p.unknown).map((p) => p.w),
    sus: dc.sus,
  };
}

/** 여러 항목을 한 번에(POST /dictionary/check · 신청 재검사) — 항목마다 나머지 항목이 batch. ctx.batch는 무시한다 */
export function checkItems(items: readonly CheckItem[], ctx: Omit<CheckCtxInput, 'batch' | 'self'>): Array<{ key: string | undefined; problems: CheckProblem[] }> {
  return items.map((it) => ({ key: it.key, problems: checkItem(it, { ...ctx, batch: items, self: opOf(it) === 'add' ? undefined : it.id }) }));
}

/** 막는 문제가 있는가 — 제출 · 승인 직전 재검사의 판정 */
export const hasBlocking = (ps: readonly CheckProblem[]): boolean => ps.some((p) => p.lvl === 'block');

/* ---------- 묶음 검사 색인(T-P3-112) ---------- */

/** 항목 하나의 판정에 쓰이는 줄만 추린 ctx — 순서는 원래 배열 그대로 */
export interface NarrowedCheckCtx<D, O, B> { dict: D[]; open: O[]; batch: B[] }

/**
 * 많은 항목을 한 번에 검사할 때 쓰는 색인 — checkItem은 항목마다 ctx.dict · open · batch 전체를 훑어 10만 항목이면 제곱으로 돈다.
 * 한 번 만들어 두고 항목마다 ‘그 항목의 판정이 볼 수 있는 줄’만 추려 checkItem에 그대로 넘긴다(판정 규칙은 checkItem 하나 — 여기서는 줄만 고른다).
 * 추리는 기준은 checkItem · decomposeName이 보는 것 전부를 넉넉히 담는다(남는 줄은 결과를 바꾸지 않는다 — 같은 순서라 find · some의 첫 줄도 같다):
 *   같은 이름(종류 무관) · 그 이름을 금칙어로 둔 단어 · 단어의 약어 앞 4자 · 동의어/금칙어 겹침 · 도메인 · 형식단어 이름 ·
 *   용어 · 엔터티 용어는 이름의 모든 부분 글자와 같은 이름(분해 · 형식단어) + 묶음의 이름 바꾸는 단어는 사전의 옛 이름으로도.
 * checkItem이 보는 줄을 늘리면 여기도 함께 늘린다 — dict-check-narrow.test.ts가 전체를 넘긴 결과와 견준다.
 */
export function checkCtxNarrower<D extends CheckDictEntry, O extends CheckOpenItem, B extends CheckItem>(
  src: { dict: readonly D[]; open?: readonly O[]; batch?: readonly B[] },
): (it: CheckItemP) => NarrowedCheckCtx<D, O, B> {
  const { dict, open = [], batch = [] } = src;
  type Idx = Map<string, number[]>;
  const put = (m: Idx, k: string, i: number) => {
    const l = m.get(k);
    if (l) l.push(i);
    else m.set(k, [i]);
  };
  const dName: Idx = new Map(), dForbid: Idx = new Map(), dSyn: Idx = new Map(), dAbbr4: Idx = new Map(), dAbbr3: Idx = new Map();
  const dFirstId = new Map<string, number>();
  const oName: Idx = new Map(), bName: Idx = new Map(), bTrim: Idx = new Map(), bAbbr: Idx = new Map(), bOld: Idx = new Map();
  const bClass: number[] = [];
  let maxLen = 0;
  dict.forEach((x, i) => {
    put(dName, x.name, i);
    maxLen = Math.max(maxLen, x.name.length);
    if (!dFirstId.has(x.id)) dFirstId.set(x.id, i);
    if (!isWordEntry(x)) return;
    for (const f of new Set(x.forbid ?? [])) put(dForbid, f, i);
    for (const s of new Set(x.syn ?? [])) put(dSyn, s, i);
    const a = x.abbr ?? '';
    put(dAbbr4, a.slice(0, 4), i);
    put(dAbbr3, a.slice(0, 3), i);
  });
  open.forEach((x, i) => {
    put(oName, x.item.name, i);
    maxLen = Math.max(maxLen, (x.item.name ?? '').length);
  });
  batch.forEach((x, i) => {
    const name = x.name || '';
    put(bName, name, i);
    put(bTrim, name.trim(), i);
    maxLen = Math.max(maxLen, name.length);
    if (x.kind === 'class') bClass.push(i);
    if (x.kind !== 'word') return;
    if (x.abbr) put(bAbbr, x.abbr, i);
    const d = x.id ? dFirstId.get(x.id) : undefined;
    if (d !== undefined) put(bOld, dict[d]!.name, i); // 이름 바꾸는 단어 — 옛 이름은 분해에서 빠진다(옛 이름은 dict에도 있어 maxLen에 이미 들어 있다)
  });

  return (it) => {
    const name = (it.name || '').trim();
    const abbr = (it.abbr || '').trim();
    const ds = new Set<number>(), os = new Set<number>(), bs = new Set<number>();
    const add = (to: Set<number>, l: readonly number[] | undefined) => { for (const i of l ?? []) to.add(i); };
    const addName = (n: string) => { add(ds, dName.get(n)); add(os, oName.get(n)); add(bs, bName.get(n)); add(bs, bOld.get(n)); };
    addName(name);
    add(bs, bTrim.get(name));
    add(ds, dForbid.get(name));
    if (it.kind === 'word') {
      for (const s of [...(it.syn ?? []), ...(it.forbid ?? [])]) { add(ds, dName.get(s)); add(ds, dSyn.get(s)); add(ds, dForbid.get(s)); }
      if (abbr) {
        add(bs, bAbbr.get(abbr));
        // 같은 약어 · 비슷한 약어(앞 4자 — 사전 약어가 4자보다 짧으면 그 약어 전체가 앞부분)
        for (let n = 0; n <= Math.min(4, abbr.length); n++) add(ds, dAbbr4.get(abbr.slice(0, n)));
        if (abbr.length === 3) add(ds, dAbbr3.get(abbr));
      }
      // 복합어 경고(MD-07) — 이름의 부분 글자와 같은 사전 단어
      for (let i = 0; i < name.length; i++) for (let j = i + 1; j <= Math.min(name.length, i + maxLen); j++) add(ds, dName.get(name.slice(i, j)));
    }
    const dm = (it.dom || '').trim();
    if (dm) addName(dm);
    if (it.fw) addName(it.fw);
    if (it.kind === 'domain') add(bs, bClass);
    if (it.kind === 'term' || it.kind === 'entity-term') {
      for (let i = 0; i < name.length; i++) for (let j = i + 1; j <= Math.min(name.length, i + maxLen); j++) addName(name.slice(i, j));
    }
    // 묶음 단어가 가리키는 사전 항목(분해가 ID로 첫 항목을 찾는다)
    for (const i of bs) {
      const id = batch[i]!.id;
      const d = id ? dFirstId.get(id) : undefined;
      if (d !== undefined) ds.add(d);
    }
    const pick = <T>(from: readonly T[], s: Set<number>) => [...s].sort((a, b) => a - b).map((i) => from[i]!);
    return { dict: pick(dict, ds), open: pick(open, os), batch: pick(batch, bs) };
  };
}
