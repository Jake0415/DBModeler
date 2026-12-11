/** 개인정보 표시(T-P3-803 · 목업 model.html LOCKI 555 · secRows 1219 · 1067) — 글과 자물쇠. 판정은 @neodb/rules attrPrivacy 하나, 여기서는 보이는 모양만 */
import { ENCRYPT_KIND_NAME, PRIVACY_KIND_NAME } from '@neodb/domain';
import type { AttrSnap } from '@neodb/model-doc';
import { attrPrivacy, privacyCells, type AttrPrivacy, type DomainSecurityLookup } from '@neodb/rules';
import { usePrivacy } from './domainSecurity';

const NO_DOMAIN: DomainSecurityLookup = () => null;
/** 속성의 최종 보안 값 — 도메인 값을 아직 모르면 직접 지정만 */
export const privacyOf = (a: AttrSnap, look: DomainSecurityLookup | null): AttrPrivacy => attrPrivacy(a, look ?? NO_DOMAIN);

export const kindText = (p: AttrPrivacy): string => PRIVACY_KIND_NAME[p.security.kind];
/** 암호화 — 사전에 적힌 방법 그대로(예 ‘양방향(ARIA)’) */
export const encText = (p: AttrPrivacy): string => privacyCells(p)[1];
/** 출처 — 목업 글(‘도메인 상속’ · ‘직접 지정’). 지정이 없으면 빈 글 */
export const sourceText = (p: AttrPrivacy): string => (p.security.source === 'none' ? '' : p.security.source === 'direct' ? '직접 지정' : '도메인 상속');
export const hasPrivacy = (p: AttrPrivacy): boolean => p.security.source !== 'none';

/** 한 줄 글 — ‘고유식별정보 · 양방향 · 도메인 상속’(상세) */
export function summaryText(p: AttrPrivacy): string {
  const s = p.security;
  return [s.kind === 'none' ? '' : kindText(p), s.enc === 'none' ? '' : `${s.kind === 'none' ? '암호화 ' : ''}${encText(p)}`, sourceText(p)].filter(Boolean).join(' · ');
}

/** 자물쇠의 읽는 글 — ‘개인정보 · 고유식별정보 · 암호화 없음 · 도메인 상속(주민C13)’ */
export function lockLabel(p: AttrPrivacy): string {
  const s = p.security;
  const enc = s.enc === 'none' ? `암호화 ${ENCRYPT_KIND_NAME.none}` : `암호화 ${encText(p)}`;
  return [...(s.kind === 'none' ? [] : ['개인정보', kindText(p)]), enc, s.source === 'direct' ? '직접 지정' : privacyCells(p)[2]].join(' · ');
}

/** 개인정보 자물쇠(목업 LOCKI) — 암호화 컬럼은 ‘암’ 글자를 더해 색 · 모양만으로 구분하지 않는다. 지정이 없으면 그리지 않는다 */
export function LockMark({ p }: { p: AttrPrivacy }) {
  if (!hasPrivacy(p)) return null;
  const label = lockLabel(p);
  return (
    <span className="lk u-danger" role="img" aria-label={label} title={label}>
      {p.security.kind !== 'none' && (
        <svg width="10" height="11" viewBox="0 0 10 11" aria-hidden="true">
          <rect x="1" y="5" width="8" height="6" rx="1" fill="currentColor" />
          <path d="M3 5V3.5a2 2 0 0 1 4 0V5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      )}
      {p.security.enc !== 'none' && (
        <span className="caption" aria-hidden="true">
          암
        </span>
      )}
    </span>
  );
}

/** 속성 하나의 자물쇠 — 화면의 도메인 보안 값으로 */
export function AttrLock({ a }: { a: AttrSnap }) {
  return <LockMark p={privacyOf(a, usePrivacy().look)} />;
}
