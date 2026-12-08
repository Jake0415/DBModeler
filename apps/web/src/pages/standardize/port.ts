/**
 * 표준 맞추기 API 포트(SC-34 · PN-33) — 계약 조각 std-align.openapi.json(T-P2-501)의 operation 4개 + 용어 신청(approvalsCreate).
 * 응답 형은 조각 스키마 그대로(@neodb/domain std-align 형 + 이 파일의 목록 형). 503b 생성물(stdAlign*)이 main에 들어오기 전에는
 * 같은 주소를 api-client의 request(같은 오류 좁히기 · 같은 출처)로 부르고, 들어오면 api.call(operationId)로 바꾼다(호출 4줄).
 * 화면은 판정을 계산하지 않는다 — 서버가 준 st · code · actions · proposal만 쓴다(D-048 · 지시서 금지).
 */
import type { ApiClient, ApiResult, ApprovalCreate, ClientError } from '@neodb/api-client';
import type {
  JudgeBasis,
  JudgeHeadState,
  StdAlignAction,
  StdAlignChange,
  StdAlignItemKind,
  StdAlignPick,
  StdAlignApplyPick,
  StdAlignResult,
  StdAlignReviewItem,
  StdAlignSummary,
  StdJudgeCode,
  StdJudgeCounts,
  StdJudgeState,
  StdReason,
  StdStatus,
} from '@neodb/domain';

export type { JudgeBasis, StdAlignAction, StdAlignChange, StdAlignPick, StdAlignApplyPick, StdAlignResult, StdAlignReviewItem, StdAlignSummary, StdJudgeCounts };

/** 제안(목업 행 아랫줄) — 사전에 있는 용어면 termId, 신청할 용어면 null */
export interface StdAlignProposal {
  termId: string | null;
  name: string;
  phys: string;
  domainId: string | null;
}

/** 목록 한 행(조각 StdAlignRow) */
export interface StdAlignRow {
  itemId: string;
  kind: StdAlignItemKind;
  entityId: string;
  entityName: string;
  name: string;
  phys: string;
  t: string | null;
  len: number | null;
  scale: number | null;
  domainId: string | null;
  termId: string | null;
  st: StdJudgeState;
  code: StdJudgeCode;
  reason: StdReason | null;
  cand: string | null;
  s: StdStatus;
  gone: boolean;
  xt: string | null;
  actions: StdAlignAction[];
  proposal: StdAlignProposal | null;
}

export interface StdAlignHead {
  state: JudgeHeadState;
  basis: JudgeBasis | null;
  counts: StdJudgeCounts;
  builtAt: string | null;
  stale: boolean;
}

export interface StdAlignImport {
  id: string;
  src: 'excel' | 'ddl';
  tables: number;
  cols: number;
  at: string;
}

export interface StdAlignList {
  head: StdAlignHead;
  items: StdAlignRow[];
  nextCursor: string | null;
  import: StdAlignImport | null;
}

export interface StdAlignPreview {
  basis: JudgeBasis;
  changes: StdAlignChange[];
  summary: StdAlignSummary;
  review: StdAlignReviewItem[];
}

export interface StdAlignJudgeName {
  entityId?: string;
  name: string;
  phys?: string;
}

export interface StdAlignJudgeRow {
  entityId?: string;
  name: string;
  st: StdJudgeState;
  code: StdJudgeCode;
  reason: StdReason | null;
  cand: string | null;
  proposal: StdAlignProposal | null;
}

export interface StdAlignJudgeResult {
  basis: JudgeBasis;
  items: StdAlignJudgeRow[];
}

export interface ListQuery {
  st?: StdJudgeState | 'todo';
  entityId?: string;
  importId?: string;
  q?: string;
  cursor?: string;
  limit?: number;
}

export type PortResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: ClientError };

const wrap = <T>(r: ApiResult<T>): PortResult<T> => (r.ok ? { ok: true, status: r.status, data: r.data } : r);
const base = '/api/v1/areas/{areaId}/versions/{ver}/std-align';
const path = (areaId: string, ver: number) => ({ areaId, ver });

/** 목록 한 쪽(stdAlignList) */
export async function listStd(api: ApiClient, areaId: string, ver: number, q: ListQuery = {}, signal?: AbortSignal): Promise<PortResult<StdAlignList>> {
  return wrap(await api.request<StdAlignList>('GET', base, { path: path(areaId, ver), query: { ...q }, ...(signal ? { signal } : {}) }));
}

