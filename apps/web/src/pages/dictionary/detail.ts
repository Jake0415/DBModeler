/**
 * 사전 항목 상세(PN-11) 칸 — 목업 dictionary.html 374줄 ~(detail): 기본 칸(kv) · 연관(related) · 코드값 표.
 * 값은 dictionaryGetItem 응답 그대로 글자로만 그린다. 연관의 ‘재검토 사유’는 계약에 없어 그리지 않는다.
 */
import type { DictItemDetail, DictItemRef } from '@neodb/api-client';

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

/** 연관 행 — 목업 related: 단어 → 이 단어를 쓰는 용어 · 도메인 → 이 도메인의 용어 · 코드 → 같은 도메인의 코드 용어 · 용어 → 구성 단어 · 도메인 */
export function relationRows(d: DictItemDetail): Array<{ rel: string; ref: DictItemRef }> {
  const r = d.relations;
  const termRel = d.kind === 'word' ? '이 단어를 쓰는 용어' : d.kind === 'domain' ? '이 도메인의 용어' : d.kind === 'code' ? '같은 도메인의 코드 용어' : '관련 용어';
  const out: Array<{ rel: string; ref: DictItemRef }> = [];
  for (const ref of r.words.items) out.push({ rel: '구성 단어', ref });
  for (const ref of r.terms.items) out.push({ rel: termRel, ref });
  if (r.domain) out.push({ rel: '도메인', ref: r.domain });
  for (const ref of r.codes.items) out.push({ rel: '코드', ref });
  return out;
}

/** 연관 탭 건수 — 목록마다 서버 총건수(50건까지만 싣는다) + 도메인 */
export const relationTotal = (d: DictItemDetail): number => d.relations.words.total + d.relations.terms.total + d.relations.codes.total + (d.relations.domain ? 1 : 0);

/** 코드값 표 — 값 · 이름 · 순서 · 상태(코드값의 사용 · 미사용은 값 자체의 상태 — BH-dictionary-214) */
export function codeValueRows(d: DictItemDetail): Array<{ value: string; meaning: string; sort: number; status: '사용' | '미사용' }> {
  return (d.code?.values ?? []).map((v) => ({ value: v.value, meaning: v.meaning, sort: v.sort, status: v.status === 'active' ? '사용' : '미사용' }));
}
