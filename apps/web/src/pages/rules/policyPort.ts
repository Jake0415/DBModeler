/**
 * 검수 기준 API(계약 조각 rules.openapi.json — T-P3-301) + 저장된 기준 읽기(검수 기준 · 모델 · 엑셀 검토 화면이 같이 쓴다).
 * 서버(T-P3-302)가 병합되기 전이라 생성 클라이언트(call)에 아직 없다 — 형과 주소를 조각 그대로 여기 둔다.
 * 302가 병합돼 생성물에 들어오면 이 파일의 형 · request를 생성물로 바꾼다.
 */
import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '@neodb/api-client';
import type { ApiError, PolicyBody, PolicyProposalBody, PolicyProposalState, PolicyRuleKind, PolicySaveBody } from '@neodb/domain';
import type { PolicyChange, PolicyConflict, RulePolicy } from '@neodb/rules';
import { useApi, useMeData } from '../../context';

type Person = { id: string; name: string | null };

export interface PolicyImpactResult {
  dict: { block: number; warn: number; pass: number; exempt: number; examples: Array<{ kind: string; id: string; name: string; abbr: string }> };
  separator: { terms: number; clashes: number; examples: Array<{ abbr: string; a: string; b: string }> } | null;
  openItems: number;
  attrs: { block: number; examples: string[] };
  batches: number;
  modelInput: { block: number; warn: number; ease: number; examples: string[] } | null;
}
export interface PolicyImpact {
  id: string;
  baseVer: number;
  state: 'queued' | 'running' | 'done' | 'failed';
  createdAt: string;
  doneAt: string | null;
  changes: PolicyChange[];
  conflicts: PolicyConflict[];
  needsAck: boolean | null;
  result: PolicyImpactResult | null;
  errorCode: string | null;
}
export interface RulePolicyVersion {
  ver: number;
  at: string | null;
  by: Person | null;
  what: string;
  why: string;
  changes: PolicyChange[];
  current: boolean;
}
export interface PolicyProposal {
  id: number;
  no: string;
  rev: number;
  k: PolicyRuleKind;
  f: string;
  label: string;
  baseVer: number;
  want: string;
  why: string;
  state: PolicyProposalState;
  by: Person;
  at: string;
  doneBy: Person | null;
  doneAt: string | null;
}

/** 영향 작업을 다시 읽는 간격 — 계약 ‘약 1초마다’ */
export const IMPACT_POLL = { ms: 1000 };

const BASE = '/api/v1/rule-policy';
export const RP_KEY = ['rule-policy'] as const;
export const currentKey = (uid: string) => [...RP_KEY, 'current', uid] as const;

const sig = (signal?: AbortSignal) => (signal ? { signal } : {});
export const getPolicy = (api: ApiClient, signal?: AbortSignal) => api.request<RulePolicy>('GET', BASE, sig(signal));
export const getVersion = (api: ApiClient, ver: number, signal?: AbortSignal) => api.request<RulePolicy>('GET', `${BASE}/versions/{ver}`, { path: { ver }, ...sig(signal) });
export const listVersions = (api: ApiClient, cursor: string | null, signal?: AbortSignal) =>
  api.request<{ items: RulePolicyVersion[]; nextCursor: string | null }>('GET', `${BASE}/versions`, { query: { cursor }, ...sig(signal) });
export const savePolicy = (api: ApiClient, ver: number, body: Omit<PolicySaveBody, 'why'>) =>
  api.request<{ policy: RulePolicy; what: string; changes: PolicyChange[] }>('PUT', BASE, { ifMatch: ver, body });
export const startImpact = (api: ApiClient, body: PolicyBody, idempotencyKey: string, signal?: AbortSignal) =>
  api.request<PolicyImpact>('POST', `${BASE}/impacts`, { body: { body }, idempotencyKey, ...sig(signal) });
export const getImpact = (api: ApiClient, id: string, signal?: AbortSignal) => api.request<PolicyImpact>('GET', `${BASE}/impacts/{id}`, { path: { id }, ...sig(signal) });
export const listProposals = (api: ApiClient, signal?: AbortSignal) => api.request<{ items: PolicyProposal[] }>('GET', `${BASE}/proposals`, sig(signal));
export const propose = (api: ApiClient, body: PolicyProposalBody, idempotencyKey: string) => api.request<PolicyProposal>('POST', `${BASE}/proposals`, { body, idempotencyKey });
export const decideProposal = (api: ApiClient, p: Pick<PolicyProposal, 'id' | 'rev'>, state: 'applied' | 'rejected') =>
  api.request<PolicyProposal>('POST', `${BASE}/proposals/{id}/decide`, { path: { id: p.id }, ifMatch: p.rev, body: { state } });

/** 읽기 실패 — 상태와 오류(로그인 이동 판정에 쓴다) */
export class PolicyError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}
export function unwrap<T>(r: { ok: true; data: T } | { ok: false; status: number; error: ApiError }): T {
  if (!r.ok) throw new PolicyError(r.status, r.error);
  return r.data;
}

/** 저장된 지금 기준 — 저장한 적이 없으면 서버가 판 3(기본값)을 준다 */
export function useRulePolicy() {
  const api = useApi();
  const me = useMeData();
  return useQuery<RulePolicy, PolicyError>({
    queryKey: currentKey(me.id),
    queryFn: async ({ signal }) => unwrap(await getPolicy(api, signal)),
    staleTime: 0,
    retry: false,
  });
}
