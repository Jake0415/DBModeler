/**
 * 컬럼에 연결한 코드 그룹의 사전 조회(T-P3-903 · MD-32) — 화면 모델 검증(rules modelCheck의 opts.codes)과 속성 상세의 경고가 같이 쓴다.
 * 문서가 가리키는 것만 묻는다: 코드 상세(이름 · 상태 · 도메인), 용어 상세(그 용어의 지금 도메인), 속성의 도메인 이름 → id.
 * 사라짐(codeGone)은 서버가 404 · 400으로 답한 때만. 그 밖에 하나라도 읽지 못하면 실패다 — 사라졌다고도 통과라고도 하지 않고, 부르는 쪽이 실패를 알린다.
 */
import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@neodb/api-client';
import type { EntitySnap } from '@neodb/model-doc';
import { normalizeSearchQuery, type CodeGroupLookup } from '@neodb/rules';

type Code = NonNullable<ReturnType<CodeGroupLookup['code']>>;
type Dom = { id: string; name: string };
export interface CodeRefs {
  codes: string[];
  terms: string[];
  doms: string[];
  /** 모델의 시스템 — 다른 시스템 전용 항목은 볼 수 있어도 이 모델에서는 없는 것이다(서버 검증 loadCodeLookup과 같게) */
  sys?: string;
}

/** 조회 키 머리 */
export const CODE_LOOKUP_KEY = 'model-code-lookup';
const uniq = (L: Array<string | null | undefined>): string[] => [...new Set(L.filter((x): x is string => !!x))].sort();

/** 문서가 가리키는 코드 · 용어 · 도메인(코드를 연결한 속성만) — 연결이 하나도 없으면 null */
export function codeRefsOf(items: { entities: readonly EntitySnap[] } | null | undefined, sys?: string): CodeRefs | null {
  const L = (items?.entities ?? []).flatMap((e) => (e.ref ? [] : e.attrs.filter((a) => a.codeId)));
  if (!L.length) return null;
  return { codes: uniq(L.map((a) => a.codeId)), terms: uniq(L.map((a) => a.term)), doms: uniq(L.filter((a) => !a.term).map((a) => a.dom)), ...(sys ? { sys } : {}) };
}

const FAILED = '코드 그룹을 읽지 못했습니다';
/** 사전에 없다는 답 — 404, 그리고 형식 오류 400(사전에 있을 수 없는 값이라 다시 물어도 같다) */
const absent = (status: number | undefined) => status === 404 || status === 400;
/** 사전에서 읽는다. 값 = 있음 · null = 사전에 없음(absent). 하나라도 읽지 못하면 던진다 */
export async function loadCodeLookup(api: ApiClient, refs: CodeRefs | null, signal?: AbortSignal): Promise<CodeGroupLookup | null> {
  if (!refs) return null;
  const opt = signal ? { signal } : {};
  const item = (kind: 'code' | 'term' | 'domain', id: string) => api.call('dictionaryGetItem', { path: { kind, id }, ...opt }).catch(() => null);
  const here = (x: { scope?: string; targetSystem?: string | null }) => !refs.sys || x.scope !== 'system' || x.targetSystem === refs.sys;
  const codes = new Map<string, Code | null>();
  const terms = new Map<string, Dom | null>();
  const doms = new Map<string, Dom | null>();
  await Promise.all([
    ...refs.codes.map(async (id) => {
      const r = await item('code', id);
      if (r?.ok) codes.set(id, !here(r.data) ? null : { id, name: r.data.name, status: r.data.status === 'active' ? 'active' : 'retired', domainId: r.data.relations.domain?.id ?? null, domainName: r.data.relations.domain?.name ?? null });
      else if (absent(r?.status)) codes.set(id, null);
      else throw new Error(FAILED);
    }),
    ...refs.terms.map(async (id) => {
      const r = await item('term', id);
      if (r?.ok) terms.set(id, here(r.data) && r.data.relations.domain ? { id: r.data.relations.domain.id, name: r.data.relations.domain.name } : null);
      else if (!absent(r?.status)) throw new Error(FAILED);
    }),
    ...refs.doms.map(async (name) => {
      // 모델 문서의 도메인 글은 길이 제한이 없다 — 사전 검색에 넣을 수 없는 글은 사전에 없는 도메인이다(묻지 않는다)
      if (!normalizeSearchQuery(name).ok) return;
      const r = await api.call('dictionarySearchItems', { query: { q: name, kind: 'domain', limit: 50 }, ...opt }).catch(() => null);
      if (absent(r?.status)) return;
      if (!r?.ok) throw new Error(FAILED);
      const d = r.data.items.find((x) => x.kind === 'domain' && here(x) && (x.name === name || x.id === name));
      if (d) return void doms.set(name, { id: d.id, name: d.name });
      // 속성의 도메인 칸은 도메인 ID일 수도 있다(서버 검증은 ID · 이름을 함께 본다 — F-1217). 이름 검색은 ID를 찾지 못하므로 ID 꼴이면 상세로
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(name)) return;
      const byId = await item('domain', name);
      if (byId?.ok) {
        if (here(byId.data)) doms.set(name, { id: byId.data.id, name: byId.data.name });
      } else if (!absent(byId?.status)) throw new Error(FAILED);
    }),
  ]);
  return {
    // 조회한 뒤 새로 연결한 코드(아직 모름)는 문제를 만들지 않는 값(사용 중 · 도메인 모름)으로
    code: (id) => (codes.has(id) ? codes.get(id)! : { id, name: id, status: 'active', domainId: null, domainName: null }),
    domain: (dom) => doms.get(dom) ?? null,
    term: (id) => terms.get(id) ?? null,
  };
}

