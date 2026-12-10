/**
 * 얇은 fetch 도우미 — 런타임 의존 없음(전역 fetch · @neodb/domain 오류 코드만).
 * - 성공: `{ ok: true, status, data, etag }` — etag는 낙관적 잠금 rev(다음 변경 요청의 If-Match)
 * - 실패: `{ ok: false, status, error }` — error.code는 항상 packages/domain ErrorCode로 좁혀진다
 *   (모르는 코드 · JSON이 아닌 본문 · 네트워크 실패 → SERVER_INTERNAL + detail에 받은 것)
 * 규칙: docs/arch/05-api-contract.md §2
 */
import { ACTOR_HEADER, apiError, isActorId, isErrorCode, needsActorHeader, type ApiError } from '@neodb/domain';
import { OPERATIONS, type OperationId, type OperationTypes } from './generated/operations.gen.js';

/**
 * 실패의 오류 — domain ApiError + 요청 ID(T-P1-16f). requestId: 5xx 본문의 requestId, 본문에 없으면 응답 헤더 X-Request-Id(nginx 502 등).
 * 안전한 꼴(isRequestId)만 싣는다 — 화면이 글자로 보여 주고 주소(rid)로 넘기는 값이다.
 */
export type ClientError = ApiError & { requestId?: string };
/** 성공 — responseType 'blob'이면 data = Blob, fileName = Content-Disposition의 파일 이름(없으면 null) */
export type ApiResult<T> = { ok: true; status: number; data: T; etag: string | null; fileName?: string | null } | { ok: false; status: number; error: ClientError };

/** 요청 ID 꼴 — 영숫자 · '-' · '_', 1 ~ 64자(apps/api common/request-id.ts와 같은 규칙) */
export const isRequestId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);

export type HttpMethod = 'GET' | 'PUT' | 'POST' | 'DELETE' | 'OPTIONS' | 'HEAD' | 'PATCH' | 'TRACE';
type QueryValue = string | number | boolean | null | undefined | ReadonlyArray<string | number | boolean>;

