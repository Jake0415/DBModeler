import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsMod from 'ajv-formats';
import {
  APPR_GAP_STEP_NAME, DICT_BATCH_OVERLAP_MAX, HOME_AREA_NEXT, HOME_TOP, OPS_GOAL_FIELDS, USER_AUTH_CHANGE_TEXT, USER_DELETE_HISTORY_KINDS, USER_DELETE_LAST_ADMIN,
  USER_STOP_WHY_MAX, USER_SYS_STATES, userDeleteBlocked,
} from '@neodb/domain';
import { main as checkMain } from '../src/cli/check.js';
import { PACKAGE_ROOT } from '../src/cli/shared.js';

/**
 * T-P5-001 P4 넘어온 계약 묶음 — iam-users · home 계약 조각(새) + 이미 있는 operation에 더하는 칸(x-adds-to).
 * 행 구현은 002(BE) · 003(FE 엑셀) · 005(FE 설정) · 006(FE 홈 · 감사). 여기서는 계약 모양 · 권한 · 오류 · 예시 · 더할 자리만 본다.
 */
type Json = Record<string, unknown>;
type Media = { schema: Json; examples?: Record<string, { value: Json }> };
type Op = { operationId: string; 'x-perm': string | string[]; 'x-errors': string[]; description: string; parameters?: Array<Json>; requestBody?: { content: Record<string, Media> }; responses: Record<string, { content?: Record<string, Media> }> };
type Schema = Json & { properties?: Record<string, Schema>; required?: string[]; enum?: unknown[]; items?: Schema; maxItems?: number; maxLength?: number; 'x-adds-to'?: string[] };
type Doc = { paths: Record<string, Record<string, Op>>; components: { schemas: Record<string, Schema>; parameters?: Record<string, Json & { 'x-adds-to'?: string[] }> } };
const file = (n: string) => resolve(PACKAGE_ROOT, `contract/fragments/${n}.openapi.json`);
const load = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Doc;
const IAM = load(file('iam-users'));
const HOME = load(file('home'));
const APP = load(resolve(PACKAGE_ROOT, '../../apps/api/openapi/openapi.json'));
const opsOf = (d: Doc) => Object.fromEntries(Object.entries(d.paths).flatMap(([path, o]) => Object.entries(o).map(([m, op]) => [op.operationId, { ...op, at: `${m.toUpperCase()} ${path}` }])));
const ops = { ...opsOf(IAM), ...opsOf(HOME) };

