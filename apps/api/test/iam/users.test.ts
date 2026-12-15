import 'reflect-metadata';
import { inspect } from 'node:util';
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { DrizzleQueryError } from 'drizzle-orm';
import { apiError, passwordProblems, type Actor, type Role } from '@neodb/domain';
import { highRoleGate as rulesHighRoleGate } from '@neodb/rules';
import { kindOfAct } from '../../src/audit/kinds.js';
import { AppError, fail } from '../../src/common/errors.js';
import {
  USER_LIST_LIMIT_DEFAULT,
  USER_LIST_LIMIT_MAX,
  USER_Q_MAX,
  applyUserPatch,
  encodeUserCursor,
  mergeUserPatch,
  parseCreateUser,
  parseStopWhy,
  parseUpdateUser,
  parseUserListQuery,
  userFilterFingerprint,
  type UserState,
} from '../../src/iam/user-input.js';
import {
  CONFLICT_REASONS,
  USER_ACTS,
  actorRecheck,
  countsAsActiveOwner,
  describeUserChange,
  gateAfterChange,
  highRoleGate,
  leavesNoAdmin,
  selfProtectedChange,
  tempPassword,
  type FreshActor,
  type OwnerStanding,
} from '../../src/iam/user-rules.js';
import { parseRoleImpact } from '../../src/org/org-input.js';
import { UsersService, isDbError, scrubDbError, type WriteOrigin } from '../../src/iam/users.service.js';

// T-P1-05 사용자 · 역할 · 담당 관리 API — 입력 검사 · 높은 역할(Q-6 임시 동작) · 마지막 Admin · 자기 보호 · 서비스 재검사(순수 · DB 없이).
// 통합(실제 DB · neodb_app · 세션 회수 · 경합)은 test/integration/iam.users.test.ts · iam.users.race.test.ts.
// 추적표(docs/impl/trace/assign.json)에 T-P1-05 배정 행이 없다 — 시험 제목에 [ID]를 붙이지 않는다.

interface Caught { status: number; body: { code: string; message: string; field?: string; detail?: Record<string, unknown> } }

function caught(fn: () => unknown): Caught {
  try {
    fn();
  } catch (e) {
    if (e instanceof HttpException) return { status: e.getStatus(), body: e.getResponse() as never };
    throw e;
  }
  throw new Error('예외가 나지 않았습니다');
}

async function caughtAsync(fn: () => Promise<unknown>): Promise<Caught> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof HttpException) return { status: e.getStatus(), body: e.getResponse() as never };
    throw e;
  }
  throw new Error('예외가 나지 않았습니다');
}

const VALID = {
  id: 'Kim.Lee',
  company: ' 한국데이터 ',
  org: '데이터팀',
  name: '김이',
  phone: '010-1234-5678',
  mail: 'Kim@Example.co.kr',
  roles: ['modeler'],
  systems: ['RQMS'],
};

const STATE: UserState = {
  company: '한국데이터', org: '데이터팀', name: '김이', phone: '010-1234-5678', mail: 'kim@example.co.kr',
  roles: ['modeler'], systems: ['RQMS'], areas: [], kind: 'in', until: null, viewScope: null, viewWhy: null,
};

