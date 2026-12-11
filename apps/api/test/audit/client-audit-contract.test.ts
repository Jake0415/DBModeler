import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P3-005 — 계약 조각(client-audit.openapi.json, T-P3-004) ↔ 앱이 만든 OpenAPI 문서(model-checkpoints-contract.test.ts와 같은 방식).
 * operationId · x-perm · x-errors(조각과 같은 집합) · 매개변수 · 요청 본문 · 성공 상태(204 — 본문 없음) · 요청 본문에서 닿는 스키마 전부.
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/client-audit.openapi.json', import.meta.url)), 'utf8')) as Json;
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) =>
  ((op.parameters as Json[] | undefined) ?? [])
    .map((p) => (p.$ref ? comps(d).parameters![String(p.$ref).split('/').pop()!]! : p))
    .map((p) => ({ name: p.name, in: p.in, required: p.required ?? false, schema: p.schema }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
const okStatus = (op: Json) => Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!;
const body = (op: Json) => {
  const rb = op.requestBody as Json | undefined;
  return rb ? { required: rb.required ?? false, schema: (rb.content as Record<string, Json>)['application/json']?.schema } : undefined;
};
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[F-642][R-14] client-audit 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[F-642] 조각의 operation(auditClientEvent)이 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual(['auditClientEvent']);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toEqual(o.op['x-perm']);
    }
  });

  it('[R-14] x-errors 집합이 같다', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
  });

  it('[F-642] 매개변수(행위자 머리)가 같다', () => {
    for (const o of OPS) expect(params(doc, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('[F-642] 성공 상태 204 · 요청 본문 · ClientAuditEvent 스키마가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g)).toBe('204');
      expect(okStatus(g)).toBe(okStatus(o.op));
      expect(body(g)).toEqual(body(o.op));
    }
    for (const s of ['ClientAuditEvent', 'ClientAuditDiscardLeave', 'ClientAuditErdExport', 'ClientAuditTemplateDownload']) expect(comps(doc).schemas[s], s).toEqual(comps(fragment).schemas[s]);
  });
});
