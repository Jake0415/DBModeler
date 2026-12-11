import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/** T-P3-902 — 계약 조각(codes.openapi.json, T-P3-901) ↔ 앱이 만든 OpenAPI 문서. 조각의 DictBatchVerified 자리만 앱은 DictBatch 전체를 가리킨다 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/codes.openapi.json', import.meta.url)), 'utf8')) as Json;
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters![String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
const ok = (op: Json) => ((op.responses as Record<string, Json>)['200']!.content as Record<string, Json>)['application/json']!.schema;
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => [String(op.operationId), { path, method, op }] as const));
/** 조각의 x-errors에 없어도 되는 공통 오류 — 읽기 operation의 본문 해석 */
const EXTRA_OK = ['VALIDATION_MALFORMED', 'SESSION_ORIGIN_MISMATCH'];

describe('[T-P3-902] codes 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it.each(OPS)('%s — 권한 · x-errors · 매개변수 · 응답이 같다', (id, o) => {
    const g = paths(doc)[o.path]?.[o.method];
    expect(g, o.path).toBeDefined();
    expect([g!.operationId, g!['x-perm']]).toEqual([id, o.op['x-perm']]);
    const have = g!['x-errors'] as string[], want = o.op['x-errors'] as string[];
    expect(want.filter((c) => !have.includes(c))).toEqual([]);
    expect(have.filter((c) => !want.includes(c) && !EXTRA_OK.includes(c))).toEqual([]);
    expect(params(doc, g!)).toEqual(params(fragment, o.op));
    expect(ok(g!)).toEqual(ok(o.op));
  });

  it('응답 스키마가 같다', () => {
    for (const n of ['CodeGroupList', 'CodeGroup', 'DictBatchVerifyRow']) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    const f = comps(fragment).schemas.DictBatchVerifyResult as { properties: Json };
    expect(comps(doc).schemas.DictBatchVerifyResult).toEqual({ ...f, properties: { ...f.properties, batch: { $ref: '#/components/schemas/DictBatch' } } });
    // DictBatch가 왕복 확인이 읽는 칸을 모두 갖는다
    const want = Object.keys((comps(fragment).schemas.DictBatchVerified as { properties: Json }).properties);
    expect(Object.keys((comps(doc).schemas.DictBatch as { properties: Json }).properties)).toEqual(expect.arrayContaining(want));
  });
});
