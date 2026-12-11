/** 속성 상세의 ‘보안’ 줄(BH-model-276 · 목업 model.html 1067 — 개인정보 · 암호화) + 출처. 지정이 없으면 그리지 않는다 */
import type { AttrSnap } from '@neodb/model-doc';
import { usePrivacy } from './domainSecurity';
import { hasPrivacy, privacyOf, summaryText } from './privacyView';

export function AttrSecLine({ a }: { a: AttrSnap }) {
  const p = privacyOf(a, usePrivacy().look);
  if (!hasPrivacy(p)) return null;
  return (
    <>
      <dt>보안</dt>
      <dd title={p.security.why || p.domain?.name}>{summaryText(p)}</dd>
    </>
  );
}
