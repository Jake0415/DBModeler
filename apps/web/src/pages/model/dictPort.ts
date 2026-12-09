/**
 * 모델 화면의 사전 읽기 — api-client 생성 operation(dictionarySearchItems · dictionaryGetItem)으로만. 사전 화면(SC-10)과 같은 operation · 같은 질의 꼴.
 * - 용어 · 엔터티 용어 검색(자동완성 — BH-model-149 · 163)
 * - 용어 → 도메인 상세의 타입 · 길이 · 소수점(용어를 적용할 때 — BH-model-165 · TP2406-07)
 */
import type { ApiClient, DictSearchItem } from '@neodb/api-client';

/**
 * match — 'contains'면 길이와 상관없이 용어명 · 약어 포함 일치(D-085 · 목업 model.html 1659 자동완성 · 비슷한 용어). 기본 auto = 사전 화면과 같은 규칙.
 */
export async function searchDict(api: ApiClient, q: string, kind: 'term' | 'entity-term', limit: number, match: 'auto' | 'contains' = 'auto'): Promise<DictSearchItem[]> {
  const r = await api.call('dictionarySearchItems', { query: { q, kind, limit, match } }).catch(() => null);
  return r && r.ok ? r.data.items : [];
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
