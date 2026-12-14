import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  ADMIN_REQUEST_KINDS, APPR_HIST_ACTS, DELEG_DENY, DELEG_DENY_TEXT, OPS_GOAL_LIMITS, PERM_TABLE_COLS, PERM_TABLE_NOTE, ROLE_CHANGE_ROLES, ROLE_CHANGE_WANTS,
  TEST_ACCOUNTS, parseDelegationBody, parseRoleChangeRequest,
} from '@neodb/domain';
import { actorOf, auditScopeOf, delegCandidates, matrixCtx, myPermTable, roleChangeOptions } from '@neodb/rules';
import { main as checkMain } from '../src/cli/check.js';
import { DEFAULT_INPUT, PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P4-201 위임 · 감리 · 마이페이지 계약 — iam-me 조각(새: 내 계정 · 권한표 · 결재 위임 + 감사 범위 칸) · org 조각 더함(역할 · 시스템 변경 요청 · 사업 기간 미리보기 · 운영 목표 칸) ·
 * approvals 조각 더함(이력 act handover · forName). 행 구현은 202(BE) · 203 ~ 206(FE) · 105(운영 목표 화면). 여기서는 모양 · 권한 · 오류 · 예시가 domain · rules와 맞는지 본다.
 */
type Json = Record<string, unknown>;
type Media = { schema: Json; example?: unknown; examples?: Record<string, { value: Json }> };
type Op = { operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; description: string; parameters?: Array<{ $ref?: string }>; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media> }> };
type Schema = Json & { properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; 'x-adds-to'?: string[]; oneOf?: Json[] };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema> } };
const load = (f: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, f), 'utf8')) as Doc;
const IAM = load('contract/fragments/iam-me.openapi.json');
const ORG = load('contract/fragments/org.openapi.json');
const APPR = load('contract/fragments/approvals.openapi.json');
const REAL = JSON.parse(readFileSync(DEFAULT_INPUT, 'utf8')) as Doc;
const opsOf = (d: Doc) => Object.fromEntries(Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => [op.operationId, { ...op, at: `${m.toUpperCase()} ${path}` }])));
const iamOps = opsOf(IAM);
const orgOps = opsOf(ORG);

const validator = (d: Doc, id: string) => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: id, components: d.components });
  return (name: string, v: unknown): boolean => ajv.validate({ $ref: `${id}#/components/schemas/${name}` }, v) as boolean;
};
const vIam = validator(IAM, 'iam');
const vOrg = validator(ORG, 'org');
const examples = (o: Op, st: string) => Object.values(o.responses[st]?.content?.['application/json']?.examples ?? {}).map((x) => x.value as { code: string; message: string; field?: string; detail?: { reason?: string } });

