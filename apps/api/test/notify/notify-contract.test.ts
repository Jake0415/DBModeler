import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/* T-P3-702 — 계약 조각(notify.openapi.json, T-P3-701) ↔ 앱이 만든 OpenAPI 문서(model-work-contract.test.ts와 같은 방식) */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/notify.openapi.json', import.meta.url)), 'utf8')) as Json;
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters: Record<string, Json> };
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters[String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
const schemaOf = (op: Json, st: string) => ((op.responses as Record<string, Json>)[st]?.content as Record<string, Json> | undefined)?.['application/json']?.schema;
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([m, op]) => [`${m.toUpperCase()} ${path}`, path, m, op] as const));

describe('[MD-27][MD-37] notify 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('조각의 operation은 여섯', () => {
    expect(OPS.map(([k]) => k).sort()).toEqual(['GET /api/v1/approval-stats', 'GET /api/v1/events', 'GET /api/v1/notifications', 'GET /api/v1/notify-prefs', 'POST /api/v1/notifications/read', 'PUT /api/v1/notify-prefs']);
  });

  it.each(OPS)('%s — operationId · 권한 · x-errors · 매개변수 · 본문 · 응답이 조각과 같다', (_k, path, m, want) => {
    const got = paths(doc)[path]?.[m];
    expect(got, path).toBeDefined();
    expect(got!.operationId).toBe(want.operationId);
    expect(got!['x-perm']).toEqual(want['x-perm']);
    expect([...(got!['x-errors'] as string[])].sort()).toEqual([...(want['x-errors'] as string[])].sort());
    expect(params(doc, got!)).toEqual(params(fragment, want));
    const body = (op: Json) => (((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json'])?.schema;
    expect(body(got!)).toEqual(body(want));
    for (const st of Object.keys(want.responses as Json)) expect(schemaOf(got!, st), st).toEqual(schemaOf(want, st));
  });

  it('SSE — 200은 text/event-stream, x-sse가 조각과 같다', () => {
    const g = paths(doc)['/api/v1/events']!.get!, w = paths(fragment)['/api/v1/events']!.get!;
    expect(Object.keys((g.responses as Record<string, { content: Json }>)['200']!.content)).toEqual(['text/event-stream']);
    expect(g['x-sse']).toEqual(w['x-sse']);
  });

  it('조각의 스키마 전부가 같은 모양으로 있다', () => {
    for (const [n, s] of Object.entries(comps(fragment).schemas)) if (n !== 'ApiError') expect(comps(doc).schemas[n], n).toEqual(s);
  });
});