describe('등록 입력 검사 — 목업 settings.html 594 ~ 603줄 · 14:31 ~ 36', () => {
  it('맞는 입력은 정규화한다 — ID · 이메일 소문자 · 앞뒤 공백 제거 · 소속 기본 내부', () => {
    expect(parseCreateUser(VALID)).toEqual({ ...STATE, id: 'kim.lee' });
  });

  it.each(['company', 'org', 'name', 'phone', 'mail', 'id'])('필수 칸 %s가 비면 400 VALIDATION_REQUIRED_INPUT(field)', (k) => {
    const r = caught(() => parseCreateUser({ ...VALID, [k]: '  ' }));
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: k });
    expect(r.body.message).toMatch(/입력하세요$/);
  });

  it.each(['1abc', 'ab', 'a'.repeat(21), 'kim lee', '김철수', 'kim@lee'])('ID 형식이 틀리면 400 VALIDATION_FORMAT — %s', (id) => {
    expect(caught(() => parseCreateUser({ ...VALID, id })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'id' });
  });

  it.each(['01012345678', '010-12-5678', '+82-10-1234-5678'])('전화번호 형식이 틀리면 400 VALIDATION_FORMAT — %s', (phone) => {
    expect(caught(() => parseCreateUser({ ...VALID, phone })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'phone' });
  });

  it('지역 번호 전화(02-123-4567)는 받는다', () => {
    expect(parseCreateUser({ ...VALID, phone: '02-123-4567' }).phone).toBe('02-123-4567');
  });

  it.each(['kim', 'kim@', 'kim@example', 'kim..lee@example.com', 'kim@exa mple.com'])('이메일 형식이 틀리면 400 VALIDATION_FORMAT — %s', (mail) => {
    expect(caught(() => parseCreateUser({ ...VALID, mail })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'mail' });
  });

  it('역할이 없고 [조회만]도 아니면 400 VALIDATION_REQUIRED_SELECT(roles) — 조회만이면 빈 역할로 받는다', () => {
    expect(caught(() => parseCreateUser({ ...VALID, roles: [] })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'roles' });
    expect(parseCreateUser({ ...VALID, roles: [], viewOnly: true }).roles).toEqual([]);
  });

  it('[조회만]과 역할을 함께 보내면 400 VALIDATION_MALFORMED(viewOnly)', () => {
    expect(caught(() => parseCreateUser({ ...VALID, viewOnly: true })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'viewOnly' });
  });

  it('없는 역할 이름은 400 VALIDATION_MALFORMED(roles) · 같은 역할은 한 번 · 역할 순서는 ROLES 순', () => {
    expect(caught(() => parseCreateUser({ ...VALID, roles: ['root'] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'roles' });
    expect(parseCreateUser({ ...VALID, roles: ['da', 'modeler', 'da'] }).roles).toEqual(['modeler', 'da']);
  });

  it('담당 시스템이 없으면 400 VALIDATION_REQUIRED_SELECT(systems) · 전체가 있으면 전체 하나', () => {
    expect(caught(() => parseCreateUser({ ...VALID, systems: [] })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'systems' });
    expect(parseCreateUser({ ...VALID, systems: ['RQMS', '전체'] }).systems).toEqual(['전체']);
    expect(caught(() => parseCreateUser({ ...VALID, systems: ['R Q'] })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'systems' });
  });

  it.each(['out', 'aud'])('외주 · 감리(%s) 계정은 사용 기한이 없으면 400 VALIDATION_REQUIRED_SELECT(until)', (kind) => {
    expect(caught(() => parseCreateUser({ ...VALID, kind })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'until' });
    expect(parseCreateUser({ ...VALID, kind, until: '2027-06-30' })).toMatchObject({ kind, until: '2027-06-30' });
  });

  it('사용 기한 날짜가 틀리면 400 VALIDATION_FORMAT(until)', () => {
    for (const until of ['2027-02-30', '2027/06/30', '27-06-30']) {
      expect(caught(() => parseCreateUser({ ...VALID, kind: 'out', until })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'until' });
    }
  });

  it('조회 범위 예외면 사유가 필요하다(400 VALIDATION_REQUIRED_INPUT viewWhy) — 소속 기본값과 같으면 예외가 아니다(저장 안 함)', () => {
    expect(caught(() => parseCreateUser({ ...VALID, viewScope: 'sys' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'viewWhy' });
    expect(parseCreateUser({ ...VALID, viewScope: 'sys', viewWhy: ' 담당 시스템만 ' })).toMatchObject({ viewScope: 'sys', viewWhy: '담당 시스템만' });
    expect(parseCreateUser({ ...VALID, viewScope: 'org', viewWhy: '필요 없음' })).toMatchObject({ viewScope: null, viewWhy: null });
    expect(parseCreateUser({ ...VALID, kind: 'out', until: '2027-01-01', viewScope: 'sys' })).toMatchObject({ viewScope: null });
  });

  it.each(['project_id', 'auth', 'password', 'pwHash', 'status'])('표가 없거나 받지 않는 칸(%s)은 400 VALIDATION_MALFORMED', (k) => {
    expect(caught(() => parseCreateUser({ ...VALID, [k]: ['x'] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: k });
  });

  it('본문이 객체가 아니거나 칸 형식이 틀리면 400 VALIDATION_MALFORMED', () => {
    expect(caught(() => parseCreateUser(null)).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(caught(() => parseCreateUser([VALID])).body).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(caught(() => parseCreateUser({ ...VALID, name: 3 })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'name' });
    expect(caught(() => parseCreateUser({ ...VALID, roles: 'modeler' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'roles' });
    expect(caught(() => parseCreateUser({ ...VALID, kind: 'vip' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'kind' });
    expect(caught(() => parseCreateUser({ ...VALID, viewScope: 'all' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'viewScope' });
    expect(caught(() => parseCreateUser({ ...VALID, name: 'a\u0000b' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'name' });
    expect(caught(() => parseCreateUser({ ...VALID, name: '가'.repeat(101) })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'name' });
  });
});

describe('수정 입력 — 보낸 칸만 바꾸고 바뀐 상태 전체를 다시 검사한다', () => {
  it('보낸 칸만 반영한다', () => {
    expect(applyUserPatch(STATE, parseUpdateUser({ phone: '02-123-4567' }))).toEqual({ ...STATE, phone: '02-123-4567' });
    expect(applyUserPatch(STATE, parseUpdateUser({}))).toEqual(STATE);
  });

  it('ID는 받지 않는다 — 400 VALIDATION_MALFORMED', () => {
    expect(caught(() => parseUpdateUser({ id: 'x' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'id' });
  });

  it('[TP4102-01] 사업(projectId) — PJ-nn 또는 null(연결 풂)만, 다른 모양은 400 VALIDATION_MALFORMED(field projectId) · 보내지 않으면 칸 없음', () => {
    expect(parseUpdateUser({ projectId: 'PJ-03' })).toEqual({ projectId: 'PJ-03' });
    expect(parseUpdateUser({ projectId: null })).toEqual({ projectId: null });
    expect(parseUpdateUser({})).toEqual({});
    for (const v of ['x', 'pj-1', 3, ['PJ-01'], '']) expect(caught(() => parseUpdateUser({ projectId: v })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'projectId' });
    expect(parseCreateUser({ ...VALID, kind: 'out', until: '2027-01-01', projectId: 'PJ-01' })).toMatchObject({ projectId: 'PJ-01', kind: 'out' });
    expect('projectId' in parseCreateUser(VALID)).toBe(false);
    expect(caught(() => parseCreateUser({ ...VALID, projectId: 'PJ' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'projectId' });
    // 상태(UserState) 합치기에는 들어가지 않는다 — 사업은 서비스가 따로 검사 · 저장
    expect(applyUserPatch(STATE, parseUpdateUser({ projectId: 'PJ-01' }))).toEqual(STATE);
  });

  it('외주로 바꾸면서 사용 기한이 없으면 400 · 기한을 지우는 것도 400', () => {
    expect(caught(() => applyUserPatch(STATE, parseUpdateUser({ kind: 'out' }))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'until' });
    const out = { ...STATE, kind: 'out' as const, until: '2027-01-01' };
    expect(caught(() => applyUserPatch(out, parseUpdateUser({ until: null }))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'until' });
  });

  it('빈 역할은 [조회만]일 때만 — 역할을 보내지 않으면 지금 역할 그대로', () => {
    expect(caught(() => applyUserPatch(STATE, parseUpdateUser({ roles: [] }))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'roles' });
    expect(applyUserPatch(STATE, parseUpdateUser({ roles: [], viewOnly: true })).roles).toEqual([]);
    expect(applyUserPatch({ ...STATE, roles: [] }, parseUpdateUser({ name: '김삼' })).roles).toEqual([]);
  });

  it('필수 칸을 비우면 400 · 담당 시스템을 비우면 400', () => {
    expect(caught(() => applyUserPatch(STATE, parseUpdateUser({ mail: '' }))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'mail' });
    expect(caught(() => applyUserPatch(STATE, parseUpdateUser({ systems: [] }))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'systems' });
  });

  it('합치기(mergeUserPatch)는 검사 없이 — 필수 칸이 비어 있어도 던지지 않고, 조회 범위 기본값은 예외가 아니다', () => {
    const blank = { ...STATE, phone: '' };
    expect(mergeUserPatch(blank, parseUpdateUser({ roles: [] }))).toEqual({ ...blank, roles: [] });
    expect(mergeUserPatch(STATE, parseUpdateUser({ viewScope: 'org', viewWhy: 'x' }))).toEqual(STATE);
    expect(selfProtectedChange(STATE, mergeUserPatch(STATE, parseUpdateUser({ viewScope: 'org' })))).toBe(false);
  });

  it('소속을 바꿔 조회 범위 예외가 기본값과 같아지면 예외를 지운다', () => {
    const exc = { ...STATE, viewScope: 'sys' as const, viewWhy: '담당만' };
    expect(applyUserPatch(exc, parseUpdateUser({ kind: 'out', until: '2027-01-01' }))).toMatchObject({ viewScope: null, viewWhy: null });
  });
});

describe('사용 중지 사유', () => {
  it('사유가 없으면 400 VALIDATION_REQUIRED_INPUT(why) — 앞뒤 공백 제거', () => {
    for (const b of [{}, { why: '' }, { why: '   ' }, null]) expect(caught(() => parseStopWhy(b)).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(caught(() => parseStopWhy({ why: 3 })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'why' });
    expect(parseStopWhy({ why: ' 퇴사 ' })).toBe('퇴사');
  });
});

describe('목록 질의 — 찾기 · 상태 · 키셋 커서', () => {
  it('기본값', () => {
    expect(parseUserListQuery({})).toEqual({ q: '', status: null, cursor: null, limit: USER_LIST_LIMIT_DEFAULT });
  });

  it('찾기는 앞뒤 공백 제거 · 길이 상한 · NUL은 400', () => {
    expect(parseUserListQuery({ q: '  김 ' }).q).toBe('김');
    expect(parseUserListQuery({ q: 'a'.repeat(USER_Q_MAX) }).q).toHaveLength(USER_Q_MAX);
    expect(caught(() => parseUserListQuery({ q: 'a'.repeat(USER_Q_MAX + 1) })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
    expect(caught(() => parseUserListQuery({ q: 'a\u0000' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
    expect(caught(() => parseUserListQuery({ q: ['a', 'b'] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
  });

  it('상태는 active · stopped · locked · soon — 그 밖은 400', () => {
    for (const s of ['active', 'stopped', 'locked', 'soon']) expect(parseUserListQuery({ status: s }).status).toBe(s);
    expect(parseUserListQuery({ status: '' }).status).toBeNull();
    expect(caught(() => parseUserListQuery({ status: 'wait' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'status' });
  });

  it('limit 1 ~ 200, 그 밖은 400', () => {
    expect(parseUserListQuery({ limit: '200' }).limit).toBe(USER_LIST_LIMIT_MAX);
    for (const l of ['0', '201', '-1', '1.5', 'abc', '01']) expect(caught(() => parseUserListQuery({ limit: l })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'limit' });
  });

  it('깨진 커서 · 다른 찾기 조건의 커서는 400 VALIDATION_MALFORMED(cursor)', () => {
    const f = userFilterFingerprint({ q: '김', status: null });
    const good = encodeUserCursor({ id: 'kim', f });
    expect(parseUserListQuery({ q: '김', cursor: good }).cursor).toEqual({ id: 'kim', f });
    for (const cursor of ['%%%', 'abc', Buffer.from('{"id":1}').toString('base64url'), Buffer.from('[]').toString('base64url'), `${good}x`, 'x'.repeat(300)]) {
      expect(caught(() => parseUserListQuery({ q: '김', cursor })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    }
    expect(caught(() => parseUserListQuery({ q: '이', cursor: good })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    expect(caught(() => parseUserListQuery({ status: 'active', q: '김', cursor: good })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    const extra = Buffer.from(JSON.stringify({ id: 'kim', f, x: 1 })).toString('base64url');
    expect(caught(() => parseUserListQuery({ q: '김', cursor: extra })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
  });
});

describe('높은 역할 — Q-6 임시 동작(기관 담당자 확인 흐름이 생기기 전까지 거절, 첫 기관 담당자만 예외)', () => {
  const S = (roles: Role[], systems: string[] = ['RQMS']) => ({ roles, systems });
  const TODAY = '2026-12-03';
  const ACTIVE: OwnerStanding = { status: 'active', until: null };
  /** 판정 — owners = 잠근 뒤 센 사용 중 기관 담당자 수, after = 변경 뒤 대상의 상태 · 사용 기한 */
  const G = (prev: ReturnType<typeof S> | null, next: ReturnType<typeof S>, owners: number, after: OwnerStanding = ACTIVE) =>
    highRoleGate(prev, next, { activeOwners: owners, targetAfter: after, today: TODAY });

  it('[D-017][T-P4-102] 높은 역할 판정은 한 곳(@neodb/rules highRoleGate) — iam은 그 함수를 그대로 쓴다(임시 409 거절 없음)', () => {
    expect(highRoleGate).toBe(rulesHighRoleGate);
  });

  it('[D-017] 높은 역할을 새로 주면 기관 담당자 확인 요청(confirm role_grant) — 그 역할은 빼고 저장(applyNow)', () => {
    for (const r of ['biz', 'da', 'owner', 'admin', 'auditor'] as Role[]) {
      expect(G(null, S([r]), 1)).toMatchObject({ kind: 'confirm', reqKind: 'role_grant', roles: [r], systems: [], areas: [], applyNow: { roles: [], systems: ['RQMS'] }, after: { roles: [r], systems: ['RQMS'] } });
      expect(G(S(['modeler']), S(['modeler', r]), 1)).toMatchObject({ kind: 'confirm', reqKind: 'role_grant', roles: [r], applyNow: { roles: ['modeler'] } });
    }
  });

  it('Q-6: 낮은 역할(모델러) 부여 · 높은 역할 빼기 · 담당 줄이기는 바로', () => {
    expect(G(null, S(['modeler']), 0)).toEqual({ kind: 'ok' });
    expect(G(S(['da', 'modeler']), S(['modeler']), 0)).toEqual({ kind: 'ok' });
    expect(G(S(['da'], ['RQMS', 'ERP']), S(['da'], ['RQMS']), 0)).toEqual({ kind: 'ok' });
    expect(G(S(['modeler'], ['RQMS']), S(['modeler'], ['RQMS', 'ERP']), 0)).toEqual({ kind: 'ok' });
  });

  it('[D-017] 가진 높은 역할의 담당 시스템을 넓히면 확인 요청(confirm role_widen) — 이미 전체면 넓히기 아님', () => {
    expect(G(S(['da'], ['RQMS']), S(['da'], ['RQMS', 'ERP']), 1)).toMatchObject({ kind: 'confirm', reqKind: 'role_widen', roles: [], systems: ['ERP'], areas: [], applyNow: { roles: ['da'], systems: ['RQMS'] } });
    // ‘전체’로 넓히면 rules applyNow.systems가 빈 목록 — iam은 지금 담당을 그대로 저장한다(users.service saveOf · 통합 시험 [D-017] 전체 넓히기)
    expect(G(S(['da'], ['RQMS']), S(['da'], ['전체']), 1)).toMatchObject({ kind: 'confirm', reqKind: 'role_widen', roles: [], systems: ['전체'], areas: [], after: { systems: ['전체'] } });
    expect(G(S(['da'], ['전체']), S(['da'], ['전체']), 1)).toEqual({ kind: 'ok' });
  });

  it('Q-6 예외: 활성 기관 담당자 0명 · 더하는 높은 역할이 기관 담당자 하나뿐 · 넓히기 없음이면 첫 기관 담당자(boot)', () => {
    expect(G(null, S(['owner']), 0)).toEqual({ kind: 'boot' });
    expect(G(S(['modeler']), S(['modeler', 'owner']), 0)).toEqual({ kind: 'boot' });
    expect(G(null, S(['owner']), 1)).toMatchObject({ kind: 'confirm', roles: ['owner'] });
    expect(G(null, S(['owner', 'da']), 0)).toMatchObject({ kind: 'confirm', roles: ['owner', 'da'] });
    expect(G(S(['da'], ['RQMS']), S(['da', 'owner'], ['RQMS', 'ERP']), 0)).toMatchObject({ kind: 'confirm', roles: ['owner'], systems: ['ERP'] });
  });

  it('[TP105-04][Q-6] 첫 기관 담당자 예외는 변경 뒤 대상이 사용 중 기관 담당자로 세어질 때만 — 중지 · 기한 지남은 확인 요청(confirm)', () => {
    const owner = { kind: 'confirm', reqKind: 'role_grant', roles: ['owner'], systems: [], areas: [] };
    expect(G(null, S(['owner']), 0, { status: 'stopped', until: null })).toMatchObject(owner);
    expect(G(S(['modeler']), S(['modeler', 'owner']), 0, { status: 'stopped', until: null })).toMatchObject(owner);
    expect(G(S(['modeler']), S(['modeler', 'owner']), 0, { status: 'active', until: '2026-12-02' })).toMatchObject(owner); // 어제
    expect(G(S(['modeler']), S(['modeler', 'owner']), 0, { status: 'active', until: TODAY })).toEqual({ kind: 'boot' }); // 오늘까지는 사용 중
    expect(G(S(['modeler']), S(['modeler', 'owner']), 0, { status: 'active', until: '2027-01-31' })).toEqual({ kind: 'boot' });
    // 잠김은 목업 ownersActive(app.js 1463줄)처럼 사용 중으로 센다 — 잠근 뒤 세는 수(activeOwnerCount)와 같은 기준
    expect(G(S(['modeler']), S(['modeler', 'owner']), 0, { status: 'locked', until: null })).toEqual({ kind: 'boot' });
  });

  it('[TP105-04] 사용 중 기관 담당자로 세는 기준 — 중지 아님 · 기한 없음 또는 오늘 이후', () => {
    expect(countsAsActiveOwner({ status: 'active', until: null }, TODAY)).toBe(true);
    expect(countsAsActiveOwner({ status: 'locked', until: TODAY }, TODAY)).toBe(true);
    expect(countsAsActiveOwner({ status: 'active', until: '2026-12-02' }, TODAY)).toBe(false);
    expect(countsAsActiveOwner({ status: 'stopped', until: '2027-12-31' }, TODAY)).toBe(false);
  });
});

describe('잠근 뒤 실행자 재검사(TP105-01) — 권한 · 상태 · 세션 rev · 임시 비밀번호', () => {
  const NOW = Date.parse('2026-12-03T03:00:00Z');
  const fresh = (o: Partial<FreshActor> = {}): FreshActor => ({
    id: 'me', name: '나', roles: ['admin'], systems: ['전체'], status: 'active', kind: 'in', sessRev: 7, lockUntil: null, pwTemp: false, ...o,
  });

  it('[TP105-01] 모두 맞으면 통과(null)', () => {
    expect(actorRecheck(fresh(), 7, NOW)).toBeNull();
  });

  it('[TP105-01] 행이 없거나 요청 세션의 rev가 지금 값과 다르면 revoked(401 — 세션 회수)', () => {
    expect(actorRecheck(undefined, 7, NOW)).toBe('revoked');
    expect(actorRecheck(fresh({ sessRev: 8 }), 7, NOW)).toBe('revoked');
    expect(actorRecheck(fresh(), null, NOW)).toBe('revoked');
  });

  it('[TP105-01] users 권한이 없거나 · 중지 · 기한 지남 · 잠김(잠금 시각 전) · 임시 비밀번호면 stale(403)', () => {
    expect(actorRecheck(fresh({ roles: ['da'] }), 7, NOW)).toBe('stale');
    expect(actorRecheck(fresh({ status: 'stopped' }), 7, NOW)).toBe('stale');
    expect(actorRecheck(fresh({ until: '2000-01-01' }), 7, NOW)).toBe('stale');
    expect(actorRecheck(fresh({ status: 'locked', lockUntil: new Date(NOW + 60_000) }), 7, NOW)).toBe('stale');
    expect(actorRecheck(fresh({ pwTemp: true }), 7, NOW)).toBe('stale');
  });

  it('[TP105-01] 권한이 빠진 것이 세션 회수보다 먼저 — 역할을 빼면서 회수된 세션은 403 STALE(새로고침 안내)', () => {
    expect(actorRecheck(fresh({ roles: [], sessRev: 8 }), 7, NOW)).toBe('stale');
  });

  it('[TP105-01] 잠금 시각이 지난 잠김은 로그인처럼 사용 중으로 본다', () => {
    expect(actorRecheck(fresh({ status: 'locked', lockUntil: new Date(NOW - 1) }), 7, NOW)).toBeNull();
    expect(actorRecheck(fresh({ status: 'locked', lockUntil: new Date(NOW) }), 7, NOW)).toBeNull();
    expect(actorRecheck(fresh({ status: 'locked', lockUntil: null }), 7, NOW)).toBeNull();
  });
});

describe('저장 쿼리 오류 정제(TP105-03) — 쿼리 값(해시)이 로그 · 응답으로 가지 않게', () => {
  const HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNo';
  const pgErr = Object.assign(new Error('null value in column "mail" of relation "users" violates not-null constraint'), {
    code: '23502', table: 'users', column: 'mail', constraint: undefined, detail: `Failing row contains (kim, ${HASH}).`,
  });

  it('[TP105-03] DrizzleQueryError → 원인 code · 표 · 칸 · 제약 이름만 남긴 오류(쿼리 · 값 · 원인 객체 없음)', () => {
    const e = scrubDbError(new DrizzleQueryError('insert into "iam"."users" ("id", "pw_hash") values ($1, $2)', ['kim', HASH], pgErr));
    const shown = `${inspect(e, { depth: 10 })}\n${String(e.stack)}\n${JSON.stringify(e)}`;
    expect(shown).not.toContain(HASH);
    expect(shown).not.toContain('params:');
    expect(shown).not.toContain('Failing row');
    expect(e.message).toBe('사용자 관리 저장 실패(code 23502 · 표 users · 칸 mail)');
    expect(e.cause).toBeUndefined();
  });

  it('[TP105-03] 제약 이름이 있으면 함께 — 객체가 아닌 오류 · 모르는 오류도 code 없이 감싼다', () => {
    const viaCause = scrubDbError({ cause: { code: '23514', constraint: 'users_kind_ck', detail: HASH } });
    expect(viaCause.message).toBe('사용자 관리 저장 실패(code 23514 · 제약 users_kind_ck)');
    expect(scrubDbError('boom').message).toBe('사용자 관리 저장 실패(code 알 수 없음)');
    expect(scrubDbError(new Error(HASH)).message).not.toContain(HASH);
  });

  it('[TP105-03] 정제 대상은 쿼리 값을 실을 수 있는 DB 오류만 — DrizzleQueryError · pg 오류(severity · code), 프로그램 오류는 원인을 잃지 않게 그대로', () => {
    expect(isDbError(new DrizzleQueryError('select 1', [HASH], pgErr))).toBe(true);
    expect(isDbError({ severity: 'ERROR', code: '40P01', detail: 'Process 1 waits for ShareLock' })).toBe(true);
    expect(isDbError({ cause: { severity: 'ERROR', code: '23514' } })).toBe(true);
    expect(isDbError(new TypeError('x is not a function'))).toBe(false);
    expect(isDbError(Object.assign(new Error('ECONNRESET'), { code: 'ECONNRESET' }))).toBe(false);
    expect(isDbError('boom')).toBe(false);
  });
});

describe('마지막 Admin — 사용 중(중지 아님)인 Admin이 0명이 되는 변경', () => {
  it('대상이 유일한 사용 중 Admin이고 변경 뒤 Admin이 아니게 되면 막는다', () => {
    expect(leavesNoAdmin({ activeAdminIds: ['a'], targetId: 'a', targetActiveAdminAfter: false })).toBe(true);
    expect(leavesNoAdmin({ activeAdminIds: ['a', 'b'], targetId: 'a', targetActiveAdminAfter: false })).toBe(false);
    expect(leavesNoAdmin({ activeAdminIds: ['a'], targetId: 'a', targetActiveAdminAfter: true })).toBe(false);
    // 대상이 지금 사용 중 Admin이 아니면 그 변경으로 줄지 않는다
    expect(leavesNoAdmin({ activeAdminIds: [], targetId: 'x', targetActiveAdminAfter: false })).toBe(false);
  });
});

describe('바뀐 것 · 감사 act — 목업 709줄 순서(역할 변경 › 담당 시스템 변경 › 소속 · 기한 · 조회 범위 변경 › 사용자 정보 수정)', () => {
  it('바뀐 것이 없으면 changed: false', () => {
    expect(describeUserChange(STATE, { ...STATE })).toMatchObject({ changed: false });
  });

  it('역할이 바뀌면 act 역할 변경 · why = 전 → 후(조회만 표시) · 빼면 회수', () => {
    const d = describeUserChange(STATE, { ...STATE, roles: [], systems: ['ERP'] });
    expect(d).toMatchObject({ changed: true, act: '역할 변경', rolesRemoved: true, systemsReduced: true });
    expect(d.why).toBe('역할 모델러 → 조회만 · 담당 RQMS → ERP');
    expect(describeUserChange({ ...STATE, roles: [] }, STATE)).toMatchObject({ act: '역할 변경', rolesRemoved: false, why: '역할 조회만 → 모델러' });
  });

  it('담당 시스템만 — 줄이면 회수, 넓히기만 하면 회수 없음, 전체로 바꾸면 줄이기 아님', () => {
    expect(describeUserChange({ ...STATE, systems: ['ERP', 'RQMS'] }, STATE)).toMatchObject({ act: '담당 시스템 변경', systemsReduced: true, why: '담당 ERP, RQMS → RQMS' });
    expect(describeUserChange(STATE, { ...STATE, systems: ['ERP', 'RQMS'] })).toMatchObject({ act: '담당 시스템 변경', systemsReduced: false });
    expect(describeUserChange(STATE, { ...STATE, systems: ['전체'] })).toMatchObject({ systemsReduced: false });
  });

  it('소속 · 기한 · 조회 범위', () => {
    const d = describeUserChange(STATE, { ...STATE, kind: 'out', until: '2027-01-01', viewScope: null });
    expect(d).toMatchObject({ act: '소속 · 기한 · 조회 범위 변경', rolesRemoved: false, systemsReduced: false });
    expect(d.why).toBe('내부 · 조회 기관 전체 → 외주 · 기한 2027-01-01 · 조회 담당 시스템');
    expect(describeUserChange(STATE, { ...STATE, viewScope: 'sys', viewWhy: '감사 대응' }).why).toBe('내부 · 조회 기관 전체 → 내부 · 조회 담당 시스템(예외: 감사 대응)');
  });

  it('연락처 · 이름 · 회사 · 부서만이면 사용자 정보 수정 — why는 바뀐 칸 이름(개인정보 값은 남기지 않는다)', () => {
    const d = describeUserChange(STATE, { ...STATE, phone: '02-123-4567', company: '새 회사' });
    expect(d).toMatchObject({ changed: true, act: '사용자 정보 수정', why: '회사명 · 전화번호 수정' });
    expect(d.why).not.toContain('02-123-4567');
  });

  it('자기 보호 칸 — 역할 · 담당 · 소속 · 기한 · 조회 범위', () => {
    expect(selfProtectedChange(STATE, { ...STATE, phone: '02-123-4567', name: '김삼' })).toBe(false);
    for (const n of [{ roles: [] as Role[] }, { systems: ['ERP'] }, { kind: 'out' as const }, { until: '2027-01-01' }, { viewScope: 'sys' as const, viewWhy: 'x' }]) {
      expect(selfProtectedChange(STATE, { ...STATE, ...n })).toBe(true);
    }
  });
});

describe('임시 비밀번호 — node:crypto 난수 12자 · 네 종류 글자 · 규칙으로 다시 만들지 않음(목업 app.js 64줄)', () => {
  it('12자 · 대문자 · 소문자 · 숫자 · 특수문자를 하나씩 품고 · 헷갈리는 글자가 없고 · 매번 다르다', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const pw = tempPassword();
      expect(pw).toHaveLength(12);
      for (const re of [/[A-Z]/, /[a-z]/, /[2-9]/, /[!@#$%*?]/]) expect(pw).toMatch(re);
      expect(pw).not.toMatch(/[IlOo01]/);
      // 길이 · 영문 · 숫자 · 특수문자 · 공백 규칙은 만드는 방식으로 늘 지킨다
      expect(passwordProblems(pw).filter((p) => p.rule !== 'triple_repeat')).toEqual([]);
      seen.add(pw);
    }
    expect(seen.size).toBe(200);
  });

  it('비밀번호 규칙(passwordProblems)으로 다시 만들지 않는다 — 난수 한 판이 곧 결과(F-175 지시서)', () => {
    let calls = 0;
    const pw = tempPassword(() => { calls++; return 0; }); // 언제나 첫 글자 — 같은 문자가 3번 넘게 이어진다
    expect(pw).toHaveLength(12);
    expect(passwordProblems(pw).map((p) => p.rule)).toEqual(['triple_repeat']);
    expect(calls).toBe(12 + 11); // 글자 12번 + 섞기 11번 — 다시 만든 판이 없다
  });
});

describe('감사 act → 종류(목업 audit.html 62줄 F2 규칙 그대로)', () => {
  const F2 = (a: string) => (/역할|계정|사용자|인증|비밀번호|잠금/.test(a) ? 'role' : /설정|검수 기준/.test(a) ? 'set' : /후보/.test(a) ? 'dict' : 'set');
  it('이 작업이 쓰는 act는 모두 표에 있고 종류는 F2와 같다', () => {
    expect(USER_ACTS).toEqual([
      '사용자 등록', '첫 기관 담당자 지정', '역할 변경', '담당 시스템 변경', '소속 · 기한 · 조회 범위 변경', '사용자 정보 수정',
      '비밀번호 초기화', '계정 잠금 해제', '계정 사용 중지', '계정 다시 사용',
      '사용자 삭제', '인증 방식 변경', // T-P5-002
    ]);
    for (const act of USER_ACTS) expect(kindOfAct(act), act).toBe(F2(act));
    expect(kindOfAct('담당 시스템 변경')).toBe('set');
    expect(kindOfAct('역할 변경')).toBe('role');
  });
});

describe('오류 — domain 코드 · 문구, detail은 apps/api AppError에', () => {
  it('감사 실패 문구는 verb 자리표시(F-088)', () => {
    expect(apiError('SERVER_AUDIT_FAILED', { verb: '등록하' })).toEqual({ code: 'SERVER_AUDIT_FAILED', message: '감사 로그를 남기지 못했습니다 — 등록하지 않았습니다(원래대로 되돌렸습니다)' });
  });

  it('fail()은 domain 상태 · 문구 · field · detail을 싣는다 — 기존 AppError 호출 모양은 그대로', () => {
    const e = fail('CONFLICT_STATE', { action: '저장' }, { detail: { reason: 'last_admin' } });
    expect(e.getStatus()).toBe(409);
    expect(e.getResponse()).toEqual({ code: 'CONFLICT_STATE', message: '저장하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요', detail: { reason: 'last_admin' } });
    expect(fail('VALIDATION_REQUIRED_INPUT', { label: 'ID' }, { field: 'id' }).getResponse()).toEqual({ code: 'VALIDATION_REQUIRED_INPUT', message: 'ID를 입력하세요', field: 'id' });
    expect(new AppError(400, 'x', 'm', 'f').getResponse()).toEqual({ code: 'x', message: 'm', field: 'f' });
    expect(new AppError(400, 'x', 'm').getResponse()).toEqual({ code: 'x', message: 'm' });
  });

  it('충돌 이유(detail.reason) 목록', () => {
    expect(CONFLICT_REASONS).toEqual(['no_confirmer', 'pending_exists', 'last_admin', 'not_locked', 'sso_account', 'already_stopped', 'not_stopped']);
  });
});

describe('서비스 재검사 — 가드를 지나도 실행 직전에 canUser(users)를 다시(DB에 가기 전)', () => {
  const actor = (roles: Role[], o: Partial<Actor> = {}): Actor => ({ id: 'me', name: '나', roles, systems: ['전체'], status: 'active', ...o });
  const untouchable = new Proxy({}, { get: () => { throw new Error('DB_TOUCHED'); } });
  const svc = new UsersService(untouchable as never, untouchable as never, untouchable as never);
  const O: WriteOrigin = { ip: null, rev: 0 };
  const calls: Array<[string, (a: Actor) => Promise<unknown>]> = [
    ['목록', (a) => svc.list(a, {})],
    ['상세', (a) => svc.get(a, 'kim')],
    ['등록', (a) => svc.create(a, VALID, O)],
    ['수정', (a) => svc.update(a, 'kim', { phone: '02-123-4567' }, O)],
    ['초기화', (a) => svc.resetPassword(a, 'kim', O)],
    ['잠금 해제', (a) => svc.unlock(a, 'kim', O)],
    ['중지', (a) => svc.stop(a, 'kim', { why: '퇴사' }, O)],
    ['다시 사용', (a) => svc.resume(a, 'kim', O)],
  ];
  const denied: Array<[string, Actor]> = [
    ['DA', actor(['da'])], ['기관 담당자', actor(['owner'])], ['감리', actor(['auditor'])], ['모델러', actor(['modeler'])],
    ['업무 담당자', actor(['biz'])], ['조회만', actor([])], ['중지된 Admin', actor(['admin'], { status: 'stopped' })], ['기한 지난 Admin', actor(['admin'], { until: '2000-01-01' })],
  ];

  it.each(denied)('%s는 모든 동작이 403 FORBIDDEN(Admin만 사용자 관리)', async (_, a) => {
    for (const [what, call] of calls) {
      const r = await caughtAsync(() => call(a));
      expect(r.status, what).toBe(403);
      expect(r.body, what).toEqual({ code: 'FORBIDDEN', message: 'Admin만 사용자 관리할 수 있습니다' });
    }
  });

  it('Admin은 재검사를 지나 DB로 간다', async () => {
    for (const [, call] of calls) await expect(call(actor(['admin']))).rejects.toThrow('DB_TOUCHED');
  });

  it('자기 계정 초기화 · 잠금 해제 · 중지 · 다시 사용은 403 FORBIDDEN_SELF_ROLE_CHANGE(DB에 가기 전)', async () => {
    const me = actor(['admin'], { id: 'kim' });
    for (const call of [() => svc.resetPassword(me, 'kim', O), () => svc.unlock(me, 'kim', O), () => svc.stop(me, 'kim', { why: '퇴사' }, O), () => svc.resume(me, 'kim', O)]) {
      expect((await caughtAsync(call)).body).toEqual({ code: 'FORBIDDEN_SELF_ROLE_CHANGE', message: '자기 역할은 스스로 바꿀 수 없습니다' });
    }
  });

  it('입력 검사는 DB에 가기 전 — 등록 400 · 중지 사유 400', async () => {
    const admin = actor(['admin']);
    expect((await caughtAsync(() => svc.create(admin, { ...VALID, id: '1bad' }, O))).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'id' });
    expect((await caughtAsync(() => svc.stop(admin, 'kim', {}, O))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect((await caughtAsync(() => svc.update(admin, 'kim', { areas: ['a'] }, O))).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas' });
    expect((await caughtAsync(() => svc.list(admin, { cursor: 'broken' }))).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
  });
});

describe('영향 조회 · 저장이 같은 변경 후 기한으로 판단(D-137 · TP4104-02)', () => {
  it('[BH-settings-112][N-01] 기관 담당자 0명 · 만료된 계정 — 기한을 늘리며 기관 담당자를 주면 첫 지정(boot), 기한을 그대로 두면 확인(confirm)', () => {
    const prev = { roles: ['modeler'] as Role[], systems: ['ERP'], areas: [] };
    const next = { roles: ['modeler', 'owner'] as Role[], systems: ['ERP'], areas: [] };
    const o = { activeOwners: 0, today: '2026-12-13', status: 'active' as const, until: '2026-01-01' };
    expect(gateAfterChange(prev, next, { ...o, untilChange: '2099-12-31' }).kind).toBe('boot');
    expect(gateAfterChange(prev, next, { ...o, untilChange: null }).kind).toBe('boot'); // 기한을 지움 = 기한 없음
    expect(gateAfterChange(prev, next, o).kind).toBe('confirm'); // 바꾸지 않으면 지금 기한(만료)
    expect(gateAfterChange(prev, next, { ...o, until: '2099-12-31', untilChange: '2026-01-01' }).kind).toBe('confirm');
  });

  it('영향 조회 본문 — until은 선택(YYYY-MM-DD · null), 형식이 틀리면 400 field until', () => {
    const b = { userId: 'tmod', roles: ['owner'], systems: ['ERP'] };
    expect(parseRoleImpact(b).until).toBeUndefined();
    expect(parseRoleImpact({ ...b, until: '2099-12-31' }).until).toBe('2099-12-31');
    expect(parseRoleImpact({ ...b, until: null }).until).toBeNull();
    for (const bad of ['2099-13-40', 'x', 5]) expect(caught(() => parseRoleImpact({ ...b, until: bad }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'until' } });
  });
});
