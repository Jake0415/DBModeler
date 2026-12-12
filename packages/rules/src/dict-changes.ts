import {
  DICT_CHANGE_ACT_FILTERS,
  DICT_CHANGE_LIMIT_DEFAULT,
  DICT_CHANGE_LIMIT_MAX,
  DICT_CHANGE_PERIOD_DEFAULT,
  DICT_CHANGE_PERIODS,
  PRIVACY_KIND_NAME,
  SEARCH_OFFSET_MAX,
  domainSecurityOf,
  isPrivacyKind,
  type DictChangeActFilter,
  type DictChangeField,
  type DictChangePeriod,
} from '@neodb/domain';
import { codeValueText } from './dict-code.js';
import { normalizeSearchQuery, type RuleFail } from './dict-search.js';

/**
 * 사전 변경 내역(SC-16, 목업 dict-history.html) 목록 규칙(T-P2-201b, D-036) — GET /api/v1/dictionary/changes(dictionaryListChanges).
 * 원천 = appr.doc_items(status applied · before/after) + appr.documents(done_at · req · id · key). 조회는 @neodb/db listDictChanges.
 */

const fail = (field: string, reason: string): RuleFail => ({ ok: false, code: 'VALIDATION_FORMAT', field, reason });
const toInt = (v: string | number | undefined): number | null | undefined => {
  if (v === undefined || v === '') return undefined;
  const n = typeof v === 'number' ? v : /^-?\d+$/u.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) ? n : null;
};

export interface DictChangeQuery {
  ok: true;
  /** 정규화한 검색어(changeSearchNorm — 소문자 · 안쪽 공백 하나) */
  q: string;
  /**
   * 검색 낱말(목록 표준 L-2 · 목업 listMatch 'doc'): 낱말마다 한 칸 안에서 부분 일치(칸의 공백을 지운 값도), 모든 낱말 AND.
   * 낱말이 둘 이상이면 붙여 쓴 낱말(‘고객 번호’ → 고객번호)이 한 칸에 맞아도 일치. 칸 = 표시 이름(반영 뒤) · 신청 때 이름 · 영문약어 · 항목 ID · 신청번호 · 처리자 ID · 처리자 이름.
   */
  words: string[];
  act: DictChangeActFilter;
  per: DictChangePeriod;
  offset: number;
  limit: number;
}

/**
 * 검색어 정규화(목업 listMatch normQ) — NFC · 전각 영숫자 · 기호(！ ~ ～) → 반각 · 전각 공백 → 공백 · 소문자 · 연속 공백 하나 · 앞뒤 공백 제거.
 * NFKC는 쓰지 않는다(호환 자모 ㄱ ~ ㅎ가 바뀌어 초성 검색이 깨진다 — 목업 주석).
 */
export function changeSearchNorm(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[！-～]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/gu, ' ')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

/** 목록 매개변수 — q · act(all · add · change · retire · publish) · per(7 · 30 · pub · all, 기본 30) · page(1부터) · limit(기본 50 · 최대 200). OFFSET 1만 건까지 */
export function parseDictChangeQuery(p: { q?: string; act?: string; per?: string; page?: string | number; limit?: string | number }): DictChangeQuery | RuleFail {
  const q = normalizeSearchQuery(p.q);
  if (!q.ok) return q;
  const qn = changeSearchNorm(q.q);
  const act = (p.act || 'all') as DictChangeActFilter;
  if (!DICT_CHANGE_ACT_FILTERS.includes(act)) return fail('act', `변경 종류는 ${DICT_CHANGE_ACT_FILTERS.join(' · ')} 중 하나입니다`);
  const per = (p.per || DICT_CHANGE_PERIOD_DEFAULT) as DictChangePeriod;
  if (!DICT_CHANGE_PERIODS.includes(per)) return fail('per', `기간은 ${DICT_CHANGE_PERIODS.join(' · ')} 중 하나입니다`);
  const rawLimit = toInt(p.limit);
  const limit = rawLimit === undefined ? DICT_CHANGE_LIMIT_DEFAULT : rawLimit;
  if (limit === null || limit < 1 || limit > DICT_CHANGE_LIMIT_MAX) return fail('limit', `쪽 크기는 1 ~ ${DICT_CHANGE_LIMIT_MAX} 사이 정수입니다`);
  const rawPage = toInt(p.page);
  const page = rawPage === undefined ? 1 : rawPage;
  if (page === null || page < 1) return fail('page', '쪽은 1 이상 정수입니다');
  const offset = (page - 1) * limit;
  // 05-api-contract §1 커서 규칙의 예외(TP2201b-02 · 조정자 판정): 목업 dict-history.html이 쪽 번호 방식 — page × limit 10,000건까지. 커서는 P6
  if (offset + limit > SEARCH_OFFSET_MAX) return fail('page', `${SEARCH_OFFSET_MAX.toLocaleString('en-US')}건 뒤는 기간 · 검색으로 좁혀 보세요`);
  return { ok: true, q: qn, words: qn ? qn.split(' ') : [], act, per, offset, limit };
}

