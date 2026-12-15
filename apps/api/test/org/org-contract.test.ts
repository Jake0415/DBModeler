import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';

/*
 * T-P4-102 — 계약 조각(org.openapi.json, T-P4-101) ↔ 앱이 만든 OpenAPI 문서(메모리에서 buildOpenApiDocument).
 * operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 상태 · 성공 응답 스키마와 거기서 닿는 스키마 전부 · x-adds-to 칸(adminRequest · pendingRoles) ·
 * 세션 전용 4개의 허용 목록(open-operations.json — 조각 시험용 목록과 같은 줄).
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/org.openapi.json');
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
const got = (o: { path: string; method: string }) => paths(doc)[o.path]?.[o.method];

describe('[T-P4-102] org 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('조각의 operation 21개(T-P4-202 — 내 역할 변경 요청 3 · 사업 기간 미리보기 1 더함)가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS).toHaveLength(21);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toEqual(o.op['x-perm']);
    }
  });

  it('x-errors 집합이 같다(가드 코드 포함)', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
  });

  it('매개변수(If-Match · Idempotency-Key · requestId · 행위자 헤더 포함)가 같다', () => {
    // T-P5-002 — iam-users 조각이 목록에 더한 kind · target(x-adds-to AdminRequestKind · AdminRequestTarget)은 그 조각 시험(test/iam/iam-users-contract.test.ts)이 본다
    const addedBy5 = (id: unknown, ps: Array<{ name: unknown }>) => (id === 'orgListAdminRequests' ? ps.filter((p) => p.name !== 'kind' && p.name !== 'target') : ps);
    for (const o of OPS) expect(addedBy5(o.op.operationId, params(doc, got(o)!)), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('성공 상태(201 · 200) · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      // T-P5-002 — 거절 본문은 iam-users 조각 AdminRequestRejectByKind가 이 조각 스키마와 RoleChangeRejectBody의 anyOf로 넓혔다(첫 갈래 = 이 조각 그대로)
      const b = o.op.operationId === 'orgRejectAdminRequest' ? ((body(g) as Json).anyOf as Json[])[0] : body(g);
      expect(b, String(o.op.operationId)).toEqual(body(o.op));
      for (const n of reachable(fragment, [okSchema(o.op), body(o.op)])) expect(comps(doc).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
    // 내 이름 · 부서 요청 읽기는 없으면 204
    expect(Object.keys(paths(doc)['/api/v1/me/profile-request']!.get!.responses as Json)).toContain('204');
  });

  it('x-adds-to — 저장 응답 adminRequest(PendingAdminRequest) · 계정 pendingRoles(UserPendingRoles)가 가리킨 스키마에 선택 칸으로 있다', () => {
    const s = comps(doc).schemas;
    for (const n of ['ApprovalPolicy', 'System', 'UpdateUserResult', 'TempPasswordResult']) {
      expect((s[n]!.properties as Json).adminRequest, n).toEqual({ $ref: '#/components/schemas/PendingAdminRequest' });
      expect((s[n]!.required as string[] | undefined) ?? [], n).not.toContain('adminRequest');
    }
    expect((s.UserItem!.properties as Json).pendingRoles).toEqual({ $ref: '#/components/schemas/UserPendingRoles' });
    expect(s.PendingAdminRequest).toEqual(comps(fragment).schemas.PendingAdminRequest);
    expect(s.UserPendingRoles).toEqual(comps(fragment).schemas.UserPendingRoles);
  });

  it('[F-1357][BH-settings-025] x-adds-to — 운영 목표 OpsGoal 칸이 ApprovalPolicy(응답) · OpsGoalUpdate 칸이 ApprovalPolicyUpdate(본문, 선택)에 같은 정의로 있다(T-P4-202)', () => {
    const s = comps(doc).schemas;
    const f = comps(fragment).schemas;
    for (const k of ['goalPct', 'slaDays']) {
      expect((s.ApprovalPolicy!.properties as Json)[k], k).toEqual((f.OpsGoal!.properties as Json)[k]);
      expect((s.ApprovalPolicyUpdate!.properties as Json)[k], k).toEqual((f.OpsGoalUpdate!.properties as Json)[k]);
      expect((s.ApprovalPolicyUpdate!.required as string[]), k).not.toContain(k);
    }
    expect(f.OpsGoal!['x-adds-to']).toEqual(['ApprovalPolicy']);
    expect(f.OpsGoalUpdate!['x-adds-to']).toEqual(['ApprovalPolicyUpdate']);
  });

  it('세션 전용 7개(T-P4-202 — 내 역할 변경 요청 3 더함, D-147) — open-operations.json에 조각 시험용 목록과 같은 줄로 있고 문서의 x-perm이 @session이다(C10)', () => {
    const open = (read('../../../../packages/api-client/contract/open-operations.json').operations as Json[]);
    const want = (read('../../../../packages/api-client/test/fixtures/org.open-operations.json').operations as Json[]);
    expect(want).toHaveLength(7);
    for (const w of want) {
      expect(open.find((x) => x.operationId === w.operationId), String(w.operationId)).toEqual(w);
      const g = paths(doc)[String(w.path)]?.[String(w.method).toLowerCase()];
      expect(g?.operationId).toBe(w.operationId);
      expect(g?.['x-perm']).toBe('@session');
    }
    const ids = open.map((x) => String(x.operationId));
    expect(ids).toEqual([...ids].sort());
  });
});
