import { describe, expect, it } from 'vitest';
import { formatMessage } from '@neodb/domain';
import { ACTOR_HEADER, actorHeaders, buildUrl, createApiClient, isRequestId, toApiError } from '../src/fetch.js';

interface Seen {
  url: string;
  init: RequestInit;
}

/** 요청을 기록하고 정해 둔 응답을 돌려주는 fetch — 서버 대신 */
function fakeFetch(respond: (url: string) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input), init: init ?? {} });
    return respond(String(input));
  }) as typeof fetch;
  return { fn, seen };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('toApiError — 오류 응답을 domain 오류 코드로 좁힌다', () => {
  it('domain 코드 · 문구 · field · detail이 맞으면 그대로 돌려준다', () => {
    const body = { code: 'VALIDATION_FORMAT', message: 'm', field: 'loginId', detail: { max: 3 } };
    expect(toApiError(400, body)).toEqual(body);
  });

  it('field · detail이 없거나 모양이 다르면 빼고 돌려준다', () => {
    expect(toApiError(403, { code: 'FORBIDDEN', message: 'm', field: 7 })).toEqual({ code: 'FORBIDDEN', message: 'm' });
  });

  it('domain에 없는 코드는 SERVER_INTERNAL로 좁히고 받은 코드 · 상태를 detail에 남긴다', () => {
    const e = toApiError(401, { code: 'unauthenticated', message: 'x' });
    expect(e.code).toBe('SERVER_INTERNAL');
    expect(e.message).toBe(formatMessage('error.server.internal'));
    expect(e.detail).toEqual({ status: 401, received: 'unauthenticated' });
  });

  it('본문이 객체가 아니거나 message가 없으면 SERVER_INTERNAL', () => {
    expect(toApiError(502, 'Bad Gateway').code).toBe('SERVER_INTERNAL');
    expect(toApiError(500, { code: 'FORBIDDEN' }).detail).toEqual({ status: 500, received: 'FORBIDDEN' });
    expect(toApiError(500, null).detail).toEqual({ status: 500 });
  });
});

describe('buildUrl — 경로 값 · 쿼리', () => {
  it('경로 값을 인코딩해 넣고 쿼리에서 빈 값을 빼며 배열은 키를 되풀이한다', () => {
    expect(buildUrl('/base', '/api/v1/areas/{id}/versions/{ver}', { id: 'a b', ver: 3 }, { q: '고객', limit: 20, skip: undefined, none: null, tag: ['x', 'y'] })).toBe(
      '/base/api/v1/areas/a%20b/versions/3?q=%EA%B3%A0%EA%B0%9D&limit=20&tag=x&tag=y',
    );
  });

  it('경로 값이 빠지면 바로 알린다(조용히 잘못된 주소로 보내지 않음)', () => {
    expect(() => buildUrl('', '/api/v1/areas/{id}', {}, undefined)).toThrow('경로 값이 없습니다: id');
  });
});

