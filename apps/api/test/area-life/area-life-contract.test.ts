import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AREA_DOC_ERRORS, AREA_DOC_ERROR_OPS, AREA_LIFE_SCHEMAS } from '../../src/area-life/area-life-contract.js';

/*
 * T-P6-202 — 계약 조각(area-life.openapi.json, T-P6-101) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json) 대조(catalog-contract.test.ts와 같은 방식):
 * operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 응답 스키마와 거기서 닿는 스키마 전부.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/area-life.openapi.json');
const exported = read('../../openapi/openapi.json');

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
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (k === '$ref' && typeof x === 'string') {
          const n = x.split('/').pop()!;
          if (!out.has(n)) { out.add(n); walk(comps(d).schemas[n]); }
        } else walk(x);
      }
    }
  };
  walk(root);
  return out;
}
const okStatus = (op: Json) => Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!;
const okSchema = (op: Json) => ((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>)['application/json']!.schema;
const bodySchema = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(exported)[o.path]?.[o.method];

describe('[T-P6-202] area-life 계약 조각 ↔ 내보낸 OpenAPI 문서', () => {
  it('조각의 operation 13개가 같은 경로 · 메서드 · operationId · x-perm으로 문서에 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual([
      'areasArchive', 'areasPurgeExpired', 'areasCleanupPreview', 'areasCleanup', 'areasRestore', 'areasRevive', 'areasPurge',
      'areasMovePreview', 'areasMove', 'areasClone', 'areasBulkPlan', 'areasBulkRun', 'areasCleanupRequest',
    ]);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toBe(o.op['x-perm']);
    }
  });

  it('x-errors 집합이 같다(가드 코드 포함 — F-1807 작업본 오류는 조각 갱신 전까지 앱이 더한 것만 차이로 허용)', () => {
    for (const o of OPS) {
      const extra = (AREA_DOC_ERROR_OPS as readonly unknown[]).includes(o.op.operationId) ? [...AREA_DOC_ERRORS] : [];
      const want = [...new Set([...(o.op['x-errors'] as string[]), ...extra])].sort();
      expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual(want);
    }
  });

  it('[F-1807][TP6202-08] 옮기기 · 복제 · 모두 처리 — 내보낸 문서에 503 SERVER_UNAVAILABLE(area_doc_pending) · 409 CONFLICT_STATE(area_doc_failed) 응답', () => {
    const ops = OPS.filter((o) => (AREA_DOC_ERROR_OPS as readonly unknown[]).includes(o.op.operationId));
    expect(ops.map((o) => o.op.operationId)).toEqual(['areasMove', 'areasClone', 'areasBulkRun']);
    for (const o of ops) {
      const g = got(o)!;
      expect(g['x-errors'], String(o.op.operationId)).toEqual(expect.arrayContaining(['SERVER_UNAVAILABLE', 'CONFLICT_STATE']));
      expect(Object.keys(g.responses as Json), String(o.op.operationId)).toEqual(expect.arrayContaining(['409', '503']));
    }
  });

  it('매개변수(이름 · 위치 · 필수 · 스키마 — If-Match · Idempotency-Key · 행위자 헤더 · target 쿼리)가 같다', () => {
    for (const o of OPS) expect(params(exported, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('요청 본문 · 성공 응답(200/201) 스키마와 거기서 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      expect(bodySchema(g), String(o.op.operationId)).toEqual(bodySchema(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), bodySchema(o.op)])) expect(comps(exported).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });

  it('앱 사본(AREA_LIFE_SCHEMAS)이 조각 schemas(ApiError 제외)와 같다', () => {
    const { ApiError: _e, ...frag } = comps(fragment).schemas;
    expect(JSON.parse(JSON.stringify(AREA_LIFE_SCHEMAS))).toEqual(frag);
  });
});
