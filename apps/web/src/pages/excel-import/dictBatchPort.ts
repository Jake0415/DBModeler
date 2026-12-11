/**
 * 사전 엑셀 일괄 API — 계약 조각 dict-batch.openapi.json(T-P3-101)의 경로를 공용 클라이언트 request로 부른다.
 * 조각이 아직 서버 문서 · 생성 타입에 없어(T-P3-103 병합 전) operationId(api.call) 대신 request + 이 폴더의 응답 타입(types.ts)을 쓴다.
 * 올리기는 FormData를 그대로 싣는다(F-435 — request가 content-type을 브라우저에 맡김). api.call은 multipart 본문 타입을 못 받는다(TP3101-06 · F-976) — 생성 뒤에도 request로 둔다.
 * 행위자 헤더 · 오류 모양은 공용 클라이언트가 붙이고 좁힌다.
 */
import type { ApiClient, ApiResult } from '@neodb/api-client';
import type { DictBatchKind, DictBatchMode } from '@neodb/domain';
import type { DictBatch, DictBatchDetail, DictBatchFixes, DictBatchFixResult, DictBatchPage, DictBatchPlan, DictBatchRowPage, DictBatchSubmit, DictBatchSubmitResult, DictBatchVerifyResult } from './types';

const BASE = '/api/v1/dict-batches';

export interface UploadInput {
  file: File;
  kind: DictBatchKind;
  mode: DictBatchMode;
  idempotencyKey: string;
}

