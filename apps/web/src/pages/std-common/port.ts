/**
 * 공통표준 새 판 API(commonBatches* · commonEditions* — docs/arch/05-api-contract.md §4-10)를 부르는 한 곳. 타입은 생성 타입(@neodb/api-client).
 * 올리기(multipart — F-435)와 보고서(글이 아니라 파일로 — responseType blob)는 api.call이 받지 못해 request로 부른다.
 */
import type { ApiClient, ApiResult, CommonBatch, CommonBatchesListRowsData, CommonChange, CommonKind } from '@neodb/api-client';
import type { DictCodeValueIn } from '@neodb/domain';

export type { CommonApply, CommonBatch, CommonDocRef, CommonFields, CommonRow, CommonSubmitted, EditionCompare, EditionItem } from '@neodb/api-client';

export interface Page<T> { items: T[]; nextCursor: string | null }
type RowsQuery = NonNullable<CommonBatchesListRowsData['query']>;
export type RowFilter = Pick<RowsQuery, 'change' | 'kind' | 'level' | 'picked'>;
export type PickBody = { picked: boolean; keys: string[] } | { picked: boolean; all: { change?: CommonChange; kind?: CommonKind } };

const PAGE = 100;
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});
const at = (cursor: string | null) => (cursor ? { cursor } : {});
const match = (rev: number) => ({ 'If-Match': String(rev) });

/** 계약의 보완 코드값 — 유효기간 칸은 받지 않는다(서버가 지금 값을 지킨다) */
export const supplementBody = (vs: readonly DictCodeValueIn[]) => ({
  values: vs.map((x) => ({ value: x.value, meaning: x.meaning, sort: x.sort, parentValue: x.parentValue, status: x.status })),
});

export function commonPort(api: ApiClient) {
  return {
    /** 원본 올리기(202) — 글자 칸을 먼저, 파일을 끝에 */
    upload(file: File, ver: string, idempotencyKey: string): Promise<ApiResult<CommonBatch>> {
      const fd = new FormData();
      fd.append('ver', ver);
      fd.append('file', file, file.name);
      return api.request<CommonBatch>('POST', '/api/v1/common-batches', { body: fd, idempotencyKey });
    },
    list: (cursor: string | null, signal?: AbortSignal) => api.call('commonBatchesList', { query: { limit: 50, ...at(cursor) }, ...sig(signal) }),
    get: (id: string, signal?: AbortSignal) => api.call('commonBatchesGet', { path: { id }, ...sig(signal) }),
    rows: (id: string, f: RowFilter, cursor: string | null, limit: number, signal?: AbortSignal) => api.call('commonBatchesListRows', { path: { id }, query: { ...f, ...at(cursor), limit }, ...sig(signal) }),
    pick: (id: string, rev: number, body: PickBody) => api.call('commonBatchesPick', { path: { id }, headers: match(rev), body }),
    supplement: (id: string, rev: number, codeId: string, values: readonly DictCodeValueIn[]) => api.call('commonBatchesSetSupplement', { path: { id, codeId }, headers: match(rev), body: supplementBody(values) }),
    submit: (id: string, rev: number, body: { round: number; why: string }, idempotencyKey: string) => api.call('commonBatchesSubmit', { path: { id }, headers: { ...match(rev), 'Idempotency-Key': idempotencyKey }, body }),
    discard: (id: string, rev: number) => api.call('commonBatchesDiscard', { path: { id }, headers: match(rev) }),
    /** 충돌 검토 보고서 — 파일 이름은 Content-Disposition */
    conflicts: (id: string): Promise<ApiResult<Blob>> => api.request<Blob>('GET', '/api/v1/common-batches/{id}/conflicts', { path: { id }, responseType: 'blob' }),
    /** 보관한 판의 항목(차수별 보기) */
    editionItems: (ver: string, q: { kind: CommonKind; q?: string; enacted?: boolean; retired?: boolean }, cursor: string | null, signal?: AbortSignal) =>
      api.call('commonEditionsListItems', { path: { ver }, query: { ...q, ...at(cursor), limit: PAGE }, ...sig(signal) }),
    /** 두 판 비교(앞선 판 → 뒤 판) */
    compare: (from: string, to: string, f: { kind?: CommonKind; change?: CommonChange }, cursor: string | null, signal?: AbortSignal) => api.call('commonEditionsCompare', { query: { from, to, ...f, ...at(cursor), limit: PAGE }, ...sig(signal) }),
  };
}
