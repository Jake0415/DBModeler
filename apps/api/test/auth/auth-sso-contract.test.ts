import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P4-302 — 계약 조각(auth-sso.openapi.json, T-P4-301)의 인증 operation 7개 ↔ 앱이 만든 OpenAPI 문서.
 * operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 상태 · 성공 응답 스키마와 거기서 닿는 스키마 · x-adds-to(Me · LoginResult) · 공개 다섯 허용 목록.
 * 메일 설정(org/mail 셋)은 303 몫(D-143)이라 여기서 보지 않는다.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/auth-sso.openapi.json');
const openOps = read('../../../../packages/api-client/contract/open-operations.json').operations as Json[];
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
      if (k === '$ref' && typeof x === 'string' && x.includes('/schemas/')) { const n = x.split('/').pop()!; if (!out.has(n)) { out.add(n); walk(comps(d).schemas[n]); } } else walk(x);
    }
  };
  walk(root);
  return out;
}
const okStatus = (op: Json) => Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!;
const okContent = (op: Json) => ((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>);
const okSchema = (op: Json) => Object.values(okContent(op))[0]!.schema;
const body = (op: Json) => {
  const c = (op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined;
  return c ? Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.schema])) : undefined;
};
const AUTH_OPS = ['authGetOptions', 'authSsoStart', 'authSsoSamlAcs', 'authSsoOidcCallback', 'authBreakGlass', 'authGetPolicy', 'authUpdatePolicy'];
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })))
  .filter((o) => AUTH_OPS.includes(String(o.op.operationId)));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[T-P4-302] auth-sso 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('인증 operation 7개가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS).toHaveLength(7);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toEqual(o.op['x-perm']);
    }
  });

  it('x-errors 집합이 같다 — SAML 돌아오기만 본문 해석 오류(VALIDATION_MALFORMED — 앱 문서가 모든 본문 경로에 붙인다)가 더 있다', () => {
    for (const o of OPS) {
      const extra = o.op.operationId === 'authSsoSamlAcs' ? ['VALIDATION_MALFORMED'] : [];
      expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[]), ...extra].sort());
    }
    // SAML 돌아오기는 출처(Origin) 검사 제외(IdP 사이트의 폼 POST) — 문서에도 SESSION_ORIGIN_MISMATCH가 없다
    expect(got({ path: '/api/v1/auth/sso/saml/acs', method: 'post' })!['x-errors']).not.toContain('SESSION_ORIGIN_MISMATCH');
    expect(got({ path: '/api/v1/auth/break-glass', method: 'post' })!['x-errors']).toContain('SESSION_ORIGIN_MISMATCH');
  });

  it('매개변수(If-Match · returnTo · code · state · 행위자 헤더 포함)가 같다', () => {
    for (const o of OPS) expect(params(doc, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('성공 상태 · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(Object.keys(okContent(g)), String(o.op.operationId)).toEqual(Object.keys(okContent(o.op)));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      expect(body(g), String(o.op.operationId)).toEqual(body(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), o.op.requestBody])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });

  it('x-adds-to — Me에 MeAuthFields, LoginResult에 LoginAuthFields 칸이 필수 칸으로 있다', () => {
    const s = comps(doc).schemas, f = comps(fragment).schemas;
    for (const [target, add] of [['Me', 'MeAuthFields'], ['LoginResult', 'LoginAuthFields']] as const) {
      for (const [k, v] of Object.entries(f[add]!.properties as Json)) expect((s[target]!.properties as Json)[k], `${target}.${k}`).toEqual(v);
      for (const k of f[add]!.required as string[]) expect(s[target]!.required as string[], `${target}.${k}`).toContain(k);
    }
  });

  it('공개 다섯 — 허용 목록(open-operations.json)에 같은 operationId · 메서드 · 경로 · @public으로 있다(D-143)', () => {
    for (const o of OPS.filter((x) => x.op['x-perm'] === '@public')) {
      const e = openOps.find((x) => x.operationId === o.op.operationId);
      expect(e, String(o.op.operationId)).toMatchObject({ method: o.method.toUpperCase(), path: o.path, perm: '@public' });
    }
  });
});
