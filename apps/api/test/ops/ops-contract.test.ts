import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { OPS_ALERT_LEVELS, OPS_CARD_KEYS, OPS_FRESHNESS, OPS_LEVELS, OPS_RECOVER_WHYS } from '@neodb/domain';
import { OPS_ACK_DENY } from '@neodb/rules';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { OPS_OPS, OPS_PARAMS, OPS_SCHEMAS } from '../../src/ops/ops-contract.js';

/*
 * T-P6-201 — 계약 조각(ops.openapi.json, T-P6-102) ↔ 앱이 만든 OpenAPI 문서: operationId · x-perm · x-errors · 매개변수 · 응답 코드 · 성공 응답(머리 포함) ·
 * summary · description · 스키마(닿는 것 전부). 앱 사본(ops-contract.ts)이 조각 글 그대로인지.
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/ops.openapi.json', import.meta.url)), 'utf8')) as Json;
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
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[T-P6-201] ops 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('operation 3개가 같은 경로 · 메서드 · operationId · x-perm(settings) · x-errors로 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual(['opsGetStatus', 'opsListAlerts', 'opsAckAlert']);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toBe('settings');
      expect([...(g!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
    }
  });

  it('매개변수 · 응답 코드 · 성공 응답(Cache-Control · ETag 머리 포함) · summary · description이 같고 앱 사본이 조각 글 그대로', () => {
    for (const o of OPS) {
      const g = got(o)!;
      const id = String(o.op.operationId) as keyof typeof OPS_OPS;
      expect(params(doc, g), id).toEqual(params(fragment, o.op));
      // 쓰기(POST)의 VALIDATION_MALFORMED는 문서가 413 · 415 칸도 만든다(document.ts errorStatuses — 본문 크기 · 형식 판정 ④, 모든 쓰기 공통)
      const extra = o.method === 'post' && (o.op['x-errors'] as string[]).includes('VALIDATION_MALFORMED') ? ['413', '415'] : [];
      expect(Object.keys(g.responses as Json).sort(), id).toEqual([...Object.keys(o.op.responses as Json), ...extra].sort());
      expect((g.responses as Json)['200'], id).toEqual((o.op.responses as Json)['200']);
      expect(g.summary, id).toBe(o.op.summary);
      expect(g.description, id).toBe(o.op.description);
      expect(OPS_OPS[id]).toEqual({ summary: o.op.summary, description: o.op.description });
      for (const n of reachable(fragment, (o.op.responses as Json)['200'])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
    const fp = comps(fragment).parameters!;
    expect([OPS_PARAMS.ALERT_ID, OPS_PARAMS.IF_MATCH, OPS_PARAMS.STATE, OPS_PARAMS.CURSOR, OPS_PARAMS.LIMIT]).toEqual([fp.AlertId, fp.IfMatch, fp.AlertsState, fp.AlertsCursor, fp.AlertsLimit]);
  });

  it('앱 사본(OPS_SCHEMAS)이 조각 schemas(ApiError 제외)와 같고, 값 목록이 domain · rules 상수와 같다', () => {
    const { ApiError: _e, ...fs } = comps(fragment).schemas;
    expect(OPS_SCHEMAS).toEqual(fs);
    expect(OPS_SCHEMAS.OpsLevel.enum).toEqual([...OPS_LEVELS]);
    expect(OPS_SCHEMAS.OpsFreshness.enum).toEqual([...OPS_FRESHNESS]);
    expect(OPS_SCHEMAS.OpsAlertLevel.enum).toEqual([...OPS_ALERT_LEVELS]);
    expect(OPS_SCHEMAS.OpsCardKey.enum).toEqual([...OPS_CARD_KEYS]);
    expect(OPS_SCHEMAS.OpsRecoverWhy.enum).toEqual([...OPS_RECOVER_WHYS]);
    expect(OPS_SCHEMAS.OpsAckDenyReason.enum).toEqual(Object.keys(OPS_ACK_DENY));
  });
});
