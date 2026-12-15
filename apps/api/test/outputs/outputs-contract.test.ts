import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { APPROVALS_SCHEMAS } from '../../src/approvals/approvals-contract.js';
import { CATALOG_SCHEMAS } from '../../src/catalog/catalog-contract.js';
import { DICT_SCHEMAS } from '../../src/dict/dict-schemas.js';
import { DICT_CHANGES_SCHEMAS } from '../../src/dict/dict-changes-contract.js';
import { MODEL_IMPORTS_SCHEMAS } from '../../src/model-imports/model-imports-contract.js';
import { OUTPUTS_SCHEMAS } from '../../src/outputs/outputs-contract.js';

/*
 * T-P2-702 — 계약 조각(outputs.openapi.json, T-P2-701 · 601b) ↔ 앱이 만든 OpenAPI 문서(model-imports-contract.test.ts와 같은 방식).
 * operationId · x-perm · x-errors(조각과 같은 집합) · 매개변수 · 요청 본문 · 성공 상태 · 성공 응답(파일 응답은 content 종류 · 스키마 · 머리)과 거기서 닿는 스키마 전부.
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/outputs.openapi.json', import.meta.url)), 'utf8')) as Json;
/** 다른 조각이 주인인 공유 스키마 — 앱 문서에는 주인 조각의 모양 하나만 있다(G4: catalog NamingTemplateRef). outputs 조각의 다른 모양은 계약 담당이 맞출 일(보고) */
const SHARED_OWNER: Record<string, string> = { NamingTemplateRef: 'catalog' };
const fragmentOf = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../packages/api-client/contract/fragments/${name}.openapi.json`, import.meta.url)), 'utf8')) as Json;
/** T-P5-402 조각 model-w2가 x-adds-to로 더하는 칸(ExportCreate.appendix · Export.appendix — T-P5-301이 앱 문서에 붙임) */
const w2 = fragmentOf('model-w2');
const addedTo = (n: string): Json => Object.assign({}, ...Object.values(comps(w2).schemas)
  .filter((s) => (s['x-adds-to'] as string[] | undefined)?.includes(`outputs.openapi.json#/components/schemas/${n}`)).map((s) => s.properties)) as Json;
const expectedSchema = (n: string) => {
  const s = comps(SHARED_OWNER[n] ? fragmentOf(SHARED_OWNER[n]!) : fragment).schemas[n]!;
  const more = addedTo(n);
  return Object.keys(more).length ? { ...s, properties: { ...(s.properties as Json), ...more } } : s;
};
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
const ok = (op: Json) => (op.responses as Record<string, Json>)[okStatus(op)]!;
/** 성공 응답의 content 종류마다 스키마(예시 제외) */
const okContent = (op: Json) => Object.fromEntries(Object.entries((ok(op).content as Record<string, Json>) ?? {}).map(([k, v]) => [k, v.schema]));
/** 성공 응답 머리 — 이름마다 스키마 */
const okHeaders = (op: Json) => Object.fromEntries(Object.entries((ok(op).headers as Record<string, Json>) ?? {}).map(([k, v]) => [k, v.schema]));
const body = (op: Json) => {
  const rb = op.requestBody as Json | undefined;
  return rb ? { required: rb.required ?? false, schema: (rb.content as Record<string, Json>)['application/json']?.schema } : undefined;
};
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[OUT-R04][R-14] outputs 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[OUT-R04] 조각의 operation 9개(T-P3-501 렌더 입력 포함)가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual(['outputsGetDdl', 'outputsGetDdlGate', 'outputsDownloadDdl', 'outputsGetCompliance', 'exportsCreate', 'exportsList', 'exportsGet', 'exportsDownloadFile', 'exportsRenderInput']);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toBe(o.op['x-perm']);
    }
  });

  it('[OUT-R04] G4 — outputs 스키마 이름이 다른 모듈 스키마와 겹치지 않는다(같은 이름을 다른 모양으로 덮어쓰지 않음)', () => {
    const others = new Set(Object.keys({ ...APPROVALS_SCHEMAS, ...CATALOG_SCHEMAS, ...DICT_SCHEMAS, ...DICT_CHANGES_SCHEMAS, ...MODEL_IMPORTS_SCHEMAS }));
    expect(Object.keys(OUTPUTS_SCHEMAS).filter((k) => others.has(k))).toEqual([]);
    expect(comps(doc).schemas.NamingTemplateRef).toEqual(comps(fragmentOf('catalog')).schemas.NamingTemplateRef);
  });

  it('[R-14] x-errors 집합이 같다 — 응답 오류 코드가 조각 밖으로 나가지 않는다', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
  });

  it('[OUT-R04] 매개변수(Idempotency-Key 머리 · 쿼리 기본값 포함)가 같다', () => {
    for (const o of OPS) expect(params(doc, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('[OUT-R04] 성공 상태 · 요청 본문 · 성공 응답(content 종류 · 머리) · 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      const id = String(o.op.operationId);
      expect(okStatus(g), id).toBe(okStatus(o.op));
      expect(okContent(g), id).toEqual(okContent(o.op));
      expect(okHeaders(g), id).toEqual(okHeaders(o.op));
      expect(body(g), id).toEqual(body(o.op));
      for (const n of reachable(fragment, [okContent(o.op), body(o.op)?.schema])) expect(comps(doc).schemas[n], n).toEqual(expectedSchema(n));
    }
  });
});