/**
 * 코드 하나가 이 모델에서 사라졌는지(F-1233) — 서버가 404 · 400으로 답했거나 다른 시스템 전용이면 true, 있으면 false, 그 밖에 읽지 못하면 던진다.
 * 전체 조회(loadCodeLookup)는 하나라도 실패하면 결과를 버리므로, 속성 상세가 자기 코드의 사라짐만은 따로 안다(후보 캐시의 이름을 다시 보이지 않게).
 */
export async function loadCodeGone(api: ApiClient, id: string, sys: string, signal?: AbortSignal): Promise<boolean> {
  const r = await api.call('dictionaryGetItem', { path: { kind: 'code', id }, ...(signal ? { signal } : {}) }).catch(() => null);
  if (r?.ok) return r.data.scope === 'system' && r.data.targetSystem !== sys;
  if (absent(r?.status)) return true;
  throw new Error(FAILED);
}

/** 연결한 코드 하나의 사라짐 — 모르면(읽는 중 · 실패) undefined */
export function useCodeGone(api: ApiClient, id: string | null | undefined, sys: string): boolean | undefined {
  const q = useQuery({
    queryKey: [CODE_LOOKUP_KEY, 'gone', sys, id ?? ''],
    queryFn: ({ signal }) => loadCodeGone(api, id!, sys, signal),
    enabled: !!id,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return q.isError ? undefined : q.data;
}

/** off = 연결이 없음(볼 것이 없음) */
export type CodeLookupState = 'off' | 'loading' | 'ready' | 'failed';
export interface CodeLookupResult {
  /** ready일 때만 있다 */
  look: CodeGroupLookup | null;
  state: CodeLookupState;
  retry: () => void;
}
/** 문서의 코드 그룹 찾기 */
export function useCodeLookup(api: ApiClient, items: { entities: readonly EntitySnap[] } | null | undefined, sys: string, on: boolean): CodeLookupResult {
  const refs = useMemo(() => (on ? codeRefsOf(items, sys) : null), [items, sys, on]);
  const key = refs ? JSON.stringify(refs) : '';
  const q = useQuery({
    queryKey: [CODE_LOOKUP_KEY, key],
    queryFn: ({ signal }) => loadCodeLookup(api, refs, signal),
    enabled: !!refs,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const { refetch } = q;
  const retry = useCallback(() => void refetch(), [refetch]);
  // 다시 읽다 실패하면(isError) 앞서 읽은 값이 있어도 실패다 — 낡은 값으로 통과시키지 않는다
  const state: CodeLookupState = !refs ? 'off' : q.isError && !q.isFetching ? 'failed' : q.data && !q.isError ? 'ready' : 'loading';
  return { look: state === 'ready' ? (q.data ?? null) : null, state, retry };
}
