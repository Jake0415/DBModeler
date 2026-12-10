// T-P2-602m 선택 칸 값 — 형식 판정(읽기 · 쓰기 검증 공통)과 쓰기 값 정리(빈 값 = 칸 없음 · 형식이 틀리면 던짐). 의존성은 schema만.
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

/** ref 쓰기 값 — ver는 1 이상 정수일 때만(없으면 칸 없음) */
export function refValue(r: EntityRef | null | undefined): EntityRef | null {
  if (!r) return null;
  if (r.ver === undefined || r.ver === null) return { area: r.area, id: r.id };
  if (!isRefVer(r.ver)) throw new Error(`원본 확정본 판은 1 이상 정수여야 합니다: ${String(r.ver)}`);
  return { area: r.area, id: r.id, ver: r.ver };
}
