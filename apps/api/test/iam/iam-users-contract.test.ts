import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from '../../src/openapi/document.js';
import { IAM_USERS_OPS, IAM_USERS_PARAMS, IAM_USERS_SCHEMAS } from '../../src/iam/iam-users-contract.js';
import { HOME_OPS, HOME_SCHEMAS } from '../../src/home/home-contract.js';

/*
 * T-P5-002 — 계약 조각 iam-users.openapi.json · home.openapi.json(T-P5-001) ↔ 앱이 만든 OpenAPI 문서(메모리 buildOpenApiDocument).
 * operationId · x-perm · x-errors · 매개변수 · 요청 본문 · 성공 상태 · 성공 응답 스키마와 거기서 닿는 스키마 전부 · x-adds-to 칸(계정 · 등록 · 수정 · 결과 ·
 * 관리 요청 목록 · 감사 목록 질의 · 후보 · 결재 정책) · 홈 세션 전용 허용 목록(open-operations.json — 조각 시험용 목록과 같은 줄).
 */
type Json = Record<string, unknown>;
const read = (rel: string) => JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8')) as Json;
const FRAG = '../../../../packages/api-client/contract/fragments/';
const iam = read(`${FRAG}iam-users.openapi.json`);
const home = read(`${FRAG}home.openapi.json`);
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
const opsOf = (f: Json) => Object.entries(paths(f)).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ path, method, op })));
const OPS = [...opsOf(iam).map((o) => ({ ...o, frag: iam })), ...opsOf(home).map((o) => ({ ...o, frag: home }))];
const prop = (schema: string, k: string) => (comps(doc).schemas[schema]!.properties as Json)[k];

