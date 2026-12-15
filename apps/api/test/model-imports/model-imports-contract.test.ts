import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P2-302 — 계약 조각(model-imports.openapi.json, T-P2-301) ↔ 앱이 만든 OpenAPI 문서(메모리에서 buildOpenApiDocument — 생성 파일 apps/api/openapi는 조정자 api:verify 몫).
 * operationId · x-perm · x-errors(응답 오류 코드가 조각 밖으로 나가지 않음) · 매개변수 · 요청 본문 · 성공 응답 스키마와 거기서 닿는 스키마 전부.
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/model-imports.openapi.json', import.meta.url)), 'utf8')) as Json;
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
const okSchema = (op: Json) => ((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>)['application/json']!.schema;
const body = (op: Json) => {
  const c = (op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined;
  return c?.['application/json']?.schema ?? c?.['multipart/form-data']?.schema;
};
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[RV-R02] model-imports 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[RV-R02] 조각의 operation 10개(DDL 올리기 포함 — T-P5-101)가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual(['modelImportsUpload', 'modelImportsGet', 'modelImportsListIssues', 'modelImportsGetPlan', 'modelImportsUpdateChoices', 'modelImportsCommit', 'modelImportsDiscard', 'modelImportsUndo', 'modelImportsListByArea', 'modelImportsUploadDdl']);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toBe(o.op['x-perm']);
    }
  });

  it('[RV-R02] x-errors 집합이 같다 — 응답 오류 코드가 조각 밖으로 나가지 않는다', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
  });

  it('[RV-R02] 매개변수(If-Match · Idempotency-Key 헤더 포함)가 같다', () => {
    for (const o of OPS) expect(params(doc, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('[RV-R02] 성공 상태(202 · 200) · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g)).toEqual(okSchema(o.op));
      expect(body(g)).toEqual(body(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), body(o.op)])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });
});