export function dictBatchPort(api: ApiClient) {
  return {
    /** POST /dict-batches(202) — 묶음을 만들고 서버가 읽기 · 검증을 시작한다. 글자 칸을 먼저, 파일을 끝에 */
    upload(i: UploadInput): Promise<ApiResult<DictBatch>> {
      const fd = new FormData();
      fd.append('kind', i.kind);
      fd.append('mode', i.mode);
      fd.append('file', i.file, i.file.name);
      return api.request<DictBatch>('POST', BASE, { body: fd, idempotencyKey: i.idempotencyKey });
    },
    /** GET /dict-batches/{id} — 진행률 폴링(DICT_BATCH_POLL_MS) · 열 매핑 */
    get(id: string, signal?: AbortSignal): Promise<ApiResult<DictBatchDetail>> {
      return api.request<DictBatchDetail>('GET', `${BASE}/{id}`, { path: { id }, ...(signal ? { signal } : {}) });
    },
    /** GET /dict-batches — 최근 업로드(내 것, excel.viewall이면 전체) */
    list(who: 'me' | 'all', limit: number): Promise<ApiResult<DictBatchPage>> {
      return api.request<DictBatchPage>('GET', BASE, { query: { who, limit } });
    },
    /** GET /dict-batches/{id}/rows — 첫 쪽(분류 결과 표 · 예시 값) */
    rows(id: string, limit: number): Promise<ApiResult<DictBatchRowPage>> {
      return api.request<DictBatchRowPage>('GET', `${BASE}/{id}/rows`, { path: { id }, query: { limit } });
    },
    /** GET /dict-batches/{id}/rows — 키셋 쪽(cursor = 앞 쪽 nextCursor). 5단계는 끝까지 차례로 받아 가상화 표에 쌓는다 */
    rowsPage(id: string, cursor: string | null, limit: number, signal?: AbortSignal): Promise<ApiResult<DictBatchRowPage>> {
      return api.request<DictBatchRowPage>('GET', `${BASE}/{id}/rows`, { path: { id }, query: { limit, ...(cursor ? { cursor } : {}) }, ...(signal ? { signal } : {}) });
    },
    /** POST /dict-batches/{id}/fixes — 보정 · 자동 수정 · 찾아 바꾸기 · 선택 · 되돌리기(같은 재판정). preview면 저장하지 않고 판정만 */
    fixes(id: string, rev: number, body: DictBatchFixes): Promise<ApiResult<DictBatchFixResult>> {
      return api.request<DictBatchFixResult>('POST', `${BASE}/{id}/fixes`, { path: { id }, ifMatch: rev, body });
    },
    /** GET /dict-batches/{id}/files/{variant} — 보정본(fixed) · 오류 가이드(guide). 파일 이름은 Content-Disposition */
    file(id: string, variant: 'original' | 'fixed' | 'guide' | 'applied'): Promise<ApiResult<Blob>> {
      return api.request<Blob>('GET', `${BASE}/{id}/files/{variant}`, { path: { id, variant }, responseType: 'blob' });
    },
    /** PUT /dict-batches/{id}/mapping(202) — 열 매핑을 바꿔 다시 읽는다 */
    mapping(id: string, rev: number, overrides: Record<string, string | null>): Promise<ApiResult<DictBatch>> {
      return api.request<DictBatch>('PUT', `${BASE}/{id}/mapping`, { path: { id }, ifMatch: rev, body: { overrides } });
    },
    /** POST /dict-batches/{id}/discard — 검증 취소(묶음은 이력에 ‘취소’로 남는다) */
    discard(id: string, rev: number): Promise<ApiResult<DictBatch>> {
      return api.request<DictBatch>('POST', `${BASE}/{id}/discard`, { path: { id }, ifMatch: rev });
    },
    /** GET /dict-batches — 쪽 넘김(이어서 작업 주소의 업로드 번호 UP-… 찾기) */
    listPage(who: 'me' | 'all', cursor: string | null, limit: number): Promise<ApiResult<DictBatchPage>> {
      return api.request<DictBatchPage>('GET', BASE, { query: { who, limit, ...(cursor ? { cursor } : {}) } });
    },
    /** GET /dict-batches/{id}/plan — 6단계 신청 계획 · 바구니 항목 · 막는 이유 · token */
    plan(id: string): Promise<ApiResult<DictBatchPlan>> {
      return api.request<DictBatchPlan>('GET', `${BASE}/{id}/plan`, { path: { id } });
    },
    /** POST /dict-batches/{id}/submit(201) — 엑셀 일괄 결재 문서를 만든다. token = plan의 token(다르면 409 DICT_BATCH_CHANGED) */
    submit(id: string, rev: number, body: DictBatchSubmit, idempotencyKey: string): Promise<ApiResult<DictBatchSubmitResult>> {
      return api.request<DictBatchSubmitResult>('POST', `${BASE}/{id}/submit`, { path: { id }, ifMatch: rev, body, idempotencyKey });
    },
    /** POST /dict-batches/{id}/verify — 반영본 확인(왕복 완료). 사전 · rev를 바꾸지 않아 If-Match가 없다(T-P3-901) */
    verify(id: string, idempotencyKey: string): Promise<ApiResult<DictBatchVerifyResult>> {
      return api.request<DictBatchVerifyResult>('POST', `${BASE}/{id}/verify`, { path: { id }, idempotencyKey });
    },
    /** POST /dict-batches/{id}/revalidate(202) — 현재 기준으로 다시 검증(고친 값 유지) */
    revalidate(id: string, rev: number, idempotencyKey: string): Promise<ApiResult<DictBatch>> {
      return api.request<DictBatch>('POST', `${BASE}/{id}/revalidate`, { path: { id }, ifMatch: rev, body: { holds: false }, idempotencyKey });
    },
    /** POST /dict-batches/{id}/basket — 바구니에 담은 항목 수 기록(MD-38) */
    basket(id: string, rev: number, n: number): Promise<ApiResult<DictBatch>> {
      return api.request<DictBatch>('POST', `${BASE}/{id}/basket`, { path: { id }, ifMatch: rev, body: { n } });
    },
    /** POST /dict-exports(scope blank) — 고른 종류의 빈 양식 XLSX(기준본 없음, 권한 dict.view). 파일 이름은 Content-Disposition */
    blank(kind: DictBatchKind): Promise<ApiResult<Blob>> {
      return api.request<Blob>('POST', '/api/v1/dict-exports', { body: { kind, scope: 'blank' }, responseType: 'blob' });
    },
  };
}
export type DictBatchPort = ReturnType<typeof dictBatchPort>;
