/**
 * 검수 기준 API(생성 클라이언트 rulePolicy*) + 저장된 기준 읽기(검수 기준 · 모델 · 사전 신청 · 직접 등록 · 엑셀 검토 화면이 같이 쓴다).
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ApiClient, PolicyBody as ContractBody, PolicyProposal, RulePolicy } from '@neodb/api-client';
import { checkPolicyOf, type ApiError, type CheckPolicy, type PolicyBody, type PolicyProposalBody, type PolicySaveBody } from '@neodb/domain';
import { useApi, useMeData } from '../../context';

export type { PolicyImpact, PolicyImpactResult, PolicyProposal, RulePolicy, RulePolicyVersion, RulePolicyVersionPage } from '@neodb/api-client';

/** 영향 작업을 다시 읽는 간격 — 계약 ‘약 1초마다’ */
export const IMPACT_POLL = { ms: 1000 };

export const RP_KEY = ['rule-policy'] as const;
export const currentKey = (uid: string) => [...RP_KEY, 'current', uid] as const;

/** 화면의 본문 → 계약 본문 — 단어 구분자(naming.sep)만 domain에서 string이라 좁힌다(값은 checkPolicyBody가 검사) */
const wire = (b: PolicyBody) => b as ContractBody;
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});
export const getPolicy = (api: ApiClient, signal?: AbortSignal) => api.call('rulePolicyGet', sig(signal));
export const getVersion = (api: ApiClient, ver: number, signal?: AbortSignal) => api.call('rulePolicyGetVersion', { path: { ver }, ...sig(signal) });
export const listVersions = (api: ApiClient, cursor: string | null, signal?: AbortSignal) => api.call('rulePolicyListVersions', { query: cursor === null ? {} : { cursor }, ...sig(signal) });
export const savePolicy = (api: ApiClient, ver: number, body: Omit<PolicySaveBody, 'why'>) => api.call('rulePolicySave', { headers: { 'If-Match': String(ver) }, body: { ...body, body: wire(body.body) } });
export const startImpact = (api: ApiClient, body: PolicyBody, idempotencyKey: string, signal?: AbortSignal) =>
  api.call('rulePolicyStartImpact', { headers: { 'Idempotency-Key': idempotencyKey }, body: { body: wire(body) }, ...sig(signal) });
export const getImpact = (api: ApiClient, id: string, signal?: AbortSignal) => api.call('rulePolicyGetImpact', { path: { id }, ...sig(signal) });
export const listProposals = (api: ApiClient, signal?: AbortSignal) => api.call('rulePolicyListProposals', sig(signal));
export const propose = (api: ApiClient, body: PolicyProposalBody, idempotencyKey: string) => api.call('rulePolicyPropose', { headers: { 'Idempotency-Key': idempotencyKey }, body });
export const decideProposal = (api: ApiClient, p: Pick<PolicyProposal, 'id' | 'rev'>, state: 'applied' | 'rejected') =>
  api.call('rulePolicyDecideProposal', { path: { id: p.id }, headers: { 'If-Match': String(p.rev) }, body: { state } });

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

/** 저장된 지금 기준을 판정 입력(CheckPolicy)으로 — 읽기 전 · 못 읽으면 null(부르는 쪽이 기본값으로 판정하고, 저장 · 신청은 서버가 다시 판정한다) */
export function useCheckPolicy(): CheckPolicy | null {
  const { data } = useRulePolicy();
  return useMemo(() => (data ? checkPolicyOf(data) : null), [data]);
}
