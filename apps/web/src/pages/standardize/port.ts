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

/**
 * 행 열쇠 — (종류, 엔터티, 항목)(F-1212 · TP6G7A2-01: 속성 id는 엔터티 안에서만 고유). 화면 상태(선택 · 처리 · 기록 · 고정 행 · 미리보기 · 재검토)는 모두 이것으로 잇는다.
 * 엔터티 행은 자기 id. entityId 없는 속성(옛 응답)은 빈 엔터티
 */
export const rowKey = (x: { kind: StdAlignItemKind; itemId: string; entityId?: string }): string =>
  JSON.stringify([x.kind, x.kind === 'entity' ? x.itemId : (x.entityId ?? ''), x.itemId]);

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
  /** (선택) 진행 중 용어 신청 문서 id — 처리에 wait_term이 있는 행만. 볼 수 없는 문서면 없음(F-610 · CB1 R1-01) */
  doc?: string;
  /** (선택) T-WAIT · W-PEND · T-ENDED · T-DONE의 신청 문서 번호 — 이 사람이 볼 수 있는 문서만(아니면 null · D-129) */
  docId?: string | null;
  /** (선택) 후보에서 온 행의 후보 상태 — W-CAND, 후보가 신청 중으로 바뀐 W-PEND(아니면 null · D-129) */
  candSt?: string | null;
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
  /** 그 가져오기의 경고 수(목업 standardize.html 121줄 ‘경고 n’ — F-635) */
  warnings: number;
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

/** 사전 도메인 이름(dictionaryGetItem kind=domain) — 용어 신청 항목 dom(F-659). 없거나 못 읽으면 null */
export async function domainName(api: ApiClient, id: string): Promise<string | null> {
  const r = await api.call('dictionaryGetItem', { path: { kind: 'domain', id } });
  return r.ok ? r.data.name : null;
}

/** 사전의 유효 용어 검색(다른 용어로 연결 — TP2504-01). 사용 중(active)만 */
export async function searchTerms(api: ApiClient, q: string, signal?: AbortSignal): Promise<Array<{ id: string; name: string; abbr: string; domainName: string | null }>> {
  const r = await api.call('dictionarySearchItems', { query: { q, kind: 'term', limit: 20 }, ...(signal ? { signal } : {}) });
  return r.ok ? r.data.items.filter((t) => t.status === 'active').map((t) => ({ id: t.id, name: t.name, abbr: t.abbr, domainName: t.domainName })) : [];
}
