import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * T-P2-404 할 일 1 — 계약 조각(catalog.openapi.json) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json) 대조(T-P2-102와 같은 방식).
 * api:check는 조각 모드가 없어 늘 C10 실패(F-285) — 대신 operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 응답 스키마(필수 칸 포함)를 하나하나 맞춘다.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/catalog.openapi.json');
const exported = read('../../openapi/openapi.json');
// T-P4-102 — org 조각이 이 조각의 저장 응답에 더하는 칸(x-adds-to — PendingAdminRequest → adminRequest)은 앱 문서에만 옮겨져 있다
{
  const org = (read('../../../../packages/api-client/contract/fragments/org.openapi.json').components as { schemas: Record<string, Json> }).schemas;
  const fc = (fragment.components as { schemas: Record<string, Json> }).schemas;
  for (const [n, sch] of Object.entries(org)) {
    if (!(sch['x-adds-to'] as string[] | undefined)?.includes('catalog.openapi.json#/components/schemas/System')) continue;
    if (n !== 'PendingAdminRequest') throw new Error(`모르는 x-adds-to ${n}`);
    fc.System = { ...fc.System!, properties: { ...(fc.System!.properties as Json), adminRequest: { $ref: '#/components/schemas/PendingAdminRequest' } } };
    fc[n] = sch;
  }
  if (!fc.PendingAdminRequest) throw new Error('조각 org PendingAdminRequest x-adds-to System 없음');
}

const paths = (d: Json) => d.paths as Record<string, Record<string, Json>>;
const comps = (d: Json) => d.components as { schemas: Record<string, Json>; parameters?: Record<string, Json> };
/** 매개변수 — $ref를 풀고 이름 · 위치 · 필수 · 스키마만(설명 글자는 비교하지 않는다) */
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
const okStatus = (op: Json) => (Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!);
const okSchema = (op: Json) => ((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>)['application/json']!.schema;
const bodySchema = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

const ALL_OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
/**
 * 조각에는 있지만 앱이 아직 구현하지 않은 operation(T-P2-G6F20 계약 — 담당 모델러 후보 F-737, BE 구현은 뒤따르는 작업).
 * 구현해 문서에 실리면 아래 ‘아직 문서에 없다’ 단언이 깨진다 — 그때 이 목록에서 빼고 11개 목록에 더한다(그러면 x-errors · 매개변수 · 스키마 대조가 함께 돈다).
 */
const PENDING_OPS: string[] = []; // T-P2-G6F23 — areasListModelerCandidates 구현(F-737)
const OPS = ALL_OPS.filter((o) => !PENDING_OPS.includes(String(o.op.operationId)));
const got = (o: { path: string; method: string }) => paths(exported)[o.path]?.[o.method];

describe('[T-P2-404] catalog 계약 조각 ↔ 내보낸 OpenAPI 문서', () => {
  it('조각의 operation 12개가 같은 경로 · 메서드 · operationId · x-perm으로 문서에 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual([
      'catalogListSystems', 'catalogCreateSystem', 'catalogGetSystem', 'catalogUpdateSystem', 'areasList', 'areasCreate',
      'areasGet', 'areasUpdateInfo', 'areasListModelerCandidates', 'typesGetSystemMap', 'typesUpdateSystemMap', 'catalogPreviewNaming',
    ]);
    expect(ALL_OPS.map((o) => String(o.op.operationId)).filter((id) => !OPS.some((o) => o.op.operationId === id))).toEqual(PENDING_OPS);
    for (const o of ALL_OPS.filter((x) => PENDING_OPS.includes(String(x.op.operationId)))) expect(got(o), String(o.op.operationId)).toBeUndefined();
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toBe(o.op['x-perm']);
    }
  });

  it('x-errors 집합이 같다(가드 코드 포함)', () => {
    for (const o of OPS) expect([...(got(o)!['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
  });

  it('매개변수(이름 · 위치 · 필수 · 스키마 — If-Match · Idempotency-Key 헤더 포함)가 같다', () => {
    for (const o of OPS) expect(params(exported, got(o)!), String(o.op.operationId)).toEqual(params(fragment, o.op));
  });

  it('요청 본문 · 성공 응답(200/201) 스키마와 거기서 닿는 스키마 전부(필수 칸 · 형식 · 설명)가 같다', () => {
    for (const o of OPS) {
      const g = got(o)!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g)).toEqual(okSchema(o.op));
      expect(bodySchema(g)).toEqual(bodySchema(o.op));
      const names = reachable(fragment, [okSchema(o.op), bodySchema(o.op)]);
      expect(names.size).toBeGreaterThan(0);
      for (const n of names) expect(comps(exported).schemas[n], n).toEqual(comps(fragment).schemas[n]);
    }
  });
});
