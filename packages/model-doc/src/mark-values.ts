// T-P2-602m 선택 칸 값 — 형식 판정(읽기 · 쓰기 검증 공통)과 쓰기 값 정리(빈 값 = 칸 없음 · 형식이 틀리면 던짐). 의존성은 schema와 @neodb/domain 파서(T-P3-802 — 개인정보 · 코드 그룹 칸)만.
import {
  PRIVACY_LIMITS, attrCodeIdOf, attrSecurityFrom, isEntityLevel, isEntityType, subtypeDefFrom,
  type AttrSecurity, type EntityLevel, type EntityType, type SubtypeDef,
} from '@neodb/domain';
import { isDocStdStatus, type DocStdStatus, type EntityRef, type IndexSnap, type PhysBasis, type TermSig } from './schema.js';

export const isFilledStr = (v: unknown): v is string => typeof v === 'string' && v !== '';
/** 원본 확정본 판 — 1 이상 정수 */
export const isRefVer = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;
const isIdList = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(isFilledStr);
/** 직접 추가 인덱스 목록 — 이름과 열(속성 id 1개 이상)이 있어야 */
export const isIndexList = (v: unknown): v is IndexSnap[] =>
  Array.isArray(v) && v.every((x) => !!x && typeof x === 'object' && isFilledStr((x as { n?: unknown }).n) && isIdList((x as { c?: unknown }).c));
/** UK 열 묶음 목록 — 묶음마다 속성 id 1개 이상 */
export const isUkList = (v: unknown): v is string[][] => Array.isArray(v) && v.every(isIdList);

const isEmpty = (v: unknown): boolean => v === undefined || v === null || v === '';

/** 글 칸 쓰기 값 — 빈 값이면 undefined(칸을 쓰지 않음 · 지움) */
export function strValue(v: string | null | undefined, what: string): string | undefined {
  if (isEmpty(v)) return undefined;
  if (typeof v !== 'string') throw new Error(`${what}는 문자열이어야 합니다`);
  return v;
}

/** 참 표시 칸(cand · ex — T-P2-503c) 쓰기 값 — true만 칸을 쓴다. false · null · undefined = 칸 없음, 그 밖 형식은 던짐 */
export function flagValue(v: boolean | null | undefined, what: string): true | undefined {
  if (v === undefined || v === null || v === false) return undefined;
  if (v !== true) throw new Error(`${what}는 참 · 거짓이어야 합니다`);
  return true;
}

export function stdValue(v: DocStdStatus | null | undefined): DocStdStatus | undefined {
  if (isEmpty(v)) return undefined;
  if (!isDocStdStatus(v)) throw new Error(`모르는 표준 상태입니다: ${String(v)}`);
  return v;
}

export function ixValue(v: readonly IndexSnap[] | null | undefined): IndexSnap[] | undefined {
  if (v === undefined || v === null) return undefined;
  // 배열 형식을 먼저 본다 — { length: 0 } 같은 값으로 기존 칸이 지워지지 않게(TP2602m-02)
  if (!isIndexList(v)) throw new Error('인덱스는 이름과 열(속성 id 1개 이상)이 있어야 합니다');
  return v.length === 0 ? undefined : v.map((x) => ({ n: x.n, c: [...x.c] }));
}

export function uksValue(v: ReadonlyArray<readonly string[]> | null | undefined): string[][] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isUkList(v)) throw new Error('UK 묶음마다 속성 id가 1개 이상 있어야 합니다');
  return v.length === 0 ? undefined : v.map((g) => [...g]);
}

/* ---------- T-P3-012 선택 칸 ---------- */

const isStrListOpt = (v: unknown): boolean => v === undefined || (Array.isArray(v) && v.every(isFilledStr));
const isStrOpt = (v: unknown): boolean => v === undefined || isFilledStr(v);
const SIG_KEYS = new Set(['term', 'words', 'dom', 'cls', 'grp', 'h']);
/** 연결 당시 참조 서명(MD-50) — term · h 필수(비지 않은 글), words는 글 목록, dom · cls · grp는 선택 글. 모르는 키는 형식 오류 */
export const isTermSig = (v: unknown): v is TermSig => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return Object.keys(o).every((k) => SIG_KEYS.has(k)) && isFilledStr(o.term) && isFilledStr(o.h)
    && isStrListOpt(o.words) && isStrOpt(o.dom) && isStrOpt(o.cls) && isStrOpt(o.grp);
};

