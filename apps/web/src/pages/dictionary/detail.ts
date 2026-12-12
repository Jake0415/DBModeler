/**
 * 사전 항목 상세(PN-11) 칸 — 목업 dictionary.html 374줄 ~(detail): 기본 칸(kv) · 연관(related) · 코드값 표.
 * 값은 dictionaryGetItem 응답 그대로 글자로만 그린다. 연관 탭의 행은 dictionaryGetRelated(Related.tsx)가 그린다.
 */
import type { DictItemDetail } from '@neodb/api-client';
import { ENCRYPT_KIND_NAME, PRIVACY_KIND_NAME, domainSecurityOf, type CheckPolicy } from '@neodb/domain';
import { itemRuleProblems } from '@neodb/rules';
import { BASIS_LABEL } from './request/change';

const dash = (s: string | null | undefined) => (s && s.trim() ? s : '—');

/** 도메인 형식 — 타입(길이,소수점) */
export function domainFormat(d: { dataType: string; length: number | null; scale: number | null }): string {
  if (d.length === null) return d.dataType;
  return `${d.dataType}(${d.length}${d.scale !== null ? `,${d.scale}` : ''})`;
}

/** ‘도메인 / 형식’ 칸 — 단어는 형식단어 · 도메인 분류, 도메인은 타입 형식, 용어 · 코드는 연결 도메인 이름 */
function domainCell(d: DictItemDetail): string {
  if (d.word) return dash([d.word.isFormat ? '형식단어' : '', d.word.domainClass ?? ''].filter(Boolean).join(' · '));
  if (d.domain) return domainFormat(d.domain);
  return dash(d.relations.domain?.name);
}

/** 기본 칸 — 목업 순서: 영문약어명 · 도메인 / 형식 · 허용 값(있을 때) · 이음동의어 · 금칙어 · 설명 · 항목 버전 · 제정차수 · 변경일 */
export function kvRows(d: DictItemDetail): Array<{ k: string; v: string; mono: boolean }> {
  const allowed = d.term?.allowed || d.domain?.allowed || '';
  const round = d.enactRound.trim() ? `${d.enactRound}${/차/.test(d.enactRound) ? '' : '차'}${d.src === 'common' ? ' (공통 원문)' : ''}` : '—';
  const rows: Array<{ k: string; v: string; mono: boolean }> = [
    { k: '영문약어명', v: dash(d.abbr), mono: true },
    { k: '도메인 / 형식', v: domainCell(d), mono: true },
  ];
  if (allowed) rows.push({ k: '허용 값', v: allowed, mono: true });
  // 도메인 보안 속성(T-P3-803) — 암호화는 사전에 적힌 방법 그대로
  if (d.domain?.security) {
    const s = domainSecurityOf(d.domain.security);
    const parts = [s.kind === 'none' ? '' : PRIVACY_KIND_NAME[s.kind], s.enc === 'none' ? '' : `${s.kind === 'none' ? '암호화 ' : ''}${s.method ?? ENCRYPT_KIND_NAME[s.enc]}`];
    rows.push({ k: '보안 속성', v: parts.filter(Boolean).join(' · ') || PRIVACY_KIND_NAME.none, mono: false });
    if (s.basis) rows.push({ k: BASIS_LABEL, v: s.basis, mono: false });
  }
  rows.push(
    { k: '이음동의어', v: dash(d.synonyms.join(', ')), mono: false },
    { k: '금칙어', v: dash(d.forbidden.join(', ')), mono: false },
    { k: '설명', v: dash(d.description || d.eng), mono: false },
    { k: '항목 버전', v: `V${d.ver}`, mono: true },
    { k: '제정차수', v: round, mono: true },
    { k: '변경일', v: d.updatedAt.slice(0, 10), mono: true },
  );
  return rows;
}

/** 연관 탭 건수 — 탭을 열기 전(dictionaryGetRelated 전)의 값: 목록마다 서버 총건수 + 도메인 */
export const relationTotal = (d: DictItemDetail): number => d.relations.words.total + d.relations.terms.total + d.relations.codes.total + (d.relations.domain ? 1 : 0);

/** 코드값 표 — 값 · 이름 · 순서 · 상태(코드값의 사용 · 미사용은 값 자체의 상태 — BH-dictionary-214) */
export function codeValueRows(d: DictItemDetail): Array<{ value: string; meaning: string; sort: number; status: '사용' | '미사용' }> {
  return (d.code?.values ?? []).map((v) => ({ value: v.value, meaning: v.meaning, sort: v.sort, status: v.status === 'active' ? '사용' : '미사용' }));
}

/**
 * 공통 항목이 기관 검수 기준의 막는 규칙에 걸리면 그 규칙 문구(목업 dictionary.html 378 · app.js policyExempt — ‘기관 기준 예외’ 배지 툴팁).
 * 공통표준은 기관 기준으로 판정하지 않으므로 막지 않고 배지로만 알린다. 기관 항목이거나 걸리지 않으면 null
 */
export function exemptWhyOf(d: DictItemDetail, pol: CheckPolicy): string | null {
  if (d.src !== 'common') return null;
  const vals = (d.code?.values ?? []).map((v) => ({ v: v.value, nm: v.meaning }));
  const msgs = itemRuleProblems({ kind: d.kind, name: d.name, abbr: d.abbr, eng: d.eng, desc: d.description, ...(vals.length ? { vals } : {}) }, pol)
    .filter((p) => p.lvl === 'block')
    .map((p) => p.msg);
  return msgs.length ? msgs.join(' / ') : null;
}
