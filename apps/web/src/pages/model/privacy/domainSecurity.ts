/**
 * 화면이 쓰는 도메인 보안 값(T-P3-803 · D-111) — 모델 속성의 상속(@neodb/rules attrPrivacy) · 화면 모델 검증(modelCheck opts.privacy) · 산출물 미리보기.
 * - 후보: 사전 신청 권한(dict.request)이 있으면 검사 문맥(GET /dictionary/check-context?system — 보안 값이 있는 도메인만 표시, T-P3-804), 없으면(조회 전용 · 기관 담당자 · 감리) 도메인 목록.
 * - 그중 이 모델이 쓰는 도메인만 상세를 읽는다 — 문맥에는 암호화 방법 · 법정 근거가 없다.
 * - 범위는 서버 검증과 같다: 기관 공통 + 이 시스템 전용. 남의 시스템 전용은 이름이 같아도 쓰지 않는다(R-28).
 * - 읽지 못하면 오류 — ‘지정 없음’으로 보이면 틀린 안내가 된다.
 */
import { createContext, useContext, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient, DictSearchPage } from '@neodb/api-client';
import { ENCRYPT_KIND_NAME, type DomainSecurityRow } from '@neodb/domain';
import { canUser, domainSecurityLookup, type DomainSecurityLookup } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../../context';
import { meToActor, rulesCtxFor } from '../../../session/access';
import { useIdentityEpoch } from '../../../session/sessionIdentity';

export interface Candidate {
  id: string;
  name: string;
  /** 검사 문맥의 값 — 상세를 읽지 못할 때만 쓴다 */
  known?: DomainSecurityRow;
}
export type SecurityRow = DomainSecurityRow & { id: string; name: string };

const PAGE = 200;
/** 쪽 넘김 상한(200 × 50 = 1만 건) */
const MAX_PAGES = 50;
const WORKERS = 6;

export async function loadCandidates(api: ApiClient, system: string, canCtx: boolean, signal?: AbortSignal): Promise<Candidate[]> {
  const s = signal ? { signal } : {};
  if (canCtx) {
    const r = await api.call('dictionaryGetCheckContext', { query: { system }, ...s });
    if (!r.ok) throw new Error('domain-security');
    return r.data.dict.flatMap((e): Candidate[] => {
      if (e.kind !== 'domain' || !e.privacyKind) return [];
      const enc = e.enc ?? 'none';
      return [{ id: e.id, name: e.name, known: { personal: e.privacyKind !== 'none', privacyKind: e.privacyKind, encrypted: enc !== 'none', encryptMethod: enc === 'none' ? null : ENCRYPT_KIND_NAME[enc] } }];
    });
  }
  const out: Candidate[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const r = await api.call('dictionarySearchItems', { query: { kind: 'domain', limit: PAGE, ...(cursor ? { cursor } : {}) }, ...s });
    if (!r.ok) throw new Error('domain-security');
    const p: DictSearchPage = r.data;
    out.push(...p.items.filter((x) => x.kind === 'domain').map((x) => ({ id: x.id, name: x.name })));
    if (!p.nextCursor) break;
    cursor = p.nextCursor;
  }
  return out;
}

/** 모델 속성의 dom(도메인 id 또는 이름)이 가리키는 후보 */
export const usedDomains = (list: readonly Candidate[], doms: ReadonlySet<string>): Candidate[] => list.filter((c) => doms.has(c.id) || doms.has(c.name));

/** 상세 → 보안 값 행(id 바이트 순 — 같은 이름이 여럿일 때 서버 domainSecurityLookup과 같은 것을 고른다) */
export async function loadSecurityRows(api: ApiClient, system: string, list: readonly Candidate[], signal?: AbortSignal): Promise<SecurityRow[]> {
  const out: SecurityRow[] = [];
  let next = 0;
  const work = async () => {
    for (let c = list[next++]; c; c = list[next++]) {
      const r = await api.call('dictionaryGetItem', { path: { kind: 'domain', id: c.id }, ...(signal ? { signal } : {}) });
      if (!r.ok) {
        if (!c.known) throw new Error('domain-security');
        out.push({ id: c.id, name: c.name, ...c.known });
        continue;
      }
      const v = r.data.domain?.security;
      if (!v || (!v.personal && !v.encrypted)) continue;
      if (r.data.scope === 'system' && r.data.targetSystem !== system) continue;
      out.push({ id: c.id, name: c.name, ...v });
    }
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, list.length) }, work));
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** look = null이면 아직 모름(읽는 중 · 실패) */
export interface PrivacyState {
  look: DomainSecurityLookup | null;
  error: boolean;
  retry(): void;
}
const NO_STATE: PrivacyState = { look: null, error: false, retry: () => undefined };
const EMPTY = domainSecurityLookup([]);

/** 모델 화면의 도메인 보안 값 — 속성 표 · 보안 탭 · 표 보기 · ERD가 같은 값을 본다 */
export const PrivacyContext = createContext<PrivacyState>(NO_STATE);
export const usePrivacy = (): PrivacyState => useContext(PrivacyContext);

type Ents = ReadonlyArray<{ attrs: ReadonlyArray<{ dom?: string | null }> }>;
/** entities = 지금 그리는 모델(null = 읽지 않는다 — 속도 측정 · 아직 모름) */
export function useDomainSecurity(system: string, entities: Ents | null): PrivacyState {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const epoch = useIdentityEpoch();
  const canCtx = useMemo(() => {
    const actor = meToActor(me);
    return canUser(rulesCtxFor(actor, today), actor, 'dict.request');
  }, [me, today]);
  const doms = useMemo(() => new Set((entities ?? []).flatMap((e) => e.attrs.flatMap((a) => (a.dom ? [a.dom] : [])))), [entities]);
  const need = !!system && doms.size > 0;
  const cq = useQuery({
    queryKey: ['domain-security', epoch, system, canCtx],
    queryFn: ({ signal }) => loadCandidates(api, system, canCtx, signal),
    enabled: need,
    staleTime: 60_000,
    retry: false,
  });
  const cands = useMemo(() => (cq.data ? usedDomains(cq.data, doms) : null), [cq.data, doms]);
  const ids = useMemo(() => (cands ?? []).map((c) => c.id).sort().join(','), [cands]);
  const rq = useQuery({
    queryKey: ['domain-security', epoch, system, canCtx, 'rows', ids],
    queryFn: ({ signal }) => loadSecurityRows(api, system, cands!, signal),
    enabled: need && !!cands?.length,
    staleTime: 60_000,
    retry: false,
  });
  const look = useMemo(() => (!need ? EMPTY : !cands ? null : !cands.length ? EMPTY : rq.data ? domainSecurityLookup(rq.data) : null), [need, cands, rq.data]);
  const error = need && !look && (cq.isError || rq.isError);
  const { refetch: again } = cq, { refetch: rows } = rq;
  return useMemo(() => ({ look, error, retry: () => void (cands ? rows() : again()) }), [look, error, cands, rows, again]);
}
