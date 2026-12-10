import { describe, expect, it } from 'vitest';
import { ACTOR_HEADER, createApiClient } from '../src/fetch.js';

/**
 * T-P3-101 공용 호출 보강 — F-435(FormData 본문을 그대로 — multipart 업로드도 api.call) · F-444(응답 본문 읽기 실패도 네트워크 결과) ·
 * 편집용 내려받기 · 보정본 · 오류 가이드(responseType: 'blob').
 */
type Seen = { url: string; init: RequestInit };
function fakeFetch(respond: () => Response) {
  const seen: Seen[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seen.push({ url: String(input), init: init ?? {} });
    return respond();
  }) as typeof fetch;
  return { fn, seen };
}

describe('multipart 공용 호출(F-435)', () => {
  it('[F-435] FormData 본문은 JSON으로 바꾸지 않고 content-type을 정하지 않는다(경계값은 fetch가) · 행위자 · 멱등 키는 그대로', async () => {
    const f = fakeFetch(() => new Response(JSON.stringify({ id: 'b1', status: 'reading' }), { status: 202 }));
    const api = createApiClient({ fetch: f.fn, actor: () => 'tmod' });
    const form = new FormData();
    form.set('kind', 'term');
    form.set('file', new Blob(['a,b'], { type: 'text/csv' }), '용어.csv');
    const res = await api.request('POST', '/api/v1/dict-batches', { body: form, idempotencyKey: 'k1' });
    expect(res).toMatchObject({ ok: true, status: 202, data: { id: 'b1' } });
    const init = f.seen[0]!.init;
    expect(init.body).toBe(form);
    const h = init.headers as Headers;
    expect(h.get('content-type')).toBeNull();
    expect(h.get('idempotency-key')).toBe('k1');
    expect(h.get(ACTOR_HEADER)).toBe('tmod');
  });

  it('[F-435] Blob · URLSearchParams 본문도 그대로 보낸다', async () => {
    const f = fakeFetch(() => new Response('{}', { status: 200 }));
    const api = createApiClient({ fetch: f.fn });
    const blob = new Blob(['x']);
    await api.request('PUT', '/x', { body: blob });
    await api.request('POST', '/y', { body: new URLSearchParams({ a: '1' }) });
    expect(f.seen[0]!.init.body).toBe(blob);
    expect(f.seen[1]!.init.body).toBeInstanceOf(URLSearchParams);
    expect((f.seen[0]!.init.headers as Headers).get('content-type')).toBeNull();
  });

  it('[F-435] 보통 객체 본문은 전처럼 JSON', async () => {
    const f = fakeFetch(() => new Response('{}', { status: 200 }));
    await createApiClient({ fetch: f.fn }).request('POST', '/z', { body: { a: 1 } });
    expect(f.seen[0]!.init.body).toBe('{"a":1}');
    expect((f.seen[0]!.init.headers as Headers).get('content-type')).toBe('application/json');
  });
});

describe('응답 본문 읽기 실패(F-444)', () => {
  const broken = (status: number) => {
    const r = new Response('x', { status });
    Object.defineProperty(r, 'text', { value: () => Promise.reject(new TypeError('network error')) });
    Object.defineProperty(r, 'blob', { value: () => Promise.reject(new TypeError('network error')) });
    return r;
  };
  it('[F-444] 헤더 뒤 본문 전송이 끊기면 던지지 않고 네트워크 실패 결과(status 0 · reason network)로 — 같은 키 재시도', async () => {
    const f = fakeFetch(() => broken(202));
    const res = await createApiClient({ fetch: f.fn }).request('POST', '/api/v1/dict-batches', { body: new FormData(), idempotencyKey: 'k1' });
    expect(res).toMatchObject({ ok: false, status: 0, error: { code: 'SERVER_INTERNAL', detail: { reason: 'network', httpStatus: 202 } } });
  });
  it('[F-444] 내려받기(blob)도 같다', async () => {
    const f = fakeFetch(() => broken(200));
    const res = await createApiClient({ fetch: f.fn }).request('GET', '/f', { responseType: 'blob' });
    expect(res).toMatchObject({ ok: false, status: 0, error: { code: 'SERVER_INTERNAL', detail: { reason: 'network' } } });
  });
});

describe('파일 내려받기(편집용 엑셀 · 보정본 · 오류 가이드)', () => {
  it('[MD-38] responseType blob — 본문을 Blob으로, 파일 이름은 Content-Disposition(filename*)에서', async () => {
    const f = fakeFetch(() => new Response(new Blob(['PK..']), { status: 200, headers: { 'content-disposition': "attachment; filename*=UTF-8''KDA%ED%91%9C%EC%A4%80%EC%82%AC%EC%A0%84_%EC%9A%A9%EC%96%B4.xlsx", etag: '3' } }));
    const res = await createApiClient({ fetch: f.fn }).request<Blob>('GET', '/api/v1/dict-export', { responseType: 'blob' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data).toBeInstanceOf(Blob);
    expect(await res.data.text()).toBe('PK..');
    expect(res.fileName).toBe('KDA표준사전_용어.xlsx');
    expect((f.seen[0]!.init.headers as Headers).get('accept')).toBe('*/*');
  });
  it('[MD-38] 내려받기 실패 응답은 JSON 오류로 읽는다', async () => {
    const f = fakeFetch(() => new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'm' }), { status: 404 }));
    const res = await createApiClient({ fetch: f.fn }).request('GET', '/f', { responseType: 'blob' });
    expect(res).toMatchObject({ ok: false, status: 404, error: { code: 'NOT_FOUND' } });
  });
});
