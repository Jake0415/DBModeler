import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/* T-P3-602b — 계약 조각(term-analysis.openapi.json) ↔ 앱 문서(std-align-contract.test.ts와 같은 방식) */
type Json = Record<string, unknown>;
type Doc = { paths: Record<string, Record<string, Json>>; components: { schemas: Record<string, Json>; parameters?: Record<string, Json> } };
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/term-analysis.openapi.json', import.meta.url)), 'utf8')) as Doc;
let doc: Doc;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as unknown as Doc; }, 60_000);

const params = (d: Doc, op: Json) => ((op.parameters as Json[] | undefined) ?? [])
  .map((p) => (p.$ref ? d.components.parameters![String(p.$ref).split('/').pop()!]! : p))
  .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const responses = (op: Json) => Object.fromEntries(Object.entries(op.responses as Record<string, Json>).map(([s, r]) => [s, (r.content as Record<string, Json> | undefined)?.['application/json']?.schema ?? null]));
const bodyOf = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;
const ops = Object.entries(fragment.paths).flatMap(([path, o]) => Object.entries(o).map(([method, op]) => ({ path, method, op, id: String(op.operationId) })));

describe('[MD-56] term-analysis 계약 조각 ↔ 앱 문서', () => {
  it.each(ops.map((o) => [o.id, o] as const))('%s — 권한 · 오류 · 매개변수 · 본문 · 응답', (_id, o) => {
    const g = doc.paths[o.path]?.[o.method];
    expect(g).toBeDefined();
    expect([g!.operationId, g!['x-perm']]).toEqual([o.id, o.op['x-perm']]);
    expect([...(g!['x-errors'] as string[])].sort()).toEqual([...(o.op['x-errors'] as string[])].sort());
    expect(params(doc, g!)).toEqual(params(fragment, o.op));
    expect(bodyOf(g!)).toEqual(bodyOf(o.op));
    const got = responses(g!), fragmentRes = responses({ responses: Object.fromEntries(Object.entries(o.op.responses as Record<string, Json>).map(([s, r]) => [s, r.$ref ? (fragment.components as unknown as { responses: Record<string, Json> }).responses[String(r.$ref).split('/').pop()!]! : r])) });
    for (const [s, sc] of Object.entries(fragmentRes)) expect(got[s], s).toEqual(sc);
  });
  it('스키마가 모두 같다(ApiError는 공용)', () => {
    for (const [n, s] of Object.entries(fragment.components.schemas)) if (n !== 'ApiError') expect(doc.components.schemas[n], n).toEqual(s);
  });
  it('옮길 칸(x-adds-to)이 남지 않았다', () => expect(JSON.stringify(fragment).includes('x-adds-to')).toBe(false));
});
