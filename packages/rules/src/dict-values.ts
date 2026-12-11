import { CODE_LIMITS, CODE_OWN_TYPES, PRIVACY_KINDS, PRIVACY_LIMITS, isCodeOwnType, isPrivacyKind, privacyTextLen } from '@neodb/domain';
import type { DictKindRule as DictKind } from './dict-search.js';

/**
 * 사전 신청 값(after) 칸 표(T-P3-007 · F-402 · F-398 · F-801) — 신청 검사와 반영(서버 apply pickAfter)이 **같은 표 · 같은 판정**을 쓴다.
 * 키 = 사전 상세 응답과 같은 camelCase. dom · parts · values는 참조라 이 표 밖(서버가 따로 푼다). 이 표에 없는 키는 반영하지 않는다.
 * 이름 · 약어 · scope · targetSystem은 최종 값(finalDictScope 등)으로 쓰고, 그 밖은 신청 값 형식 그대로 쓴다.
 */

/** PostgreSQL integer 상한 — 길이 · 소수 · 정렬 칸(integer 열)에 저장 가능한 최댓값 */
export const PG_INT_MAX = 2147483647;
/** 저장 가능한 0 이상 정수인가(integer 열 — 넘으면 반영 때 DB 오류가 나므로 신청 때 막는다, F-402) */
export const isStorableInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= PG_INT_MAX;

export type DictAfterFieldType = 'str' | 'strN' | 'int' | 'bool' | 'strArr' | 'scope' | 'structure' | 'privacy' | 'basis' | 'ownType' | 'ownLength';

const COMMON = { eng: 'str', description: 'str', synonyms: 'strArr', forbidden: 'strArr', scope: 'scope', targetSystem: 'strN' } as const satisfies Record<string, DictAfterFieldType>;

/** 종류별 반영 칸 — 적용 범위(scope · targetSystem)는 다섯 종류 모두(0022), 도메인 그룹 · 분류(groupId · classId)는 도메인(F-398) */
export const DICT_AFTER_FIELDS: Readonly<Record<DictKind, Readonly<Record<string, DictAfterFieldType>>>> = {
  word: { ...COMMON, isFormat: 'bool', entityWord: 'bool', entitySuffix: 'strN', dupReason: 'strN' },
  domain: {
    ...COMMON, groupId: 'strN', classId: 'strN', dataType: 'str', length: 'int', scale: 'int', unit: 'str', allowed: 'str', storeFmt: 'str', showFmt: 'str',
    personal: 'bool', protectLevel: 'strN', encrypted: 'bool', encryptMethod: 'strN', privacyKind: 'privacy', privacyBasis: 'basis',
  },
  term: { ...COMMON, allowed: 'str', storeFmt: 'str', showFmt: 'str' },
  'entity-term': { ...COMMON },
  code: { ...COMMON, structure: 'structure', codeType: 'str', orgName: 'str', allowedRaw: 'str', ownType: 'ownType', ownLength: 'ownLength' },
};

const REASON: Readonly<Record<DictAfterFieldType, string>> = {
  str: '문자열',
  strN: '문자열 또는 null',
  int: `0 ~ ${PG_INT_MAX} 정수(또는 null)`,
  bool: 'true · false',
  strArr: '문자열 배열',
  scope: "'common' · 'system' · 빈 값 · null",
  structure: "'flat' · 'tree'",
  privacy: PRIVACY_KINDS.map((k) => `'${k}'`).join(' · '),
  basis: `${PRIVACY_LIMITS.basis}자까지의 문자열 또는 null`,
  ownType: `${CODE_OWN_TYPES.map((k) => `'${k}'`).join(' · ')} 또는 null`,
  ownLength: `1 ~ ${CODE_LIMITS.ownLength} 정수 또는 null`,
};

/** 칸 형식 판정 — scope는 공백 · 빈 값 · null을 허용한다(최종 값에서 기본값으로 정규화 — finalDictScope) */
export function dictAfterFieldOk(t: DictAfterFieldType, v: unknown): boolean {
  switch (t) {
    case 'str': return typeof v === 'string';
    case 'strN': return v === null || typeof v === 'string';
    case 'int': return v === null || isStorableInt(v);
    case 'bool': return typeof v === 'boolean';
    case 'strArr': return Array.isArray(v) && v.every((x) => typeof x === 'string');
    case 'scope': return v === null || (typeof v === 'string' && ['', 'common', 'system'].includes(v.trim()));
    case 'structure': return v === 'flat' || v === 'tree';
    case 'privacy': return isPrivacyKind(v);
    case 'basis': return v === null || (typeof v === 'string' && privacyTextLen(v) <= PRIVACY_LIMITS.basis);
    case 'ownType': return v === null || isCodeOwnType(v);
    case 'ownLength': return v === null || (isStorableInt(v) && v >= 1 && v <= CODE_LIMITS.ownLength);
  }
}

/** 신청 값에서 형식이 틀린 반영 칸 — 표에 없는 키는 보지 않는다(반영하지 않으므로). 빈 배열 = 통과 */
export function dictAfterProblems(kind: DictKind, after: Record<string, unknown>): Array<{ field: string; reason: string }> {
  const F = DICT_AFTER_FIELDS[kind];
  const out: Array<{ field: string; reason: string }> = [];
  for (const [k, v] of Object.entries(after)) {
    const t = F[k];
    if (t !== undefined && !dictAfterFieldOk(t, v)) out.push({ field: k, reason: REASON[t] });
  }
  if (kind === 'domain' && typeof after.personal === 'boolean' && isPrivacyKind(after.privacyKind) && after.personal !== (after.privacyKind !== 'none')) {
    out.push({ field: 'privacyKind', reason: '개인정보 여부(personal)와 같은 뜻이어야 함' });
  }
  return out;
}

/**
 * 논리 타입 약어 ↔ 도메인 데이터 타입 표준 이름(F-398 ②) — 기본 논리 타입(@neodb/domain DEFAULT_LOGICAL_TYPES)의 표준 7종.
 * 타입 매핑(types.type_maps)은 약어(C · V · …)로 찾으므로 도메인 data_type은 이 표준 이름으로 저장한다(신규 도메인 신청 값도).
 */
const AB_TO_TYPE: Readonly<Record<string, string>> = { C: 'CHAR', V: 'VARCHAR', N: 'NUMERIC', D: 'DATETIME', T: 'TIMESTAMP', L: 'CLOB', B: 'BLOB' };
export const dictDataTypeOfAb = (ab: string): string | null => AB_TO_TYPE[ab] ?? null;
export const dictLogicalAbOf = (dataType: string): string | null => Object.keys(AB_TO_TYPE).find((k) => AB_TO_TYPE[k] === dataType.trim().toUpperCase()) ?? null;
