import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { MAIL_OPS, MAIL_SCHEMAS } from '../../src/org/mail-contract.js';

/*
 * T-P4-303 — 계약 조각(auth-sso.openapi.json, T-P4-301)의 /org/mail · /org/mail/test operation 3개 ↔ 앱이 만든 OpenAPI 문서(메모리에서 buildOpenApiDocument),
 * 그리고 앱 계약 파일(src/org/mail-contract.ts — 조각에서 옮긴 것)이 조각과 같은지.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/auth-sso.openapi.json');
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters![String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
function reachable(d: Json, root: unknown, out = new Set<string>()): Set<string> {
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
      if (k === '$ref' && typeof x === 'string') { const n = x.split('/').pop()!; if (!out.has(n)) { out.add(n); walk(comps(d).schemas[n]); } } else walk(x);
    }
  };
  walk(root);
  return out;
}
const okStatus = (op: Json) => Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!;
const okSchema = (op: Json) => Object.values(((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>))[0]!.schema;
const body = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

const OPS = Object.entries(paths(fragment)).filter(([path]) => path.startsWith('/api/v1/org/mail')).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[T-P4-303] 메일 설정 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('operation 3개가 같은 경로 · 메서드 · operationId · x-perm · x-errors로 있다', () => {
    expect(OPS.map((o) => o.op.operationId).sort()).toEqual(['orgGetMail', 'orgTestMail', 'orgUpdateMail']);
    for (const o of OPS) {
      const g = got(o);
      expect(g, String(o.op.operationId)).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toEqual(o.op['x-perm']);
      // 본문을 받는 요청(POST · PUT)은 문서 도구가 본문 해석 오류 VALIDATION_MALFORMED를 늘 붙인다(openapi/routes.ts) — 조각 orgTestMail에는 빠져 있다(계약 빈칸, 보고)
      const auto = ['post', 'put'].includes(o.method) ? ['VALIDATION_MALFORMED'] : [];
      expect([...(g!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...new Set([...(o.op['x-errors'] as string[]), ...auto])].sort());
    }
  });
  it('매개변수(If-Match · Idempotency-Key · 행위자 헤더) · 성공 상태(200 · 202) · 본문 · 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(params(doc, g), String(o.op.operationId)).toEqual(params(fragment, o.op));
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      expect(body(g), String(o.op.operationId)).toEqual(body(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), body(o.op)])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });
  it('앱 계약 파일(mail-contract.ts)이 조각과 같다 — 요약 · 설명 · 권한 · 오류 · 성공 상태', () => {
    for (const o of OPS) {
      const m = (MAIL_OPS as Record<string, { path: string; method: string; summary: string; description: string; perm: unknown; errors: readonly string[]; okStatus: number }>)[String(o.op.operationId)]!;
      expect({ path: m.path, method: m.method, summary: m.summary, description: m.description, perm: m.perm, errors: [...m.errors], okStatus: m.okStatus })
        .toEqual({ path: o.path, method: o.method, summary: o.op.summary, description: o.op.description, perm: o.op['x-perm'], errors: o.op['x-errors'], okStatus: Number(okStatus(o.op)) });
    }
    for (const [k, v] of Object.entries(MAIL_SCHEMAS)) expect(v, k).toEqual(comps(fragment).schemas[k]);
  });
});