async function check(file: string, fixture: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([resolve(PACKAGE_ROOT, file)], { openOperationsFile: resolve(PACKAGE_ROOT, fixture) });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctx = matrixCtx(actors);
const me = (id: string) => actors.find((a) => a.id === id)!;

describe('T-P4-201 iam-me 조각 — 계약 검사 · 권한(새 권한 id 없음)', () => {
  it('계약 검사를 통과한다 — 세션 전용 5개는 조각 허용 목록(fixtures/iam-me.open-operations.json)으로', async () => {
    const r = await check('contract/fragments/iam-me.openapi.json', 'test/fixtures/iam-me.open-operations.json');
    expect(r.out).toContain('계약 검사 통과 — operation 11개'); // T-P4-203b가 6개 더함
    expect(r.code).toBe(0);
  });
  it('[BH-mypage-012][BH-mypage-014][BH-mypage-029] 모두 세션 사용자 자신 대상 — 경로 · 쿼리에 다른 사용자 id 없음, 쓰기는 행위자 헤더', () => {
    expect(Object.values(iamOps).map((o) => [o.at, o['x-perm']])).toEqual([
      ['GET /api/v1/me/account', '@session'],
      ['GET /api/v1/me/permissions', '@session'],
      ['GET /api/v1/me/delegation', '@session'],
      ['PUT /api/v1/me/delegation', '@session'],
      ['POST /api/v1/me/delegation/end', '@session'],
      // T-P4-203b(F-1441) — 내 연락처 · 표시 이름 · 이메일 중복 검사 · 세션 · 세션 로그아웃 · 최근 로그인
      ['GET /api/v1/me/profile', '@session'],
      ['PUT /api/v1/me/profile', '@session'],
      ['GET /api/v1/me/profile/mail-check', '@session'],
      ['GET /api/v1/me/sessions', '@session'],
      ['POST /api/v1/me/sessions/end', '@session'],
      ['GET /api/v1/me/logins', '@session'],
    ]);
    for (const id of ['iamSetMyDelegation', 'iamEndMyDelegation']) expect(iamOps[id]!.parameters!.map((p) => p.$ref), id).toContain('#/components/parameters/ActorId');
    expect(iamOps.iamEndMyDelegation!.parameters!.map((p) => p.$ref)).toEqual(['#/components/parameters/DelegationId', '#/components/parameters/IfMatch', '#/components/parameters/ActorId']);
  });
});

describe('T-P4-201 결재 위임 계약(R-08)', () => {
  it('[BH-mypage-026] 본문 예시는 domain parseDelegationBody를 통과하고 스키마에도 맞다', () => {
    const ex = iamOps.iamSetMyDelegation!.requestBody!.content['application/json']!.example;
    expect(parseDelegationBody(ex).ok).toBe(true);
    expect(vIam('DelegationBody', ex)).toBe(true);
    expect(vIam('DelegationBody', { to: 'x', from: '2026-12-14', until: '2026-12-20', by: 'other' })).toBe(false);
  });
  it('[BH-mypage-027][BH-mypage-028] 거절 — 403 not_approver · 409 self · not_candidate · mutual(문구 = domain DELEG_DENY_TEXT), 400 bad_period', () => {
    const o = iamOps.iamSetMyDelegation!;
    const c409 = examples(o, '409').filter((x) => x.code === 'CONFLICT_STATE');
    expect(c409.map((x) => x.detail?.reason)).toEqual(['self', 'not_candidate', 'mutual']);
    for (const x of c409) expect(x.message).toContain(DELEG_DENY_TEXT[x.detail!.reason as (typeof DELEG_DENY)[number]]);
    expect(examples(o, '403').some((x) => x.code === 'FORBIDDEN' && x.message.includes(DELEG_DENY_TEXT.not_approver))).toBe(true);
    expect(examples(o, '400').some((x) => x.message.includes(DELEG_DENY_TEXT.bad_period))).toBe(true);
    for (const c of ['FORBIDDEN', 'CONFLICT_STATE', 'SESSION_ACTOR_MISMATCH']) expect(o['x-errors']).toContain(c);
  });
  it('[BH-mypage-024][BH-mypage-025] 상태 응답 — rules delegCandidates로 만든 값이 MyDelegationState에 맞다(후보 없음 · 열린 위임 없음 포함)', () => {
    const town = me('town');
    const state = { canDelegate: true, current: { id: '00000000-0000-4000-8000-000000000001', to: 'town2', toName: '시험 기관 담당자2', from: '2026-12-01', until: '2026-12-10', state: 'active', createdAt: '2026-12-01T00:00:00Z', rev: 1 }, candidates: delegCandidates(ctx, town).map((u) => ({ id: u.id, name: u.name, roles: u.roles })) };
    expect(state.candidates.map((c) => c.id)).toEqual(['town2']);
    expect(vIam('MyDelegationState', state)).toBe(true);
    expect(vIam('MyDelegationState', { canDelegate: false, current: null, candidates: [] })).toBe(true);
    expect(vIam('MyDelegationState', { ...state, current: { ...state.current, state: 'ended' } })).toBe(false);
  });
});

describe('T-P4-201 내 계정 · 권한표', () => {
  it('[BH-mypage-012] MyAccount — 외주 계정(사업 · 기한 · 담당 시스템만) 예시가 맞다', () => {
    const acct = { id: 'tmod', name: '시험 모델러(외주)', company: '용역사(주)', org: '용역사', kind: 'out', project: { id: 'PJ-01', name: '2026 차세대' }, until: '2027-01-30', daysLeft: 60, viewScope: 'sys', viewScopeException: false, viewWhy: null, roles: ['modeler'], systems: ['ERP'], areas: [], pwTemp: false, pendingRoles: [], canDelegate: false };
    expect(vIam('MyAccount', acct)).toBe(true);
    expect(vIam('MyAccount', { ...acct, kind: 'vendor' })).toBe(false);
  });
  it('[BH-mypage-014] MyPermTable — rules myPermTable 결과(열 = domain PERM_TABLE_COLS)가 스키마에 맞는다', () => {
    const t = myPermTable(ctx, me('tmod'));
    expect(t.cols.map((c) => [...c])).toEqual(PERM_TABLE_COLS.map((c) => [...c]));
    const body = { cols: t.cols.map(([role, label]) => ({ role, label })), rows: t.rows, note: PERM_TABLE_NOTE };
    expect(vIam('MyPermTable', body)).toBe(true);
  });
});

describe('T-P4-201 F-003 감사 범위 칸 — 감사 목록 응답에 더함', () => {
  it('[F-003][BH-audit-003] AuditViewScope(x-adds-to AuditEventPage — 앱 문서에 있음) · rules auditScopeOf 값이 맞다', () => {
    const s = IAM.components.schemas.AuditViewScope!;
    expect(s['x-adds-to']).toEqual(['AuditEventPage']);
    expect(REAL.components.schemas.AuditEventPage).toBeDefined();
    const sc = auditScopeOf(ctx, me('taud'));
    expect(sc).toEqual({ kind: 'auditor', systems: ['ERP'] });
    expect(vIam('AuditViewScope', { kind: 'auditor', systems: ['ERP'] })).toBe(true);
    expect(vIam('AuditViewScope', { kind: 'all', systems: null })).toBe(true);
    expect(vIam('AuditViewScope', { kind: 'none', systems: null })).toBe(false); // none은 403이라 응답에 오지 않는다
  });
});

describe('T-P4-201 org 조각 — 역할 · 시스템 변경 요청(F-1260 · D-123 ⑦)', () => {
  it('[BH-mypage-016] 관리 변경 종류에 role_change · 값 모양(RoleChangeValues)이 domain과 같다', () => {
    expect(ORG.components.schemas.AdminRequest!.properties!.kind!.enum).toEqual([...ADMIN_REQUEST_KINDS]);
    const rc = ORG.components.schemas.RoleChangeValues!;
    expect(rc.properties!.want!.enum).toEqual([...ROLE_CHANGE_WANTS]);
    expect(rc.properties!.role!.enum).toEqual([...ROLE_CHANGE_ROLES]);
    expect(ORG.components.schemas.AdminRequestValues!.oneOf).toContainEqual({ $ref: '#/components/schemas/RoleChangeValues' });
    for (const v of [{ want: 'role', role: 'da' }, { want: 'system', system: 'RQMS' }, { want: 'off' }]) expect(vOrg('RoleChangeValues', v), JSON.stringify(v)).toBe(true);
  });
  it('[BH-mypage-017][BH-mypage-018] 요청 본문 예시는 domain parseRoleChangeRequest를 통과, 사유 없음 · 고를 수 없는 값 · 대기 중 둘째 요청 예시', () => {
    const o = orgOps.orgCreateMyRoleRequest!;
    const ex = o.requestBody!.content['application/json']!.example;
    expect(parseRoleChangeRequest(ex).ok).toBe(true);
    expect(examples(o, '400').map((x) => [x.code, x.field])).toEqual(expect.arrayContaining([['VALIDATION_REQUIRED_INPUT', 'why'], ['VALIDATION_REQUIRED_SELECT', 'want']]));
    expect(examples(o, '409').filter((x) => x.code === 'CONFLICT_STATE').map((x) => x.detail?.reason)).toEqual(['pending_exists']);
    expect(o.parameters!.map((p) => p.$ref)).toEqual(['#/components/parameters/IdempotencyKey', '#/components/parameters/ActorId']);
  });
  it('[BH-mypage-015][F-1260] 상태 응답 — rules roleChangeOptions 선택지 · 대기 없음이 MyRoleRequest에 맞다', () => {
    const opts = roleChangeOptions(me('tmod'), [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }]);
    expect(vOrg('MyRoleRequest', { pending: null, options: opts })).toBe(true);
    expect(orgOps.orgWithdrawMyRoleRequest!.parameters!.map((p) => p.$ref)).toEqual(['#/components/parameters/RoleRequestId', '#/components/parameters/IfMatch', '#/components/parameters/ActorId']);
  });
});

