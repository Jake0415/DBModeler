/**
 * 모델 화면의 사전 읽기 — api-client 생성 operation(dictionarySearchItems · dictionaryGetItem)으로만. 사전 화면(SC-10)과 같은 operation · 같은 질의 꼴.
 * - 용어 · 엔터티 용어 검색(자동완성 — BH-model-149 · 163)
 * - 용어 → 도메인 상세의 타입 · 길이 · 소수점(용어를 적용할 때 — BH-model-165 · TP2406-07)
 */
import type { ApiClient, DictSearchItem } from '@neodb/api-client';

export async function searchDict(api: ApiClient, q: string, kind: 'term' | 'entity-term', limit: number): Promise<DictSearchItem[]> {
  const r = await api.call('dictionarySearchItems', { query: { q, kind, limit } }).catch(() => null);
  return r && r.ok ? r.data.items : [];
}

export interface DomainType {
  type: string | null;
  len: number | null;
  scale: number | null;
}

/** 용어의 도메인 타입 — 용어 상세의 연관 도메인 → 도메인 상세. 읽지 못하면 null */
export async function domainOfTerm(api: ApiClient, term: DictSearchItem): Promise<DomainType | null> {
  const t = await api.call('dictionaryGetItem', { path: { kind: 'term', id: term.id } }).catch(() => null);
  const ref = t && t.ok ? t.data.relations?.domain : null;
  if (!ref) return null;
  const d = await api.call('dictionaryGetItem', { path: { kind: 'domain', id: ref.id } }).catch(() => null);
  const f = d && d.ok ? d.data.domain : null;
  return f ? { type: f.dataType || null, len: f.length, scale: f.scale } : null;
}
