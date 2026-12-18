import {
  DBMS_NAME_MAX, DDL_ENDED_STEP_NAME, gateBMessage,
  type Dbms, type DdlBasisKind, type DdlEndedStep, type DdlPreset, type DdlScope, type FieldRule, type GateBFix, type GateBLevel, type GateBMessageKey,
  type GateBRuleId, type LogicalType, type NamingTemplate, type StdStatus,
} from '@neodb/domain';
import { DDL_DIALECTS, onDeleteClause, type DdlDialect } from './ddl-dialects.js';
import { isDbmsReserved, modelRuleProblems } from './dict-check.js';
import { physName } from './naming.js';
import { logicalTypeOf } from './datatype.js';
import { dbmsKey, defaultTypeRules, physType, typeFits, type SystemTypeMap } from './type-map.js';
import type { TermSig } from '@neodb/model-doc';

/**
 * 물리 타입 한 가지의 인수 모양 — 매핑 규칙 형식(type-map PH_RE: 이름 + (n) · (p,s) · (숫자))에서 온다.
 * none = 인수 없음(DATE · CLOB) · n = 인수 하나(VARCHAR2(n) · TIMESTAMP(n)) · ps = 정밀도와 소수(NUMBER(p,s)).
 * lo · hi = 첫 인수 범위(hi null = 끝없음), slo · shi = 소수 범위(null이면 0 ~ p), sLeP = 소수 ≤ 정밀도. 고정 매핑(TIMESTAMP(0))은 lo = hi = 그 값.
 */
interface PhysTypeSpec { shape: 'none' | 'n' | 'ps'; lo: number; hi: number | null; slo?: number; shi?: number; sLeP?: boolean }
type PhysTypeSpecs = Map<string, PhysTypeSpec[]>;

/**
 * DBMS · 타입별 인수 범위(재리뷰 TP6R05-RR1-02) — 기본 매핑 표(DEFAULT_TYPE_RULES)에 있는 인수 받는 타입마다 공식 문서의 범위.
 * 가변 인수(n · p,s)는 이 표와 매핑 규칙 중 더 작은 상한을 쓴다. 표에 없는 이름은 매핑 규칙의 lo · hi로 검증한다.
 * - Oracle 19c SQL Language Reference ‘Data Types’: CHAR 1 ~ 2000, VARCHAR2 1 ~ 4000(MAX_STRING_SIZE 표준), NUMBER p 1 ~ 38 · s -84 ~ 127(s > p 허용), TIMESTAMP 소수 초 0 ~ 9.
 * - Tibero: Oracle 호환 — 기본 매핑과 같이 Oracle 범위를 쓴다(Tibero가 더 넓은 범위는 막힐 수 있으나 잘못된 SQL은 나가지 않는다).
 * - PostgreSQL 17 ‘Numeric Types’ · ‘Character Types’ · ‘Date/Time Types’: NUMERIC p 1 ~ 1000 · s -1000 ~ 1000, CHAR · VARCHAR 1 ~ 10485760, TIMESTAMP · TIME 0 ~ 6.
 * - MySQL 8.0 ‘Fixed-Point Types’ · ‘The CHAR and VARCHAR Types’ · ‘Fractional Seconds’: DECIMAL p 1 ~ 65 · s 0 ~ 30 · s ≤ p, CHAR 0 ~ 255, VARCHAR 0 ~ 65535, DATETIME · TIMESTAMP · TIME 0 ~ 6.
 */
type ArgRange = { lo: number; hi: number; slo?: number; shi?: number; sLeP?: boolean };
const ORACLE_ARGS: Readonly<Record<string, ArgRange>> = {
  CHAR: { lo: 1, hi: 2000 }, VARCHAR2: { lo: 1, hi: 4000 }, NUMBER: { lo: 1, hi: 38, slo: -84, shi: 127 }, TIMESTAMP: { lo: 0, hi: 9 },
};
const ARG_RANGES: Readonly<Record<Dbms, Readonly<Record<string, ArgRange>>>> = {
  Oracle: ORACLE_ARGS,
  Tibero: ORACLE_ARGS,
  PostgreSQL: {
    CHAR: { lo: 1, hi: 10485760 }, VARCHAR: { lo: 1, hi: 10485760 }, NUMERIC: { lo: 1, hi: 1000, slo: -1000, shi: 1000 },
    TIMESTAMP: { lo: 0, hi: 6 }, TIME: { lo: 0, hi: 6 },
  },
  MySQL: {
    CHAR: { lo: 0, hi: 255 }, VARCHAR: { lo: 0, hi: 65535 }, DECIMAL: { lo: 1, hi: 65, slo: 0, shi: 30, sLeP: true },
    DATETIME: { lo: 0, hi: 6 }, TIMESTAMP: { lo: 0, hi: 6 }, TIME: { lo: 0, hi: 6 },
  },
};

const RULE_TPL_RE = /^([A-Za-z][A-Za-z0-9_ ]*?)\s*(?:\((n|p|p,s|\d+)\))?$/;
const words = (s: string): string => s.trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * 이 시스템(DBMS)의 물리 타입 — 쓰는 논리 타입마다 시스템 매핑 규칙(없으면 DBMS 기본 규칙)의 물리 타입(physType과 같은 규칙 선택)을 이름별 인수 모양 · 범위로.
 * F-1773: 가져온 속성은 파일의 물리 타입(VARCHAR2 등)을 그대로 둔다(목업 import-excel.html 542 · import.html 255 attrOf t: c.tn) — 여기 있는 타입이면 검증해 DDL에 쓴다.
 */
function physTypeSpecs(types: readonly LogicalType[], dbms: string, systemMap?: SystemTypeMap): PhysTypeSpecs {
  const out: PhysTypeSpecs = new Map();
  const table = ARG_RANGES[dbmsKey(dbms)];
  for (const lt of types) {
    if (systemMap && !typeFits(lt, systemMap.code, dbms)) continue;
    const saved = systemMap?.rules[lt.ab];
    for (const r of Array.isArray(saved) ? saved : defaultTypeRules(dbms, lt)) {
      const m = RULE_TPL_RE.exec(String(r.t ?? '').trim());
      if (!m) continue;
      const arg = m[2];
      const name = words(m[1]!);
      const range = table[name]; // 범위 표(공식 문서, 이름은 대문자라 Object 원형 키와 겹치지 않음) — 없으면 매핑 규칙 범위
      const spec: PhysTypeSpec = !arg ? { shape: 'none', lo: 0, hi: null }
        : /^\d+$/.test(arg) ? { shape: 'n', lo: Number(arg), hi: Number(arg) } // 고정 매핑(TIMESTAMP(0)) — 그 값만
        : range ? { shape: arg === 'p,s' ? 'ps' : 'n', ...range, hi: Math.min(range.hi, r.hi ?? range.hi) }
        : arg === 'p,s' ? { shape: 'ps', lo: Math.max(1, r.lo ?? 1), hi: r.hi ?? null }
        : { shape: 'n', lo: r.lo ?? 0, hi: r.hi ?? null };
      out.set(name, [...(out.get(name) ?? []), spec]);
    }
  }
  return out;
}

/** DBMS별 허용 수식어 — 괄호 안 BYTE · CHAR(Oracle 계열 문자 타입), 뒤 TIME ZONE(TIMESTAMP · TIME), UNSIGNED(MySQL 수 타입) */
const ORACLE_LIKE = new Set(['Oracle', 'Tibero']);
const TAIL_RE = / (WITH(?: LOCAL)? TIME ZONE|WITHOUT TIME ZONE|UNSIGNED)$/;
const BODY_RE = /^([A-Z][A-Z0-9_]*(?: [A-Z][A-Z0-9_]*)*)(?: ?\( ?(\d{1,9})(?: ?, ?(-?\d{1,9}))?(?: (BYTE|CHAR))? ?\))?$/;
function tailAllowed(tail: string, name: string, dbms: string, spec: PhysTypeSpec): boolean {
  if (tail === 'UNSIGNED') return dbms === 'MySQL' && spec.shape === 'ps';
  if (!/^TIMESTAMP$|^TIME$/.test(name)) return false;
  if (ORACLE_LIKE.has(dbms)) return name === 'TIMESTAMP' && tail !== 'WITHOUT TIME ZONE';
  return dbms === 'PostgreSQL' && !tail.includes('LOCAL');
}