describe('T-P4-201 org 조각 — 사업 기간 미리보기 · 운영 목표 칸', () => {
  it('[F-1365] orgGetProjectPeriodPlan — settings 권한 · 응답 모양(usersFollow)', () => {
    const o = orgOps.orgGetProjectPeriodPlan!;
    expect([o.at, o['x-perm']]).toEqual(['GET /api/v1/projects/{id}/period-plan', 'settings']);
    expect(o['x-errors']).toContain('NOT_FOUND');
    expect(vOrg('ProjectPeriodPlan', { project: 'PJ-01', rev: 3, to: '2026-12-31', usersFollow: 2 })).toBe(true);
    expect(vOrg('ProjectPeriodPlan', { project: 'PJ-01', rev: 3, to: '2026-12-31', usersFollow: -1 })).toBe(false);
  });
  it('[F-1357][BH-settings-025][BH-settings-028] 운영 목표 — 범위가 domain OPS_GOAL_LIMITS와 같고 ApprovalPolicy · ApprovalPolicyUpdate(앱 문서에 있음)에 더한다', () => {
    const g = ORG.components.schemas.OpsGoal!;
    const u = ORG.components.schemas.OpsGoalUpdate!;
    expect(g['x-adds-to']).toEqual(['ApprovalPolicy']);
    expect(u['x-adds-to']).toEqual(['ApprovalPolicyUpdate']);
    for (const t of [...g['x-adds-to']!, ...u['x-adds-to']!]) expect(REAL.components.schemas[t], t).toBeDefined();
    for (const f of ['goalPct', 'slaDays'] as const) {
      expect([g.properties![f]!.minimum, g.properties![f]!.maximum]).toEqual([OPS_GOAL_LIMITS[f].min, OPS_GOAL_LIMITS[f].max]);
      expect([u.properties![f]!.minimum, u.properties![f]!.maximum]).toEqual([OPS_GOAL_LIMITS[f].min, OPS_GOAL_LIMITS[f].max]);
    }
    expect(g.required).toEqual(['goalPct', 'slaDays']);
    expect(u.required).toBeUndefined();
    expect(vOrg('OpsGoalUpdate', { goalPct: 101 })).toBe(false);
    expect(vOrg('OpsGoalUpdate', {})).toBe(true);
  });
  it('[F-1357][TP4201-07] 결재 기한은 현재 기관 설정 하나를 모든 진행 문서에 적용한다(D-144 ⑥ — 목업 app.js 2708줄) — ‘다음 신청부터’가 아니다', () => {
    for (const n of ['OpsGoal', 'OpsGoalUpdate']) {
      const d = String(ORG.components.schemas[n]!.description);
      expect(d, n).not.toContain('다음 신청부터');
      expect(d, n).toContain('진행 중 문서 모두');
    }
  });
});

