// [T-P1-19] api 신뢰 프록시 — 인프라 03 §17.4: 출처 IP는 neodb-web(nginx)가 넣은 X-Forwarded-For만 믿는다(신뢰 프록시 = nginx 주소).
// 설정 NEODB_TRUST_PROXY(주소 · CIDR 목록, 쉼표). 비우면 아무도 믿지 않는다 — 개발 · 시험에서 위조한 XFF가 req.ip가 되지 않게.
// 실제 Fastify에 같은 옵션(adapterOptions)을 넣어 req.ip를 본다(로그인 시도 제한 · 감사 · 세션이 req.ip를 쓴다 — auth.controller · iam.controller).
import Fastify from 'fastify';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adapterOptions, parseTrustProxy } from '../src/trust-proxy.js';

const ipSeen = async (env: Record<string, string | undefined>, remoteAddress: string, xff?: string) => {
  const app = Fastify(adapterOptions(env));
  app.get('/ip', async (req) => ({ ip: req.ip }));
  const r = await app.inject({ method: 'GET', url: '/ip', remoteAddress, headers: xff ? { 'x-forwarded-for': xff } : {} });
  await app.close();
  return (r.json() as { ip: string }).ip;
};

describe('[T-P1-19] 신뢰 프록시 — nginx 주소만 믿는다(§17.4)', () => {
  it('[T-P1-19] 설정이 없으면(개발 · 시험 기본) 아무도 믿지 않는다 — 위조 XFF는 무시되고 req.ip = 실제 연결 주소', async () => {
    expect(parseTrustProxy(undefined)).toBe(false);
    expect(parseTrustProxy('')).toBe(false);
    expect(parseTrustProxy('  ')).toBe(false);
    expect(await ipSeen({}, '10.231.10.10', '203.0.113.9')).toBe('10.231.10.10');
  });

  it('[T-P1-19] 신뢰 목록 밖에서 온 XFF는 무시한다 — req.ip = 실제 연결 주소', async () => {
    expect(await ipSeen({ NEODB_TRUST_PROXY: '10.231.10.10' }, '10.231.10.20', '203.0.113.9')).toBe('10.231.10.20');
  });

  it('[T-P1-19] 신뢰 목록 안(nginx)에서 오면 XFF의 마지막 값이 req.ip', async () => {
    expect(await ipSeen({ NEODB_TRUST_PROXY: '10.231.10.10' }, '10.231.10.10', '203.0.113.9')).toBe('203.0.113.9');
    // 사용자가 앞에 위조 값을 붙여도 nginx가 붙인 마지막 값만 쓴다(nginx는 XFF를 $remote_addr로 덮어쓰지만, 앞 값이 남아도 안전)
    expect(await ipSeen({ NEODB_TRUST_PROXY: '10.231.10.10' }, '10.231.10.10', '198.51.100.7, 203.0.113.9')).toBe('203.0.113.9');
  });

  it('[T-P1-19] CIDR · 여러 값 · 공백을 받는다', async () => {
    expect(parseTrustProxy(' 10.231.10.10 , 10.0.0.0/8 ,fd00::/8')).toEqual(['10.231.10.10', '10.0.0.0/8', 'fd00::/8']);
    expect(await ipSeen({ NEODB_TRUST_PROXY: '10.231.10.0/24' }, '10.231.10.77', '203.0.113.9')).toBe('203.0.113.9');
  });

  it('[T-P1-19] 모두 믿기(true · * · 0.0.0.0/0 · ::/0) · 주소가 아닌 값은 거부한다 — 기동이 멈춘다(조용히 모두 믿지 않게)', () => {
    for (const bad of ['true', '*', '1', '0.0.0.0/0', '::/0', 'loopback', 'nginx', '10.0.0.300', '10.0.0.0/33', '10.0.0.1/']) {
      expect(() => parseTrustProxy(bad), bad).toThrow(/NEODB_TRUST_PROXY/);
    }
  });

  it('[T-P1-19] adapterOptions — 본문 상한은 그대로 2MB, 신뢰 프록시는 설정에서', () => {
    expect(adapterOptions({})).toMatchObject({ trustProxy: false, bodyLimit: 2 * 1024 * 1024, requestIdHeader: false }); // 요청 ID는 genReqId(T-P1-16f)
    expect(adapterOptions({ NEODB_TRUST_PROXY: '10.231.10.10' }).trustProxy).toEqual(['10.231.10.10']);
  });

  it('[T-P1-19] main.ts가 adapterOptions(process.env)로 Fastify를 만든다 — trustProxy: true가 남아 있지 않다', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/new FastifyAdapter\(adapterOptions\(process\.env\)\)/);
    expect(main).not.toMatch(/trustProxy:\s*true/);
  });
});