/** 서명 쓰기 값 — null · undefined = 칸 없음, 형식이 틀리면 던짐. 정해진 키만 복사한다 */
export function sigValue(v: TermSig | null | undefined): TermSig | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isTermSig(v)) throw new Error('참조 서명은 term · h(비지 않은 글)가 있어야 하고 words · dom · cls · grp만 더할 수 있습니다');
  const out: TermSig = { term: v.term, h: v.h };
  if (v.words !== undefined) out.words = [...v.words];
  for (const k of ['dom', 'cls', 'grp'] as const) if (v[k] !== undefined) out[k] = v[k];
  return out;
}

/* ---------- T-P3-802 선택 칸 ---------- */

const textWithin = (v: unknown, max: number): v is string => typeof v === 'string' && [...v].length <= max;
/**
 * 개인정보 직접 지정 `sec`의 꼴(domain AttrSecurity 그대로) — 네 칸(kind · enc · basis · why)이 모두 있고 다른 칸은 없음 · 지정(kind · enc)이 하나는 있음 ·
 * 근거 · 사유는 상한 안(코드 포인트). 사유가 빈 것은 형식 오류가 아니다(모델 검증 privDirect가 막는다 — D-111).
 * 구분 · 암호화 값은 domain 파서(attrSecurityFrom)가 읽은 것과 같은지로 본다 — 모르는 값은 파서가 null로 읽어 달라진다.
 */
export const isAttrSec = (v: unknown): v is AttrSecurity => {
  const read = attrSecurityFrom(v);
  if (!read) return false;
  const o = v as Record<string, unknown>;
  return Object.keys(o).length === 4 && o.kind === read.kind && o.enc === read.enc
    && (o.basis === null || textWithin(o.basis, PRIVACY_LIMITS.basis)) && textWithin(o.why, PRIVACY_LIMITS.why);
};

const SEC_KEYS = ['basis', 'enc', 'kind', 'why'];
/** 지정이 없는 sec(kind · enc 모두 null) — 나머지 모양(네 칸뿐 · 근거 null 또는 상한 안 글 · 사유 상한 안 글)도 맞을 때만(F-1195-03) */
const isEmptySec = (v: unknown): boolean => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return o.kind === null && o.enc === null && Object.keys(o).sort().join(',') === SEC_KEYS.join(',')
    && (o.basis === null || textWithin(o.basis, PRIVACY_LIMITS.basis)) && textWithin(o.why, PRIVACY_LIMITS.why);
};

/** `sec` 쓰기 값 — null · undefined · 지정이 없는 값 = 칸 없음, 형식이 틀리면 던짐(빈 지정도 모양이 틀리면 던짐 — 형식 검사가 먼저, F-1195-03) */
export function secValue(v: AttrSecurity | null | undefined): AttrSecurity | undefined {
  if (v === undefined || v === null) return undefined;
  if (isEmptySec(v)) return undefined;
  if (!isAttrSec(v)) throw new Error(`개인정보 직접 지정은 구분 · 암호화 · 근거(${PRIVACY_LIMITS.basis}자까지) · 사유(${PRIVACY_LIMITS.why}자까지)여야 합니다`);
  return { kind: v.kind, enc: v.enc, basis: v.basis, why: v.why };
}

/** 코드 그룹 연결 `codeId`의 꼴 — domain 파서(attrCodeIdOf)가 연결로 읽는 글자 */
export const isAttrCodeId = (v: unknown): v is string => attrCodeIdOf({ codeId: v }) !== null;

/** `codeId` 쓰기 값 — null · undefined · 빈 글 = 칸 없음, 글자가 아니면 던짐 */
export function codeIdValue(v: string | null | undefined): string | undefined {
  return attrCodeIdOf({ codeId: strValue(v, 'codeId') }) ?? undefined;
}

