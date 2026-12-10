/**
 * 업로드 포트 — modelImportsUpload(멀티파트)만 여기서 보낸다.
 * @neodb/api-client fetch.ts는 본문을 늘 JSON으로 보내 FormData를 못 싣는다(F-435 — 계약 담당 P3). 그 전까지 같은 출처 fetch + FormData로 보내고,
 * 응답 타입은 생성된 CallData<'modelImportsUpload'>, 오류는 api-client toApiError로 좁혀 공통 오류 처리에 넘긴다. F-435가 붙으면 이 함수만 api.call로 바꾼다.
 */
import { currentActor, watchActorFetch } from '../../session/actor';
import { OPERATIONS, actorHeaders, buildUrl, toApiError, type ApiResult, type CallData, type ImportTarget } from '@neodb/api-client';
import { apiError } from '@neodb/domain';

export interface UploadInput {
  system: string;
  file: File;
  target: ImportTarget;
  areaName?: string;
  areaId?: string;
  idempotencyKey: string;
  signal?: AbortSignal;
}

export type UploadResult = ApiResult<CallData<'modelImportsUpload'>>;

export async function uploadModelImport(input: UploadInput, fetchFn: typeof fetch = (...a) => globalThis.fetch(...a)): Promise<UploadResult> {
  const op = OPERATIONS.modelImportsUpload;
  // 서버는 파트를 차례로 읽는다 — 글자 칸을 먼저, 파일을 끝에(upload.service.ts)
  const fd = new FormData();
  fd.append('target', input.target);
  if (input.target === 'new_area' && input.areaName !== undefined) fd.append('areaName', input.areaName);
  if (input.target === 'existing_area' && input.areaId !== undefined) fd.append('areaId', input.areaId);
  fd.append('file', input.file, input.file.name);
  // content-type은 브라우저가 경계(boundary)와 함께 붙인다
  // 행위자 헤더 = 화면이 아는 계정 id(보낼 때 읽음 — F-721 · session/actor), 거절(409 SESSION_ACTOR_MISMATCH)은 셸에 알린다
  const headers = { accept: 'application/json', 'idempotency-key': input.idempotencyKey, ...actorHeaders(currentActor()) };
  const init: RequestInit = { method: op.method, credentials: 'same-origin', body: fd, headers };
  if (input.signal) init.signal = input.signal;
  const network = (e: unknown): UploadResult => {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    return { ok: false, status: 0, error: apiError('SERVER_INTERNAL', undefined, { detail: { reason: 'network' } }) };
  };
  let res: Response;
  let text: string;
  try {
    res = await watchActorFetch(fetchFn)(buildUrl('', op.url, { code: input.system }), init);
    // 헤더 뒤 본문이 끊겨도 네트워크 결과로(F-444) — 결과를 모르므로 화면은 같은 키로 다시 보낸다
    text = await res.text();
  } catch (e) {
    return network(e);
  }
  let body: unknown;
  try {
    body = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    body = text;
  }
  if (!res.ok) return { ok: false, status: res.status, error: toApiError(res.status, body, res.headers.get('x-request-id')) };
  return { ok: true, status: res.status, data: body as CallData<'modelImportsUpload'>, etag: res.headers.get('etag') };
}
