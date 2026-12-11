import { DBMS_LIST, DEFAULT_TYPE_RULES, TYPE_SCOPE_COMMON, type Dbms, type LogicalType, type TypeMap, type TypeRule } from '@neodb/domain';

/**
 * 논리 타입 → 물리 타입(T-P2-401, types 최소) — 목업 assets/app.js 481 ~ 522줄(dbmsKey · typeFits · typeRulesDefault · typeMapDefault ·
 * typeRulesErr · tyFill · physBy · physOf · physOfDbms)을 순수 함수로 옮긴 것. 같은 입력이면 목업과 같은 결과.
 * 게이트 A의 미매핑 판정은 physType의 reason === 'NO_MAP'을 쓴다.
 */

/** DBMS 이름 정규화 — ‘MySQL / MariaDB’ · ‘MariaDB’ → MySQL, 판 표기(‘Tibero 7’)는 앞 단어, 모르면 Oracle(목업 dbmsKey) */
export function dbmsKey(d: string | null | undefined): Dbms {
  const k = String(d || 'Oracle').split(' ')[0] ?? 'Oracle';
  if ((DBMS_LIST as readonly string[]).includes(k)) return k as Dbms;
  return k === 'MariaDB' ? 'MySQL' : 'Oracle';
}

const clone = (rules: readonly TypeRule[]): TypeRule[] => rules.map((r) => ({ ...r }));

/**
 * DBMS 기본 규칙 — 기본 표(DEFAULT_TYPE_RULES)에 있으면 그것, 없으면 타입의 DBMS별 물리 타입(Tibero는 Oracle 값) 한 줄, 없으면 [].
 * 길이를 받는 타입은 시작 값이 0이다(T-P3-401) — 목업은 비워 두는데, 그러면 매핑 표의 규칙 검사(typeRulesError)에 걸려 저장이 막힌다.
 */
export function defaultTypeRules(dbms: string, t: LogicalType): TypeRule[] {
  const d = dbmsKey(dbms);
  const base = DEFAULT_TYPE_RULES[d][t.ab];
  if (base) return clone(base);
  const p = t.phys?.[d] ?? (d === 'Tibero' ? t.phys?.Oracle : undefined);
  return p ? [{ lo: t.arg === '' ? null : 0, hi: null, t: p }] : [];
}

const dbmsFits = (t: LogicalType, dbms: string): boolean => t.kind !== 'dbms' || dbmsKey(t.dbms) === dbmsKey(dbms);

/** 이 시스템에 쓰는 타입인가 — 사용 중 · 공통이거나 그 시스템 전용 · DBMS 전용이면 그 DBMS(목업 typeFits + st === '사용') */
export const typeFits = (t: LogicalType, systemCode: string, dbms: string): boolean =>
  t.status === '사용' && (t.scope === TYPE_SCOPE_COMMON || t.scope === systemCode) && dbmsFits(t, dbms);

/** 새 시스템의 기본 매핑(목업 typeMapDefault(dbms)) — 시스템을 등록하면 이 값으로 시작한다 */
export function defaultTypeMap(dbms: string, types: readonly LogicalType[]): TypeMap {
  const out: TypeMap = {};
  for (const t of types) if (t.status === '사용' && t.scope === TYPE_SCOPE_COMMON && dbmsFits(t, dbms)) out[t.ab] = defaultTypeRules(dbms, t);
  return out;
}

const PH_RE = /^[A-Za-z][A-Za-z0-9_ ]*(\((n|p|p,s|\d+)\))?$/;