/** 물리 반영 기준 — n 1 이상 정수 · hash · at · by 비지 않은 글 · ckpt 선택 글 */
export const isPhysBasis = (v: unknown): v is PhysBasis => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return isRefVer(o.n) && isFilledStr(o.hash) && isFilledStr(o.at) && isFilledStr(o.by) && isStrOpt(o.ckpt);
};

/** 순서 칸(엔터티 seq · 보기 ord) — 유한한 수 */
export const isOrderNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export function orderValue(v: number | null | undefined, what: string): number | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isOrderNum(v)) throw new Error(`${what}는 유한한 수여야 합니다`);
  return v;
}

/** 보기 맵에서 숨긴 관계선 키(관계마다 키 하나 — 값 true) */
export const HIDE_PREFIX = 'hide:';
export const hideKey = (relationId: string): string => HIDE_PREFIX + relationId;

/* ---------- W2 엔터티 칸(T-P5-403 — 계약 @neodb/domain model-w2 머리 주석) ---------- */

/** 단계 칸 — essential · practical만 */
export const isLvValue = (v: unknown): v is EntityLevel => isEntityLevel(v);
/** 유형 칸 — normal(기본)은 저장하지 않으므로 칸 값으로는 받지 않는다 */
export const isTyValue = (v: unknown): v is Exclude<EntityType, 'normal'> => isEntityType(v) && v !== 'normal';
const SUB_KEYS = new Set(['kind', 'disc', 'kids', 'phys']);
/** 저장된 서브타입 칸 — 파서(subtypeDefFrom)가 받고, 정규형(phys one 없음 · 같은 id 한 번 · 아는 키만)일 때만 */
export function isSubValue(v: unknown): v is SubtypeDef {
  const d = subtypeDefFrom(v);
  if (!d) return false;
  const o = v as Record<string, unknown>;
  return Object.keys(o).every((k) => SUB_KEYS.has(k)) && o.phys !== 'one' && (o.kids as unknown[]).length === d.kids.length;
}
/** 단계 쓰기 값 — null · 빈 값이면 칸 없음, 모르는 값은 던짐 */
export function lvValue(v: EntityLevel | null | undefined): EntityLevel | undefined {
  if (isEmpty(v)) return undefined;
  if (!isEntityLevel(v)) throw new Error(`단계는 essential · practical이어야 합니다: ${String(v)}`);
  return v;
}
/** 유형 쓰기 값 — normal · null · 빈 값이면 칸 없음(저장 안 함), 모르는 값은 던짐 */
export function tyValue(v: EntityType | null | undefined): Exclude<EntityType, 'normal'> | undefined {
  if (isEmpty(v) || v === 'normal') return undefined;
  if (!isTyValue(v)) throw new Error(`유형은 virtual · added · external · retired 가운데 하나여야 합니다: ${String(v)}`);
  return v;
}
/** 서브타입 쓰기 값 — null이면 칸 없음, 모양이 틀리면 던짐. 정규형(phys one 뗌 · 같은 id 한 번)으로 */
export function subValue(v: SubtypeDef | null | undefined): SubtypeDef | undefined {
  if (v === undefined || v === null) return undefined;
  const d = subtypeDefFrom(v);
  if (!d) throw new Error('서브타입 정의는 kind(excl · incl) · disc(속성 id 또는 null) · kids(엔터티 id 목록) · phys(one · split · each)여야 합니다');
  return d;
}

/** ref 쓰기 값 — ver는 1 이상 정수일 때만(없으면 칸 없음) */
export function refValue(r: EntityRef | null | undefined): EntityRef | null {
  if (!r) return null;
  if (r.ver === undefined || r.ver === null) return { area: r.area, id: r.id };
  if (!isRefVer(r.ver)) throw new Error(`원본 확정본 판은 1 이상 정수여야 합니다: ${String(r.ver)}`);
  return { area: r.area, id: r.id, ver: r.ver };
}
