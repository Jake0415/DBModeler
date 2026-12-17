import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { FastifyReply } from 'fastify';
import { GZIP_MIN_BYTES, JSON_MAX_BYTES, acceptsGzip, maybeGzipJson } from '../../src/common/json-gzip.js';

// T-P6-203 · F-1036 — 렌더 입력(사본 본문) 응답 gzip. 본문 JSON은 같고 전송만 줄인다

function fakeReply() {
  const headers: Record<string, string> = {};
  const reply = { header(k: string, v: string) { headers[k.toLowerCase()] = v; return reply; } };
  return { reply: reply as unknown as FastifyReply, headers };
}
/** 대형 모델 렌더 입력 모양(엔터티 300 · 속성 30) */
const bigInput = () => ({
  exportId: 'x', format: 'pdf',
  model: {
    entities: Array.from({ length: 300 }, (_, e) => ({
      id: `ent-${e}`, name: `엔터티${e}`, phys: `TB_ENTITY_${e}`, x: e * 10, y: e * 7, desc: `엔터티 ${e} 설명`,
      attrs: Array.from({ length: 30 }, (_, a) => ({ id: `a-${e}-${a}`, name: `속성${a}`, phys: `COL_${a}`, type: 'VARCHAR2', len: 20 + a, pk: a === 0, nn: a < 3, desc: `속성 ${a}` })),
    })),
    relations: Array.from({ length: 299 }, (_, i) => ({ id: `r-${i}`, from: `ent-${i}`, to: `ent-${i + 1}`, kind: '1:N' })),
  },
});

describe('[F-1036] maybeGzipJson', () => {
  it('Accept-Encoding 판정 — gzip · * 받음, q=0 · 없음 · 다른 방식은 아님', () => {
    expect(acceptsGzip('gzip, deflate, br')).toBe(true);
    expect(acceptsGzip('br;q=1.0, gzip;q=0.8')).toBe(true);
    expect(acceptsGzip('*')).toBe(true);
    expect(acceptsGzip('gzip;q=0')).toBe(false);
    expect(acceptsGzip('identity')).toBe(false);
    expect(acceptsGzip(undefined)).toBe(false);
  });

  it('[F-1746] 명시한 gzip 값이 *보다 우선(RFC 9110 §12.5.3) — gzip;q=0 · *;q=1은 거절 · *;q=0만이면 거절 · 대소문자 · 공백 · 여러 줄', () => {
    expect(acceptsGzip('gzip;q=0, *;q=1')).toBe(false);
    expect(acceptsGzip('*;q=1, gzip;q=0')).toBe(false);
    expect(acceptsGzip('*;q=0')).toBe(false);
    expect(acceptsGzip('br, *;q=0')).toBe(false);
    expect(acceptsGzip('br, *;q=0.5')).toBe(true);
    expect(acceptsGzip('*;q=0, gzip')).toBe(true);
    expect(acceptsGzip(' GZIP ; Q=0 , * ')).toBe(false);
    expect(acceptsGzip('  Gzip ;q=0.001 ')).toBe(true);
    expect(acceptsGzip(['br', 'gzip;q=0', '*'])).toBe(false);
    expect(acceptsGzip('gzip;q=0.000')).toBe(false);
    expect(acceptsGzip('gzip;q=abc')).toBe(false);
  });

  it('[F-1747] 압축 전 크기 상한 — 넘으면 압축 · 직렬화 결과를 보내지 않고 500 SERVER_INTERNAL(detail reason response_too_large · bytes · maxBytes) · gzip을 받지 않아도 같다', async () => {
    const input = bigInput();
    const raw = Buffer.byteLength(JSON.stringify(input));
    for (const enc of ['gzip', undefined]) {
      const { reply } = fakeReply();
      await expect(maybeGzipJson(input, enc, reply, raw - 1)).rejects.toMatchObject({
        status: 500, response: { code: 'SERVER_INTERNAL', detail: { reason: 'response_too_large', bytes: raw, maxBytes: raw - 1 } },
      });
    }
    const { reply } = fakeReply();
    expect(Buffer.isBuffer(await maybeGzipJson(input, 'gzip', reply, raw))).toBe(true);
    expect(JSON_MAX_BYTES).toBe(64 * 1024 * 1024);
  });

  it('측정 — 엔터티 300 · 속성 9,000 렌더 입력: gzip이면 풀어서 같은 JSON · 크기 1/5 이하', async () => {
    const input = bigInput();
    const { reply, headers } = fakeReply();
    const out = await maybeGzipJson(input, 'gzip, deflate', reply);
    expect(Buffer.isBuffer(out)).toBe(true);
    const raw = Buffer.byteLength(JSON.stringify(input));
    const sent = (out as Buffer).length;
    console.log(`[측정 F-1036] 렌더 입력 ${(raw / 1024).toFixed(0)}KB → gzip ${(sent / 1024).toFixed(0)}KB`);
    expect(JSON.parse(gunzipSync(out as Buffer).toString('utf8'))).toEqual(input);
    expect(headers).toMatchObject({ 'content-encoding': 'gzip', 'content-type': 'application/json; charset=utf-8', vary: 'Accept-Encoding' });
    expect(sent).toBeLessThan(raw / 5);
  });

  it('gzip을 받지 않거나 작은 응답은 그대로(객체 — Nest가 JSON으로)', async () => {
    const big = bigInput();
    const a = fakeReply();
    expect(await maybeGzipJson(big, undefined, a.reply)).toBe(big);
    expect(a.headers['content-encoding']).toBeUndefined();
    const small = { model: { entities: [] }, pad: 'x'.repeat(GZIP_MIN_BYTES / 2) };
    const b = fakeReply();
    expect(await maybeGzipJson(small, 'gzip', b.reply)).toBe(small);
    expect(b.headers['content-encoding']).toBeUndefined();
  });
});