/** 목록 전체 — nextCursor를 따라 이어 받는다(최대 pages쪽). 머리 · 가져오기 요약은 첫 쪽 것 */
export async function listStdAll(api: ApiClient, areaId: string, ver: number, q: Omit<ListQuery, 'cursor'> = {}, signal?: AbortSignal, pages = 20): Promise<PortResult<StdAlignList>> {
  const first = await listStd(api, areaId, ver, { limit: 500, ...q }, signal);
  if (!first.ok) return first;
  const items = [...first.data.items];
  let next = first.data.nextCursor;
  for (let i = 1; next && i < pages; i++) {
    const r = await listStd(api, areaId, ver, { limit: 500, ...q, cursor: next }, signal);
    if (!r.ok) return r;
    items.push(...r.data.items);
    next = r.data.nextCursor;
  }
  return { ok: true, status: first.status, data: { ...first.data, items, nextCursor: next } };
}

/** 미리보기(stdAlignPreview — 쓰기 없음) */
export async function previewStd(api: ApiClient, areaId: string, ver: number, picks: StdAlignPick[]): Promise<PortResult<StdAlignPreview>> {
  return wrap(await api.request<StdAlignPreview>('POST', `${base}/preview`, { path: path(areaId, ver), body: { picks } }));
}

/** 적용(stdAlignApply) — 같은 시도를 다시 보낼 때는 같은 키(결과 불명 복구) */
export async function applyStd(api: ApiClient, areaId: string, ver: number, basis: JudgeBasis, picks: StdAlignApplyPick[], idempotencyKey: string): Promise<PortResult<StdAlignResult>> {
  return wrap(await api.request<StdAlignResult>('POST', `${base}/apply`, { path: path(areaId, ver), body: { basis, picks }, headers: { 'Idempotency-Key': idempotencyKey } }));
}

/** PN-33 이름 즉시 판정(stdAlignJudgeNames — 최대 50개) */
export async function judgeNames(api: ApiClient, areaId: string, ver: number, items: StdAlignJudgeName[], signal?: AbortSignal): Promise<PortResult<StdAlignJudgeResult>> {
  return wrap(await api.request<StdAlignJudgeResult>('POST', `${base}/judge`, { path: path(areaId, ver), body: { items }, ...(signal ? { signal } : {}) }));
}

/** 용어 신청(approvalsCreate — dict.request). 받은 문서 id로 wait_term을 고른다 */
export async function createTermRequest(api: ApiClient, body: ApprovalCreate, idempotencyKey: string): Promise<PortResult<{ id: string }>> {
  const r = await api.call('approvalsCreate', { body, headers: { 'Idempotency-Key': idempotencyKey } });
  if (!r.ok) return r;
  return { ok: true, status: r.status, data: { id: r.data.id } };
}

/** 사전의 유효 용어 검색(다른 용어로 연결 — TP2504-01). 사용 중(active)만 */
export async function searchTerms(api: ApiClient, q: string, signal?: AbortSignal): Promise<Array<{ id: string; name: string; abbr: string; domainName: string | null }>> {
  const r = await api.call('dictionarySearchItems', { query: { q, kind: 'term', limit: 20 }, ...(signal ? { signal } : {}) });
  return r.ok ? r.data.items.filter((t) => t.status === 'active').map((t) => ({ id: t.id, name: t.name, abbr: t.abbr, domainName: t.domainName })) : [];
}

const OPEN_DICT_STEPS = ['da', 'final'] as const;

/**
 * 같은 용어(이름 · 약어)가 들어 있는 진행 중 사전 신청 문서 id(신청 중 용어로 맞춤의 docId — TP2504-01). 목록 행에 문서 id가 없어
 * 결재함(사전 문서 · 진행 단계)을 읽어 찾는다. 못 찾으면 null — 서버가 no_doc로 건너뛰고 적용 창이 사유를 보여 준다.
 */
export async function findOpenTermDoc(api: ApiClient, name: string, phys: string | null): Promise<string | null> {
  for (const step of OPEN_DICT_STEPS) {
    const l = await api.call('approvalsList', { query: { type: 'dict', step, box: 'all', limit: 50 } });
    if (!l.ok) continue;
    for (const d of l.data.items) {
      const g = await api.call('approvalsGet', { path: { id: d.id } });
      if (!g.ok) continue;
      if (g.data.items.some((i) => (i.kind === 'term' || i.kind === 'entity-term') && i.name === name && (!phys || i.abbr === phys) && i.status === 'pending')) return d.id;
    }
  }
  return null;
}