/**
 * 가져온 물리 타입 검증 · 다시 조립(F-1773, 리뷰 TP6R05-01) — 원문을 그대로 넣지 않는다.
 * 이름이 이 시스템 매핑에 없으면 nomap, 이름은 있지만 인수 개수 · 숫자 · 범위 · 수식어가 맞지 않거나 뒤에 다른 글자(; · 주석 · SQL)가 붙으면 badtype.
 * 통과하면 검증된 이름 · 인수 · 수식어로 다시 만든다 — 인수는 괄호 안 값, 없으면 속성의 길이 · 소수(목업 typeStr). 인수 없는 타입(DATE)은 길이를 무시한다(physType과 같음).
 */
function physTypeOut(raw: string, len: number | null | undefined, scale: number | null | undefined, dbms: string, specs: PhysTypeSpecs): { t: string | null; why: '' | 'nomap' | 'badtype' } {
  const all = raw.trim().replace(/\s+/g, ' ');
  const up = all.toUpperCase();
  const tail = TAIL_RE.exec(up)?.[1] ?? '';
  const body = tail ? all.slice(0, all.length - tail.length - 1) : all;
  const head = words(body.replace(/\(.*$/s, ''));
  const cands = specs.get(head);
  if (!cands) return { t: null, why: 'nomap' };
  const bad = { t: null, why: 'badtype' as const };
  const m = BODY_RE.exec(body.toUpperCase());
  if (!m || words(m[1]!) !== head) return bad;
  const inParen = m[2] != null;
  const p = inParen ? Number(m[2]) : len;
  const s = inParen ? (m[3] != null ? Number(m[3]) : null) : scale;
  const unit = m[4] ?? '';
  const isInt = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isInteger(v);
  const argFits = (c: PhysTypeSpec): boolean => {
    if (p == null) return s == null && !unit; // 길이 없음 — 이름만(목업 typeStr)
    if (!isInt(p) || p < c.lo || (c.hi != null && p > c.hi)) return false;
    if (c.shape === 'n') return (inParen ? m[3] == null : true) && (!unit || (ORACLE_LIKE.has(dbms) && head.includes('CHAR')));
    if (unit || s == null) return !unit;
    if (!isInt(s)) return false;
    return c.slo != null ? s >= c.slo && s <= (c.shi ?? s) && (!c.sLeP || s <= p) : s >= 0 && s <= p; // 범위 표 없으면 0 ~ p
  };
  // 재리뷰 TP6R05-RR1-01: 길이 · 소수가 있고 인수를 받는 매핑이 있으면 그것만(DATETIME + 3 → DATETIME(3), DATETIME + 7은 범위 밖 차단).
  // 인수를 받는 매핑이 없는 이름만 길이를 무시한다(DATE + 7 → DATE, physType과 같음)
  const withArg = p != null && cands.some((c) => c.shape !== 'none');
  const spec = cands.find((c) => (c.shape === 'none' ? !withArg && !inParen && !unit : argFits(c)));
  if (!spec || (tail && !tailAllowed(tail, head, dbms, spec))) return bad;
  const name = m[1]!; // 검증된 영문 · 숫자 · _ 낱말(대문자)
  const args = spec.shape === 'none' || p == null ? '' : `(${p}${spec.shape === 'ps' && s != null ? ',' + s : ''}${unit ? ' ' + unit : ''})`;
  return { t: `${name}${args}${tail ? ' ' + tail : ''}`, why: '' };
}

/**
 * DDL 변환(T-P2-701) — 설계 §5.5 `rules.ddl(snapshot, dbms, 명명 템플릿, 타입 매핑)`, 목업 ddl.html draw() 202 ~ 299줄.
 * 브라우저 · 서버 공통 순수 함수(시각 · 난수 · Node API 없음) — 같은 입력이면 같은 글자(§13.7). 게이트 B(gateB)는 같은 계산의 점검 부분이다.
 * 입력 모델은 @neodb/model-doc Snapshot의 구조적 부분집합(형은 TermSig만 model-doc에서 가져온다 — T-P6-302b) — 스냅샷을 그대로 넘겨도 된다.
 * 지운 항목(del 표시가 있는 작업본 투영)과 참조 사본(ref)은 DDL에서 뺀다(§13.1).
 */

/* ---------- 입력 ---------- */

export interface DdlAttr {
  id: string; name: string; phys: string;
  /** 논리 타입 축약(예 V · N · D) — 물리 타입은 physType이 계산 */
  type: string | null; len: number | null; scale: number | null;
  pk: boolean; nn: boolean; desc: string;
  /** 기본값(SQL 식 그대로 — model-doc AttrSnap.defaultValue). 있으면 extra.attrs[id].def보다 먼저 */
  defaultValue?: string;
  /** 도메인 id — 있으면(null 포함) extra.attrs[id].domain보다 먼저. 속성 id가 엔터티끼리 겹쳐 extra(속성 id만)로 가릴 수 없을 때 싣는다(F-052) */
  domain?: string | null;
  del?: unknown;
}
export interface DdlEntity { id: string; name: string; phys: string; desc: string; ref?: { area: string; id: string } | null; attrs: DdlAttr[]; del?: unknown }
/** 관계 — from = 부모, to = 자식(model-doc RelationSnap), fk = 자식 속성 id ↔ 부모 속성 id */
export interface DdlRelation { id: string; from: string; to: string; kind: string; onDelete: string; fk: ReadonlyArray<{ child: string; parent: string }>; del?: unknown }

/** model-doc에 아직 없는 칸(공동 편집 후속 — 칸이 생기면 여기서 옮긴다). 없으면 생략 */
export interface DdlExtra {
  /** 속성 id → 기본값(SQL 식 그대로) · 표준 상태 · 예외 사유 */
  attrs?: Readonly<Record<string, { def?: string; s?: StdStatus; exReason?: string; /** 연결한 용어 신청 문서(s = req) — stdJudge 신청 상태 */ reqDoc?: string;
    /** T-P2-501 표준 맞추기 칸(model-doc 칸이 생기면 503이 옮긴다 — @neodb/domain STD_ALIGN_FIELDS): 연결 용어 id · 도메인 id · 후보 연결 · 비대상 사유 */
    term?: string; domain?: string; cand?: boolean; naReason?: string;
    /** T-P6-302b 연결 당시 참조 서명(model-doc AttrSnap.sig — D-188) — 판정 지문 attrJudgeSig · worker ‘연결 기준 변경’ 비교가 읽는다 */
    sig?: TermSig }>>;
  /** 관계 id → FK 제외 사유 */
  relations?: Readonly<Record<string, { noFk?: string }>>;
  /** 엔터티 id → UK 열 묶음(속성 id 목록마다 UNIQUE 하나) */
  entities?: Readonly<Record<string, { uks?: ReadonlyArray<readonly string[]>; /** 연결한 엔터티 용어 신청 문서 — stdJudge 엔터티 행 */ reqDoc?: string;
    /** T-P2-501 표준 맞추기 칸: 엔터티 용어 id · 예외 표시 · 예외 사유 */
    term?: string; ex?: boolean; exReason?: string;
    /** T-P6-302b 엔터티 용어 연결 당시 참조 서명(model-doc EntitySnap.sig — D-188) */
    sig?: TermSig }>>;
}
export interface DdlModel { entities: readonly DdlEntity[]; relations: readonly DdlRelation[]; extra?: DdlExtra }

/** 출처(머리 주석 둘째 줄 — BH-ddl-036). 스냅샷 해시는 601 몫, 여기서는 받은 값을 쓴다 */
export interface DdlProvenance { kind: DdlBasisKind; ver: number; docId: string | null; snapshotHash: string | null; step?: DdlEndedStep }

/** 게이트 B가 보는 검수 기준 — CheckPolicy에 모델 이름 규칙(목업 pol.model.entity · attr)을 더한 모양. 물리명 규칙만 게이트 B, 이름 규칙은 준수율도 */
export interface DdlPolicy {
  ver: number;
  model?: { entity?: { name?: FieldRule; phys?: FieldRule }; attr?: { name?: FieldRule; phys?: FieldRule } };
}

export interface DdlOptions {
  preset: DdlPreset;
  /** 주석 포함(기본 켬 — BH-ddl-014) */
  comments?: boolean;
  /** FK 포함(기본 켬, CREATE에서만 — BH-ddl-015) */
  fk?: boolean;
  scope: DdlScope;
  /** scope = pick일 때 고른 엔터티 id */
  tables?: readonly string[];
}

export interface DdlInput {
  model: DdlModel;
  /** ALTER 비교 확정본 — 없으면 주석 + 전체 CREATE(BH-ddl-013) */
  base?: DdlModel | null;
  dbms: Dbms;
  schema: string;
  /** 논리 타입 목록(types.logical_types) */
  types: readonly LogicalType[];
  /** 시스템 타입 매핑 — 없으면 DBMS 기본 규칙 */
  typeMap?: SystemTypeMap;
  naming: NamingTemplate;
  opts: DdlOptions;
  header: { system: string; area: string; badge: string; provenance: DdlProvenance; baseVer?: number | null };
  /** modelInvariants 결과 — 호출 쪽이 계산(model-doc) */
  invariants?: ReadonlyArray<{ code: string; ids: readonly string[]; message: string }>;
  policy?: DdlPolicy;
  /** 같은 시스템 다른 영역의 테이블명(확정본 · 작업본) — 임시 이름 고르기 */
  takenNames?: readonly string[];
}

/* ---------- 출력 ---------- */

export interface Finding { id: GateBRuleId; lvl: GateBLevel; msg: string; entityId?: string; attrId?: string; relId?: string; fix: GateBFix }
export interface GateBResult { block: Finding[]; warn: Finding[]; counts: { tables: number; relations: number; block: number; warn: number } }
export interface DdlLine { text: string; kind: 'stmt' | 'comment' | 'error'; entityId?: string }
export interface DdlRename { from: string; to: string; tmp: boolean }
export interface DdlResult {
  lines: DdlLine[];
  /** 줄을 \n으로 이음 · BOM 없음(BOM은 파일 쓰는 쪽 — 702) */
  text: string;
  lineCount: number;
  gate: GateBResult;
  /** 테이블 이름 변경(순서대로 — 임시 이름 포함) */
  renames: DdlRename[];
}

/* ---------- 도움 ---------- */

const VALID = /^[A-Z][A-Z0-9_]*$/;
/**
 * 따옴표 없는 식별자 규칙(DBMS 문서 기준 — TP2701-01 · R1-04). SQL에 넣는 모든 식별자(스키마 · 범위 밖 부모 · 비교 사본 이름 · 생성한 제약 이름)를 본다.
 * 테이블 · 컬럼 물리명(이번 모델)은 더 좁은 VALID(표준 물리명 규칙)로 따로 본다.
 * - Oracle · Tibero: 데이터베이스 문자 집합의 글자로 시작, 글자 · 숫자 · _ $ # (한글 등 다국어 글자 허용)
 * - PostgreSQL: 글자(유니코드 문자) · _ 로 시작, 글자 · 숫자 · _ $
 * - MySQL: ASCII 글자 · 숫자 · $ _ 와 U+0080 ~ U+FFFF, 숫자만으로 된 이름은 안 됨
 * 길이: Oracle · Tibero · PostgreSQL = UTF-8 바이트, MySQL = 글자(DBMS_NAME_MAX).
 */
const IDENT_RE: Readonly<Record<Dbms, RegExp>> = {
  Oracle: /^\p{L}[\p{L}\p{N}_$#]*$/u,
  Tibero: /^\p{L}[\p{L}\p{N}_$#]*$/u,
  PostgreSQL: /^[\p{L}_][\p{L}\p{N}_$]*$/u,
  MySQL: /^(?![0-9]+$)[0-9A-Za-z$_\u0080-￿]+$/u,
};
/** UTF-8 바이트 수(브라우저 · 서버 공통 — TextEncoder · Buffer 없이) */
const utf8Len = (s: string): number => {
  let n = 0;
  for (const ch of s) { const c = ch.codePointAt(0)!; n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; }
  return n;
};
/**
 * 식별자 값 하나의 판정(F-415 — 시스템 스키마 등록 검사가 DDL 판정과 같은 규칙을 쓰게): 따옴표 없는 식별자 규칙(IDENT_RE) · 길이(DBMS_NAME_MAX —
 * Oracle · Tibero · PostgreSQL은 UTF-8 바이트, MySQL은 글자) · 예약어. 통과면 null, 아니면 'ident' | 'length' | 'reserved'.
 */
export function identProblem(name: string, dbms: Dbms): 'ident' | 'length' | 'reserved' | null {
  if (!IDENT_RE[dbms].test(name)) return 'ident';
  if ((dbms === 'MySQL' ? [...name].length : utf8Len(name)) > DBMS_NAME_MAX[dbms]) return 'length';
  return isDbmsReserved(name, dbms) ? 'reserved' : null;
}
const bad = (p: string | null | undefined) => !p || p === '—';
const U = (s: string) => String(s).toUpperCase();
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** 주석(--) 안 글자 — 줄바꿈은 공백(다음 줄이 문장이 되지 않게) */
const oneLine = (s: unknown) => String(s ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ');
const disp = (p: string) => (bad(p) ? '—' : p);
const nm = (x: { phys: string; name: string }) => (bad(x.phys) ? x.name : x.phys);
const commentOf = (x: { name: string; desc: string }) => x.name + (x.desc ? ` — ${x.desc}` : '');
const bv = (v: number | null | undefined) => (v == null ? '직전' : `v${v}`);

interface Live { entities: DdlEntity[]; relations: DdlRelation[]; extra: DdlExtra }
const live = (m: DdlModel): Live => ({
  entities: m.entities.filter((e) => !e.del).map((e) => ({ ...e, attrs: e.attrs.filter((a) => !a.del) })),
  relations: m.relations.filter((r) => !r.del),
  extra: m.extra ?? {},
});
const byPhys = (a: DdlEntity, b: DdlEntity) => cmp(U(a.phys), U(b.phys)) || cmp(a.id, b.id);

/** 출처 주석 줄(BH-ddl-036) */
export function provenanceLine(p: DdlProvenance): string {
  const h = oneLine(p.snapshotHash ?? '');
  const doc = oneLine(p.docId ?? '');
  switch (p.kind) {
    case 'confirmed':
      return `-- 공식 DDL · 기준 v${p.ver} 확정본 · ${p.docId ? `결재 ${doc}` : '결재 문서 기록 없음'} · 스냅숏 ${h}`;
    case 'review':
      return `-- 검토용 · 결재 중 제출 사본 ${doc} · 스냅숏 ${h} — 승인 전이라 운영에 반영하지 마세요`;
    case 'ended':
      return `-- ${DDL_ENDED_STEP_NAME[p.step ?? 'rejected']} 제출 사본 ${doc} · 스냅숏 ${h} — 공식 DDL 아님`;
    default:
      return '-- 미리보기 — 승인 전(비공식) · 결재 문서 없음 — 운영에 반영하지 마세요';
  }
}

/** 겹치지 않는 이름 변경 순서(목업 orderRenames N-02 · N-03) — 연쇄는 뒤 것 먼저, 순환은 <이름>_TMP$n */
function orderRenames(list: ReadonlyArray<{ from: string; to: string }>, taken: readonly string[]): { out: DdlRename[]; fail: string | null } {
  const out: DdlRename[] = [];
  const pend = list.map((r) => ({ ...r }));
  const used = new Set(taken.map(U));
  for (const r of list) { used.add(U(r.from)); used.add(U(r.to)); }
  while (pend.length) {
    const i = pend.findIndex((r) => !pend.some((o) => o !== r && U(o.from) === U(r.to)));
    if (i >= 0) { const [r] = pend.splice(i, 1); out.push({ from: r!.from, to: r!.to, tmp: false }); continue; }
    const r = pend[0]!;
    let tmp: string | null = null;
    for (let n = 1; n < 100; n++) { const c = `${r.from.slice(0, 23)}_TMP$${n}`; if (!used.has(U(c))) { tmp = c; break; } }
    if (!tmp) return { out, fail: r.from };
    used.add(U(tmp));
    out.push({ from: r.from, to: tmp, tmp: true });
    r.from = tmp;
  }
  return { out, fail: null };
}

type TypeOut = { t: string | null; why: '' | 'none' | 'nomap' | 'nolen' | 'badtype' };

/** FK 판정(목업 fkOf 760줄 — 스냅샷의 fk 짝으로). ca · pa = 짝지은 자식 · 부모 속성(같은 순서 — modelCheck fkType이 다시 찾지 않고 쓴다) */
export type FkJudge = { st: 'none' | 'mn' } | { st: 'ex' | 'miss'; why: string } | { st: 'ok'; cols: string[]; pcols: string[]; ca: DdlAttr[]; pa: DdlAttr[] };
export function fkOf(r: DdlRelation, byId: Map<string, DdlEntity>, ex: DdlExtra): FkJudge {
  const p = byId.get(r.from);
  const c = byId.get(r.to);
  if (!p || !c) return { st: 'none' };
  if (r.kind === 'mn') return { st: 'mn' };
  const noFk = ex.relations?.[r.id]?.noFk;
  if (noFk) return { st: 'ex', why: noFk };
  if (bad(p.phys) || bad(c.phys)) return { st: 'miss', why: `${bad(c.phys) ? c.name : p.name} 테이블 물리명 없음` };
  const pk = p.attrs.filter((a) => a.pk);
  if (!pk.length) return { st: 'miss', why: `${p.name} PK 없음` };
  if (pk.some((a) => bad(a.phys))) return { st: 'miss', why: `${p.name} PK 물리명 없음` };
  const cc = pk.map((k) => {
    const pair = r.fk.find((x) => x.parent === k.id);
    return pair ? c.attrs.find((a) => a.id === pair.child) : undefined;
  });
  if (cc.some((x) => !x || bad(x.phys))) {
    const have = cc.filter((x) => x && !bad(x.phys)).length;
    const why = r.from === r.to ? '재귀 관계 — 역할명 FK 컬럼 지정 필요'
      : !r.fk.length ? 'FK 컬럼 없음'
        : have ? `부모 PK ${pk.length}개 중 ${have}개만 대응 — 나머지 컬럼 지정 필요` : 'FK 컬럼 이름이 부모 PK와 다름(역할명) — 대응 컬럼 지정 필요';
    return { st: 'miss', why };
  }
  return { st: 'ok', cols: cc.map((a) => a!.phys), pcols: pk.map((a) => a.phys), ca: cc.map((a) => a!), pa: pk };
}

/* ---------- 본체 ---------- */

/** DDL과 게이트 B를 한 번에 계산 — ddl() · gateB()가 같이 쓴다 */
export function buildDdl(i: DdlInput): DdlResult {
  const D: DdlDialect = DDL_DIALECTS[i.dbms];
  const SCH = i.schema;
  const max = DBMS_NAME_MAX[i.dbms];
  const cm = i.opts.comments !== false;
  const fkOn = i.opts.fk !== false;
  const alter = i.opts.preset === 'alter';
  const M = live(i.model);
  const B = i.base ? live(i.base) : null;
  const byId = new Map(M.entities.map((e) => [e.id, e]));
  const ents = M.entities.filter((e) => !e.ref).sort(byPhys);
  const picked = new Set(i.opts.tables ?? []);
  const target = i.opts.scope === 'sys' ? [] : i.opts.scope === 'pick' ? ents.filter((e) => picked.has(e.id)) : ents;
  const inTarget = new Set(target.map((e) => e.id));

  const block: Finding[] = [];
  const warn: Finding[] = [];
  const F = (id: GateBRuleId, lvl: GateBLevel, key: GateBMessageKey, params: Record<string, string | number>, fix: GateBFix, at: { entityId?: string; attrId?: string; relId?: string } = {}) => {
    const f: Finding = { id, lvl, msg: gateBMessage(key, params), fix };
    if (at.entityId) f.entityId = at.entityId;
    if (at.attrId) f.attrId = at.attrId;
    if (at.relId) f.relId = at.relId;
    (lvl === 'block' ? block : warn).push(f);
  };
  const lines: DdlLine[] = [];
  const L = (text: string, entityId?: string) => {
    const kind: DdlLine['kind'] = text.includes('-- 오류:') ? 'error' : text.startsWith('--') ? 'comment' : 'stmt';
    lines.push(entityId ? { text, kind, entityId } : { text, kind });
  };
  const ex = (a: DdlAttr, x: DdlExtra = M.extra) => x.attrs?.[a.id] ?? {};
  /** 기본값 — 속성 자신의 값이 먼저. extra는 속성 id 열쇠라 두 엔터티가 같은 id를 쓰면 어느 쪽 값인지 모른다 */
  const defOf = (a: DdlAttr, x: DdlExtra = M.extra) => a.defaultValue ?? ex(a, x).def;

  const typeCache = new Map<string, TypeOut>();
  let physSpecs: PhysTypeSpecs | null = null;
  const typeOf = (a: DdlAttr): TypeOut => {
    // F-425: JSON.stringify는 NaN · ±Infinity를 null로 바꿔 서로 다른 입력이 같은 키가 된다 — 값 꼴을 그대로 남기는 키
    const k = [a.type, a.len, a.scale].map((v) => (typeof v === 'number' ? `n:${String(v)}` : v == null ? `z:${String(v)}` : `s:${JSON.stringify(v)}`)).join('|');
    const hit = typeCache.get(k);
    if (hit) return hit;
    let r: TypeOut;
    if (!a.type) r = { t: null, why: 'none' };
    else {
      const lt = logicalTypeOf(i.types, a.type);
      if (lt) {
        const p = physType(lt, a.len, a.scale, i.dbms, i.typeMap);
        r = p.type === null ? { t: null, why: 'nomap' } : { t: p.type, why: p.reason === 'NO_LENGTH' ? 'nolen' : '' };
      } else {
        // F-1773: 논리 타입이 아니면 이 시스템 매핑의 물리 타입일 때만 검증해 다시 조립(가져온 속성 — 목업 typeStr), 그 밖의 이름은 매핑 없음 · 형식 오류 차단
        physSpecs ??= physTypeSpecs(i.types, i.dbms, i.typeMap);
        r = physTypeOut(a.type, a.len, a.scale, dbmsKey(i.dbms), physSpecs);
      }
    }
    typeCache.set(k, r);
    return r;
  };
  const tS = (a: DdlAttr) => typeOf(a).t ?? '—';
  const lenCheck = (name: string, subject: string, fix: GateBFix, at: { entityId?: string; attrId?: string; relId?: string }) => {
    if (i.dbms !== 'MySQL' && utf8Len(name) !== name.length) {
      const b = utf8Len(name);
      if (b > max) F('GB-NAME-LEN', 'block', 'GB-NAME-LEN.byte', { subject, name, len: b, dbms: i.dbms, max }, fix, at);
    } else if (name.length > max) F('GB-NAME-LEN', 'block', 'GB-NAME-LEN', { subject, name, len: name.length, dbms: i.dbms, max }, fix, at);
  };
  /** TP2701-01: SQL에 그대로 쓰는 식별자(스키마 · 생성한 제약 이름) — 따옴표 없는 식별자 규칙 · 예약어 */
  const identCheck = (name: string, subject: string, fix: GateBFix, at: { entityId?: string; attrId?: string; relId?: string } = {}) => {
    if (!IDENT_RE[i.dbms].test(name)) F('GB-IDENT', 'block', 'GB-IDENT', { subject, name: name === '' ? '(빈 값)' : name, dbms: i.dbms }, fix, at);
    else if (isDbmsReserved(name, i.dbms)) F('GB-RESERVED', 'block', 'GB-RESERVED', { subject, name, dbms: i.dbms }, fix, at);
  };
  /** 식별자 값 하나의 판정(이 DBMS에서 길이 · 따옴표 없는 식별자 규칙 · 예약어) — 표시명 · 자리와 무관하므로 값만 키로 캐시한다(TP2701-R2-01) */
  const identOk = new Map<string, boolean>();
  const isIdentOk = (name: string): boolean => {
    let ok = identOk.get(name);
    if (ok === undefined) {
      const len = i.dbms !== 'MySQL' ? utf8Len(name) : name.length;
      ok = len <= max && IDENT_RE[i.dbms].test(name) && !isDbmsReserved(name, i.dbms);
      identOk.set(name, ok);
    }
    return ok;
  };
  /**
   * TP2701-R1-01: SQL 문장에 넣는 식별자는 출처(범위 안 · 밖 · 비교 사본)와 무관하게 모두 이 함수를 거친다 — 길이 · 따옴표 없는 식별자 규칙 · 예약어.
   * TP2701-R2-01: 통과 여부는 매번 값 자체로 판정한다(isIdentOk — 이어 붙인 키 충돌로 검사를 건너뛰는 경로 없음).
   * 무효일 때만 진단을 내고, 진단 중복 제거는 칸을 나눈 키(JSON 배열 [값, 표시명])로 한다.
   * 이번 모델의 테이블 · 컬럼 물리명이 무효면 점검 단계에서 이미 차단을 냈으므로(targetPhys — 값 키) 두 번 말하지 않는다.
   */
  const targetPhys = new Set<string>();
  const reportedId = new Set<string>();
  const sqlId = (name: string, subject: string, fix: GateBFix, at: { entityId?: string; attrId?: string; relId?: string } = {}): string => {
    if (isIdentOk(name) || targetPhys.has(name)) return name;
    const k = JSON.stringify([name, subject]);
    if (!reportedId.has(k)) { reportedId.add(k); lenCheck(name, subject, fix, at); identCheck(name, subject, fix, at); }
    return name;
  };
  identCheck(SCH, '스키마', null);
  lenCheck(SCH, '스키마', null, {});

  /* 점검 — 테이블 · 컬럼(목업 206 ~ 222줄) */
  const pol = i.policy;
  for (const e of target) {
    targetPhys.add(e.phys); // 무효면 아래에서 GB-TBL-PHYS · GB-NAME-LEN · GB-RESERVED 차단(VALID ⊂ IDENT_RE)
    for (const a of e.attrs) targetPhys.add(a.phys);
    const tblOk = !bad(e.phys) && VALID.test(e.phys);
    if (!tblOk) F('GB-TBL-PHYS', 'block', 'GB-TBL-PHYS', { entity: e.name, state: bad(e.phys) ? '없음' : '무효' }, 'std', { entityId: e.id });
    else {
      lenCheck(e.phys, e.name, 'std', { entityId: e.id });
      if (isDbmsReserved(e.phys, i.dbms)) F('GB-RESERVED', 'block', 'GB-RESERVED', { subject: e.name, name: e.phys, dbms: i.dbms }, 'std', { entityId: e.id });
    }
    for (const a of e.attrs) {
      const x = ex(a);
      const at = { entityId: e.id, attrId: a.id };
      const colOk = !bad(a.phys) && VALID.test(a.phys);
      if (!colOk) F('GB-COL-PHYS', 'block', 'GB-COL-PHYS', { entity: e.name, attr: a.name, state: bad(a.phys) ? '없음' : `무효(${a.phys})` }, 'std', at);
      else {
        const t = typeOf(a);
        if (t.why) F('GB-COL-TYPE', 'block', 'GB-COL-TYPE', { entity: e.name, attr: a.name, detail: t.why === 'nomap' ? ` — 매핑 없음(${a.type})` : t.why === 'nolen' ? ` — 길이 없음(${a.type})` : t.why === 'badtype' ? ` — 물리 타입 형식 오류(${oneLine(a.type)})` : '' }, 'model', at);
        else if (x.s === 'ex') F('GB-STD-EXC', 'warn', 'GB-STD-EXC', { entity: e.name, attr: a.name }, 'model', at);
        else if (x.s === 'comb' || x.s === 'unreg') F('GB-STD-NONCOMP', 'warn', 'GB-STD-NONCOMP', { entity: e.name, attr: a.name }, 'std', at);
        lenCheck(a.phys, `${e.name}.${a.name}`, 'std', at);
        if (isDbmsReserved(a.phys, i.dbms)) F('GB-RESERVED', 'block', 'GB-RESERVED', { subject: `${e.name}.${a.name}`, name: a.phys, dbms: i.dbms }, 'std', at);
      }
    }
  }
  /* 검수 기준 물리명 규칙 — 그 규칙 수준대로(예약어는 GB-RESERVED 하나로) */
  if (pol) {
    for (const e of target) {
      const ps = [
        ...modelRuleProblems('entity', 'phys', pol.model?.entity?.phys, e.phys, pol.ver, i.dbms).map((p) => ({ p, a: null as DdlAttr | null })),
        ...e.attrs.filter((a) => ex(a).s !== 'na').flatMap((a) => modelRuleProblems('attr', 'phys', pol.model?.attr?.phys, a.phys, pol.ver, i.dbms).map((p) => ({ p, a }))),
      ];
      for (const { p, a } of ps) {
        if (p.rule?.endsWith('.reserved')) continue;
        F('GB-POLICY', p.lvl, 'GB-POLICY', { subject: a ? `${e.name}.${a.name}` : e.name, message: p.msg }, 'std', a ? { entityId: e.id, attrId: a.id } : { entityId: e.id });
      }
    }
  }
  /* TP2701-06: 불변식 결과를 받지 않았으면 테이블 · 컬럼 물리명 중복을 직접 본다(대소문자 무시 — 목업 ddl.html 212 ~ 216줄) */
  if (i.invariants === undefined && target.length) {
    for (const e of target) {
      const seen = new Map<string, string>();
      for (const a of e.attrs) {
        if (bad(a.phys)) continue;
        const u = U(a.phys);
        const first = seen.get(u);
        if (first !== undefined) {
          const message = first === a.phys ? `컬럼명 ${a.phys}가 두 번 있습니다` : `컬럼명 ${first} · ${a.phys}는 DB에서 같은 이름(${u})입니다`;
          F('GB-INVARIANT', 'block', 'GB-INVARIANT', { subject: e.name, message }, 'model', { entityId: e.id, attrId: a.id });
        } else seen.set(u, a.phys);
      }
    }
    const groups = new Map<string, DdlEntity[]>();
    for (const e of ents) if (!bad(e.phys)) groups.set(U(e.phys), [...(groups.get(U(e.phys)) ?? []), e]);
    for (const g of groups.values()) {
      const hit = g.length > 1 ? g.find((e) => inTarget.has(e.id)) : undefined;
      if (hit) F('GB-INVARIANT', 'block', 'GB-INVARIANT', { subject: g.map((e) => e.name).join(' · '), message: '테이블 물리명이 같은 엔터티가 있습니다' }, 'model', { entityId: hit.id });
    }
  }
  /* 모델 불변식 — 고른 테이블에 걸린 것만 */
  if (i.invariants?.length && target.length) {
    const attrOwner = new Map<string, { e: DdlEntity; a: DdlAttr }>();
    for (const e of M.entities) for (const a of e.attrs) attrOwner.set(a.id, { e, a });
    const relById = new Map(M.relations.map((r) => [r.id, r]));
    for (const v of i.invariants) {
      // TP2701-05: FK 짝 누락은 DDL에서 경고(GB-FK-MISSING — FK 포함 · 제외 반영)로만, 불변식 차단으로 세지 않는다(Q-3 · BH-ddl-015)
      if (v.code === 'fk-incomplete') continue;
      const es = v.ids.map((id) => byId.get(id)).filter((x): x is DdlEntity => !!x);
      const as = v.ids.map((id) => attrOwner.get(id)).filter((x): x is { e: DdlEntity; a: DdlAttr } => !!x);
      const rs = v.ids.map((id) => relById.get(id)).filter((x): x is DdlRelation => !!x);
      if (es.length) {
        const hit = es.find((e) => inTarget.has(e.id));
        if (hit) F('GB-INVARIANT', 'block', 'GB-INVARIANT', { subject: es.map((e) => e.name).join(' · '), message: v.message }, 'model', { entityId: hit.id });
      } else if (as.length) {
        const hit = as.find((x) => inTarget.has(x.e.id));
        if (hit) F('GB-INVARIANT', 'block', 'GB-INVARIANT', { subject: `${hit.e.name}.${as.filter((x) => x.e.id === hit.e.id).map((x) => x.a.name).join(' · ')}`, message: v.message }, 'model', { entityId: hit.e.id, attrId: hit.a.id });
      } else if (rs.length) {
        const r = rs[0]!;
        const c = byId.get(r.to);
        const p = byId.get(r.from);
        if (c && inTarget.has(c.id)) F('GB-INVARIANT', 'block', 'GB-INVARIANT', { subject: `${c.name} → ${p?.name ?? ''}`, message: v.message }, 'model', { entityId: c.id, relId: r.id });
      }
    }
  }

  /* 머리 주석 */
  const H = i.header;
  L(`-- NeoDB · ${oneLine(H.system)} / ${oneLine(H.area)} · ${oneLine(H.badge)} · ${alter ? `변경분(ALTER) — ${bv(H.baseVer)} 확정본 대비` : '신규 생성(CREATE)'}`);
  L(provenanceLine(H.provenance));
  if (alter && !B) L(`-- 비교할 ${bv(H.baseVer)} 확정본 사본이 없어 전체를 CREATE로 냅니다`);

  /* ALTER 짝짓기 — 엔터티 id → 물리명(물리명만 같으면 재추가) */
  const pairs = new Map<string, { o: DdlEntity; re: boolean }>();
  let renames: DdlRename[] = [];
  if (alter && B) {
    const P = B.entities.filter((x) => !x.ref).sort(byPhys);
    const used = new Set<DdlEntity>();
    for (const e of ents) { const o = P.find((x) => x.id === e.id); if (o) { pairs.set(e.id, { o, re: false }); used.add(o); } }
    for (const e of ents) {
      if (pairs.has(e.id) || bad(e.phys)) continue;
      const o = P.find((x) => !used.has(x) && !bad(x.phys) && U(x.phys) === U(e.phys));
      if (o) { pairs.set(e.id, { o, re: o.id !== e.id }); used.add(o); }
    }
    const renOf = (e: DdlEntity) => {
      const pr = pairs.get(e.id);
      return pr && !pr.re && !bad(pr.o.phys) && !bad(e.phys) && U(pr.o.phys) !== U(e.phys) ? { e, from: pr.o.phys, to: e.phys } : null;
    };
    const all = ents.map(renOf).filter((x): x is NonNullable<typeof x> => !!x);
    const mine = all.filter((r) => inTarget.has(r.e.id));
    const emittedFrom = new Set(mine.map((r) => U(r.from)));
    for (const r of mine) {
      // TP2701-03: 새 이름이 직전 확정본에서 지운 테이블의 이름이면(DROP을 내지 않으므로 운영 DB에 남아 있음) 차단 — 맞바꾸기 · 연쇄(점유자도 이름을 비움)만 허용
      // TP2701-R1-03: 점유자의 이름을 비우는 RENAME이 이번 출력(mine)에 실제로 있을 때만 허용 — 범위 밖이거나 새 이름이 없어 안 나오면 GB-RENAME-ORDER
      const own = pairs.get(r.e.id)!.o;
      sqlId(r.from, r.e.name, 'model', { entityId: r.e.id });
      const occ = P.find((x) => x !== own && !bad(x.phys) && U(x.phys) === U(r.to));
      if (!occ || emittedFrom.has(U(r.to))) continue;
      if (!used.has(occ)) F('GB-RENAME-DROPPED', 'block', 'GB-RENAME-DROPPED', { entity: r.e.name, to: r.to }, 'model', { entityId: r.e.id });
      else {
        const holder = ents.find((x) => pairs.get(x.id)?.o === occ);
        F('GB-RENAME-ORDER', 'block', 'GB-RENAME-ORDER', { entity: r.e.name, from: occ.phys, to: holder && !bad(holder.phys) ? holder.phys : '—' }, 'model', { entityId: r.e.id });
      }
    }
    const taken = [...P.map((x) => x.phys), ...ents.map((x) => x.phys), ...(i.takenNames ?? [])].filter((p) => !bad(p));
    const TR = orderRenames(mine.map((r) => ({ from: r.from, to: r.to })), taken);
    if (TR.fail) F('GB-RENAME-TMP', 'block', 'GB-RENAME-TMP', { name: TR.fail, prefix: TR.fail.slice(0, 23) }, null);
    renames = TR.out;
    if (TR.out.length) {
      L(`-- 테이블 이름 변경 ${TR.out.filter((r) => !r.tmp).length}건 — 겹치지 않는 순서${TR.out.some((r) => r.tmp) ? ' · 맞바꾸기는 임시 이름을 거침' : ''}`);
      for (const r of TR.out) L(`${D.renameTable(SCH, r.from, r.to)}${r.tmp ? ' -- 임시 이름' : ''}`);
    }
  }

  /** comment = 이 컬럼 주석 글자(MySQL 정의 안 COMMENT 절) — null이면 절 없음 */
  const colDef = (a: DdlAttr, comment: string | null, pad = false) => {
    const d = defOf(a);
    const rest = `${tS(a)}${d ? ` DEFAULT ${d}` : ''}${a.nn || a.pk ? ' NOT NULL' : ''}${comment !== null && D.inlineComments ? D.inlineColumnComment(comment) : ''}`;
    const p = disp(a.phys);
    return pad ? `${p}${' '.repeat(Math.max(1, 20 - p.length))}${rest}` : `${p} ${rest}`;
  };

  const pkNameOf = (e: DdlEntity) => physName(i.naming.pk, { tableName: e.phys, entityStdName: e.phys }).name;
  /** 이미 쓴 제약 이름(대문자) — 모든 테이블의 PK 이름 + 만든 UK 이름 */
  const consNames = new Set(target.filter((e) => e.attrs.some((a) => a.pk)).map((e) => U(pkNameOf(e))));

  /* 테이블마다 */
  for (const e of target) {
    const pr = pairs.get(e.id);
    L(`-- ${oneLine(disp(e.phys))} ${oneLine(e.name)}`, e.id);
    const n0 = lines.length;
    if (alter && pr) {
      const T = e.phys;
      if (pr.re) {
        L(`-- 재추가: 운영 데이터 확인 필요 (같은 물리명 ${e.phys}을(를) 지우고 다시 만든 엔터티 — 기존 테이블에 맞춰 ALTER로 냅니다)`, e.id);
        F('GB-READD', 'warn', 'GB-READD', { entity: e.name }, 'model', { entityId: e.id });
      }
      // 속성 짝짓기 — 안정 id(양쪽) → 물리명 → (id 없을 때만) 논리명
      const old = pr.o.attrs;
      const AP = new Map<string, { o: DdlAttr; re: boolean }>();
      const usedA = new Set<DdlAttr>();
      const step = (test: (a: DdlAttr, x: DdlAttr) => boolean) => {
        for (const a of e.attrs) {
          if (AP.has(a.id)) continue;
          const o = old.find((x) => !usedA.has(x) && test(a, x));
          if (o) { AP.set(a.id, { o, re: !!(a.id && o.id && a.id !== o.id) }); usedA.add(o); }
        }
      };
      step((a, x) => !!a.id && a.id === x.id);
      step((a, x) => !bad(a.phys) && !bad(x.phys) && U(a.phys) === U(x.phys));
      step((a, x) => !(a.id && x.id) && x.name === a.name);
      const colRen = e.attrs.map((a) => { const p = AP.get(a.id); return p && !p.re ? { from: p.o.phys, to: a.phys, own: p.o, a } : null; })
        .filter((r): r is { from: string; to: string; own: DdlAttr; a: DdlAttr } => !!r && !bad(r.from) && !bad(r.to) && r.from !== r.to);
      const colFrom = new Set(colRen.map((r) => U(r.from)));
      for (const r of colRen) {
        sqlId(r.from, `${e.name}.${r.a.name}`, 'model', { entityId: e.id, attrId: r.a.id });
        const occ = old.find((x) => x !== r.own && !bad(x.phys) && U(x.phys) === U(r.to));
        if (!occ || colFrom.has(U(r.to))) continue;
        if (!usedA.has(occ)) F('GB-RENAME-DROPPED', 'block', 'GB-RENAME-DROPPED.col', { entity: e.name, to: r.to }, 'model', { entityId: e.id, attrId: r.a.id });
        else {
          const holder = e.attrs.find((a) => AP.get(a.id)?.o === occ);
          F('GB-RENAME-ORDER', 'block', 'GB-RENAME-ORDER.col', { entity: e.name, to: r.to, from: occ.phys, next: holder && !bad(holder.phys) ? holder.phys : '—' }, 'model', { entityId: e.id, attrId: r.a.id });
        }
      }
      const CR = orderRenames(
        colRen.map((r) => ({ from: r.from, to: r.to })),
        [...old.map((x) => x.phys), ...e.attrs.map((a) => a.phys)].filter((p) => !bad(p)),
      );
      if (CR.fail) F('GB-RENAME-TMP', 'block', 'GB-RENAME-TMP.col', { entity: e.name, name: CR.fail }, null, { entityId: e.id });
      for (const r of CR.out) L(`${D.renameColumn(SCH, T, r.from, r.to)}${r.tmp ? ' -- 임시 이름' : ''}`, e.id);
      for (const a of e.attrs) {
        const ap = AP.get(a.id);
        if (ap?.re) {
          L(`-- 재추가: 운영 데이터 확인 필요 (컬럼 ${a.phys}을(를) 지우고 다시 추가함)`, e.id);
          F('GB-READD', 'warn', 'GB-READD.col', { entity: e.name, attr: a.name }, 'model', { entityId: e.id, attrId: a.id });
        }
        if (!ap) {
          L(D.addColumn(SCH, T, colDef(a, cm ? commentOf(a) : null)), e.id);
          if (cm && !bad(a.phys) && !D.inlineComments) L(D.columnComment(SCH, T, a.phys, commentOf(a)), e.id);
          continue;
        }
        const o = ap.o;
        const od = defOf(o, B!.extra) ?? '';
        const ad = defOf(a) ?? '';
        const typeCh = tS(o) !== tS(a);
        const defCh = od !== ad;
        const cmtCh = cm && !bad(a.phys) && (o.name !== a.name || (o.desc || '') !== (a.desc || ''));
        if (D.wholeColumnModify) {
          // TP2701-07: MODIFY COLUMN은 정의 전체를 바꾼다 — 주석 옵션을 껐으면 확정본 주석을 그대로 남긴다, 기본값만 바뀌면 ALTER COLUMN SET/DROP DEFAULT
          // TP6103-03: 정의 전체를 다시 쓸 때 NULL 허용 여부는 비교본(o) 값 그대로 — NOT NULL · PK 변경은 아래 F-410 확인 주석으로만
          if (typeCh || cmtCh) L(D.modifyWhole(SCH, T, colDef({ ...a, nn: !!(o.nn || o.pk), pk: false }, cm ? commentOf(a) : commentOf(o))), e.id);
          else if (defCh) L(D.modifyDefault(SCH, T, a.phys, ad || null), e.id);
          continue;
        }
        if (typeCh) L(D.modifyType(SCH, T, a.phys, tS(a)), e.id);
        if (defCh) L(D.modifyDefault(SCH, T, a.phys, ad || null), e.id);
        if (cmtCh) L(D.columnComment(SCH, T, a.phys, commentOf(a)), e.id);
      }
      // F-410: 목업(ddl.html) ALTER 범위 밖 변경 — 문장은 만들지 않고 확인 주석(운영 DB와 어긋나지 않게 사람이 반영)
      const ask = (what: string) => L(`-- 확인: ${what}은 ALTER에 넣지 않았습니다 — 운영 DB에 직접 반영하세요`, e.id);
      const nnName = (v: boolean | undefined) => (v ? 'NOT NULL' : 'NULL 허용');
      for (const a of e.attrs) {
        const o = AP.get(a.id)?.o;
        if (o && !o.pk && !a.pk && !!o.nn !== !!a.nn) ask(`${disp(T)}.${disp(a.phys)} NOT NULL 변경(${nnName(o.nn)} → ${nnName(a.nn)})`);
      }
      const pkOf = (xs: readonly DdlAttr[]) => xs.filter((x) => x.pk).map((x) => U(x.phys));
      const pkOld = pkOf(old), pkNew = pkOf(e.attrs);
      if (pkOld.join('\u0000') !== pkNew.join('\u0000')) ask(`${disp(T)} 기본 키 변경(${pkOld.join(', ') || '없음'} → ${pkNew.join(', ') || '없음'})`);
      const ukOf = (x: DdlExtra, attrs: readonly DdlAttr[], id: string) => {
        const ph = new Map(attrs.map((a) => [a.id, U(a.phys)]));
        return (x.entities?.[id]?.uks ?? []).map((u) => u.map((k) => ph.get(k) ?? '').filter(Boolean).join(',')).filter(Boolean).sort().join('|');
      };
      if (ukOf(B!.extra, old, pr.o.id) !== ukOf(M.extra, e.attrs, e.id)) ask(`${disp(T)} 고유 키(UK) 변경`);
      if (cm && commentOf(pr.o) !== commentOf(e)) ask(`${disp(T)} 테이블 주석 변경`);
      if (lines.length === n0) L(`-- 변경 없음 — ${bv(H.baseVer)} 확정본과 같습니다`, e.id);
      continue;
    }
    // CREATE
    const els: Array<{ text: string; note: string }> = e.attrs.map((a) => {
      const isBad = bad(a.phys) || !VALID.test(a.phys);
      const x = ex(a);
      return { text: `  ${colDef(a, cm ? commentOf(a) : null, true)}`, note: isBad ? ' -- 오류: 물리명 없음·무효' : x.s === 'ex' ? ` -- 예외: ${oneLine(x.exReason ?? '')}` : '' };
    });
    const nCols = els.length;
    const pk = e.attrs.filter((a) => a.pk).map((a) => a.phys);
    const tblOk = !bad(e.phys) && VALID.test(e.phys);
    if (pk.length) {
      const pkName = pkNameOf(e);
      if (tblOk) { lenCheck(pkName, e.name, 'model', { entityId: e.id }); identCheck(pkName, e.name, 'model', { entityId: e.id }); }
      els.push({ text: `  CONSTRAINT ${pkName} PRIMARY KEY (${pk.join(', ')})`, note: '' });
    }
    const colPhys = new Map(e.attrs.map((a) => [a.id, a.phys]));
    const uks = M.extra.entities?.[e.id]?.uks ?? [];
    uks.forEach((u, k) => {
      const cols = u.map((id) => colPhys.get(id)).filter((p): p is string => !!p);
      if (!cols.length) return;
      // PK 이름 패턴이 ‘테이블_UK1’ 꼴이면 겹친다 — 겹친 UK만 이 테이블 UK 개수 다음 번호로(다른 UK 이름은 그대로)
      let ukName = `${e.phys}_UK${k + 1}`;
      for (let n = uks.length + 1; consNames.has(U(ukName)); n++) ukName = `${e.phys}_UK${n}`;
      consNames.add(U(ukName));
      if (tblOk) { lenCheck(ukName, e.name, 'model', { entityId: e.id }); identCheck(ukName, e.name, 'model', { entityId: e.id }); }
      els.push({ text: `  CONSTRAINT ${ukName} UNIQUE (${cols.join(', ')})`, note: '' });
    });
    L(`CREATE TABLE ${SCH}.${disp(e.phys)} (`, e.id);
    els.forEach((x, k) => {
      L(`${x.text}${k < els.length - 1 ? ',' : ''}${x.note}`, e.id);
      if (k === nCols - 1 && !pk.length) L('  -- PK 없음', e.id);
    });
    if (!nCols && !pk.length) L('  -- PK 없음', e.id);
    L(D.createEnd(cm && D.inlineComments ? commentOf(e) : null), e.id);
    if (cm && !D.inlineComments) {
      L(D.tableComment(SCH, disp(e.phys), commentOf(e)), e.id);
      for (const a of e.attrs) if (!bad(a.phys)) L(D.columnComment(SCH, disp(e.phys), a.phys, commentOf(a)), e.id);
    }
  }

  /* F-410: ALTER(비교 확정본 있음)의 새 테이블 FK — 목업은 ALTER에서 FK를 내지 않는다. 확인 주석만 */
  if (fkOn && alter && B) {
    for (const c of target) {
      if (pairs.has(c.id)) continue;
      const n = M.relations.filter((r) => r.to === c.id && byId.has(r.from) && !M.extra.relations?.[r.id]?.noFk).length;
      if (n) L(`-- 확인: 새 테이블 ${disp(c.phys)}의 FK ${n}개는 ALTER에 넣지 않았습니다 — CREATE 출력에서 FK 문장을 쓰거나 운영 DB에 직접 반영하세요`, c.id);
    }
  }

  /* FK — CREATE에서만(BH-ddl-015) */
  if (fkOn && !alter) {
    for (const c of target) {
      const rels = M.relations.filter((r) => r.to === c.id && byId.has(r.from));
      const ok: Array<{ r: DdlRelation; p: DdlEntity; cols: string[]; pcols: string[]; ca: DdlAttr[] }> = [];
      const notes: Array<{ key: string; text: string }> = [];
      for (const r of rels) {
        const p = byId.get(r.from)!;
        const f = fkOf(r, byId, M.extra);
        if (f.st === 'ok') ok.push({ r, p, cols: f.cols, pcols: f.pcols, ca: f.ca });
        else if (f.st === 'ex') notes.push({ key: `${U(nm(p))}|${r.id}`, text: `-- FK 제외: ${oneLine(nm(c))} → ${oneLine(nm(p))} · ${oneLine(f.why)}` });
        else if (f.st === 'miss') {
          notes.push({ key: `${U(nm(p))}|${r.id}`, text: `-- FK 누락: ${oneLine(nm(c))} → ${oneLine(nm(p))} · ${oneLine(f.why)}` });
          F('GB-FK-MISSING', 'warn', 'GB-FK-MISSING', { child: c.name, parent: p.name, why: f.why }, 'model', { entityId: c.id, relId: r.id });
        }
      }
      ok.sort((a, b) => cmp(U(a.p.phys), U(b.p.phys)) || cmp(a.r.id, b.r.id));
      const named = ok.map((x, k) => ({ ...x, name: physName(i.naming.fk, { childTable: c.phys, parentTable: x.p.phys, tableName: c.phys, entityStdName: c.phys, seq: k + 1 }).name }));
      named.sort((a, b) => cmp(a.name, b.name));
      for (const x of named) {
        lenCheck(x.name, `${c.name} → ${x.p.name}`, 'model', { entityId: c.id, relId: x.r.id });
        identCheck(x.name, `${c.name} → ${x.p.name}`, 'model', { entityId: c.id, relId: x.r.id });
        // TP2701-04: 삭제 규칙 NULL로 — 자식 FK 컬럼이 NOT NULL · PK이면 제약 추가가 실패한다(DBMS 공통)
        const notNull = x.ca.filter((a) => a.nn || a.pk);
        if (x.r.onDelete === 'setnull' && notNull.length) F('GB-FK-SETNULL', 'block', 'GB-FK-SETNULL', { child: c.name, parent: x.p.name, cols: notNull.map((a) => a.phys).join(', ') }, 'model', { entityId: c.id, relId: x.r.id });
        L(`ALTER TABLE ${SCH}.${c.phys} ADD CONSTRAINT ${x.name} FOREIGN KEY (${x.cols.join(', ')}) REFERENCES ${SCH}.${sqlId(x.p.phys, `${c.name} → ${x.p.name}`, 'model', { entityId: c.id, relId: x.r.id })} (${x.pcols.map((pc) => sqlId(pc, `${c.name} → ${x.p.name}`, 'model', { entityId: c.id, relId: x.r.id })).join(', ')})${onDeleteClause(x.r.onDelete)};`, c.id);
      }
      notes.sort((a, b) => cmp(a.key, b.key)).forEach((n) => L(n.text, c.id));
    }
  }

  if (i.opts.scope === 'sys') F('GB-SCOPE-SYS', 'block', 'GB-SCOPE-SYS', {}, null);
  else if (!target.length) F('GB-EMPTY', 'block', 'GB-EMPTY', {}, null);

  const gate: GateBResult = { block, warn, counts: { tables: target.length, relations: M.relations.length, block: block.length, warn: warn.length } };
  return { lines, text: lines.map((l) => l.text).join('\n'), lineCount: lines.length, gate, renames };
}

/** DDL 생성(설계 §5.5) — 문장 순서: 머리 주석 → (ALTER) 테이블 이름 변경 → 테이블마다 주석 · CREATE/ALTER · 주석 문 → FK(CREATE) */
export function ddl(input: DdlInput): DdlResult {
  return buildDdl(input);
}
