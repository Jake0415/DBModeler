import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P3-402 — 계약 조각(datatypes.openapi.json, T-P3-401) ↔ 앱이 만든 OpenAPI 문서: operationId · x-perm · x-errors · 매개변수 · 본문 · 성공 응답(ETag 포함) · 409와 닿는 스키마 전부.
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/datatypes.openapi.json', import.meta.url)), 'utf8')) as Json;
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) => ((op.parameters as Json[] | undefined) ?? [])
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
const res = (op: Json, st: string) => (op.responses as Record<string, Json>)[st];
const good = (op: Json) => res(op, '201') ?? res(op, '200');
const schemaOf = (r: Json | undefined) => (r?.content as Record<string, Json> | undefined)?.['application/json']?.schema;
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op, id: String(op.operationId) })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];
/** 공용 오류 스키마 — 다른 조각 것과 이름이 같고 설명 · 예시만 다르다 */
const SHARED = new Set(['ApiError', 'SessionActorMismatchError', 'IdempotencyKeyConflict']);

describe('datatypes 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('operation 13개 — 경로 · 메서드 · operationId · x-perm', () => {
    expect(OPS).toHaveLength(13);
    for (const o of OPS) expect([got(o)?.operationId, got(o)?.['x-perm']]).toEqual([o.id, o.op['x-perm']]);
  });

  it('x-errors — 조각과 같다(조회는 가드의 · 본문 없는 회수는 필터의 VALIDATION_MALFORMED가 앱 문서에만 더 있다, FORBIDDEN이 앱 문서에만 더 있다 — dict 조각과 같은 관행)', () => {
    for (const o of OPS) {
      const want = [...(o.op['x-errors'] as string[]), ...(o.method === 'get' && !(o.op['x-errors'] as string[]).includes('FORBIDDEN') ? ['FORBIDDEN'] : []), ...(o.id === 'typeRequestsWithdraw' ? ['VALIDATION_MALFORMED'] : [])].sort();
      expect([...(got(o)!['x-errors'] as string[])].sort(), o.id).toEqual(want);
    }
  });

  it('매개변수(If-Match · Idempotency-Key · 행위자 헤더 포함) · 본문 · 성공 응답 · ETag · 409와 닿는 스키마가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(params(doc, g), o.id).toEqual(params(fragment, o.op));
      expect(schemaOf(g.requestBody as Json | undefined), o.id).toEqual(schemaOf(o.op.requestBody as Json | undefined));
      expect(schemaOf(good(g)), o.id).toEqual(schemaOf(good(o.op)));
      expect(Object.keys((good(g)!.headers as Json | undefined) ?? {}), o.id).toEqual(Object.keys((good(o.op)!.headers as Json | undefined) ?? {}));
      expect(schemaOf(res(g, '409')), o.id).toEqual(schemaOf(res(o.op, '409')));
      for (const n of reachable(fragment, [o.op.requestBody, good(o.op), res(o.op, '409')])) if (!SHARED.has(n)) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });

});