/** 한국 표준시(UTC+9, 일광 절약 없음) — 목업의 ‘오늘’은 기관 현지 날짜 */
const KST_MS = 9 * 3600_000;
const DAY_MS = 86_400_000;

/**
 * 기간의 시작 시각 — 최근 N일 = 한국 날짜로 N일 전 0시부터(목업 inPer: 날짜 차이 ≤ N). 직전 공표 이후 · 전체 = null(제한 없음 — 공표 기록은 P3).
 */
export function dictChangeSince(per: DictChangePeriod, now: Date): Date | null {
  if (per !== '7' && per !== '30') return null;
  const kstMidnight = Math.floor((now.getTime() + KST_MS) / DAY_MS) * DAY_MS - KST_MS;
  return new Date(kstMidnight - Number(per) * DAY_MS);
}

/** 칸 이름 → 화면 이름(사전 항목 칸 — @neodb/db 사전 표 칸 이름) */
export const DICT_FIELD_LABEL: Readonly<Record<string, string>> = {
  name: '이름',
  abbr: '영문약어',
  eng: '영문명',
  description: '설명',
  synonyms: '이음동의어',
  forbidden: '금칙어',
  status: '사용상태',
  enactRound: '제정차수',
  isFormat: '형식단어',
  domainClassId: '도메인분류',
  entityWord: '엔터티 분류어',
  entitySuffix: '엔터티 접미',
  dupReason: '중복 허용 사유',
  groupId: '도메인 그룹',
  classId: '도메인분류',
  dataType: '데이터 타입',
  length: '길이',
  scale: '소수점',
  unit: '단위',
  allowed: '허용값',
  storeFmt: '저장 형식',
  showFmt: '표현 형식',
  personal: '개인정보',
  protectLevel: '보호등급',
  encrypted: '암호화',
  encryptMethod: '암호화 방법',
  privacyKind: '개인정보 구분',
  privacyBasis: '법정 근거',
  domainId: '도메인',
  scope: '적용 범위',
  targetSystem: '대상 시스템',
  structure: '구조',
  codeType: '코드 타입',
  orgName: '관리 기관',
  ownType: '자체 규격 타입',
  ownLength: '자체 규격 길이',
  values: '코드값',
};
/** 칸 전후 비교에서 빼는 칸 — 식별 · 버전 · 앱이 계산하는 칸 */
const META = new Set(['id', 'ver', 'src', 'editionVer', 'chosung', 'searchExtra', 'createdAt', 'updatedAt']);
const STATUS_TEXT: Readonly<Record<string, string>> = { active: '사용', retired: '미사용' };
const text = (field: string, v: unknown): string => {
  if (v == null) return '';
  if (field === 'status' && typeof v === 'string') return STATUS_TEXT[v] ?? v;
  if (field === 'privacyKind' && isPrivacyKind(v)) return PRIVACY_KIND_NAME[v];
  if (field === 'values' && Array.isArray(v)) return inOrder(v as CodeValueSnap[]).map((x) => `${codeValueText(x)}${x.parentValue ? ` (상위 ${x.parentValue})` : ''}`).join(', ');
  if (Array.isArray(v)) return v.map(String).join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** 구분(privacyKind)이 있는 변경이면 옛 개인정보 여부는 같은 말이라 뺀다 — 구분이 없던 쪽은 옛 칸으로 읽는다 */
function privacyMerged(o: Record<string, unknown>): Record<string, unknown> {
  const { personal, ...rest } = o;
  if (typeof personal !== 'boolean' || 'privacyKind' in rest) return rest;
  const protectLevel = typeof o.protectLevel === 'string' ? o.protectLevel : null;
  return { ...rest, privacyKind: domainSecurityOf({ personal, protectLevel, encrypted: false }).kind };
}

/**
 * 칸별 전후(목업 c.fields [이름, 전, 후]) — 바뀐 칸만, after 순서 다음 before에만 있던 칸. 추가(before 없음)는 빈 목록(목업 추가 행은 내용 없음).
 */
export function dictChangeFields(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined): DictChangeField[] {
  if (!before) return [];
  let a = after ?? {};
  if ('privacyKind' in a || 'privacyKind' in before) [before, a] = [privacyMerged(before), privacyMerged(a)];
  const [b, x] = [before, a];
  const keys = [...new Set([...Object.keys(x), ...Object.keys(b)])].filter((k) => !META.has(k));
  return keys
    .map((field) => (field === 'values' ? valuesOrder(b[field], x[field]) : null) ?? { field, label: DICT_FIELD_LABEL[field] ?? field, before: text(field, b[field]), after: text(field, x[field]) })
    .filter((f) => f.before !== f.after);
}

/** 한 버전의 칸 · 값(T-P3-056 · BH-dictionary-086 — 이력 [이 버전 엑셀]) */
export interface DictVersionField { field: string; label: string; value: string }
/**
 * 사전 항목 한 버전의 값 — 그 버전 반영 기록의 after(반영 뒤 실제 행). 칸 이름 · 값 글자는 변경 내역과 같은 규칙(DICT_FIELD_LABEL · text),
 * 식별 · 버전 · 시각 칸(META)과 빈 값은 뺀다. 참/거짓은 예 · 아니오.
 */
export function dictVersionFields(after: Record<string, unknown> | null | undefined): DictVersionField[] {
  if (!after) return [];
  const a = 'privacyKind' in after ? privacyMerged(after) : after;
  return Object.keys(a)
    .filter((k) => !META.has(k) && k !== 'values')
    .map((field) => ({ field, label: DICT_FIELD_LABEL[field] ?? field, value: typeof a[field] === 'boolean' ? (a[field] ? '예' : '아니오') : text(field, a[field]) }))
    .filter((f) => f.value !== '');
}

/** 한 버전 엑셀의 코드값 목록 표 머리(TP3056-01 — 유효기간까지 그 시점 값 전체) */
export const DICT_VERSION_VALUE_HEAD = ['코드값', '코드값명', '상위 코드값', '순서', '유효 시작일', '유효 종료일', '상태'] as const;
const cell = (v: unknown): string => (v == null ? '' : String(v));
/** 코드값 목록 → 표(머리 + 순서대로 한 줄씩). 날짜는 ‘YYYY-MM-DD’. 값이 없으면 빈 표 */
export function dictVersionValueRows(values: readonly unknown[]): string[][] {
  if (!values.length) return [];
  const vs = inOrder(values.filter((x): x is CodeValueSnap => !!x && typeof x === 'object')) as Array<CodeValueSnap & { validFrom?: unknown; validTo?: unknown }>;
  return [
    [...DICT_VERSION_VALUE_HEAD],
    ...vs.map((x) => [cell(x.value), cell(x.meaning), cell(x.parentValue), cell(x.sort), cell(x.validFrom).slice(0, 10), cell(x.validTo).slice(0, 10), STATUS_TEXT[cell(x.status)] ?? cell(x.status)]),
  ];
}

/** 반영 기록 한 건(버전 · 전후 값) — 버전 엑셀의 코드값 복원 입력 */
export interface DictVersionSnap { ver: number | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null }
const valuesOf = (o: Record<string, unknown> | null): unknown[] | null => (o && Array.isArray(o.values) ? o.values : null);
/**
 * 그 버전 당시 코드값 전체(TP3056-01) — 반영 기록은 코드값을 바꾼 신청에만 코드값 목록을 싣는다.
 * ① 그 버전 이하에서 코드값을 실은 마지막 반영의 after ② 없으면 그 버전 뒤 코드값을 처음 바꾼 반영의 before(그 직전 값)
 * ③ 그것도 없으면 그 뒤로 코드값이 바뀐 적이 없으니 지금 값.
 */
export function codeValuesAt(history: readonly DictVersionSnap[], ver: number, current: readonly unknown[]): readonly unknown[] {
  let upto: { ver: number; values: unknown[] } | null = null;
  let next: { ver: number; values: unknown[] } | null = null;
  for (const h of history) {
    if (h.ver === null) continue;
    const a = valuesOf(h.after), b = valuesOf(h.before);
    if (h.ver <= ver && a && (!upto || h.ver > upto.ver)) upto = { ver: h.ver, values: a };
    if (h.ver > ver && b && (!next || h.ver < next.ver)) next = { ver: h.ver, values: b };
  }
  return upto?.values ?? next?.values ?? current;
}

type CodeValueSnap = Parameters<typeof codeValueText>[0] & { parentValue?: string | null; sort?: number };
const inOrder = (v: readonly CodeValueSnap[]): CodeValueSnap[] => [...v].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
/** 코드값의 순서만 바뀌었으면 ‘코드값 순서’ 한 줄로(값이 바뀐 것으로 보이지 않게). 값이 달라졌으면 null */
function valuesOrder(b: unknown, x: unknown): DictChangeField | null {
  if (!Array.isArray(b) || !Array.isArray(x)) return null;
  const [p, q] = [inOrder(b as CodeValueSnap[]), inOrder(x as CodeValueSnap[])];
  const all = (vs: readonly CodeValueSnap[]) => text('values', vs.map((v) => ({ ...v, sort: 0 })).sort((m, n) => (m.value < n.value ? -1 : 1)));
  if (all(p) !== all(q)) return null;
  const list = (vs: readonly CodeValueSnap[]) => vs.map((v) => v.value).join(', ');
  return { field: 'values', label: '코드값 순서', before: list(p), after: list(q) };
}