describe('[T-P5-002] iam-users · home 계약 조각 ↔ 앱 OpenAPI 문서', () => {
  it('[BH-settings-130][BH-settings-079][BH-settings-128][BH-settings-129] 조각 operation 6개가 같은 경로 · 메서드 · operationId · x-perm으로 있다', () => {
    expect(OPS).toHaveLength(6);
    for (const o of OPS) {
      const g = paths(doc)[o.path]?.[o.method];
      expect(g, `${o.method} ${o.path}`).toBeDefined();
      expect(g!.operationId).toBe(o.op.operationId);
      expect(g!['x-perm']).toEqual(o.op['x-perm']);
    }
  });

  it('x-errors 집합 · 매개변수(행위자 헤더 포함)가 같다', () => {
    for (const o of OPS) {
      const g = paths(doc)[o.path]![o.method]!;
      expect([...(g['x-errors'] as string[])].sort(), String(o.op.operationId)).toEqual([...(o.op['x-errors'] as string[])].sort());
      expect(params(doc, g), String(o.op.operationId)).toEqual(params(o.frag, o.op));
    }
  });

  it('성공 상태 · 요청 본문 · 성공 응답 스키마와 닿는 스키마 전부가 같다', () => {
    for (const o of OPS) {
      const g = paths(doc)[o.path]![o.method]!;
      expect(okStatus(g), String(o.op.operationId)).toBe(okStatus(o.op));
      expect(okSchema(g), String(o.op.operationId)).toEqual(okSchema(o.op));
      expect(body(g), String(o.op.operationId)).toEqual(body(o.op));
      for (const n of reachable(o.frag, [okSchema(o.op), body(o.op)])) expect(comps(doc).schemas[n], n).toEqual(comps(o.frag).schemas[n]);
    }
  });

  it('[BH-settings-118][BH-settings-137] x-adds-to — UserStopInfo(필수) · RiskyWhy(선택) · RoleRequestDone(필수)가 가리킨 스키마에 같은 정의로 있다', () => {
    const f = comps(iam).schemas;
    for (const k of ['stopWhy', 'stoppedAt', 'stoppedBy']) {
      expect(prop('UserItem', k), k).toEqual((f.UserStopInfo!.properties as Json)[k]);
      expect(comps(doc).schemas.UserItem!.required as string[]).toContain(k);
    }
    for (const n of ['CreateUserRequest', 'UpdateUserRequest']) {
      expect(prop(n, 'riskyWhy'), n).toEqual((f.RiskyWhy!.properties as Json).riskyWhy);
      expect((comps(doc).schemas[n]!.required as string[] | undefined) ?? []).not.toContain('riskyWhy');
    }
    expect(prop('UpdateUserResult', 'roleRequestDone')).toEqual((f.RoleRequestDone!.properties as Json).roleRequestDone);
    expect(comps(doc).schemas.UpdateUserResult!.required as string[]).toContain('roleRequestDone');
  });

  it('[F-1575][TP5002-06] x-adds-to — DictBatchOverlap(선택)이 엑셀 일괄 신청 409 DICT_BATCH_CHANGED detail에 같은 정의로 연결된다(생성 타입으로 detail.overlap)', () => {
    const f = comps(iam).schemas.DictBatchOverlap!;
    expect(f['x-adds-to']).toEqual(['dict-batch.openapi.json#/paths/~1api~1v1~1dict-batches~1{id}~1submit/post']);
    // detail 스키마에 overlap 칸 — 조각 정의 그대로, 필수 아님(기준 · 보정 세대가 바뀐 409에는 없다)
    expect(prop('DictBatchChangedDetail', 'overlap')).toEqual((f.properties as Json).overlap);
    expect(comps(doc).schemas.DictBatchChangedDetail!.required as string[]).not.toContain('overlap');
    // 신청 409 응답 스키마가 DICT_BATCH_CHANGED 오류(detail = DictBatchChangedDetail)를 가리킨다
    const res = (paths(doc)['/api/v1/dict-batches/{id}/submit']!.post!.responses as Json)['409'] as Json;
    const sch = ((res.content as Json)['application/json'] as Json).schema as Json;
    expect(sch).toEqual({ $ref: '#/components/schemas/DictBatchSubmitConflict' });
    const branches = (comps(doc).schemas.DictBatchSubmitConflict!.oneOf as Json[]).map((x) => x.$ref);
    expect(branches).toEqual(['#/components/schemas/DictBatchChangedError', '#/components/schemas/SessionActorMismatchError', '#/components/schemas/DictBatchSubmitOtherConflict']);
    // 분기는 code로 겹치지 않는다 — 409 x-errors 전부가 꼭 한 분기에
    const codesOf = (n: string) => { const c = (comps(doc).schemas[n]!.properties as Json).code as Json; return (c.const ? [c.const] : c.enum) as string[]; };
    const c409 = (paths(doc)['/api/v1/dict-batches/{id}/submit']!.post!['x-errors'] as string[]).filter((c) => ['DICT_BATCH_CHANGED', 'SESSION_ACTOR_MISMATCH', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE'].includes(c));
    expect([...codesOf('DictBatchChangedError'), ...codesOf('SessionActorMismatchError'), ...codesOf('DictBatchSubmitOtherConflict')].sort()).toEqual([...c409].sort());
    const err = comps(doc).schemas.DictBatchChangedError!;
    expect((err.properties as Json).code).toEqual({ type: 'string', const: 'DICT_BATCH_CHANGED' });
    expect((err.properties as Json).detail).toEqual({ $ref: '#/components/schemas/DictBatchChangedDetail' });
    expect(err.required).toEqual(['code', 'message', 'detail']);
    // 409 오류 목록(x-errors)은 그대로 — DICT_BATCH_CHANGED가 들어 있다
    expect(paths(doc)['/api/v1/dict-batches/{id}/submit']!.post!['x-errors']).toContain('DICT_BATCH_CHANGED');
  });

  it('[BH-settings-121][BH-settings-122][F-1529][F-1531] x-adds-to — 관리 요청 목록 kind · target, 거절 본문 anyOf, 감사 목록 · 내보내기 act · target, Candidate.mine(필수)', () => {
    const fp = comps(iam).parameters!;
    const strip = (p: Json) => { const { 'x-adds-to': _x, ...rest } = p; return { name: rest.name, in: rest.in, required: rest.required ?? false, schema: rest.schema }; };
    const q = (path: string) => params(doc, paths(doc)[path]!.get!);
    for (const k of ['AdminRequestTarget', 'AdminRequestKind']) expect(q('/api/v1/admin-requests'), k).toContainEqual(strip(fp[k]!));
    for (const path of ['/api/v1/audit/events', '/api/v1/audit/events/export']) for (const k of ['AuditAct', 'AuditTarget']) expect(q(path), `${path} ${k}`).toContainEqual(strip(fp[k]!));
    const rej = body(paths(doc)['/api/v1/admin-requests/{id}/reject']!.post!) as Json;
    expect(rej).toEqual({ anyOf: [{ $ref: '#/components/schemas/AdminRequestRejectBody' }, { $ref: '#/components/schemas/RoleChangeRejectBody' }] });
    expect(comps(doc).schemas.RoleChangeRejectBody).toEqual(comps(iam).schemas.RoleChangeRejectBody);
    expect(prop('Candidate', 'mine')).toEqual((comps(iam).schemas.CandidateMine!.properties as Json).mine);
    expect(comps(doc).schemas.Candidate!.required as string[]).toContain('mine');
    expect((comps(doc).schemas.CandidateDetail!.properties as Json).mine).toBeUndefined();
  });

  it('앱 계약 사본(iam-users-contract.ts · home-contract.ts)이 조각과 같다 — 스키마(ApiError 제외) · operation 요약 · 설명 · x-errors', () => {
    for (const [frag, schemas, ops] of [[iam, IAM_USERS_SCHEMAS, IAM_USERS_OPS], [home, HOME_SCHEMAS, HOME_OPS]] as const) {
      const { ApiError: _drop, ...want } = comps(frag).schemas;
      expect(schemas).toEqual(want);
      if (frag === iam) { const { ActorId: _a, ...p } = comps(iam).parameters!; expect(IAM_USERS_PARAMS).toEqual(p); }
      for (const o of opsOf(frag)) {
        const c = (ops as Record<string, { path: string; method: string; summary: string; description: string; perm: unknown; errors: unknown }>)[String(o.op.operationId)];
        expect(c, String(o.op.operationId)).toBeDefined();
        expect({ path: c!.path, method: c!.method, summary: c!.summary, description: c!.description, perm: c!.perm, errors: c!.errors })
          .toEqual({ path: o.path, method: o.method, summary: o.op.summary, description: o.op.description, perm: o.op['x-perm'], errors: o.op['x-errors'] });
      }
    }
  });

  it('[BH-home-004] 홈 집계는 세션 전용 — open-operations.json에 조각 시험용 목록과 같은 줄로 있다(C10)', () => {
    const open = (read('../../../../packages/api-client/contract/open-operations.json').operations as Json[]);
    const want = (read('../../../../packages/api-client/test/fixtures/home.open-operations.json').operations as Json[]);
    expect(want).toHaveLength(1);
    for (const w of want) expect(open.find((x) => x.operationId === w.operationId), String(w.operationId)).toEqual(w);
    const ids = open.map((x) => String(x.operationId));
    expect(ids).toEqual([...ids].sort());
  });
});