describe('T-P4-201 role_change 확인 — 반영 뒤 확인 ok · 반영 전 not_applied · 다른 변경 stale(TP4201-05 · D-144 ④)', () => {
  it('[BH-mypage-016] orgConfirmAdminRequest 409 예시에 not_applied(요청은 대기 그대로) · 설명에 rules roleChangeConfirmCheck', () => {
    const o = orgOps.orgConfirmAdminRequest!;
    const na = examples(o, '409').find((x) => x.detail?.reason === 'not_applied');
    expect(na).toMatchObject({ code: 'CONFLICT_STATE' });
    expect((na as { detail: { status?: string } }).detail.status).toBe('wait');
    expect(o.description).toContain('roleChangeConfirmCheck');
  });
});

describe('T-P4-201 요청 창 존재 숨김(TP4201-04 · D-144 ③ · D-123 ⑤)', () => {
  it('[F-1260] 선택지 · 미리 채우기는 조회 범위 안 시스템만 이름을 쓴다 — 설명에 적혀 있다', () => {
    expect(orgOps.orgGetMyRoleRequest!.description).toContain('조회 범위');
    expect(String(ORG.components.schemas.MyRoleRequest!.description)).toContain('조회 범위');
    expect(String(ORG.components.schemas.RoleChangeOption!.description)).toContain('조회 범위');
  });
  it('[F-1260] 범위 밖 시스템 · 없는 시스템은 선택지에 없다(외주 모델러 — 조회 범위 = 담당 시스템)', () => {
    const opts = roleChangeOptions(me('tmod'), [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }]);
    expect(opts.filter((x) => x.key.startsWith('sys:'))).toEqual([]);
    expect(JSON.stringify(opts)).not.toContain('요구사항관리');
    // 내부 모델러(조회 범위 기관 전체)는 담당이 아닌 사용 중 시스템을 이름으로 본다
    expect(roleChangeOptions(me('tmodin'), [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }]).filter((x) => x.key.startsWith('sys:'))).toEqual([{ key: 'sys:RQMS', label: '담당 시스템 추가 — 요구사항관리' }]);
  });
});

describe('T-P4-201 approvals 조각 — 인계 act · 대리 원 담당자 이름', () => {
  it('[F-1372][BH-approvals-089] ApprovalHistoryEntry act = submit + APPR_HIST_ACTS(handover 포함) · forName 선택 칸', () => {
    const h = APPR.components.schemas.ApprovalHistoryEntry!;
    expect(h.properties!.act!.enum).toEqual(['submit', ...APPR_HIST_ACTS]);
    expect(h.properties!.act!.enum).toContain('handover');
    expect(h.properties!.forName).toEqual(expect.objectContaining({ type: ['string', 'null'] }));
    expect(h.required).not.toContain('forName');
  });
});