describe('createApiClient — 얇은 fetch 도우미', () => {
  it('call(operationId)은 계약의 메서드 · 주소로 JSON을 보내고 성공 본문 · ETag를 돌려준다', async () => {
    const me = { id: 'u1', name: '김', roles: ['modeler'], pwTemp: false };
    const { fn, seen } = fakeFetch(() => json(200, me, { etag: '"7"' }));
    const api = createApiClient({ baseUrl: 'http://x', fetch: fn });
    const r = await api.call('authLogin', { body: { loginId: 'a', password: 'b' } });
    expect(r).toEqual({ ok: true, status: 200, data: me, etag: '"7"' });
    expect(seen[0]?.url).toBe('http://x/api/v1/auth/login');
    expect(seen[0]?.init.method).toBe('POST');
    expect(seen[0]?.init.credentials).toBe('same-origin');
    expect(seen[0]?.init.body).toBe(JSON.stringify({ loginId: 'a', password: 'b' }));
    expect(new Headers(seen[0]?.init.headers).get('content-type')).toBe('application/json');
  });

  it('If-Match · Idempotency-Key · 기본 헤더를 붙이고 본문 없는 요청에는 content-type을 붙이지 않는다', async () => {
    const { fn, seen } = fakeFetch(() => json(200, { items: [], nextCursor: null }));
    const api = createApiClient({ fetch: fn, headers: { 'x-request-id': 'r1' } });
    await api.request('GET', '/api/v1/dictionary/terms', { query: { cursor: 'c1', limit: 10 }, ifMatch: 4, idempotencyKey: 'k1' });
    const h = new Headers(seen[0]?.init.headers);
    expect(seen[0]?.url).toBe('/api/v1/dictionary/terms?cursor=c1&limit=10');
    expect(h.get('if-match')).toBe('4');
    expect(h.get('idempotency-key')).toBe('k1');
    expect(h.get('x-request-id')).toBe('r1');
    expect(h.get('content-type')).toBeNull();
  });

  it('오류 응답은 domain 오류 코드로 좁혀 ok:false로 돌려준다', async () => {
    const { fn } = fakeFetch(() => json(403, { code: 'FORBIDDEN', message: '모델러만 신청할 수 있습니다' }));
    const r = await createApiClient({ fetch: fn }).call('authLogin', { body: { loginId: 'a', password: 'b' } });
    expect(r).toEqual({ ok: false, status: 403, error: { code: 'FORBIDDEN', message: '모델러만 신청할 수 있습니다' } });
  });

  it('JSON이 아닌 오류 본문(프록시 502 등)도 SERVER_INTERNAL로 좁힌다', async () => {
    const { fn } = fakeFetch(() => new Response('<html>bad gateway</html>', { status: 502 }));
    const r = await createApiClient({ fetch: fn }).request('GET', '/api/v1/x');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: 'SERVER_INTERNAL', detail: { status: 502 } });
  });

  it('204 · 빈 본문은 data undefined', async () => {
    const { fn } = fakeFetch(() => new Response(null, { status: 204 }));
    const r = await createApiClient({ fetch: fn }).request('DELETE', '/api/v1/x/{id}', { path: { id: '1' } });
    expect(r).toEqual({ ok: true, status: 204, data: undefined, etag: null });
  });

  it('네트워크 실패는 status 0 · SERVER_INTERNAL, 사용자가 취소한 요청은 그대로 던진다', async () => {
    const down = createApiClient({ fetch: (async () => { throw new TypeError('fetch failed'); }) as typeof fetch });
    const r = await down.request('GET', '/api/v1/x');
    expect(r).toMatchObject({ ok: false, status: 0, error: { code: 'SERVER_INTERNAL', detail: { reason: 'network' } } });
    const aborted = createApiClient({ fetch: (async () => { throw new DOMException('aborted', 'AbortError'); }) as typeof fetch });
    await expect(aborted.request('GET', '/api/v1/x')).rejects.toThrow('aborted');
  });

  it('fetch를 주지 않으면 전역 fetch를 쓴다', async () => {
    const original = globalThis.fetch;
    const { fn, seen } = fakeFetch(() => json(200, {}));
    globalThis.fetch = fn;
    try {
      await createApiClient().request('GET', '/api/v1/x');
    } finally {
      globalThis.fetch = original;
    }
    expect(seen).toHaveLength(1);
  });
});

