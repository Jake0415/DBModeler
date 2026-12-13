import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AREAS_BIZ_ONLY_MSG, applyUserPatch, areasOutsideMsg, mergeUserPatch, parseCreateUser, parseUpdateUser, type UserState } from '../../src/iam/user-input.js';
import { describeUserChange, highRoleGate, selfProtectedChange, type OwnerStanding } from '../../src/iam/user-rules.js';

// T-P2-605 할당 업무 영역(FB-7 §1 · §4 · F7-01 · F7-03 · F7-05) — 입력 · 넓히기 확인(D-017) · 감사 문구 · 회수 판단(순수 · DB 없이).
// DB 검사(없는 · 지운 영역 · 담당 시스템 밖)와 저장 · 세션 회수 · 감사는 test/integration/approvals-biz.test.ts.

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

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const BIZ: UserState = {
  company: '한국데이터', org: '인사팀', name: '정업무', phone: '010-1234-5678', mail: 'jung@example.co.kr',
  roles: ['biz'], systems: ['ERP'], areas: [A1], kind: 'in', until: null, viewScope: null, viewWhy: null,
};
const VALID = { id: 'jung.biz', company: '한국데이터', org: '인사팀', name: '정업무', phone: '010-1234-5678', mail: 'jung@example.co.kr', systems: ['ERP'] };
const TODAY = '2026-12-08';
const ACTIVE: OwnerStanding = { status: 'active', until: null };
const gate = (prev: Pick<UserState, 'roles' | 'systems' | 'areas'> | null, next: Pick<UserState, 'roles' | 'systems' | 'areas'>) =>
  highRoleGate(prev, next, { activeOwners: 1, targetAfter: ACTIVE, today: TODAY });

