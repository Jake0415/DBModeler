import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  ADMIN_REQUEST_DENY, ADMIN_REQUEST_KINDS, ADMIN_REQUEST_STATUSES, DICT_BATCH_DESC_APPEND, DICT_BATCH_RECHECK_MAX, ORG_INFO_LIMITS, PROFILE_REQUEST_LIMITS, PROJECT_CLOSE_CONFLICTS,
  PROJECT_KINDS, PROJECT_LIMITS, ROLES,
} from '@neodb/domain';
import { PERM_IDS } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { DEFAULT_INPUT, PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P4-101 org 계약 조각(새) + 사전 일괄 · 결재 정책 · 시스템 조각 보강 — F-322 · F-779 · F-1315 · F-1324 · BH-excel-import-123 · MD-43(domain).
 * 행 구현은 102(BE) · 103 ~ 107(FE)이 한다. 여기서는 계약 모양 · 권한 · 오류 · 예시만 본다.
 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: unknown }> };
type Op = { operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; description: string; parameters?: Array<{ $ref?: string }>; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media> }> };
type Schema = Json & { properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; items?: Schema; maxItems?: number; maxLength?: number; 'x-adds-to'?: string[] };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (n: string) => JSON.parse(readFileSync(file(n), 'utf8')) as Doc;
const ORG = load('org');
const S = ORG.components.schemas;
const opsOf = (d: Doc) => Object.fromEntries(Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => [op.operationId, { ...op, at: `${m.toUpperCase()} ${path}` }])));
const ops = opsOf(ORG);

const ajvFor = (d: Doc) => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (schema: Json, v: unknown): unknown => {
    const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
    return (fn(v) as boolean) ? null : fn.errors;
  };
};
const errors = ajvFor(ORG);

