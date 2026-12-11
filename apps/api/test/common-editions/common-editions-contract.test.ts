import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

// T-P3-602a — 계약 조각(common-editions.openapi.json) ↔ 앱이 만든 OpenAPI 문서
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/common-editions.openapi.json', import.meta.url)), 'utf8')) as Json;
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters: Record<string, Json> };
const params = (d: Json, op: Json) => ((op.parameters as Json[] | undefined) ?? [])
  .map((p) => (p.$ref ? comps(d).parameters[String(p.$ref).split('/').pop()!]! : p))
  .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
  .sort((a, b) => `${a.in}${a.name}`.localeCompare(`${b.in}${b.name}`));
const okOf = (op: Json) => Object.entries(op.responses as Record<string, Json>).find(([s]) => s.startsWith('2'))!;
const schemaIn = (content: unknown) => Object.entries((content ?? {}) as Record<string, Json>).map(([type, x]) => [type, x.schema]);
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op, id: String(op.operationId) })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[RV-R02] 공통표준 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('operation 11개의 경로 · 이름 · 권한 · 오류 · 매개변수 · 본문 · 성공 응답이 같다', () => {
    expect(OPS).toHaveLength(11);
    for (const o of OPS) {
      const g = got(o);
      expect(g, o.id).toBeDefined();
      expect(g!.operationId, o.id).toBe(o.op.operationId);
      expect(g!['x-perm'], o.id).toBe(o.op['x-perm']);
      expect([...(g!['x-errors'] as string[])].sort(), o.id).toEqual([...(o.op['x-errors'] as string[])].sort());
      expect(params(doc, g!), o.id).toEqual(params(fragment, o.op));
      expect(okOf(g!)[0], o.id).toBe(okOf(o.op)[0]);
      expect(schemaIn(okOf(g!)[1].content), o.id).toEqual(schemaIn(okOf(o.op)[1].content));
      expect(schemaIn((g!.requestBody as Json | undefined)?.content), o.id).toEqual(schemaIn((o.op.requestBody as Json | undefined)?.content));
    }
  });
  it('스키마 전부가 같다(ApiError는 공용, x-adds-to는 아직 옮기지 않은 칸)', () => {
    for (const [n, s] of Object.entries(comps(fragment).schemas)) if (n !== 'ApiError' && !s['x-adds-to']) expect(comps(doc).schemas[n], n).toEqual(s);
  });
});