/** 규칙 목록 검사(목업 typeRulesErr) — 문제없으면 '' */
export function typeRulesError(rules: readonly TypeRule[], t?: Pick<LogicalType, 'arg'>): string {
  if (!rules.length) return '';
  const arg = t ? t.arg : '';
  for (const r of rules) {
    const s = String(r.t || '').trim();
    if (!s) return '물리 타입을 입력하세요';
    if (!PH_RE.test(s)) return '형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)';
    if (arg === '' && /\((n|p|p,s)\)/.test(s)) return '이 논리 타입은 길이를 쓰지 않습니다 — 괄호를 빼세요';
  }
  if (arg === '') return rules.length > 1 ? '길이가 없는 타입은 규칙을 하나만 둡니다' : '';
  for (let i = 0; i < rules.length; i++) {
    const { lo, hi } = rules[i]!;
    if (!Number.isInteger(lo) || (lo as number) < 0) return `${i + 1}번째 범위: 시작 값을 0 이상 정수로 입력하세요`;
    if (hi != null && (!Number.isInteger(hi) || hi < (lo as number))) return `${i + 1}번째 범위: 끝 값은 시작 값 이상 정수(비우면 끝없음)`;
    if (i > 0) {
      const p = rules[i - 1]!;
      if (p.hi == null) return `${i}번째 범위가 끝없음이라 뒤 범위와 겹칩니다`;
      if ((lo as number) <= p.hi) return `${i}~${i + 1}번째 범위가 겹칩니다(${p.hi} · ${lo})`;
      if ((lo as number) > p.hi + 1) return `${p.hi + 1}~${(lo as number) - 1} 구간에 규칙이 없습니다`;
    }
  }
  return '';
}

/** NO_MAP 매핑 없음(type null) · NO_LENGTH 길이 없음 · CLAMPED DBMS 상한으로 줄임 · OUT_OF_RANGE 범위 밖 · null 정상 */
export type PhysTypeReason = 'NO_MAP' | 'NO_LENGTH' | 'CLAMPED' | 'OUT_OF_RANGE' | null;
export interface PhysTypeResult {
  /** 물리 타입 문자열(예 VARCHAR2(100)) — 매핑이 없으면 null */
  type: string | null;
  /** 목업과 같은 경고 문구('' = 없음) */
  warn: string;
  reason: PhysTypeReason;
}
/** 시스템에 저장된 매핑 — 없는 칸은 DBMS 기본 규칙 */
export interface SystemTypeMap {
  code: string;
  rules: TypeMap;
}
type LenInput = number | string | null | undefined;

const tyFill = (tpl: string, L: number, sc: LenInput): string =>
  tpl.replace(/\(p,s\)/, sc !== '' && sc != null ? `(${L},${sc})` : `(${L})`).replace(/\((n|p)\)/, `(${L})`);

function physBy(rules: readonly TypeRule[], t: LogicalType, len: LenInput, sc: LenInput): PhysTypeResult {
  const first = rules[0];
  if (!first) return { type: null, warn: '매핑 없음', reason: 'NO_MAP' };
  if (t.arg === '') return { type: first.t, warn: '', reason: null };
  let L = len === '' || len == null ? (t.arg === 'f' ? 0 : NaN) : Number(len);
  if (!Number.isFinite(L)) return { type: first.t.replace(/\(.*$/, ''), warn: '길이 없음', reason: 'NO_LENGTH' };
  let r = rules.find((x) => L >= (x.lo ?? 0) && (x.hi == null || L <= x.hi));
  let warn = '';
  let reason: PhysTypeReason = null;
  if (!r) {
    const last = rules[rules.length - 1]!;
    if (last.hi != null && L > last.hi) {
      warn = `DBMS 상한 ${last.hi}(으)로 줄임`;
      reason = 'CLAMPED';
      L = last.hi;
      r = last;
    } else {
      r = first;
      warn = `범위 밖(${L})`;
      reason = 'OUT_OF_RANGE';
    }
  }
  return { type: tyFill(r.t, L, sc), warn, reason };
}

/**
 * 논리 타입 + 길이 · 소수점 → 물리 타입. systemMap이 없으면 DBMS 기본 규칙(목업 physOfDbms),
 * 있으면 그 시스템의 매핑(목업 physOf) — 이 시스템에 맞지 않는 타입은 저장된 규칙이 있어도 매핑 없음.
 */
export function physType(logical: LogicalType, len: LenInput, scale: LenInput, dbms: string, systemMap?: SystemTypeMap): PhysTypeResult {
  let rules: readonly TypeRule[];
  if (!systemMap) rules = defaultTypeRules(dbms, logical);
  else if (!typeFits(logical, systemMap.code, dbms)) rules = [];
  else {
    const saved = systemMap.rules[logical.ab];
    rules = Array.isArray(saved) ? saved : defaultTypeRules(dbms, logical);
  }
  return physBy(rules, logical, len, scale);
}
