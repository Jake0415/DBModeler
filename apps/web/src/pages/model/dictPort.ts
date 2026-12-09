/**
 * 모델 화면의 사전 읽기 — api-client 생성 operation(dictionarySearchItems · dictionaryGetItem)으로만. 사전 화면(SC-10)과 같은 operation · 같은 질의 꼴.
 * - 용어 · 엔터티 용어 검색(자동완성 — BH-model-149 · 163)
 * - 용어 → 도메인 상세의 타입 · 길이 · 소수점(용어를 적용할 때 — BH-model-165 · TP2406-07)
 */
import type { ApiClient, DictSearchItem } from '@neodb/api-client';

/**
 * match — 'contains'면 길이와 상관없이 용어명 · 약어 포함 일치(D-085 · 목업 model.html 217 사전 탭), 'name'이면 용어명 포함 일치만
 * (목업 1659 속성 이름 자동완성 · 1660 비슷한 용어, TPG6F24-02). 기본 auto = 사전 화면과 같은 규칙.
 */
export async function searchDict(api: ApiClient, q: string, kind: 'term' | 'entity-term', limit: number, match: 'auto' | 'contains' | 'name' = 'auto'): Promise<DictSearchItem[]> {
  const r = await api.call('dictionarySearchItems', { query: { q, kind, limit, match } }).catch(() => null);
  return r && r.ok ? r.data.items : [];
}

/** 자동완성 정확 일치 · 비슷한 용어 개수(목업 model.html 1659 · 1661) */
const AC_HIT_MAX = 30;
const AC_SIMILAR_MAX = 20;

/**
 * 속성 이름 자동완성(BH-model-163, 목업 model.html 1657 ~ 1663).
 * - similar=false: 입력을 이름에 포함하는 용어 최대 30(match=name — 서버가 30건 자르기 전에 이름으로 거른다, TPG6F24-02)
 * - similar=true: 입력의 모든 인접 두 글자 조각(중복 제거) 중 하나라도 이름에 포함하는 용어, 정확 일치 목록(위 30건)은 빼고 최대 20(TPG6F24-03).
 *   조각마다 이름 포함으로 찾아 조각 순서대로 번갈아 합친다(한 조각이 20자리를 다 차지하지 않게). 조각 하나에서 정확 일치 30건을 빼도 20건이 남도록 50건씩 받는다.
 */
export async function searchTermsForAttr(api: ApiClient, q: string, similar: boolean): Promise<DictSearchItem[]> {
  if (!similar) return searchDict(api, q, 'term', AC_HIT_MAX, 'name');
  const chars = [...q];
  const grams = [...new Set(chars.slice(0, -1).map((c, i) => c + chars[i + 1]))];
  // 공백이 낀 조각('객 ')은 서버에 보내지 않는다 — 서버는 검색어 양끝 공백을 지워 '객' 한 글자로 찾는다(TPG6F24-R1-04).
  // 목업 1662도 조각을 공백째 비교하므로 공백 없는 용어명과는 맞지 않는다 — 보내지 않아도 목업과 결과가 같다.
  const sendGrams = grams.filter((g) => !/\s/.test(g));
  if (!sendGrams.length) return [];
  const [hit, ...lists] = await Promise.all([searchDict(api, q, 'term', AC_HIT_MAX, 'name'), ...sendGrams.map((g) => searchDict(api, g, 'term', AC_HIT_MAX + AC_SIMILAR_MAX, 'name'))]);
  const seen = new Set(hit!.map((t) => t.id));
  const out: DictSearchItem[] = [];
  for (let i = 0; out.length < AC_SIMILAR_MAX && lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const t = l[i];
      // 서버 결과를 그대로 믿지 않고 원래 두 글자 조각을 이름에 그대로 포함하는지 다시 거른다(목업 1662 TERMS[i].n.includes(g))
      if (!t || seen.has(t.id) || !grams.some((g) => t.name.includes(g))) continue;
      seen.add(t.id);
      out.push(t);
      if (out.length >= AC_SIMILAR_MAX) break;
    }
  }
  return out;
}

export interface DomainType {
  type: string | null;
  len: number | null;
  scale: number | null;
}

/**
 * 용어의 도메인 타입 — 용어 상세의 연관 도메인 → 도메인 상세(TP2406R1-03).
 * - ok + dt: 도메인 타입 · ok + null: 용어에 연관 도메인이 없음(정상 응답)
 * - ok false: 용어 · 도메인 상세를 읽지 못함(네트워크 · 서버 오류) — 부르는 쪽은 아무것도 바꾸지 않는다
 */
export type DomainResult = { ok: true; dt: DomainType | null } | { ok: false };
export async function domainOfTerm(api: ApiClient, term: DictSearchItem): Promise<DomainResult> {
  const t = await api.call('dictionaryGetItem', { path: { kind: 'term', id: term.id } }).catch(() => null);
  if (!t || !t.ok) return { ok: false };
  const ref = t.data.relations?.domain;
  if (!ref) return { ok: true, dt: null };
  const d = await api.call('dictionaryGetItem', { path: { kind: 'domain', id: ref.id } }).catch(() => null);
  const f = d && d.ok ? d.data.domain : null;
  return f ? { ok: true, dt: { type: f.dataType || null, len: f.length, scale: f.scale } } : { ok: false };
}
/** 고를 수 있는 용어 — 폐기 용어는 골라도 약어를 쓰지 않는다(TP2406R1-01) */
export const activeTerm = (t: DictSearchItem | null | undefined): DictSearchItem | null => (t && t.status === 'active' ? t : null);
