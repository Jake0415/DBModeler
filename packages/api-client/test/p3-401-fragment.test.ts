import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  ERROR_CODES, TYPE_ARGS, TYPE_CONFLICTS, TYPE_CONFLICT_MSG, TYPE_KINDS, TYPE_LIMITS, TYPE_LOG_ACTS, TYPE_REQUEST_STATES, checkTypeCreateBody, checkTypeImpactBody, checkTypeMoveBody, checkTypeRequestBody, checkTypeStatusBody,
  checkTypeUpdateBody, checkTypeWhyBody, httpStatusOf,
} from '@neodb/domain';
import { PERM_IDS, PERMS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/** T-P3-401 — 데이터 타입 · 타입 요청(datatypes) 계약 조각 + 화면 사건 감사의 양식 내려받기. 서버 402 · 화면 403이 이어받는다 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: unknown }> };
type Op = {
  operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; parameters?: Array<{ $ref?: string }>;
  requestBody?: { content: Record<string, Media> }; responses: Record<string, { content: Record<string, Media>; headers?: Json }>;
};
type Schema = Json & { properties?: Record<string, Schema>; enum?: unknown[]; items?: Schema; maxItems?: number };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const D = load('datatypes');
const ALL = Object.entries(D.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => ({ path, m, op })));
const opOf = (id: string) => ALL.find((x) => x.op.operationId === id)!.op;
const refs = (op: Op) => (op.parameters ?? []).map((p) => p.$ref!.split('/').pop()!);
const bodies = (m: Media): unknown[] => [...(m.example !== undefined ? [m.example] : []), ...Object.values(m.examples ?? {}).map((x) => x.value)];

function validator(d: Doc) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (schema: Json, v: unknown): true | string => {
    const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
    return (fn(v) as boolean) ? true : JSON.stringify(fn.errors);
  };
}
const valid = validator(D);

describe('T-P3-401 데이터 타입 계약 조각', () => {
  it.each([['datatypes', 13], ['client-audit', 1]] as const)('%s 조각이 계약 검사를 통과한다 — 공개 · 세션 전용 operation 없음', async (name, n) => {
    const out: string[] = [];
    const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
    const code = await checkMain([file(name)], { openOperationsFile: resolve(PACKAGE_ROOT, 'test/fixtures/empty.open-operations.json') });
    l.mockRestore();
    e.mockRestore();
    expect(out.join('\n')).toContain(`계약 검사 통과 — operation ${n}개`);
    expect(code).toBe(0);
  });

  it('권한 — 보기는 로그인한 모두, 표준은 type.std, 등록은 type.add, 요청은 type.request. PERMS의 역할 · 범위는 그대로', () => {
    const edit = ['type.std', 'type.add'];
    expect(Object.fromEntries(ALL.map((x) => [x.op.operationId, x.op['x-perm']]))).toEqual({
      typesList: 'dict.view', typesGet: 'dict.view', typesListLog: 'dict.view', typesCreate: edit, typesUpdate: edit, typesMove: edit, typesSetStatus: edit, typesPreviewImpact: edit, typesPromote: 'type.std',
      typeRequestsList: ['type.request', 'type.add'], typeRequestsCreate: 'type.request', typeRequestsWithdraw: 'type.request', typeRequestsReject: 'type.add',
    });
    for (const x of ALL) for (const p of [x.op['x-perm']].flat()) expect(PERM_IDS as readonly string[]).toContain(p);
    expect(PERMS.filter((p) => p.id.startsWith('type.')).map((p) => [p.id, p.roles.join(), p.scope])).toEqual([['type.std', 'da', 'org'], ['type.add', 'da', 'org'], ['type.map', 'da', 'sys'], ['type.request', 'modeler', 'sys']]);
  });

  it('이미 있는 operation과 겹치지 않는다 — 시스템별 매핑은 catalog 조각의 것을 쓴다', () => {
    const catalog = Object.entries(load('catalog').paths).flatMap(([p, o]) => Object.entries(o).map(([m, op]) => ({ key: `${m} ${p}`, id: op.operationId })));
    for (const x of ALL) expect(catalog.some((c) => c.id === x.op.operationId || c.key === `${x.m} ${x.path}`), x.op.operationId).toBe(false);
    expect(catalog.map((c) => c.id)).toEqual(expect.arrayContaining(['typesGetSystemMap', 'typesUpdateSystemMap']));
  });

  it('모든 예시가 자기 스키마에 맞고, 오류 예시는 x-errors의 코드 · 그 상태이며 x-errors마다 예시가 있다', () => {
    for (const { op } of ALL) {
      for (const m of Object.values(op.requestBody?.content ?? {})) for (const b of bodies(m)) expect(valid(m.schema, b), `${op.operationId} 요청`).toBe(true);
      const seen = new Set<string>();
      for (const [st, r] of Object.entries(op.responses)) {
        const m = Object.values(r.content)[0]!;
        expect(bodies(m).length, `${op.operationId} ${st}`).toBeGreaterThan(0);
        for (const b of bodies(m)) {
          expect(valid(m.schema, b), `${op.operationId} ${st} ${JSON.stringify(b)}`).toBe(true);
          if (st.startsWith('2')) continue;
          const code = (b as Json).code as (typeof ERROR_CODES)[number];
          seen.add(code);
          expect(httpStatusOf(code), `${op.operationId} ${code}`).toBe(Number(st));
        }
      }
      expect([...seen].sort(), op.operationId).toEqual([...op['x-errors']].sort());
    }
  });

  it('잠금 · 멱등 — 있는 것을 바꾸면 If-Match, 새로 만들면 Idempotency-Key, 쓰기는 모두 행위자 확인', () => {
    const need = Object.fromEntries(ALL.filter((x) => x.m !== 'get').map((x) => [x.op.operationId, refs(x.op).filter((r) => ['IfMatch', 'IdempotencyKey', 'ActorId'].includes(r)).sort()]));
    const lock = ['ActorId', 'IfMatch'], make = ['ActorId', 'IdempotencyKey'];
    expect(need).toEqual({ typesCreate: make, typesUpdate: lock, typesMove: lock, typesPromote: lock, typesSetStatus: lock, typesPreviewImpact: ['ActorId'], typeRequestsCreate: make, typeRequestsReject: lock, typeRequestsWithdraw: lock });
    for (const x of ALL) if (refs(x.op).includes('IfMatch')) expect(x.op['x-errors'], x.op.operationId).toEqual(expect.arrayContaining(['CONFLICT_STALE_REVISION', 'VALIDATION_REQUIRED_INPUT', 'NOT_FOUND']));
    expect(Object.keys(opOf('typesGet').responses['200']!.headers ?? {})).toEqual(['ETag']);
  });

  it('요청 본문이 domain 파서와 같다 — 예시는 받고, 빈 본문 · 모르는 칸 · 빈 사유 · 형식 밖은 둘 다 거절', () => {
    const parse = { typesCreate: checkTypeCreateBody, typesUpdate: checkTypeUpdateBody, typesMove: checkTypeMoveBody, typesPromote: checkTypeMoveBody, typesSetStatus: checkTypeStatusBody, typesPreviewImpact: checkTypeImpactBody, typeRequestsCreate: checkTypeRequestBody, typeRequestsReject: checkTypeWhyBody };
    expect(Object.keys(parse).sort()).toEqual(ALL.filter((x) => x.op.requestBody).map((x) => x.op.operationId).sort());
    for (const [id, f] of Object.entries(parse)) {
      const m = opOf(id).requestBody!.content['application/json']!;
      for (const b of bodies(m)) expect(f(b).ok, id).toBe(true);
      const one = bodies(m)[0] as Json;
      const bad: unknown[] = [{}, null, { ...one, zz: 1 }];
      if ('why' in one) bad.push({ ...one, why: ' ' }, { ...one, why: 'x'.repeat(TYPE_LIMITS.why + 1) });
      if ('ab' in one) bad.push({ ...one, ab: 'js' });
      if ('to' in one) bad.push({ ...one, to: 'JSON' });
      if ('scope' in one) bad.push({ ...one, scope: 'erp' });
      if ('phys' in one && id !== 'typeRequestsCreate') bad.push({ ...one, phys: { DB2: 'X' } });
      for (const b of bad) {
        expect(valid(m.schema, b), `${id} ${JSON.stringify(b)}`).not.toBe(true);
        expect(f(b).ok, `${id} ${JSON.stringify(b)}`).toBe(false);
      }
    }
  });

  it('타입 요청을 닫는 등록 — 본 요청의 rev(requestRev)가 필수이고, 다르면 409 CONFLICT_STALE_REVISION', () => {
    const op = opOf('typesCreate'), m = op.requestBody!.content['application/json']!;
    const { requestId: _i, requestRev: _r, ...plain } = bodies(m)[0] as Json;
    const ID = 'TR-2026-0001';
    for (const ok of [plain, { ...plain, requestId: null, requestRev: null }, { ...plain, requestId: ID, requestRev: 3 }]) expect([valid(m.schema, ok), checkTypeCreateBody(ok).ok], JSON.stringify(ok)).toEqual([true, true]);
    for (const bad of [{ ...plain, requestId: ID }, { ...plain, requestId: ID, requestRev: null }, { ...plain, requestId: ID, requestRev: 0 }, { ...plain, requestRev: 1 }]) {
      expect(valid(m.schema, bad), JSON.stringify(bad)).not.toBe(true);
      expect(checkTypeCreateBody(bad)).toEqual({ ok: false, field: 'requestRev' });
    }
    expect(op['x-errors']).toContain('CONFLICT_STALE_REVISION');
    const ex = bodies(op.responses['409']!.content['application/json']!) as Array<{ code: string; detail: Json }>;
    expect(ex.filter((b) => b.code === 'CONFLICT_STALE_REVISION').map((b) => b.detail)).toEqual([{ rev: 3 }]);
    expect((op as unknown as { description: string }).description).toMatch(/requestRev.*같은 트랜잭션.*CONFLICT_STALE_REVISION/s);
  });

  it('값 목록 · 글자 수가 domain과 같고, 409 문구는 domain의 것이다', () => {
    const S = D.components.schemas;
    expect(S.TypeArg!.enum).toEqual(TYPE_ARGS);
    expect(S.TypeKind!.enum).toEqual(TYPE_KINDS);
    expect(S.TypeLogEntry!.properties!.act!.enum).toEqual(TYPE_LOG_ACTS);
    expect(S.TypeRequest!.properties!.state!.enum).toEqual(TYPE_REQUEST_STATES);
    expect(S.TypeStateConflict!.properties!.detail!.properties!.reason!.enum).toEqual(TYPE_CONFLICTS);
    expect([S.TypeDetail!.properties!.direct!.maxItems, S.TypeDetail!.properties!.log!.maxItems]).toEqual([TYPE_LIMITS.direct, TYPE_LIMITS.detailLog]);
    const used = new Set<string>();
    for (const { op } of ALL) for (const b of bodies(op.responses['409']?.content['application/json'] ?? ({} as Media)) as Array<{ code: string; message: string; detail?: { reason?: string } }>)
      if (b.code === 'CONFLICT_STATE') {
        const r = b.detail!.reason as (typeof TYPE_CONFLICTS)[number];
        used.add(r);
        expect(b.message).toBe(TYPE_CONFLICT_MSG[r]);
      }
    expect([...used].sort()).toEqual([...TYPE_CONFLICTS].sort()); // 안 쓰는 이유가 없다
  });

  it('[R-28] 쓰는 곳을 싣는 응답은 ‘일부만 셌다’를 함께 준다 — 409에는 수가 없다', () => {
    for (const s of ['TypeList', 'TypeDetail', 'TypeImpact']) expect(D.components.schemas[s]!.properties, s).toHaveProperty('partial');
    expect(Object.keys(D.components.schemas.TypeStateConflict!.properties!.detail!.properties!)).toEqual(['reason']);
  });

  it('화면 사건 감사 — 양식 내려받기는 시스템만 받는다(F-1135)', () => {
    const c = load('client-audit'), v = validator(c), schema = { $ref: '#/components/schemas/ClientAuditEvent' };
    const id = '2f6c1d1e-7b1a-4f0e-8d55-6a0f4f7a0c11', ok = { event: 'import.template_download', system: 'ERP' };
    expect(v(schema, ok)).toBe(true);
    for (const bad of [{ event: ok.event }, { ...ok, system: 'erp' }, { ...ok, areaId: id, ver: 1 }]) expect(v(schema, bad)).not.toBe(true);
    expect(v(schema, { event: 'model.discard_leave', areaId: id, ver: 1, unsaved: 0 })).toBe(true);
  });
});
