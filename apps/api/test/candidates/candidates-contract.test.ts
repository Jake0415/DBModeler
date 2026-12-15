import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P3-202a — 계약 조각(candidates.openapi.json, T-P3-201) ↔ 앱이 만든 OpenAPI 문서: operationId · x-perm · x-errors · 매개변수 · 본문 · 성공 응답(ETag 포함) · 409와 닿는 스키마 전부.
 */
type Json = Record<string, unknown>;
const fragment = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../packages/api-client/contract/fragments/candidates.openapi.json', import.meta.url)), 'utf8')) as Json;
let doc: Json;
beforeAll(async () => { doc = (await buildOpenApiDocument()) as Json; }, 60_000);

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
const params = (d: Json, op: Json) => ((op.parameters as Json[] | undefined) ?? [])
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
const res = (op: Json, st: string) => (op.responses as Record<string, Json>)[st];
const schemaOf = (r: Json | undefined) => (r?.content as Record<string, Json> | undefined)?.['application/json']?.schema;
const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op, id: String(op.operationId) })));
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];
/** 공용 오류 스키마 — 다른 조각 것과 이름이 같고 설명 · 예시만 다르다 */
const SHARED = new Set(['ApiError', 'SessionActorMismatchError', 'IdempotencyKeyConflict']);
/** T-P5-002 — Candidate.mine은 iam-users 조각 CandidateMine(x-adds-to)이 더한 칸이라 이 조각과 비교할 때만 뺀다(그 칸 자체는 test/iam/iam-users-contract.test.ts가 본다) */
function withoutMine(n: string, s: Json): Json {
  if (n !== 'Candidate') return s;
  const { mine: _m, ...properties } = s.properties as Json;
  return { ...s, properties, required: (s.required as string[]).filter((k) => k !== 'mine') };
}

describe('candidates 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('operation 7개 — 경로 · 메서드 · operationId · x-perm', () => {
    expect(OPS).toHaveLength(7);
    for (const o of OPS) expect([got(o)?.operationId, got(o)?.['x-perm']]).toEqual([o.id, o.op['x-perm']]);
  });

  it('x-errors — 조각과 같다(조회는 가드의 FORBIDDEN이 앱 문서에만 더 있다 — dict 조각과 같은 관행)', () => {
    for (const o of OPS) {
      const want = [...(o.op['x-errors'] as string[]), ...(o.method === 'get' ? ['FORBIDDEN'] : [])].sort();
      expect([...(got(o)!['x-errors'] as string[])].sort(), o.id).toEqual(want);
    }
  });

  it('매개변수(If-Match · Idempotency-Key · 행위자 헤더 포함) · 본문 · 성공 응답 · ETag · 409와 닿는 스키마가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(params(doc, g), o.id).toEqual(params(fragment, o.op));
      expect(schemaOf(g.requestBody as Json | undefined), o.id).toEqual(schemaOf(o.op.requestBody as Json | undefined));
      expect(schemaOf(res(g, '200')), o.id).toEqual(schemaOf(res(o.op, '200')));
      expect(Object.keys((res(g, '200')!.headers as Json | undefined) ?? {}), o.id).toEqual(Object.keys((res(o.op, '200')!.headers as Json | undefined) ?? {}));
      expect(schemaOf(res(g, '409')), o.id).toEqual(schemaOf(res(o.op, '409')));
      for (const n of reachable(fragment, [o.op.requestBody, res(o.op, '200'), res(o.op, '409')])) if (!SHARED.has(n)) expect(withoutMine(n, comps(doc).schemas[n]!), n).toEqual(comps(fragment).schemas[n]);
    }
  });

  it('[MD-43] 사전 신청 candLinks(x-adds-to) — ApprovalCreate에 선택 칸으로 같은 모양', () => {
    const add = comps(fragment).schemas.ApprovalCreateCandFields as { properties: Json };
    const create = comps(doc).schemas.ApprovalCreate as { properties: Json; required: string[] };
    expect(create.properties.candLinks).toEqual(add.properties.candLinks);
    expect(create.required).not.toContain('candLinks');
  });
});
