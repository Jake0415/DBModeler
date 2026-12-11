/**
 * 용어 자동분석 API(계약 조각 term-analysis.openapi.json — T-P3-601). 생성물(termAnalysis* · termDraft*)이 들어오기 전이라 같은 주소를 api-client request로 부른다.
 * ⑤ 반영은 표준 맞추기 미리보기 · 적용에 source wizard를 싣는다.
 */
import type { ApiClient, ApiResult } from '@neodb/api-client';
import type { JudgeBasis, StdAlignItemKind, StdAlignResult, StdAlignReviewItem, StdAlignValues, StdAlignWizardChange, StdAlignWizardPick, TermDraft, TermOptions, TermRow } from '@neodb/domain';

export interface TermAnalysis {
  ver: number;
  srcSeq: number | null;
  locked: 'review' | 'confirmed' | null;
  rows: TermRow[];
  domains: Record<string, { name: string; type: string | null; length: number | null; scale: number | null }>;
  /** 미등록 조각 → 후보 큐에 적힌 약어 */
  suggest: Record<string, string>;
}
export interface TermAnalysisBody {
  options: TermOptions;
  entities?: string[];
  chosen?: Record<string, string[]>;
}
export interface TermDraftSaved {
  rev: number;
  savedAt: string;
  draft: TermDraft;
}
export interface WizardPreview {
  basis: JudgeBasis;
  changes: StdAlignWizardChange[];
  review: StdAlignReviewItem[];
}
export interface WizardApply {
  basis: JudgeBasis;
  picks: Array<StdAlignWizardPick & { was: StdAlignValues }>;
}
/** 계약 — 미리보기 · 적용 한 번의 행 한도 */
export const MAX_PICKS = 2000;
export const itemKey = (x: { kind: StdAlignItemKind; itemId: string }): string => `${x.kind}:${x.itemId}`;

const DRAFT = '/api/v1/areas/{areaId}/term-draft';
const ALIGN = '/api/v1/areas/{areaId}/versions/{ver}/std-align';

export const runAnalysis = (api: ApiClient, areaId: string, ver: number, body: TermAnalysisBody, signal?: AbortSignal): Promise<ApiResult<TermAnalysis>> =>
  api.request<TermAnalysis>('POST', '/api/v1/areas/{areaId}/versions/{ver}/term-analysis', { path: { areaId, ver }, body, ...(signal ? { signal } : {}) });
export const getDraft = (api: ApiClient, areaId: string): Promise<ApiResult<TermDraftSaved>> => api.request<TermDraftSaved>('GET', DRAFT, { path: { areaId } });
/** rev = 읽은 판(저장한 것이 없으면 0) */
export const saveDraft = (api: ApiClient, areaId: string, rev: number, body: TermDraft): Promise<ApiResult<TermDraftSaved>> =>
  api.request<TermDraftSaved>('PUT', DRAFT, { path: { areaId }, body, headers: { 'If-Match': String(rev) } });
export const deleteDraft = (api: ApiClient, areaId: string): Promise<ApiResult<unknown>> => api.request('DELETE', DRAFT, { path: { areaId } });

/** 미리보기 — 한도를 넘으면 나눠 부른다(기준은 마지막 것) */
export async function previewWizard(api: ApiClient, areaId: string, ver: number, picks: readonly StdAlignWizardPick[]): Promise<ApiResult<WizardPreview>> {
  const call = (p: readonly StdAlignWizardPick[]) => api.request<WizardPreview>('POST', `${ALIGN}/preview`, { path: { areaId, ver }, body: { source: 'wizard', picks: p } });
  const out = await call(picks.slice(0, MAX_PICKS));
  if (!out.ok) return out;
  for (let i = MAX_PICKS; i < picks.length; i += MAX_PICKS) {
    const r = await call(picks.slice(i, i + MAX_PICKS));
    if (!r.ok) return r;
    out.data.basis = r.data.basis;
    out.data.changes.push(...r.data.changes);
    out.data.review.push(...r.data.review);
  }
  return out;
}
export const applyWizard = (api: ApiClient, areaId: string, ver: number, body: WizardApply, key: string): Promise<ApiResult<StdAlignResult>> =>
  api.request<StdAlignResult>('POST', `${ALIGN}/apply`, { path: { areaId, ver }, body: { source: 'wizard', ...body }, headers: { 'Idempotency-Key': key } });
