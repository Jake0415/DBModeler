/**
 * 컬럼에 연결한 코드 그룹의 사전 조회(T-P3-903 · MD-32) — 화면 모델 검증(rules modelCheck의 opts.codes)과 속성 상세의 경고가 같이 쓴다.
 * 문서가 가리키는 것만 묻는다: 코드 상세(이름 · 상태 · 도메인), 용어 상세(그 용어의 지금 도메인), 속성의 도메인 이름 → id.
 * 사라짐(codeGone)은 서버가 404로 답한 때만 — 조회 실패는 ‘모름’이라 문제를 만들지 않는다(신청 때 서버가 다시 본다).
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@neodb/api-client';
import type { EntitySnap } from '@neodb/model-doc';
import type { CodeGroupLookup } from '@neodb/rules';

type Code = NonNullable<ReturnType<CodeGroupLookup['code']>>;
type Dom = { id: string; name: string };
export interface CodeRefs {
  codes: string[];
  terms: string[];
  doms: string[];
}

/** 조회 키 머리 */
export const CODE_LOOKUP_KEY = 'model-code-lookup';
const uniq = (L: Array<string | null | undefined>): string[] => [...new Set(L.filter((x): x is string => !!x))].sort();

/** 문서가 가리키는 코드 · 용어 · 도메인(코드를 연결한 속성만) — 연결이 하나도 없으면 null */
export function codeRefsOf(items: { entities: readonly EntitySnap[] } | null | undefined): CodeRefs | null {
  const L = (items?.entities ?? []).flatMap((e) => (e.ref ? [] : e.attrs.filter((a) => a.codeId)));
  if (!L.length) return null;
  return { codes: uniq(L.map((a) => a.codeId)), terms: uniq(L.map((a) => a.term)), doms: uniq(L.filter((a) => !a.term).map((a) => a.dom)) };
}

/** 사전에서 읽는다. 값 = 있음 · null = 사전에 없음(404) · 키 없음 = 읽지 못함 */
export async function loadCodeLookup(api: ApiClient, refs: CodeRefs | null, signal?: AbortSignal): Promise<CodeGroupLookup | null> {
  if (!refs) return null;
  const opt = signal ? { signal } : {};
  const item = (kind: 'code' | 'term', id: string) => api.call('dictionaryGetItem', { path: { kind, id }, ...opt }).catch(() => null);
  const codes = new Map<string, Code | null>();
  const terms = new Map<string, Dom | null>();
  const doms = new Map<string, Dom | null>();
  await Promise.all([
    ...refs.codes.map(async (id) => {
      const r = await item('code', id);
      if (r?.ok) codes.set(id, { id, name: r.data.name, status: r.data.status === 'active' ? 'active' : 'retired', domainId: r.data.relations.domain?.id ?? null, domainName: r.data.relations.domain?.name ?? null });
      else if (r?.status === 404) codes.set(id, null);
    }),
    ...refs.terms.map(async (id) => {
      const r = await item('term', id);
      if (r?.ok) terms.set(id, r.data.relations.domain ? { id: r.data.relations.domain.id, name: r.data.relations.domain.name } : null);
    }),
    ...refs.doms.map(async (name) => {
      const r = await api.call('dictionarySearchItems', { query: { q: name, kind: 'domain', limit: 50 }, ...opt }).catch(() => null);
      const d = r?.ok ? r.data.items.find((x) => x.kind === 'domain' && (x.name === name || x.id === name)) : undefined;
      if (d) doms.set(name, { id: d.id, name: d.name });
    }),
  ]);
  return {
    // 읽지 못한 코드는 문제를 만들지 않는 값(사용 중 · 도메인 모름)으로
    code: (id) => (codes.has(id) ? codes.get(id)! : { id, name: id, status: 'active', domainId: null, domainName: null }),
    domain: (dom) => doms.get(dom) ?? null,
    term: (id) => terms.get(id) ?? null,
  };
}

/** 문서의 코드 그룹 찾기 — 연결이 없거나 읽는 중이면 null(검사하지 않음) */
export function useCodeLookup(api: ApiClient, items: { entities: readonly EntitySnap[] } | null | undefined, on: boolean): CodeGroupLookup | null {
  const refs = useMemo(() => (on ? codeRefsOf(items) : null), [items, on]);
  const key = refs ? JSON.stringify(refs) : '';
  const q = useQuery({
    queryKey: [CODE_LOOKUP_KEY, key],
    queryFn: ({ signal }) => loadCodeLookup(api, refs, signal),
    enabled: !!refs,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return refs ? (q.data ?? null) : null;
}