// T-P1-16f — 오류의 요청 ID(MS-error-7): 5xx 본문의 requestId, 없으면 응답 헤더 X-Request-Id. 안전한 꼴만 받는다
describe('[T-P1-16f] 오류의 requestId', () => {
  it('isRequestId — 영숫자 · - · _ 1 ~ 64자만', () => {
    expect(isRequestId('E-20261206-0A1B2C3D')).toBe(true);
    expect(isRequestId('9f86d081884c7d659a2feaa0c55ad015')).toBe(true);
    for (const bad of ['', 'a b', 'a\nb', 'a'.repeat(65), '<x>', 7, null, undefined]) expect(isRequestId(bad), String(bad)).toBe(false);
  });
  it('toApiError — 본문 requestId가 안전하면 싣고, 아니면 뺀다', () => {
    expect(toApiError(500, { code: 'SERVER_INTERNAL', message: 'm', requestId: 'E-20261206-0A1B2C3D' }).requestId).toBe('E-20261206-0A1B2C3D');
    expect(toApiError(500, { code: 'SERVER_INTERNAL', message: 'm', requestId: '<script>' })).not.toHaveProperty('requestId');
    expect(toApiError(502, 'Bad Gateway', 'nginx-0a1b')).toMatchObject({ code: 'SERVER_INTERNAL', requestId: 'nginx-0a1b' });
  });
  it('요청 실패 — 본문이 우선, 본문에 없으면 응답 헤더 X-Request-Id(nginx 502 등)', async () => {
    const { fn } = fakeFetch((url) =>
      url.endsWith('/me')
        ? json(500, { code: 'SERVER_INTERNAL', message: 'm', requestId: 'E-20261206-0A1B2C3D' }, { 'x-request-id': 'other' })
        : new Response('Bad Gateway', { status: 502, headers: { 'x-request-id': 'E-20261206-FFFFFFFF' } }),
    );
    const api = createApiClient({ fetch: fn });
    const a = await api.request('GET', '/me');
    const b = await api.request('GET', '/gw');
    expect(!a.ok && a.error.requestId).toBe('E-20261206-0A1B2C3D');
    expect(!b.ok && b.error.requestId).toBe('E-20261206-FFFFFFFF');
  });
});