const ajvFor = (d: Doc) => {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  (addFormatsMod as unknown as (a: Ajv2020) => void)(ajv);
  ajv.addSchema({ $id: 'f', components: d.components });
  return (schema: Json, v: unknown): unknown => {
    const fn = ajv.compile(JSON.parse(JSON.stringify(schema).replace(/"#\/components/g, '"f#/components')) as Json);
    return (fn(v) as boolean) ? null : fn.errors;
  };
};

async function check(path: string, open: string): Promise<{ code: number; out: string }> {
  const out: string[] = [];
  const l = vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const e = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
  const code = await checkMain([path], { openOperationsFile: resolve(PACKAGE_ROOT, open) });
  l.mockRestore();
  e.mockRestore();
  return { code, out: out.join('\n') };
}

/** 'openapi.json#/…' · 'org.openapi.json#/…' 대상 포인터를 실제 문서에서 찾는다 */
function target(ptr: string): unknown {
  const [f, p] = ptr.split('#');
  const doc = f === 'openapi.json' ? APP : load(file(f!.replace('.openapi.json', '')));
  return p!.split('/').slice(1).reduce<unknown>((a, k) => (a as Json | undefined)?.[k.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
}

describe('T-P5-001 계약 조각 — 계약 검사 · 경로 · 권한', () => {
  it('계약 검사를 통과한다 — iam-users 5개(공개 · 세션 없음), home 1개(세션 전용 — 조각 허용 목록 fixtures/home.open-operations.json)', async () => {
    const a = await check(file('iam-users'), 'test/fixtures/empty.open-operations.json');
    expect(a.out).toContain('계약 검사 통과 — operation 5개');
    expect(a.code).toBe(0);
    const b = await check(file('home'), 'test/fixtures/home.open-operations.json');
    expect(b.out).toContain('계약 검사 통과 — operation 1개 · 공개 · 세션 전용 1개');
    expect(b.code).toBe(0);
  });
  it('[F-1508][F-1515] 권한 — 사용자 관리 operation은 users(권한 id · 역할 허용은 바꾸지 않음), 결재 공백은 users · settings, 홈은 세션 사용자 자신', () => {
    expect(Object.values(ops).map((o) => [o.at, o['x-perm']])).toEqual([
      ['GET /api/v1/users/{id}/delete-check', 'users'],
      ['POST /api/v1/users/{id}/delete', 'users'],
      ['POST /api/v1/users/{id}/auth', 'users'],
      ['GET /api/v1/user-system-options', 'users'],
      ['GET /api/v1/approval-gaps', ['users', 'settings']],
      ['GET /api/v1/home/summary', '@session'],
    ]);
    // 사용자 ID 경로와 겹치지 않게 시스템 목록은 /users 밖(‘system-options’도 유효한 로그인 ID 꼴이다)
    expect(Object.keys(IAM.paths).filter((p) => /^\/api\/v1\/users\/[a-z]/.test(p))).toEqual([]);
  });
  it('[F-1508] 앱 문서의 여섯 operation은 경로 · 메서드 · 권한 · 요청 · 응답이 조각과 같다', () => {
    const appOps = opsOf(APP);
    expect(Object.keys(ops)).toHaveLength(6);
    for (const [id, fragment] of Object.entries(ops)) {
      const actual = appOps[id];
      expect(actual, id).toBeDefined();
      expect(actual!.at, id).toBe(fragment.at);
      expect(actual!['x-perm'], id).toEqual(fragment['x-perm']);
      expect([...actual!['x-errors']].sort(), id).toEqual([...fragment['x-errors']].sort());
      expect(actual!.parameters, id).toEqual(fragment.parameters);
      expect(actual!.requestBody, id).toEqual(fragment.requestBody);
      for (const [status, response] of Object.entries(fragment.responses)) {
        expect(actual!.responses[status]?.content?.['application/json']?.schema, `${id} ${status}`)
          .toEqual(response.content!['application/json']!.schema);
      }
    }
  });
});

describe('[BH-settings-130][BH-settings-138][BH-settings-139][BH-settings-140] 계정 삭제 — 데이터를 지우는 동작의 계약', () => {
  const del = ops.iamDeleteUser!;
  it('지우는 것 · 남기는 것을 설명에 적는다 — CASCADE 대상 · reserved_ids · 감사 한 줄(비밀 칸 제외) · 감사 기록은 지우지 않음', () => {
    for (const w of ['데이터를 지우는 동작', 'iam.user_roles', 'iam.sessions', 'iam.reserved_ids', '사용자 삭제', '비밀번호 해시', '감사 기록(audit.events)은 지우지 않는다', 'FOR UPDATE', 'last_admin', 'has_history']) expect(del.description, w).toContain(w);
    expect(del['x-errors']).toEqual(expect.arrayContaining(['CONFLICT_STATE', 'FORBIDDEN_SELF_ROLE_CHANGE', 'NOT_FOUND', 'SESSION_ACTOR_MISMATCH', 'SERVER_AUDIT_FAILED']));
    expect(del.parameters).toContainEqual({ $ref: '#/components/parameters/ActorId' });
  });
  it('409 예시 문구는 domain 문구 그대로 — 이력 · 마지막 Admin', () => {
    const ex = del.responses['409']!.content!['application/json']!.examples!;
    expect(ex.hasHistory!.value).toEqual({ code: 'CONFLICT_STATE', message: userDeleteBlocked({ docs: 2, batches: 0, audits: 5, cands: 0 }), detail: { reason: 'has_history', history: { docs: 2, batches: 0, audits: 5, cands: 0 } } });
    expect(ex.lastAdmin!.value).toEqual({ code: 'CONFLICT_STATE', message: USER_DELETE_LAST_ADMIN, detail: { reason: 'last_admin' } });
  });
  it('삭제 판정 응답 · 본문 · 결과 스키마', () => {
    const v = ajvFor(IAM);
    const S = IAM.components.schemas;
    expect(S.UserHistory!.required).toEqual([...USER_DELETE_HISTORY_KINDS]);
    expect(v(S.UserDeleteCheck!, { deletable: true, reason: null, history: { docs: 0, batches: 0, audits: 0, cands: 0 }, hint: 'x' })).toBeNull();
    expect(v(S.UserDeleteCheck!, { deletable: false, reason: 'other', history: { docs: 0, batches: 0, audits: 0, cands: 0 }, hint: 'x' })).not.toBeNull();
    expect(v(S.UserDeleteRequest!, { confirmId: 'hong' })).toBeNull();
    expect(v(S.UserDeleteRequest!, { confirmId: 'hong', force: true })).not.toBeNull();
    expect(v(S.UserDeleteResult!, { id: 'hong', name: '홍', reserved: true })).toBeNull();
  });
});

describe('[F-1515][BH-settings-079] 인증 방식 변경 — 보안 규칙(감사 · 권한 · 세션 무효화)', () => {
  const op = ops.iamChangeUserAuth!;
  it('설명에 권한 · 세션 무효화 · 감사 · 임시 비밀번호 한 번 · 비상 로그인 판정을 적는다', () => {
    for (const w of ['권한: users', 'sess_rev + 1', '인증 방식 변경', 'no-store', 'no_break_glass_admin', 'sso_off', 'iam.sso_links', '같은 트랜잭션', 'FORBIDDEN_SELF_ROLE_CHANGE']) expect(op.description, w).toContain(w);
    const ex = op.responses['409']!.content!['application/json']!.examples!;
    expect(ex.breakGlass!.value.message).toBe(USER_AUTH_CHANGE_TEXT.no_break_glass_admin);
    expect(ex.ssoOff!.value.message).toBe(USER_AUTH_CHANGE_TEXT.sso_off);
  });
  it('본문은 auth · why만, 결과는 임시 비밀번호(없으면 null) · 세션 종료 여부', () => {
    const v = ajvFor(IAM);
    const S = IAM.components.schemas;
    expect(v(S.UserAuthChangeRequest!, { auth: 'sso', why: '전환' })).toBeNull();
    expect(v(S.UserAuthChangeRequest!, { auth: 'sso', why: '전환', pwHash: 'x' })).not.toBeNull();
    expect(v(S.UserAuthChangeRequest!, { auth: 'ldap', why: '전환' })).not.toBeNull();
    expect(v(S.UserAuthChangeResult!, { changed: true, id: 'hong', auth: 'local', tempPassword: 'Abcdefgh1234', tempPasswordUntil: '2026-12-16T00:00:00Z', sessionsEnded: true })).toBeNull();
    expect(v(S.UserAuthChangeResult!, { changed: false, id: 'hong', auth: 'sso', tempPassword: null, tempPasswordUntil: null, sessionsEnded: false })).toBeNull();
  });
});

describe('[F-1507][F-1508][F-1496][F-1529][F-1531][F-1273] 이미 있는 operation · 스키마에 더하는 칸(x-adds-to)', () => {
  it('더할 자리는 실제 문서(앱 문서 · 다른 조각)에 있다', () => {
    const adds = [
      ...Object.values(IAM.components.schemas).flatMap((s) => s['x-adds-to'] ?? []),
      ...Object.values(IAM.components.parameters ?? {}).flatMap((p) => p['x-adds-to'] ?? []),
    ];
    expect(adds.length).toBeGreaterThanOrEqual(14);
    for (const t of adds) expect(target(t), t).toBeDefined();
  });
  it('앱 문서에 더한 칸의 정의 · 필수 여부와 감사 질의 매개변수가 조각과 같다', () => {
    const S = IAM.components.schemas;
    for (const [n, names] of [['UserStopInfo', ['stopWhy', 'stoppedAt', 'stoppedBy']], ['RiskyWhy', ['riskyWhy']], ['RoleRequestDone', ['roleRequestDone']], ['CandidateMine', ['mine']]] as const) {
      for (const t of S[n]!['x-adds-to']!) {
        const actual = target(t) as Schema;
        for (const k of names) {
          expect(actual.properties![k], `${t} ${k}`).toBeDefined();
          expect(actual.properties![k], `${t} ${k}`).toEqual(S[n]!.properties![k]);
          expect((actual.required ?? []).includes(k), `${t} ${k}`).toBe((S[n]!.required ?? []).includes(k));
        }
      }
    }
    for (const name of ['AuditAct', 'AuditTarget']) {
      const { 'x-adds-to': targets, ...parameter } = IAM.components.parameters![name]!;
      for (const t of targets!) expect((target(t) as Op).parameters, t).toContainEqual(parameter);
    }
  });
  it('[BH-settings-122][TP5001-03] 관리 변경 거절 본문은 요청 종류별 — role_change는 why 선택(RoleChangeRejectBody), 그 밖은 org AdminRequestRejectBody 그대로(why 필수)', () => {
    const rule = IAM.components.schemas.AdminRequestRejectByKind as Schema & { 'x-body-by-kind': Record<string, string> };
    expect(rule['x-adds-to']).toEqual(['org.openapi.json#/paths/~1api~1v1~1admin-requests~1{id}~1reject/post']);
    expect(rule['x-body-by-kind']).toEqual({ role_change: '#/components/schemas/RoleChangeRejectBody', default: 'org.openapi.json#/components/schemas/AdminRequestRejectBody' });
    // 이미 있는 거절 operation의 본문 스키마는 그대로 org AdminRequestRejectBody(충돌 없음 — 바꾸지 않는다)
    const op = target(rule['x-adds-to']![0]!) as Op;
    expect(op.requestBody!.content['application/json']!.schema).toEqual({ $ref: '#/components/schemas/AdminRequestRejectBody' });
    const ORG = load(file('org'));
    const orgBody = target(rule['x-body-by-kind'].default!) as Schema;
    expect(orgBody.required).toEqual(['why']);
    const vo = ajvFor(ORG);
    const vi = ajvFor(IAM);
    const roleBody = IAM.components.schemas.RoleChangeRejectBody!;
    // 다른 종류: why 없음 · 빈 글 → 거절(지금과 같음), 있으면 통과
    expect(vo(orgBody, {})).not.toBeNull();
    expect(vo(orgBody, { why: '' })).not.toBeNull();
    expect(vo(orgBody, { why: '근거가 부족합니다' })).toBeNull();
    // role_change: why 없이 · 빈 본문도 통과(목업 754줄 사유 칸 없음), 있으면 1000자까지
    expect(vi(roleBody, {})).toBeNull();
    expect(vi(roleBody, { why: '' })).toBeNull();
    expect(vi(roleBody, { why: '사유' })).toBeNull();
    expect(vi(roleBody, { why: '가'.repeat(1001) })).not.toBeNull();
    expect(vi(roleBody, { why: '사유', kind: 'role_change' })).not.toBeNull();
    expect(roleBody.properties!.why!.maxLength).toBe(orgBody.properties!.why!.maxLength);
    // 서버 판정(종류는 본문이 아니라 요청 행 kind) · 다른 종류 400을 설명에 적는다
    expect(rule.description).toMatch(/role_change/);
    expect(rule.description).toMatch(/VALIDATION_REQUIRED_INPUT/);
    expect(rule.description).toMatch(/요청 행 kind/);
  });
  it('[BH-settings-118] 중지 사유 칸 길이 = domain USER_STOP_WHY_MAX(db users_stop_why_ck와 같음)', () => {
    expect(IAM.components.schemas.UserStopInfo!.properties!.stopWhy!.maxLength).toBe(USER_STOP_WHY_MAX);
  });
  it('[BH-excel-import-124] 겹친 행 detail · [BH-settings-029] 운영 목표 칸 목록 · [BH-settings-149] 시스템 상태 값은 domain과 같다', () => {
    const S = IAM.components.schemas;
    expect(S.DictBatchOverlap!.properties!.overlap!.maxItems).toBe(DICT_BATCH_OVERLAP_MAX);
    expect(S.OpsGoalFields!.properties!.fields!.items!.enum).toEqual([...OPS_GOAL_FIELDS]);
    expect(S.UserSystemOption!.properties!.state!.enum).toEqual([...USER_SYS_STATES]);
    expect(S.ApprovalGap!.properties!.steps!.items!.enum).toEqual(Object.keys(APPR_GAP_STEP_NAME));
  });
});

describe('[홈 집계] homeGetSummary', () => {
  it('[BH-home-004][BH-home-010][BH-home-026][N-04] 응답 모양 — 역할 밖 섹션은 null, 표 상위 5, 다음 행동 종류는 domain과 같다', () => {
    const v = ajvFor(HOME);
    const S = HOME.components.schemas;
    expect(S.HomeAreaRow!.properties!.next!.properties!.kind!.enum).toEqual([...HOME_AREA_NEXT]);
    expect(S.HomeQueue!.properties!.top!.maxItems).toBe(HOME_TOP);
    const row = { id: 'REQ-2026-0001', title: '사전 신청', type: 'dict', step: 'da', days: 4, late: true };
    const ok = {
      asOf: '2026-12-15T00:00:00Z', slaDays: 3, queue: { n: 1, late: 1, oldestDays: 4, top: [row], more: 0 }, orgLate: null, myFix: { n: 0, first: null }, myLive: [],
      recheckFail: null, linkPending: null, account: { until: '2026-12-20', daysLeft: 5, openRequests: 1 }, viewOnly: null,
      flow: { stages: [{ step: 'da', n: 1, avgDays: 4 }], done: 0, ended: 0, bottleneck: { step: 'da', avgDays: 4 } }, stale: [row], blocks: [], areas: [],
    };
    expect(v(S.HomeSummary!, ok)).toBeNull();
    expect(v(S.HomeSummary!, { ...ok, queue: { ...ok.queue, top: Array(6).fill(row) } })).not.toBeNull();
    expect(v(S.HomeSummary!, { ...ok, account: { until: '2026-12-31', daysLeft: 16, openRequests: 0 } })).not.toBeNull();
    // [TP5001-05] 연결 신청 대기 — 볼 수 없는 신청만 있으면 docId null · docIds 빈 목록, 볼 수 있으면 번호 목록
    const area = { next: { kind: 'linkWait', docId: null, docIds: [], step: null, days: null, late: false } };
    expect(S.HomeAreaRow!.properties!.next!.properties!.docIds).toBeDefined();
    expect(v(S.HomeAreaRow!.properties!.next!, area.next)).toBeNull();
    expect(v(S.HomeAreaRow!.properties!.next!, { ...area.next, docId: 'REQ-2026-0009', docIds: ['REQ-2026-0009', 'REQ-2026-0011'] })).toBeNull();
    const { areas: _a, ...noAreas } = ok;
    expect(v(S.HomeSummary!, noAreas)).not.toBeNull();
  });
  it('[BH-home-033] 열람 — 모든 수는 부른 사람이 볼 수 있는 문서 · 영역만(docVisibility · visibleSystems)', () => {
    const d = ops.homeGetSummary!.description;
    for (const w of ['docVisibility', 'visibleSystems', 'null', 'homeAreaNext', 'homeAccountDue']) expect(d, w).toContain(w);
  });
});

describe('[F-1271][F-1272][F-1430] 이미 있는 계약 확인(바꾸지 않음)', () => {
  it('[BH-excel-import-003][BH-excel-import-052] 올리기 전 기준본 조회 · 적용 범위(범위 밖 행 수)는 T-P4-001 계약 · 앱 문서에 이미 있다', () => {
    const appIds = Object.values(opsOf(APP)).map((o) => o.operationId);
    expect(appIds).toContain('dictBaselinesGetLatest');
    const batch = APP.components.schemas.DictBatch!;
    expect(batch.properties!.baseline).toBeDefined();
    expect(batch.properties!.outOfScope).toBeDefined();
  });
  it('[F-1430] 최종 승인 끄기는 시스템별(D-159 ⑬) — 시스템의 finalModel 한 칸, 결재 정책에 업무 영역별 칸은 없다', () => {
    expect(APP.components.schemas.System!.properties!.finalModel).toBeDefined();
    const pol = APP.components.schemas.ApprovalPolicy!.properties!;
    expect(Object.keys(pol).filter((k) => /area/i.test(k))).toEqual([]);
  });
});
