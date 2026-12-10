import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P3-014a — 계약 조각(model-p3 · search, T-P3-011) ↔ 앱이 만든 OpenAPI 문서. 조각과 앱 문서의 경로 · operationId · 권한 · x-errors · 매개변수 · 본문 · 응답 스키마가 같은지.
 */
type Json = Record<string, unknown>;
const fragmentOf = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../packages/api-client/contract/fragments/${name}.openapi.json`, import.meta.url)), 'utf8')) as Json;
const FRAGMENTS = { 'model-p3': fragmentOf('model-p3'), search: fragmentOf('search') };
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
const json = (x: unknown) => ((x as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;
const OPS = Object.entries(FRAGMENTS).flatMap(([name, f]) =>
  Object.entries(paths(f)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ name, f, path, method, op, id: String(op.operationId) }))));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method] as Json;

describe('T-P3-014a 계약 조각(model-p3 · search) ↔ 앱 OpenAPI 문서', () => {
  it('조각의 operation 6개', () => {
    expect(OPS.map((o) => o.id).sort()).toEqual(['modelVersionsGetDictLinks', 'modelVersionsGetPhysBasis', 'modelVersionsListPeople', 'modelVersionsPurgeTrash', 'modelVersionsReflectPhys', 'searchGlobal']);
  });

  it.each(OPS.map((o) => [o.id, o] as const))('%s — 경로 · 권한 · x-errors · 매개변수 · 본문이 같다', (_id, o) => {
    const g = got(o);
    expect(g, `${o.method} ${o.path}`).toBeDefined();
    expect(g.operationId).toBe(o.id);
    expect(g['x-perm']).toBe(o.op['x-perm']);
    expect([...(g['x-errors'] as string[])].sort()).toEqual([...(o.op['x-errors'] as string[])].sort());
    expect(params(doc, g)).toEqual(params(o.f, o.op));
    expect(json(g.requestBody)).toEqual(json(o.op.requestBody));
  });

  it.each(OPS.map((o) => [o.id, o] as const))('%s — 조각의 응답 상태마다 스키마와 거기서 닿는 스키마 전부가 같다', (_id, o) => {
    const want = o.op.responses as Record<string, Json>, have = got(o)?.responses as Record<string, Json>;
    for (const st of Object.keys(want)) expect(json(have?.[st]), st).toEqual(json(want[st]));
    const roots = [json(o.op.requestBody), ...Object.values(want).map(json)];
    // ApiError는 앱 공용(오류 코드 목록 · requestId를 더 담는다) — 다른 조각 시험과 같다
    for (const n of reachable(o.f, roots)) if (n !== 'ApiError') expect(comps(doc).schemas[n], n).toEqual(comps(o.f).schemas[n]);
  });

  it('[BH-system-014] System.editorCount(x-adds-to) — catalog 조각과 앱 문서에 같은 모양 · 필수 칸', () => {
    const add = comps(FRAGMENTS['model-p3']).schemas.SystemEditorFields as { properties: Record<string, Json> };
    for (const d of [fragmentOf('catalog'), doc]) {
      const s = comps(d).schemas.System as { required: string[]; properties: Record<string, Json> };
      expect(s.properties.editorCount).toEqual(add.properties.editorCount);
      expect(s.required).toContain('editorCount');
    }
  });
});
