/**
 * 개인정보 보호조치 계약(T-P3-801 · R5 · D-111) — 구분 · 암호화 값, 도메인 보안 값, 속성 보안 값(model-doc 속성 `sec` 칸)의 꼴과 읽기. 순수.
 * 상속 · 더 강하게만 · 컬럼 판정은 @neodb/rules privacy, 저장은 dict.domains(0032 privacy_kind · privacy_basis).
 */

export const PRIVACY_KINDS = ['none', 'general', 'unique', 'sensitive'] as const;
export type PrivacyKind = (typeof PRIVACY_KINDS)[number];
export const PRIVACY_KIND_NAME: Readonly<Record<PrivacyKind, string>> = { none: '없음', general: '일반 개인정보', unique: '고유식별정보', sensitive: '민감정보' };
export const isPrivacyKind = (v: unknown): v is PrivacyKind => (PRIVACY_KINDS as readonly unknown[]).includes(v);

/** 암호화 — 없음 · 양방향(복호화 가능) · 단방향 */
export const ENCRYPT_KINDS = ['none', 'two', 'one'] as const;
export type EncryptKind = (typeof ENCRYPT_KINDS)[number];
export const ENCRYPT_KIND_NAME: Readonly<Record<EncryptKind, string>> = { none: '없음', two: '양방향', one: '단방향' };

/** 법정 근거 · 속성 직접 지정 사유의 글자 상한 — 코드 포인트로 센다(DB char_length · JSON Schema maxLength와 같은 단위) */
export const PRIVACY_LIMITS = Object.freeze({ basis: 500, why: 500 });
/** 앞뒤 공백을 뺀 글자 수(코드 포인트) */
export const privacyTextLen = (s: string): number => [...s.trim()].length;

/** 산출물(테이블 정의서에 더하는 열 · 개인정보 컬럼 목록의 ‘테이블.컬럼’ 뒤 열) — 값은 @neodb/rules privacyCells */
export const EXPORT_PRIVACY_HEADERS = ['개인정보 구분', '암호화', '출처'] as const;

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/* ---------- 도메인 ---------- */

/** 도메인 보안 값 — method = 사전의 암호화 방법 원문(예 ‘양방향(ARIA)’) · basis = 법정 근거 메모 */
export interface DomainSecurity { kind: PrivacyKind; enc: EncryptKind; method: string | null; basis: string | null }
export const NO_SECURITY: Readonly<DomainSecurity> = Object.freeze({ kind: 'none', enc: 'none', method: null, basis: null });

/** 사전 도메인 행 · 응답 · 신청 값의 보안 칸(dict.domains와 같은 camelCase) — 새 칸(privacyKind · privacyBasis)이 없으면 옛 칸으로 읽는다 */
export interface DomainSecurityRow { personal: boolean; protectLevel?: string | null; encrypted: boolean; encryptMethod?: string | null; privacyKind?: string | null; privacyBasis?: string | null }

/** 방법 글이 없거나 방향을 알 수 없으면 양방향(지금 화면의 읽기와 같다) */
export const encryptKindOf = (encrypted: boolean, method: string | null | undefined): EncryptKind => (!encrypted ? 'none' : /단방향|one/i.test(method ?? '') ? 'one' : 'two');

/** 옛 칸 → 구분(D-111 5 — 0032 옮기기 · 트리거와 같은 규칙) */
function legacyKind(r: Pick<DomainSecurityRow, 'personal' | 'protectLevel'>): PrivacyKind {
  if (!r.personal) return 'none';
  const level = r.protectLevel?.trim();
  return level === '민감정보' ? 'sensitive' : level === '고유식별정보' ? 'unique' : 'general';
}

export function domainSecurityOf(r: DomainSecurityRow): DomainSecurity {
  return {
    kind: isPrivacyKind(r.privacyKind) ? r.privacyKind : legacyKind(r),
    enc: encryptKindOf(r.encrypted, r.encryptMethod),
    method: r.encrypted ? text(r.encryptMethod) : null,
    basis: text(r.privacyBasis),
  };
}

/* ---------- 속성 ---------- */

/**
 * 속성의 직접 지정 — model-doc 속성 Y.Map의 선택 칸 `sec`에 **값 하나(JSON 객체)**로 둔다(구분 · 암호화 · 사유가 늘 함께 바뀌게). 칸이 없으면 도메인 상속.
 * 도메인보다 강하게 바꾼 칸만 값이 있고, null(또는 칸 없음) = 그 칸은 도메인 값. why = 사유(필수).
 */
export interface AttrSecurity { kind: Exclude<PrivacyKind, 'none'> | null; enc: Exclude<EncryptKind, 'none'> | null; basis: string | null; why: string }

/** `sec` 칸 읽기 — 뜻 있는 지정이 없으면 null(상속). 사유가 빠져도 지정은 버리지 않는다(모델 검증 privDirect가 막는다) */
export function attrSecurityFrom(v: unknown): AttrSecurity | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const kind = isPrivacyKind(o.kind) && o.kind !== 'none' ? o.kind : null;
  const enc = o.enc === 'two' || o.enc === 'one' ? o.enc : null;
  return kind || enc ? { kind, enc, basis: text(o.basis), why: text(o.why) ?? '' } : null;
}
