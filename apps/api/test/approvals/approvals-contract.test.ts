import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * T-P2-202 할 일 1 — 계약 조각(approvals.openapi.json) ↔ 앱에서 내보낸 문서(apps/api/openapi/openapi.json) 대조(T-P2-102 · 404와 같은 방식). DictKind는 dict 조각과 이름이 같고 설명만 달라 설명을 빼고 비교.
 * api:check는 조각 모드가 없어 늘 C10 실패(F-285) — 대신 operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 응답 스키마(필수 칸 포함)를 하나하나 맞춘다.
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const fragment = read('../../../../packages/api-client/contract/fragments/approvals.openapi.json');
const exported = read('../../openapi/openapi.json');
// T-P4-102 — org 조각이 이 조각의 저장 응답에 더하는 칸(x-adds-to — PendingAdminRequest → adminRequest)은 앱 문서에만 옮겨져 있다
{
  const org = (read('../../../../packages/api-client/contract/fragments/org.openapi.json').components as { schemas: Record<string, Json> }).schemas;
  const fc = (fragment.components as { schemas: Record<string, Json> }).schemas;
  for (const [n, sch] of Object.entries(org)) {
    if (!(sch['x-adds-to'] as string[] | undefined)?.includes('approvals.openapi.json#/components/schemas/ApprovalPolicy')) continue;
    if (n !== 'PendingAdminRequest') throw new Error(`모르는 x-adds-to ${n}`);
    fc.ApprovalPolicy = { ...fc.ApprovalPolicy!, properties: { ...(fc.ApprovalPolicy!.properties as Json), adminRequest: { $ref: '#/components/schemas/PendingAdminRequest' } } };
    fc[n] = sch;
  }
  if (!fc.PendingAdminRequest) throw new Error('조각 org PendingAdminRequest x-adds-to ApprovalPolicy 없음');
  // T-P4-202 — 운영 목표(F-1357): org OpsGoal(x-adds-to ApprovalPolicy — 응답) · OpsGoalUpdate(x-adds-to ApprovalPolicyUpdate — 본문 선택 칸)의 칸을 그대로 더한다
  for (const [n, target] of [['OpsGoal', 'ApprovalPolicy'], ['OpsGoalUpdate', 'ApprovalPolicyUpdate']] as const) {
    const g = org[n];
    if (!(g?.['x-adds-to'] as string[] | undefined)?.includes(target)) throw new Error(`조각 org ${n} x-adds-to ${target} 없음`);
    fc[target] = { ...fc[target]!, properties: { ...(fc[target]!.properties as Json), ...(g!.properties as Json) } };
  }
}
// 후보 조각이 신청 본문에 더한 선택 칸(x-adds-to — candLinks, T-P3-202a)은 앱 문서에만 옮겨져 있다
{
  const add = (read('../../../../packages/api-client/contract/fragments/candidates.openapi.json').components as { schemas: Record<string, Json> }).schemas.ApprovalCreateCandFields!.properties as Json;
  const create = (fragment.components as { schemas: Record<string, Json> }).schemas.ApprovalCreate!;
  create.properties = { ...(create.properties as Json), ...add };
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
/** DictKind만 설명 글자를 빼고 비교(dict 조각과 같은 이름 · 설명만 다름 — 문서에는 dict 조각 것) */
const noDesc = (n: string, s: Json | undefined) => (n === 'DictKind' && s ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'description')) : s);
/** 분류 사용 중지의 사유(T-P3-302) — domain-groups 조각 ApprovalClassRetire.why ‘결재 상세에 보인다’. 앱 문서의 결재 항목에만 선택 칸으로 더해져 있다 */
const withClassWhy = (n: string, s: Json | undefined): Json | undefined =>
  (n === 'ApprovalItem' && s ? { ...s, properties: { ...(s.properties as Json), why: { type: 'string', description: expect.any(String) } } } : s);
const okStatus =(op: Json) => (Object.keys(op.responses as Json).find((s) => s.startsWith('2'))!);
const okSchema = (op: Json) => ((op.responses as Record<string, Json>)[okStatus(op)]!.content as Record<string, Json>)['application/json']!.schema;
const bodySchema = (op: Json) => ((op.requestBody as Json | undefined)?.content as Record<string, Json> | undefined)?.['application/json']?.schema;

const ALL_OPS = Object.entries(paths(fragment)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
/**
 * 조각에는 있지만 앱이 아직 구현하지 않은 operation(T-P2-G6F15 계약 — 의견 남기기, BE 구현은 뒤따르는 작업).
 * 구현해 문서에 실리면 아래 ‘아직 문서에 없다’ 단언이 깨진다 — 그때 이 목록에서 빼고 9개 목록에 더한다(그러면 x-errors · 매개변수 · 스키마 대조가 함께 돈다).
 */
const PENDING_OPS: string[] = []; // T-P2-G6F16 — 의견 남기기를 구현해 문서에 실었다
const OPS = ALL_OPS.filter((o) => !PENDING_OPS.includes(String(o.op.operationId)));
const got = (o: { path: string; method: string }) => paths(exported)[o.path]?.[o.method];

describe('[T-P2-202] approvals 계약 조각 ↔ 내보낸 OpenAPI 문서', () => {
  it('[F-690][F-828] 조각의 operation 12개(실행 취소 · 반려 표시 재검사 포함)가 같은 경로 · 메서드 · operationId · x-perm으로 문서에 있다', () => {
    expect(OPS.map((o) => o.op.operationId)).toEqual([
      'approvalsCreate', 'approvalsList', 'approvalsGet', 'approvalsApprove', 'approvalsReject', 'approvalsRejectItems', 'approvalsWithdraw', 'approvalsComment',
      'approvalsGetPolicy', 'approvalsUpdatePolicy', 'approvalsUndo', 'approvalsRecheck',
    ]);
    expect(ALL_OPS.map((o) => String(o.op.operationId)).filter((id) => !OPS.some((o) => o.op.operationId === id))).toEqual(PENDING_OPS);
    for (const o of OPS) {
      const g = got(o);
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toEqual(o.op['x-perm']);
    }
  });

  it('[BH-approvals-090] 조각에만 있는 operation이 없다(의견 남기기 구현 — T-P2-G6F16) · 응답 스키마(이력 행) · 본문 스키마가 문서와 같은 모양', () => {
    for (const o of ALL_OPS.filter((x) => PENDING_OPS.includes(String(x.op.operationId)))) expect(got(o), String(o.op.operationId)).toBeUndefined();
    expect(PENDING_OPS).toEqual([]);
    expect(comps(exported).schemas.ApprovalHistoryEntry).toEqual(comps(fragment).schemas.ApprovalHistoryEntry);
    expect(comps(exported).schemas.ApprovalCommentBody).toEqual(comps(fragment).schemas.ApprovalCommentBody);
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
      for (const n of names) expect(noDesc(n, comps(exported).schemas[n]), n).toEqual(noDesc(n, withClassWhy(n, comps(fragment).schemas[n])));
    }
  });
});
