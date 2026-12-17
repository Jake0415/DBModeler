import { describe, expect, it, vi } from 'vitest';
import { OpsProbe, parseReadyzUrls, probeServices, type FetchLike } from '../../src/ops/ops-probe.js';

// T-P6-201 — 서비스 준비 상태(/readyz) 부분 응답(04 §8.5): 전체 2초, 시간 초과 unk · 오류 응답 · 연결 실패 fail · 2xx ok.
describe('[T-P6-201] 서비스 준비 상태 묻기', () => {
  it('주소 설정 — 운영 서비스 이름만 · http(s)만', () => {
    expect(parseReadyzUrls('neodb-api-1=http://api1:3000/readyz, neodb-web=https://neodb-web/readyz,x=http://x,neodb-api-2=ftp://a,neodb-erd-collab=:bad,=http://y,garbage')).toEqual({
      'neodb-api-1': 'http://api1:3000/readyz', 'neodb-web': 'https://neodb-web/readyz',
    });
    expect(parseReadyzUrls(undefined)).toEqual({});
  });

  it('2xx ok · 503 fail · 연결 거절 fail · 제한 시간 안에 답 없음 unk(나머지는 보여 준다)', async () => {
    const f: FetchLike = async (url, { signal }) => {
      if (url.includes('slow')) return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('abort'))));
      if (url.includes('down')) throw new Error('ECONNREFUSED');
      return { ok: !url.includes('bad'), status: url.includes('bad') ? 503 : 200, body: { cancel: vi.fn() } };
    };
    const t0 = Date.now();
    const r = await probeServices({ a: 'http://ok/readyz', b: 'http://bad/readyz', c: 'http://down/readyz', d: 'http://slow/readyz' }, 50, f);
    expect(r).toEqual({ a: 'ok', b: 'fail', c: 'fail', d: 'unk' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await new OpsProbe({}, f).run()).toEqual({});
  });
});