export interface CallOptions {
  /** 낙관적 잠금 — 읽을 때 받은 rev(ETag) */
  ifMatch?: string | number;
  /** 같은 제출 재시도를 한 번만 — 제출마다 새로 만든 키 */
  idempotencyKey?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface RequestOptions extends CallOptions {
  path?: Record<string, string | number>;
  query?: Record<string, QueryValue>;
  /** 보통 값은 JSON. FormData · Blob · URLSearchParams · ArrayBuffer는 그대로(F-435 — multipart 업로드, content-type은 fetch가 정한다) */
  body?: unknown;
  /** 'blob' = 파일 내려받기(편집용 엑셀 · 보정본 · 오류 가이드) — 성공 본문을 Blob으로, 실패 본문은 JSON 오류로 읽는다 */
  responseType?: 'json' | 'blob';
}

/** 그대로 보내는 본문(JSON으로 바꾸지 않음) */
export function isRawBody(b: unknown): b is NonNullable<RequestInit['body']> {
  return (
    (typeof FormData !== 'undefined' && b instanceof FormData) ||
    (typeof Blob !== 'undefined' && b instanceof Blob) ||
    (typeof URLSearchParams !== 'undefined' && b instanceof URLSearchParams) ||
    b instanceof ArrayBuffer ||
    ArrayBuffer.isView(b)
  );
}

/** Content-Disposition → 파일 이름(filename* UTF-8 우선, 없으면 filename) */
export function fileNameOf(cd: string | null): string | null {
  if (!cd) return null;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd);
  if (star) {
    try {
      return decodeURIComponent(star[1]!.trim());
    } catch {
      /* 아래 filename으로 */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/.exec(cd);
  return plain ? plain[1]!.trim() : null;
}

export interface ClientConfig {
  /** 앞에 붙일 주소. 같은 출처(nginx 뒤)면 비운다 */
  baseUrl?: string;
  fetch?: typeof fetch;
  /** 모든 요청에 붙일 헤더(요청 ID 등) */
  headers?: Record<string, string>;
  /**
   * 화면이 알고 있는 계정 id(`/auth/me`의 id) — 쓰기 요청(POST · PUT · PATCH · DELETE, 제외 operation 밖)에 ACTOR_HEADER로 붙인다(F-721 · T-P3-001).
   * 요청마다 다시 부른다. null · undefined · 꼴이 틀린 값이면 붙이지 않는다(서버가 409 SESSION_ACTOR_MISMATCH로 거절).
   */
  actor?: () => string | null | undefined;
}

export { ACTOR_HEADER };

/**
 * 공용 클라이언트 밖 쓰기(FormData 올리기 — F-435 uploadPort 등)에 붙일 행위자 헤더 — 값이 맞으면 `{ 'X-NeoDB-Actor': id }`, 아니면 `{}`.
 * 쓰기 요청에만 쓴다(GET에는 붙이지 않는다). 예: `fetch(url, { method: 'POST', body: form, headers: { ...actorHeaders(me?.id) } })`
 */
export function actorHeaders(actor: string | null | undefined): Record<string, string> {
  return isActorId(actor) ? { [ACTOR_HEADER]: actor } : {};
}

type Data<K extends OperationId> = OperationTypes[K]['data'];
type Responses<K extends OperationId> = OperationTypes[K]['responses'];
type HeadersOf<D> = D extends { headers?: infer H } ? NonNullable<H> : never;
type NonActorHeaders<D> = Omit<HeadersOf<D>, typeof ACTOR_HEADER>;
/**
 * 행위자 헤더(ACTOR_HEADER)는 클라이언트가 config.actor로 붙인다(F-721) — 호출자 인자에서는 뺀다.
 * 남은 헤더에 필수 칸(Idempotency-Key 등)이 있으면 headers는 필수, 없으면(선택 칸만 · 빈) headers 칸을 비워도 된다.
 */
type WithoutActor<D> = D extends { headers?: unknown }
  ? Partial<NonActorHeaders<D>> extends NonActorHeaders<D>
    ? Omit<D, 'headers'> & { headers?: NonActorHeaders<D> }
    : Omit<D, 'headers'> & { headers: NonActorHeaders<D> }
  : D;
/** call()의 인자 — 생성된 요청 타입에서 url만 뺀 것(행위자 헤더는 클라이언트가 붙임) + If-Match 등 */
export type CallArgs<K extends OperationId> = Omit<WithoutActor<Data<K>>, 'url'> & CallOptions;
/** call()의 성공 본문 — 2xx 응답 본문 합집합 */
export type CallData<K extends OperationId> = Responses<K>[keyof Responses<K>];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 오류 응답 본문을 domain 오류 코드로 좁힌다. headerRequestId = 응답 헤더 X-Request-Id(본문에 requestId가 없을 때 쓴다) */
export function toApiError(status: number, body: unknown, headerRequestId?: string | null): ClientError {
  const rid = isRecord(body) && isRequestId(body.requestId) ? body.requestId : isRequestId(headerRequestId) ? headerRequestId : undefined;
  const withRid = (e: ClientError): ClientError => (rid === undefined ? e : { ...e, requestId: rid });
  if (isRecord(body) && typeof body.code === 'string' && isErrorCode(body.code) && typeof body.message === 'string') {
    const out: ClientError = { code: body.code, message: body.message };
    if (typeof body.field === 'string') out.field = body.field;
    if (body.detail !== undefined) out.detail = body.detail;
    return withRid(out);
  }
  const received = isRecord(body) && typeof body.code === 'string' ? body.code : undefined;
  return withRid(apiError('SERVER_INTERNAL', undefined, { detail: received === undefined ? { status } : { status, received } }));
}

/** 경로 값(`{id}`)을 채우고 쿼리를 붙인다. 빠진 경로 값은 던진다 */
export function buildUrl(baseUrl: string, template: string, path: Record<string, string | number> = {}, query?: Record<string, QueryValue>): string {
  const filled = template.replace(/\{([^}]+)\}/g, (_m, name: string) => {
    const v = path[name];
    if (v === undefined) throw new Error(`경로 값이 없습니다: ${name}`);
    return encodeURIComponent(String(v));
  });
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v)) for (const item of v) qs.append(k, String(item));
    else qs.append(k, String(v));
  }
  const s = qs.toString();
  return `${baseUrl}${filled}${s ? `?${s}` : ''}`;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function createApiClient(config: ClientConfig = {}) {
  const baseUrl = config.baseUrl ?? '';

  async function request<T = unknown>(method: HttpMethod, url: string, opts: RequestOptions = {}): Promise<ApiResult<T>> {
    const blob = opts.responseType === 'blob';
    const raw = isRawBody(opts.body);
    const headers = new Headers({ accept: blob ? '*/*' : 'application/json', ...config.headers, ...opts.headers });
    if (opts.body !== undefined && !raw) headers.set('content-type', 'application/json');
    if (opts.ifMatch !== undefined) headers.set('if-match', String(opts.ifMatch));
    if (opts.idempotencyKey !== undefined) headers.set('idempotency-key', opts.idempotencyKey);
    // 행위자 확인(F-721) — url은 계약의 경로 키(call)라 제외 operation을 메서드 · 경로로 가른다.
    // 공용 · 요청별 headers에 든 행위자 값은 늘 지운다(F-839) — 이 헤더는 공급 함수(config.actor)의 값으로, 대상 쓰기에만 나간다
    headers.delete(ACTOR_HEADER);
    if (config.actor && needsActorHeader(method, url)) {
      for (const [k, v] of Object.entries(actorHeaders(config.actor()))) headers.set(k, v);
    }
    const init: RequestInit = { method, headers, credentials: 'same-origin' };
    if (opts.body !== undefined) init.body = isRawBody(opts.body) ? opts.body : JSON.stringify(opts.body);
    if (opts.signal) init.signal = opts.signal;

    const network = (detail: Record<string, unknown> = {}) => ({ ok: false as const, status: 0, error: apiError('SERVER_INTERNAL', undefined, { detail: { reason: 'network', ...detail } }) });
    let res: Response;
    try {
      res = await (config.fetch ?? globalThis.fetch)(buildUrl(baseUrl, url, opts.path, opts.query), init);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      return network();
    }
    // F-444 — 헤더 뒤 본문 전송이 끊겨도 던지지 않는다: 네트워크 실패로(같은 멱등 키로 다시 보내면 서버가 같은 결과를 돌려준다)
    try {
      if (blob && res.ok) return { ok: true, status: res.status, data: (await res.blob()) as T, etag: res.headers.get('etag'), fileName: fileNameOf(res.headers.get('content-disposition')) };
      const body = await readJson(res);
      if (!res.ok) return { ok: false, status: res.status, error: toApiError(res.status, body, res.headers.get('x-request-id')) };
      return { ok: true, status: res.status, data: body as T, etag: res.headers.get('etag') };
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') throw e;
      return network({ httpStatus: res.status });
    }
  }

  /** operationId로 부른다 — 메서드 · 주소는 계약(OPERATIONS)에서 */
  function call<K extends OperationId>(id: K, args: CallArgs<K>): Promise<ApiResult<CallData<K>>> {
    const op = OPERATIONS[id];
    return request<CallData<K>>(op.method, op.url, args as RequestOptions);
  }

  return { request, call };
}

export type ApiClient = ReturnType<typeof createApiClient>;