describe('할당 업무 영역 입력 — 업무 담당자 역할에만 · 영역 id(uuid) 소문자 · 중복 하나로', () => {
  it('[BH-settings-155][FB-7] 등록 · 수정 본문에 areas를 받는다 — 소문자 · 중복 제거 · 정렬', () => {
    expect(parseCreateUser({ ...VALID, roles: ['biz'], areas: [A2, A1.toUpperCase(), A1] })).toMatchObject({ roles: ['biz'], areas: [A1, A2] });
    expect(parseUpdateUser({ areas: [A2.toUpperCase()] })).toEqual({ areas: [A2] });
  });

  it('[BH-settings-155][FB-7] 업무 담당자가 아닌데 영역을 주면 400 VALIDATION_FORMAT(field areas) — 목업 settings.html 601줄 문구', () => {
    const e = caught(() => parseCreateUser({ ...VALID, roles: ['modeler'], areas: [A1] }));
    expect(e.status).toBe(400);
    expect(e.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas', message: '할당 업무 영역은 업무 담당자 역할에만 둡니다' });
    expect(AREAS_BIZ_ONLY_MSG).toBe('할당 업무 영역은 업무 담당자 역할에만 둡니다');
    expect(caught(() => applyUserPatch({ ...BIZ, roles: ['modeler'], areas: [] }, parseUpdateUser({ areas: [A1] }))).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas' });
  });

  it('[FB-7] 영역 id 모양이 틀리면 400 VALIDATION_FORMAT · 배열이 아니면 VALIDATION_MALFORMED', () => {
    expect(caught(() => parseUpdateUser({ areas: ['e_hr'] })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas' });
    expect(caught(() => parseUpdateUser({ areas: A1 })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'areas' });
  });

  it('[FB-7] 업무 담당자 역할을 빼면 할당도 비운다(areas를 보내지 않아도)', () => {
    expect(applyUserPatch(BIZ, parseUpdateUser({ roles: ['modeler'] }))).toMatchObject({ roles: ['modeler'], areas: [] });
    expect(mergeUserPatch(BIZ, { roles: ['modeler'] }).areas).toEqual([]);
    expect(applyUserPatch(BIZ, parseUpdateUser({ phone: '02-123-4567' })).areas).toEqual([A1]);
  });

  it('[FB-7] 담당 시스템 밖 문구 — 목업 602줄 그대로(영역 이름 나열)', () => {
    expect(areasOutsideMsg(['인사관리', '급여'])).toBe('담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 인사관리, 급여');
  });
});

describe('할당 넓히기 = 기관 담당자 확인(D-017 · F7-01 — 목업 gateHigh 521 ~ 531줄), 줄이기만 바로', () => {
  it('[BH-settings-155][F7-01] 업무 담당자의 할당을 넓히면 기관 담당자 확인 요청(confirm role_widen — areas = 넓힌 영역, 지금은 이전 할당만 저장)', () => {
    expect(gate(BIZ, { ...BIZ, areas: [A1, A2] })).toMatchObject({ kind: 'confirm', reqKind: 'role_widen', roles: [], systems: [], areas: [A2], applyNow: { roles: BIZ.roles, areas: [A1] }, after: { areas: [A1, A2] } });
  });

  it('[BH-settings-155][F7-01] 줄이기 · 비우기 · 그대로는 바로(ok)', () => {
    expect(gate({ ...BIZ, areas: [A1, A2] }, BIZ)).toEqual({ kind: 'ok' });
    expect(gate(BIZ, { ...BIZ, areas: [] })).toEqual({ kind: 'ok' });
    expect(gate(BIZ, BIZ)).toEqual({ kind: 'ok' });
  });

  it('[F7-01] 업무 담당자 역할을 새로 주면(높은 역할) 영역도 함께 확인 요청에 싣는다', () => {
    expect(gate({ ...BIZ, roles: ['modeler'], areas: [] }, BIZ)).toMatchObject({ kind: 'confirm', reqKind: 'role_grant', roles: ['biz'], systems: [], areas: [A1], applyNow: { areas: [] }, after: { areas: [A1] } });
    expect(gate(null, BIZ)).toMatchObject({ kind: 'confirm', reqKind: 'role_grant', roles: ['biz'], systems: [], areas: [A1], applyNow: { areas: [] }, after: { areas: [A1] } });
  });
});

describe('바뀐 것 · 감사 — 할당 업무 영역 전 → 후(F7-05) · 줄이면 세션 회수(F7-03)', () => {
  const names = (id: string) => (id === A1 ? '인사관리' : id === A2 ? '급여' : id);

  it('[BH-settings-155][F7-05] 할당만 줄이면 act 사용자 정보 수정 · why 할당 업무 영역 전 → 후 · areasReduced', () => {
    const d = describeUserChange({ ...BIZ, areas: [A1, A2] }, BIZ, names);
    expect(d).toMatchObject({ changed: true, act: '사용자 정보 수정', areasReduced: true, rolesRemoved: false, systemsReduced: false });
    expect(d.why).toBe('할당 업무 영역 인사관리, 급여 → 인사관리');
  });

  it('[F7-05] 비우면 — 표시 · 넓히면 줄이기 아님 · 역할 · 담당과 함께면 목업 709줄 순서', () => {
    expect(describeUserChange(BIZ, { ...BIZ, areas: [] }, names)).toMatchObject({ areasReduced: true, why: '할당 업무 영역 인사관리 → —' });
    expect(describeUserChange({ ...BIZ, areas: [] }, BIZ, names)).toMatchObject({ areasReduced: false, why: '할당 업무 영역 — → 인사관리' });
    const d = describeUserChange(BIZ, { ...BIZ, roles: ['modeler'], systems: ['RQMS'], areas: [] }, names);
    expect(d).toMatchObject({ act: '역할 변경', why: '역할 업무 담당자 → 모델러 · 담당 ERP → RQMS · 할당 업무 영역 인사관리 → —' });
  });

  it('[FB-7] 이름 함수가 없으면 영역 id 그대로 · 자기 보호 칸에 할당 영역 포함', () => {
    expect(describeUserChange(BIZ, { ...BIZ, areas: [] }).why).toBe(`할당 업무 영역 ${A1} → —`);
    expect(selfProtectedChange(BIZ, { ...BIZ, areas: [] })).toBe(true);
  });
});
