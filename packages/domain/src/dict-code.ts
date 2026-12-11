/**
 * 표준코드 · 코드값 · 모델 컬럼 코드 그룹 계약(T-P3-901 · MD-30 ~ 33) — 값 · 꼴 · 읽기. 순수.
 * 검사 · 줄 입력 · 전후 비교 · 후보 · 모델 검증은 @neodb/rules dict-code, 저장은 dict.codes(0033 own_type · own_length) · dict.code_values.
 */
import type { ModelInputRules, RuleLevel } from './dict-check.js';

/** 자체 규격의 타입 — 도메인을 고르지 않은 코드만. CHAR 길이 꼭 맞게 · VARCHAR 길이까지 · NUMERIC 숫자만 */
export const CODE_OWN_TYPES = ['CHAR', 'VARCHAR', 'NUMERIC'] as const;
export type CodeOwnType = (typeof CODE_OWN_TYPES)[number];
export const isCodeOwnType = (v: unknown): v is CodeOwnType => (CODE_OWN_TYPES as readonly unknown[]).includes(v);
export const CODE_LIMITS = Object.freeze({ ownLength: 4000, candidates: 50 });

/** 기관이 신청에서 고르는 코드 타입(목업 cd-type) — ‘행정표준’은 공통표준 적재에서만 온다 */
export const CODE_TYPE_CHOICES = ['자체', '기관', '법정'] as const;

/**
 * 코드값 한 줄 — 신청 값 after.values · 반영(dict.code_values). retired = ‘(미사용)’. 값은 글자라 앞자리 0이 남는다.
 * 유효기간(YYYY-MM-DD)은 칸이 없으면 지금 값을 그대로 둔다.
 */
export interface DictCodeValueIn { value: string; meaning: string; sort: number; parentValue: string | null; status: 'active' | 'retired'; validFrom?: string | null; validTo?: string | null }

/**
 * 모델 컬럼에 연결한 코드 그룹 — model-doc 속성의 선택 칸 `codeId`(dict.codes.id 글자 하나). 칸이 없으면 연결 없음.
 * 빈 글 · 글자가 아닌 값도 연결 없음으로 읽는다(쓰는 쪽은 연결을 지울 때 칸을 지운다).
 */
export function attrCodeIdOf(a: object): string | null {
  const v = Object.hasOwn(a, 'codeId') ? (a as { codeId?: unknown }).codeId : null;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** 용어와 코드 그룹의 도메인이 다를 때의 등급(모델 검증 codeDom · codeGone) — 정책에 칸이 없거나 모르는 값이면 경고 */
export function codeGroupLevel(policy: { modelInput?: Partial<ModelInputRules> | null } | null | undefined): RuleLevel {
  const v = policy?.modelInput?.codeGroup;
  return v === 'block' || v === 'off' ? v : 'warn';
}
