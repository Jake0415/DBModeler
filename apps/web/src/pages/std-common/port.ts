/**
 * 공통표준 새 판 API — 계약 조각 common-editions.openapi.json(T-P3-601)의 경로를 공용 클라이언트 request로 부른다.
 * 조각이 아직 서버 문서 · 생성 타입에 없어(T-P3-602a 병합 전) 응답 타입을 여기 한 곳에 적는다 — 병합 뒤 이 파일만 생성 타입으로 바꾼다.
 * 올리기는 FormData를 그대로 싣는다(F-435). 행위자 헤더 · 오류 모양은 공용 클라이언트가 붙이고 좁힌다.
 */
import type { ApiClient, ApiResult } from '@neodb/api-client';
import type { CommonApplyState, CommonBatchStatus, CommonChange, CommonCounts, CommonIssue, CommonKind, DictCodeValueIn } from '@neodb/domain';

export interface CommonApply { state: CommonApplyState; done: number; error: string | null; at: string | null }
export interface CommonDocRef { id: string; step: 'da' | 'biz' | 'final' | 'done' | 'rejected' | 'withdrawn'; title: string; n: number }
export interface CommonBatch {
  id: string; no: string; status: CommonBatchStatus; ver: string; baseVer: string | null; baseRound: number | null; round: number | null;
  by: string; byName: string; mine: boolean; createdAt: string; submittedAt: string | null; expiresAt: string | null; fileName: string;
  rowsTotal: number; rowsDone: number; counts: CommonCounts | null; picked: number; errorCode: string | null; errorMsg: string | null;
  rev: number; stale: boolean; doc: CommonDocRef | null; apply: CommonApply;
}
export type CommonFields = Record<string, { before: unknown; after: unknown }>;
export interface CommonRow {
  n: number; key: string; change: CommonChange; kind: CommonKind; name: string; abbr: string; itemId: string | null; itemVer: number | null;
  missing: boolean; supplement: boolean; fields: CommonFields; values: Record<string, unknown>; issues: CommonIssue[]; uses: number; usesPartial: boolean; picked: boolean;
}
export interface Page<T> { items: T[]; nextCursor: string | null }
export interface RowFilter { change?: CommonChange; kind?: CommonKind; level?: 'block' | 'warn'; picked?: boolean }
export type PickBody = { picked: boolean; keys: string[] } | { picked: boolean; all: { change?: CommonChange; kind?: CommonKind } };
export interface CommonSubmitted { docId: string; title: string; n: number }
export interface EditionItem { id: string; kind: CommonKind; name: string; abbr: string; retired: boolean; values: Record<string, unknown> }
export interface EditionCompare { counts: { add: number; change: number; retire: number }; items: Array<{ change: CommonChange; kind: CommonKind; id: string; name: string; fields: CommonFields }>; nextCursor: string | null }

const B = '/api/v1/common-batches';
const E = '/api/v1/common-editions';
const sig = (signal?: AbortSignal) => (signal ? { signal } : {});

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
      return api.request<CommonBatch>('POST', B, { body: fd, idempotencyKey });
    },
    list: (cursor: string | null, signal?: AbortSignal): Promise<ApiResult<Page<CommonBatch>>> => api.request('GET', B, { query: { limit: 50, cursor }, ...sig(signal) }),
    get: (id: string, signal?: AbortSignal): Promise<ApiResult<CommonBatch>> => api.request('GET', `${B}/{id}`, { path: { id }, ...sig(signal) }),
    rows: (id: string, f: RowFilter, cursor: string | null, limit: number, signal?: AbortSignal): Promise<ApiResult<Page<CommonRow>>> =>
      api.request('GET', `${B}/{id}/rows`, { path: { id }, query: { ...f, cursor, limit }, ...sig(signal) }),
    pick: (id: string, rev: number, body: PickBody): Promise<ApiResult<CommonBatch>> => api.request('PUT', `${B}/{id}/picks`, { path: { id }, ifMatch: rev, body }),
    supplement: (id: string, rev: number, codeId: string, values: readonly DictCodeValueIn[]): Promise<ApiResult<CommonBatch>> =>
      api.request('PUT', `${B}/{id}/supplements/{codeId}`, { path: { id, codeId }, ifMatch: rev, body: supplementBody(values) }),
    submit: (id: string, rev: number, body: { round: number; why: string }, idempotencyKey: string): Promise<ApiResult<CommonSubmitted>> =>
      api.request('POST', `${B}/{id}/submit`, { path: { id }, ifMatch: rev, body, idempotencyKey }),
    discard: (id: string, rev: number): Promise<ApiResult<CommonBatch>> => api.request('POST', `${B}/{id}/discard`, { path: { id }, ifMatch: rev }),
    /** 충돌 검토 보고서 — 파일 이름은 Content-Disposition */
    conflicts: (id: string): Promise<ApiResult<Blob>> => api.request<Blob>('GET', `${B}/{id}/conflicts`, { path: { id }, responseType: 'blob' }),
    /** 보관한 판의 항목(차수별 보기) */
    editionItems: (ver: string, q: { kind: CommonKind; q?: string; enacted?: boolean; retired?: boolean }, cursor: string | null, signal?: AbortSignal): Promise<ApiResult<Page<EditionItem>>> =>
      api.request('GET', `${E}/{ver}/items`, { path: { ver }, query: { ...q, cursor, limit: 100 }, ...sig(signal) }),
    /** 두 판 비교(앞선 판 → 뒤 판) */
    compare: (from: string, to: string, f: { kind?: CommonKind; change?: CommonChange }, cursor: string | null, signal?: AbortSignal): Promise<ApiResult<EditionCompare>> =>
      api.request('GET', `${E}/compare`, { query: { from, to, ...f, cursor, limit: 100 }, ...sig(signal) }),
  };
}
export type CommonPort = ReturnType<typeof commonPort>;