describe('[F-721] 쓰기 요청 행위자 헤더(T-P3-001 · D-077)', () => {
  const H = 'X-NeoDB-Actor';
  const sent = (s: Seen | undefined) => new Headers(s?.init.headers).get(H);

  it('[F-721] 쓰기 4 메서드(POST · PUT · PATCH · DELETE)에는 화면이 아는 계정 id를 헤더로 붙인다', async () => {
    const { fn, seen } = fakeFetch(() => json(200, {}));
    const api = createApiClient({ fetch: fn, actor: () => 'u-1' });
    await api.call('approvalsApprove', { path: { id: 'a1' }, body: {} } as never);
    await api.call('modelVersionsSetWork', { path: { areaId: 'r1', ver: 3 }, body: { done: true } } as never);
    await api.call('areasUpdateInfo', { path: { areaId: 'r1' }, body: {} } as never);
    await api.request('DELETE', '/api/v1/x/{id}', { path: { id: '1' } });
    expect(seen.map((s) => s.init.method)).toEqual(['POST', 'PUT', 'PATCH', 'DELETE']);
    expect(seen.map(sent)).toEqual(['u-1', 'u-1', 'u-1', 'u-1']);
    expect(ACTOR_HEADER).toBe(H);
  });

  it('[F-721] GET · HEAD에는 붙이지 않는다', async () => {
    const { fn, seen } = fakeFetch(() => json(200, {}));
    const api = createApiClient({ fetch: fn, actor: () => 'u-1' });
    await api.call('authGetMe', {} as never);
    await api.request('HEAD', '/api/v1/x');
    expect(seen.map(sent)).toEqual([null, null]);
  });

  it('[F-721] 공급 함수가 null · undefined · 꼴이 틀린 값을 주거나 없으면 붙이지 않는다(서버가 missing으로 거절)', async () => {
    const { fn, seen } = fakeFetch(() => json(200, {}));
    for (const actor of [() => null, () => undefined, () => '', () => 'a b', undefined]) {
      await createApiClient(actor ? { fetch: fn, actor } : { fetch: fn }).request('POST', '/api/v1/x');
    }
    expect(seen.map(sent)).toEqual([null, null, null, null, null]);
  });

  it('[F-721] 제외 operation(로그인 · 로그아웃)에는 붙이지 않고, 비밀번호 변경에는 붙인다', async () => {
    const { fn, seen } = fakeFetch(() => json(200, {}));
    const api = createApiClient({ fetch: fn, actor: () => 'u-1' });
    await api.call('authLogin', { body: { loginId: 'a', password: 'b' } });
    await api.call('authLogout', {} as never);
    await api.call('authChangePassword', { body: {} } as never);
    expect(seen.map((s) => s.url)).toEqual(['/api/v1/auth/login', '/api/v1/auth/logout', '/api/v1/auth/password']);
    expect(seen.map(sent)).toEqual([null, null, 'u-1']);
  });

  it('[F-839] 공용 · 요청별 headers에 넣은 행위자 값은 지운다 — 대상 쓰기에는 공급 값만, 공급 값이 빈 값 · GET · HEAD · 로그인 · 로그아웃은 헤더 없음', async () => {
    const { fn, seen } = fakeFetch(() => json(200, {}));
    const stale = { [H]: 'u-old', 'x-neodb-actor': 'u-old2' } as Record<string, string>;
    const api = createApiClient({ fetch: fn, actor: () => 'u-1', headers: stale });
    await api.request('POST', '/api/v1/x', { headers: { [H]: 'u-evil' } });
    await api.request('GET', '/api/v1/x', { headers: { [H]: 'u-evil' } });
    await api.request('HEAD', '/api/v1/x');
    await api.call('authLogin', { body: { loginId: 'a', password: 'b' } });
    await api.call('authLogout', {} as never);
    await createApiClient({ fetch: fn, actor: () => null, headers: stale }).request('POST', '/api/v1/x', { headers: { [H]: 'u-evil' } });
    await createApiClient({ fetch: fn, headers: stale }).request('DELETE', '/api/v1/x');
    expect(seen.map(sent)).toEqual(['u-1', null, null, null, null, null, null]);
  });

  it('[F-721] 공급 함수는 요청마다 다시 읽는다 — 계정이 바뀌면 바뀐 값이 나간다', async () => {
    const { fn, seen } = fakeFetch(() => json(200, {}));
    let who: string | null = 'u-1';
    const api = createApiClient({ fetch: fn, actor: () => who });
    await api.request('POST', '/api/v1/x');
    who = 'u-2';
    await api.request('POST', '/api/v1/x');
    expect(seen.map(sent)).toEqual(['u-1', 'u-2']);
  });

  it('[F-721] 409 SESSION_ACTOR_MISMATCH 응답은 새 코드로 좁혀진다(toApiError)', async () => {
    const body = { code: 'SESSION_ACTOR_MISMATCH', message: formatMessage('error.session.actorMismatch'), detail: { reason: 'mismatch' } };
    expect(toApiError(409, body)).toEqual(body);
    const { fn } = fakeFetch(() => json(409, body));
    const r = await createApiClient({ fetch: fn, actor: () => 'u-1' }).request('POST', '/api/v1/x');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.status).toBe(409);
    expect(!r.ok && r.error.code).toBe('SESSION_ACTOR_MISMATCH');
    expect(!r.ok && r.error.detail).toEqual({ reason: 'mismatch' });
  });

  it('[F-721] 공용 클라이언트 밖 쓰기(FormData 올리기)용 도우미 — 값이 맞으면 같은 헤더 하나, 아니면 빈 객체', () => {
    expect(actorHeaders('u-1')).toEqual({ [H]: 'u-1' });
    for (const v of [null, undefined, '', 'a b', 'x'.repeat(129)]) expect(actorHeaders(v)).toEqual({});
    // fetch에 그대로 펼쳐 넣는다
    const h = new Headers({ ...actorHeaders('u-9') });
    expect(h.get(H)).toBe('u-9');
  });
});
