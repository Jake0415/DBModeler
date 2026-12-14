import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { IAM_ME_OPS, IAM_ME_SCHEMAS } from '../../src/iam/iam-me-contract.js';

/*
 * T-P4-202 — 계약 조각(iam-me.openapi.json, T-P4-201) ↔ 앱이 만든 OpenAPI 문서(메모리 buildOpenApiDocument) · 내보낸 문서(apps/api/openapi/openapi.json).
 * operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 상태 · 성공 응답 스키마와 거기서 닿는 스키마 전부 · x-adds-to(AuditViewScope → AuditEventPage.scope) ·
 * 세션 전용 5개의 허용 목록(open-operations.json — 조각 시험용 목록과 같은 줄, D-147).
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/iam-me.openapi.json');
const exported = read('../../openapi/openapi.json');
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
const okSchema = (op: Json) => Object.values(((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>))[0]!.schema;
const body = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

const OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));

describe('[T-P4-202] iam-me 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[BH-mypage-012][BH-mypage-014][BH-mypage-023] 조각의 operation 5개가 메모리 문서 · 내보낸 문서 둘 다에 같은 경로 · 메서드 · operationId · x-perm(@session)으로 있다', () => {
    expect(OPS).toHaveLength(11); // T-P4-202 다섯 + T-P4-203b 여섯(F-1441)
    for (const d of [doc, exported]) {
      for (const o of OPS) {
        const g = paths(d)[o.path]?.[o.method];
        expect(g, `${o.method} ${o.path}`).toBeDefined();
        expect(g!.operationId).toBe(o.op.operationId);
        expect(g!['x-perm']).toBe('@session');
      }
    }
  });

  it('x-errors 집합 · 매개변수(If-Match · delegationId · 행위자 헤더 포함)가 같다', () => {
    for (const o of OPS) {
      const g = paths(doc)[o.path]![o.method]!;
      expect([...(g['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
      expect(params(doc, g), String(o.op.operationId)).toEqual(params(fragment, o.op));
    }
  });

  it('[BH-mypage-026] 성공 상태 · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = paths(doc)[o.path]![o.method]!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      expect(body(g), String(o.op.operationId)).toEqual(body(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), body(o.op)])) {
        expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
        expect(comps(exported).schemas[n], `내보낸 ${n}`).toEqual(comps(fragment).schemas[n]);
      }
    }
  });

  it('[F-003][BH-audit-003] x-adds-to — AuditViewScope가 감사 목록 응답 AuditEventPage.scope 칸으로 있다(선택 칸 · 같은 정의)', () => {
    for (const d of [doc, exported]) {
      const page = comps(d).schemas.AuditEventPage!;
      expect((page.properties as Json).scope).toEqual({ $ref: '#/components/schemas/AuditViewScope' });
      expect(page.required as string[]).not.toContain('scope');
      expect(comps(d).schemas.AuditViewScope).toEqual(comps(fragment).schemas.AuditViewScope);
    }
    expect(comps(fragment).schemas.AuditViewScope!['x-adds-to']).toEqual(['AuditEventPage']);
  });

  it('앱 계약 사본(iam-me-contract.ts)이 조각과 같다 — 스키마(ApiError 제외) · operation 요약 · 설명 · x-errors', () => {
    const { ApiError: _drop, ...want } = comps(fragment).schemas;
    expect(IAM_ME_SCHEMAS).toEqual(want);
    for (const o of OPS) {
      const c = IAM_ME_OPS[o.op.operationId as keyof typeof IAM_ME_OPS];
      expect(c, String(o.op.operationId)).toBeDefined();
      expect({ path: c.path, method: c.method, summary: c.summary, description: c.description, perm: c.perm, errors: c.errors })
        .toEqual({ path: o.path, method: o.method, summary: o.op.summary, description: o.op.description, perm: o.op['x-perm'], errors: o.op['x-errors'] });
    }
  });

  it('세션 전용 5개 — open-operations.json에 조각 시험용 목록과 같은 줄로 있다(C10 · D-147)', () => {
    const open = (read('../../../../packages/api-client/contract/open-operations.json').operations as Json[]);
    const want = (read('../../../../packages/api-client/test/fixtures/iam-me.open-operations.json').operations as Json[]);
    expect(want).toHaveLength(11);
    for (const w of want) expect(open.find((x) => x.operationId === w.operationId), String(w.operationId)).toEqual(w);
    const ids = open.map((x) => String(x.operationId));
    expect(ids).toEqual([...ids].sort());
  });
});