async function check(path: string, open: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([path], { openOperationsFile: resolve(PACKAGE_ROOT, open) });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

describe('T-P4-101 org 계약 조각 — 계약 검사 · 경로 · 권한', () => {
  it('계약 검사를 통과한다 — 세션 전용 7개(T-P4-201 역할 변경 요청 3개 더함)는 조각 허용 목록(fixtures/org.open-operations.json)으로', async () => {
    const r = await check(file('org'), 'test/fixtures/org.open-operations.json');
    expect(r.out).toContain('계약 검사 통과 — operation 21개');
    expect(r.code).toBe(0);
  });
  it('[D-017] 권한 — 확인 · 거절은 admin.confirm · users(종류별로 서비스가 다시 판정), 사업은 settings · 종료는 users, 세션 전용은 자기 자신 대상만(경로에 id 없음)', () => {
    expect(Object.values(ops).map((o) => [o.at, o['x-perm']])).toEqual([
      ['GET /api/v1/org/info', 'dict.view'],
      ['PUT /api/v1/org/info', 'settings'],
      ['GET /api/v1/projects', ['settings', 'users']],
      ['POST /api/v1/projects', 'settings'],
      ['PATCH /api/v1/projects/{id}', 'settings'],
      ['GET /api/v1/projects/{id}/close-plan', 'users'],
      ['POST /api/v1/projects/{id}/close', 'users'],
      ['GET /api/v1/admin-requests', ['admin.confirm', 'users', 'settings']],
      ['GET /api/v1/admin-requests/{id}', ['admin.confirm', 'users', 'settings']],
      ['POST /api/v1/admin-requests/{id}/confirm', ['admin.confirm', 'users']],
      ['POST /api/v1/admin-requests/{id}/reject', ['admin.confirm', 'users']],
      ['POST /api/v1/admin-requests/{id}/withdraw', ['settings', 'users']],
      ['POST /api/v1/role-impact', 'users'],
      ['GET /api/v1/me/admin-requests', '@session'],
      ['GET /api/v1/me/profile-request', '@session'],
      ['POST /api/v1/me/profile-request', '@session'],
      ['POST /api/v1/me/profile-request/withdraw', '@session'],
      // T-P4-201 — 역할 · 시스템 변경 요청(F-1260) · 사업 기간 변경 미리보기(F-1365)
      ['GET /api/v1/me/role-request', '@session'],
      ['POST /api/v1/me/role-request', '@session'],
      ['POST /api/v1/me/role-request/withdraw', '@session'],
      ['GET /api/v1/projects/{id}/period-plan', 'settings'],
    ]);
    for (const o of Object.values(ops)) for (const p of [o['x-perm']].flat()) if (!p.startsWith('@')) expect(PERM_IDS as readonly string[]).toContain(p);
    for (const o of Object.values(ops).filter((x) => x['x-perm'] === '@session')) expect(o.at).not.toMatch(/\{/);
    // 상태를 바꾸는 요청은 If-Match, 만드는 요청은 Idempotency-Key
    for (const id of ['orgConfirmAdminRequest', 'orgRejectAdminRequest', 'orgWithdrawAdminRequest', 'orgWithdrawMyProfileRequest', 'orgCloseProject', 'orgUpdateProject', 'orgUpdateInfo']) expect(ops[id]!.parameters!.map((p) => p.$ref), id).toContain('#/components/parameters/IfMatch');
    for (const id of ['orgCreateProject', 'orgCloseProject', 'orgCreateMyProfileRequest']) expect(ops[id]!.parameters!.map((p) => p.$ref), id).toContain('#/components/parameters/IdempotencyKey');
  });
  it('[BH-approvals-150][TP4101-01] 신청자 · 받는 사람 확인 불가 = 403 FORBIDDEN detail.reason, 이미 처리됨 = 409 CONFLICT_STATE already_decided, 시작 값 바뀜 = stale 저장 + 감사 뒤 409 CONFLICT_STATE stale', () => {
    const c = ops.orgConfirmAdminRequest!;
    expect(c['x-errors']).toEqual(expect.arrayContaining(['FORBIDDEN', 'CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'NOT_FOUND']));
    const f = c.responses['403']!.content!['application/json']!.examples!;
    expect(f.selfRequest!.value).toMatchObject({ code: 'FORBIDDEN', detail: { reason: 'self_request' } });
    expect(f.selfTarget!.value).toMatchObject({ code: 'FORBIDDEN', detail: { reason: 'self_target' } });
    expect(c.responses['409']!.content!['application/json']!.examples!.alreadyDecided!.value).toMatchObject({ detail: { reason: 'already_decided', status: 'expired' } });
    expect(c.responses['409']!.content!['application/json']!.examples!.stale!.value).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'stale', status: 'stale' } });
    expect(c.description).toMatch(/adminRequestStale.*stale.*감사.*409 CONFLICT_STATE\(detail \{ reason: stale/);
    expect(c.description).not.toMatch(/applied false/);
    expect(c.responses['200']!.description).not.toMatch(/stale/);
    expect(S.AdminRequestDecision!.required).toEqual(['request', 'applied']);
  });
  it('[TP4101-06] If-Match 필수 operation은 x-errors · 400 예시에 VALIDATION_REQUIRED_INPUT(field If-Match)를 함께 선언한다', () => {
    const withIfMatch = Object.values(ops).filter((o) => (o.parameters ?? []).some((p) => p.$ref === '#/components/parameters/IfMatch'));
    expect(withIfMatch.map((o) => o.operationId).sort()).toEqual(['orgCloseProject', 'orgConfirmAdminRequest', 'orgRejectAdminRequest', 'orgUpdateInfo', 'orgUpdateProject', 'orgWithdrawAdminRequest', 'orgWithdrawMyProfileRequest', 'orgWithdrawMyRoleRequest']);
    for (const o of withIfMatch) {
      expect(o['x-errors'], o.operationId).toContain('VALIDATION_REQUIRED_INPUT');
      const ex = Object.values(o.responses['400']?.content?.['application/json']?.examples ?? {}).map((x) => x.value as { code: string; field?: string });
      expect(ex, o.operationId).toContainEqual(expect.objectContaining({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' }));
    }
  });
  it('[TP4101-02][F11-05] 내 이름 · 부서 요청 취소 — 요청 id(쿼리 requestId)와 If-Match(rev)를 함께, 다른 요청이면 409 CONFLICT_STATE request_changed', () => {
    const w = ops.orgWithdrawMyProfileRequest!;
    expect(w.parameters!.map((p) => p.$ref)).toEqual(expect.arrayContaining(['#/components/parameters/ProfileRequestId', '#/components/parameters/IfMatch']));
    const P = (ORG.components as unknown as { parameters: Record<string, Json> }).parameters.ProfileRequestId!;
    expect(P).toMatchObject({ name: 'requestId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } });
    expect(w.description).toMatch(/profileWithdrawCheck/);
    expect(w.responses['409']!.content!['application/json']!.examples!.requestChanged!.value).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'request_changed' } });
    const ex = Object.values(w.responses['400']!.content!['application/json']!.examples!).map((x) => x.value as { code: string; field?: string });
    expect(ex).toContainEqual(expect.objectContaining({ code: 'VALIDATION_REQUIRED_INPUT', field: 'requestId' }));
  });
  it('[TP4101-03] approvalsUpdatePolicy — 본문(finalDict · selfAppr)을 지금 정책에 덮어써 판정(rules policyUpdateLoosening)', () => {
    const A = opsOf(load('approvals')).approvalsUpdatePolicy!;
    expect(A.description).toMatch(/policyUpdateLoosening\(지금 정책, 본문\)/);
    expect(A.description).not.toMatch(/policyLoosening\(지금 정책, 본문\)/);
  });
  it('예시가 스키마에 맞는다(요청 · 응답)', () => {
    let n = 0;
    for (const o of Object.values(ops)) {
      for (const m of Object.values(o.requestBody?.content ?? {})) if (m.example !== undefined) { n++; expect(errors(m.schema, m.example), `${o.operationId} 요청`).toBeNull(); }
      for (const [st, r] of Object.entries(o.responses)) for (const m of Object.values(r.content ?? {})) {
        for (const v of [...(m.example !== undefined ? [m.example] : []), ...Object.values(m.examples ?? {}).map((x) => x.value)]) { n++; expect(errors(m.schema, v), `${o.operationId} ${st}`).toBeNull(); }
      }
    }
    expect(n).toBeGreaterThan(80);
  });
});

describe('T-P4-101 org 값 목록 · 상한이 domain · rules와 같다', () => {
  it('종류 · 상태 · 확인 불가 이유 · 사업 구분 · 역할', () => {
    expect(S.AdminRequest!.properties!.kind!.enum).toEqual([...ADMIN_REQUEST_KINDS]);
    expect(S.AdminRequest!.properties!.status!.enum).toEqual([...ADMIN_REQUEST_STATUSES]);
    expect(S.AdminRequest!.properties!.deny!.enum).toEqual([...ADMIN_REQUEST_DENY, null]);
    expect(S.Project!.properties!.kind!.enum).toEqual([...PROJECT_KINDS]);
    expect(S.Role!.enum).toEqual([...ROLES]);
    expect(S.ProfileRequestBody!.properties!.name!.maxLength).toBe(PROFILE_REQUEST_LIMITS.name);
    expect(S.ProfileRequestBody!.properties!.org!.maxLength).toBe(PROFILE_REQUEST_LIMITS.org);
    expect(S.OrgInfoBody!.properties!.name!.maxLength).toBe(ORG_INFO_LIMITS.name);
    expect(S.OrgInfoBody!.properties!.dictName!.maxLength).toBe(ORG_INFO_LIMITS.dictName);
    expect(S.ProjectCreate!.properties!.name!.maxLength).toBe(PROJECT_LIMITS.name);
    expect(S.ProjectCreate!.properties!.systems!.maxItems).toBe(PROJECT_LIMITS.systems);
    // 사업 종료 충돌 이유는 설명에 모두 · 예시는 그 안에서
    const close = ops.orgCloseProject!;
    expect(close.description).toContain('PROJECT_CLOSE_CONFLICTS');
    for (const ex of Object.values(close.responses['409']!.content!['application/json']!.examples!)) {
      const d = (ex.value as { detail?: { reason?: string } }).detail;
      if (d?.reason && ex.value && (ex.value as { code: string }).code === 'CONFLICT_STATE') expect(PROJECT_CLOSE_CONFLICTS as readonly string[]).toContain(d.reason);
    }
  });
  it('[D-017] 저장 응답에 더하는 칸 — 대상 조각 · 앱 문서의 스키마가 있다(x-adds-to)', () => {
    const real = JSON.parse(readFileSync(DEFAULT_INPUT, 'utf8')) as Doc;
    for (const n of ['PendingAdminRequest', 'UserPendingRoles']) {
      for (const t of S[n]!['x-adds-to']!) {
        const [f, ptr] = t.split('#') as [string, string];
        const d = f === 'openapi.json' ? real : load(f.replace('.openapi.json', ''));
        const name = ptr.split('/').pop()!;
        expect(d.components.schemas[name], t).toBeDefined();
      }
    }
    expect(errors(S.PendingAdminRequest!, null)).toBeNull();
    expect(errors(S.PendingAdminRequest!, { id: '6f1c2b8e-3d4a-4e5f-9a0b-1c2d3e4f5a6b', no: 'AR-001', kind: 'policy_loosen', until: '2026-12-20T00:00:00Z' })).toBeNull();
    expect(errors(S.PendingAdminRequest!, { id: '6f1c2b8e-3d4a-4e5f-9a0b-1c2d3e4f5a6b', no: 'AR-001', kind: 'profile', until: '2026-12-20T00:00:00Z' })).not.toBeNull();
  });
});

describe('T-P4-101 이미 있는 조각 보강', () => {
  it('[F-322] catalogUpdateSystem — 모델 확정 최종 승인 끄기는 확인 요청(why), 확인할 사람이 없으면 409 CONFLICT_STATE no_confirmer', () => {
    const c = opsOf(load('catalog')).catalogUpdateSystem!;
    expect(c['x-errors']).toContain('CONFLICT_STATE');
    expect(c.description).toMatch(/policyLoosening.*no_confirmer.*pending_exists/);
    expect(c.responses['409']!.content!['application/json']!.examples!.noConfirmer!.value).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'no_confirmer' } });
    expect(load('catalog').components.schemas.SystemUpdate!.properties!.why).toMatchObject({ type: 'string', minLength: 1, maxLength: 1000 });
  });
  it('[F-779] 기관 정보 저장 operation — 기관명 · 기관 사전 이름만(SMTP 칸은 301)', () => {
    expect(Object.keys(S.OrgInfoBody!.properties!)).toEqual(['name', 'dictName']);
    expect(ops.orgUpdateInfo!['x-perm']).toBe('settings');
    expect(ops.orgUpdateInfo!.description).toContain('T-P4-301');
  });
  it('[BH-excel-import-033][F-1315] DictBatchMapping.overrides — 예약 값 @desc+(설명에 덧붙이기), 열 상태 append', () => {
    const D = load('dict-batch');
    const ov = D.components.schemas.DictBatchMapping!.properties!.overrides!;
    expect(ov.description).toContain(`"${DICT_BATCH_DESC_APPEND}"`);
    expect(ajvFor(D)(D.components.schemas.DictBatchMapping!, { overrides: { 4: DICT_BATCH_DESC_APPEND, 5: null } })).toBeNull();
    expect(D.components.schemas.HeaderColumn!.properties!.status!.enum).toEqual(['auto', 'override', 'ignored', 'duplicate', 'append']);
  });
  it('[BH-excel-import-123] 결재 재검사에서 막힐 항목 — 409 CONFLICT_STATE detail DictBatchRecheckBlocked(행은 오류로 저장됨)', () => {
    const D = load('dict-batch');
    const s = opsOf(D).dictBatchesSubmit!;
    expect(s.description).toMatch(/recheck_blocked.*dictBatchRecheckToast/);
    const ex = s.responses['409']!.content!['application/json']!.examples!.recheckBlocked!.value as { code: string; detail: unknown };
    expect(ex.code).toBe('CONFLICT_STATE');
    expect(ajvFor(D)(D.components.schemas.DictBatchRecheckBlocked!, ex.detail)).toBeNull();
    expect(D.components.schemas.DictBatchRecheckBlocked!.properties!.items!.maxItems).toBe(DICT_BATCH_RECHECK_MAX);
    expect(ajvFor(D)(D.components.schemas.DictBatchRecheckBlocked!, { reason: 'other', count: 1, items: [], rows: [], rowCount: 0 })).not.toBeNull();
    // [TP4101-07] 항목은 count, 행은 rowCount — 잘린 배열 길이가 아니라 전체 수
    expect(D.components.schemas.DictBatchRecheckBlocked!.required).toEqual(['reason', 'count', 'items', 'rows', 'rowCount']);
    expect(D.components.schemas.DictBatchRecheckBlocked!.properties!.rows!.maxItems).toBe(DICT_BATCH_RECHECK_MAX);
    expect(ajvFor(D)(D.components.schemas.DictBatchRecheckBlocked!, { reason: 'recheck_blocked', count: 1, items: [{ name: 'a', problems: ['p'] }], rows: [1] })).not.toBeNull();
  });
  it('[BH-excel-import-087][BH-excel-import-088][F-1324] DictBatchEdit.itemId(null = 새 항목으로 · 문자열 = 기존 항목 변경으로) · DictBatchRow.dupOf(선택 칸)', () => {
    const D = load('dict-batch');
    const v = ajvFor(D);
    for (const ok of [{ n: 3, itemId: null }, { n: 3, itemId: 'W-0102' }, { n: 3 }]) expect(v(D.components.schemas.DictBatchEdit!, ok)).toBeNull();
    expect(v(D.components.schemas.DictBatchEdit!, { n: 3, itemId: '' })).not.toBeNull();
    expect(D.components.schemas.DictBatchRow!.properties!.dupOf).toMatchObject({ type: ['string', 'null'] });
    expect(D.components.schemas.DictBatchRow!.required).not.toContain('dupOf');
  });
  it('[BH-import-excel-089][F-1324] 사전 준비도 operation — dict.view, { words, wordsOrg, terms, termsOrg, pendAdds }, pendAdds는 열람 범위 안', () => {
    const D = load('dict-batch');
    const r = opsOf(D).dictReadinessGet!;
    expect(r.at).toBe('GET /api/v1/dict-readiness');
    expect(r['x-perm']).toBe('dict.view');
    expect(r.description).toContain('canUserSeeDoc');
    expect(D.components.schemas.DictReadiness!.required).toEqual(['words', 'wordsOrg', 'terms', 'termsOrg', 'pendAdds']);
    expect(ajvFor(D)(D.components.schemas.DictReadiness!, r.responses['200']!.content!['application/json']!.example)).toBeNull();
  });
});
