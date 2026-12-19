/**
 * 용어 자동분석 API(termAnalysisRun · termDraft*). 행 · 저장본의 안쪽(판정 코드 · 단계)은 생성 타입이 더 넓어 @neodb/domain 것으로 좁힌다.
 * ⑤ 반영은 표준 맞추기 미리보기 · 적용에 source wizard를 싣는다.
 */
import type { ApiClient, ApiResult, TermAnalysis as TermAnalysisRes, TermAnalysisRequest, TermDraftSaved as TermDraftSavedRes } from '@neodb/api-client';
import type { JudgeBasis, StdAlignItemKind, StdAlignResult, StdAlignReviewItem, StdAlignValues, StdAlignWizardChange, StdAlignWizardPick, TermDraft, TermOptions, TermRow } from '@neodb/domain';

export type TermAnalysis = Omit<TermAnalysisRes, 'rows'> & { rows: TermRow[] };
export type TermAnalysisBody = Omit<TermAnalysisRequest, 'options'> & { options: TermOptions };
export type TermDraftSaved = Omit<TermDraftSavedRes, 'draft'> & { draft: TermDraft };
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
/**
 * 행 조회 열쇠 — (종류, 엔터티, 속성)(F-1212 · TP6G7A2-02: 속성 id는 엔터티 안에서만 고유 — 미리보기 · 반영 · 재검토 · 지금 타입을 이것으로 잇는다).
 * 엔터티 행은 자기 id. entityId가 없는 속성(옛 응답)은 빈 엔터티
 */
export const itemKey = (x: { kind: StdAlignItemKind; itemId: string; entityId?: string }): string =>
  JSON.stringify([x.kind, x.kind === 'entity' ? x.itemId : (x.entityId ?? ''), x.itemId]);

const DRAFT = '/api/v1/areas/{areaId}/term-draft';
const ALIGN = '/api/v1/areas/{areaId}/versions/{ver}/std-align';

export const runAnalysis = (api: ApiClient, areaId: string, ver: number, body: TermAnalysisBody, signal?: AbortSignal): Promise<ApiResult<TermAnalysis>> =>
  api.request<TermAnalysis>('POST', '/api/v1/areas/{areaId}/versions/{ver}/term-analysis', { path: { areaId, ver }, body, ...(signal ? { signal } : {}) });
/** 저장한 것이 없으면 본문 없는 204 — data는 undefined */
export const getDraft = (api: ApiClient, areaId: string): Promise<ApiResult<TermDraftSaved | undefined>> => api.request<TermDraftSaved | undefined>('GET', DRAFT, { path: { areaId } });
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
