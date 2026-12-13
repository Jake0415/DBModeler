import { describe, expect, it } from 'vitest';
import { ADMIN_REQUEST_ACTIONS, ADMIN_REQUEST_KINDS, ADMIN_REQUEST_STATUSES, HIGH_ROLES, type Actor, type ApprovalDoc } from '@neodb/domain';
import {
  ADMIN_REQUEST_ACTIONS_R, ADMIN_REQUEST_KINDS_R, ADMIN_REQUEST_STATUSES_R, HIGH_ROLES_R, adminConfirmDeny, adminConfirmPerm, adminConfirmersOf, adminRequestNext, adminRequestStale,
  applyPolicyLoosen, canConfirmAdminRequest, countsAsActiveOwner, highRoleGate, isHighRole, isProjectHeir, pendingGrantOf, policyLoosening, policyLoosenWhat, policyUpdateLoosening, profileWithdrawCheck, projectClosePlan,
  riskyCombo, roleChangeImpact, type RulesCtx,
} from '../src/index.js';

/** T-P4-101 — 관리 변경 확인 요청 · 사업 종료 판정(목업 app.js 1467 ~ 1478 · settings.html 470 ~ 553 · 767 ~ 815 · approvals.html 219 ~ 245) */
const U = (o: Partial<Actor> & Pick<Actor, 'id' | 'roles'>): Actor => ({ name: o.id, systems: ['전체'], status: 'active', ...o });
const adm = U({ id: 'adm', roles: ['admin'] });
const own = U({ id: 'own', roles: ['owner'] });
const own2 = U({ id: 'own2', roles: ['owner'] });
const da = U({ id: 'da', roles: ['da'] });
const mod = U({ id: 'mod', roles: ['modeler'], systems: ['ERP'] });
const ctxOf = (users: Actor[], today = '2026-12-13'): RulesCtx => ({ today, org: { finalDict: true, finalModel: {} }, users, systemOfArea: (a) => ({ e_hr: 'ERP', rq: 'RQMS' })[a] ?? null });

describe('T-P4-101 값 목록이 domain과 같다', () => {
  it('종류 · 상태 · 동작 · 높은 역할', () => {
    expect([...ADMIN_REQUEST_KINDS_R]).toEqual([...ADMIN_REQUEST_KINDS]);
    expect([...ADMIN_REQUEST_STATUSES_R]).toEqual([...ADMIN_REQUEST_STATUSES]);
    expect([...ADMIN_REQUEST_ACTIONS_R]).toEqual([...ADMIN_REQUEST_ACTIONS]);
    expect([...HIGH_ROLES_R]).toEqual([...HIGH_ROLES]);
    expect(['biz', 'da', 'owner', 'admin', 'auditor', 'modeler'].map((r) => isHighRole(r as never))).toEqual([true, true, true, true, true, false]);
  });
});

describe('T-P4-101 결재 정책 느슨해짐(R-01 · F-322)', () => {
  const b = { finalDict: true, finalModel: { RQMS: false }, selfAppr: false };
  it('[BH-settings-020] 사전 최종 승인 끔 · 모델 최종 승인 끔 · 자기 승인 허용만 느슨해짐 — 나머지(조이기)는 바로 적용', () => {
    const r = policyLoosening(b, { finalDict: false, finalModel: { ERP: false }, selfAppr: true });
    expect(r.loosen).toEqual({ before: { finalDict: true, finalModel: { ERP: true }, selfAppr: false }, after: { finalDict: false, finalModel: { ERP: false }, selfAppr: true } });
    // 지금 적용할 값 = 느슨해지는 칸은 이전 값 그대로, 모델 최종 승인 RQMS를 다시 켠 것(조이기)은 바로
    expect(r.applyNow).toEqual({ finalDict: true, finalModel: {}, selfAppr: false });
    expect(policyLoosenWhat(r.loosen!, { ERP: '통합ERP' })).toBe('사전 신청 최종 승인 끔 · 모델 확정 최종 승인 끔(통합ERP) · 자기 승인 허용');
  });
  it('조이기만 있으면 확인 요청 없음, 이미 꺼진 시스템을 다시 끔은 느슨해짐 아님', () => {
    expect(policyLoosening(b, { finalDict: true, finalModel: { RQMS: false }, selfAppr: false })).toEqual({ loosen: null, applyNow: b });
    expect(policyLoosening({ finalDict: false, finalModel: {}, selfAppr: true }, { finalDict: true, finalModel: {}, selfAppr: false })).toEqual({ loosen: null, applyNow: { finalDict: true, finalModel: {}, selfAppr: false } });
    // selfAppr 없음 = 허용(29 R-02 — false만 비허용)
    expect(policyLoosening({ finalDict: true, finalModel: {} }, { finalDict: true, finalModel: {}, selfAppr: true }).loosen).toBeNull();
    expect(policyLoosenWhat({ before: { selfAppr: false }, after: { selfAppr: true } }, {})).toBe('자기 승인 허용');
  });
  it('확인되면 적용 — 꺼짐만 저장(없는 키 = 켬)', () => {
    expect(applyPolicyLoosen({ finalDict: true, finalModel: { RQMS: false }, selfAppr: false }, { finalDict: false, finalModel: { ERP: false }, selfAppr: true })).toEqual({ finalDict: false, finalModel: { RQMS: false, ERP: false }, selfAppr: true });
    expect(applyPolicyLoosen({ finalDict: true, finalModel: {} }, { selfAppr: true })).toEqual({ finalDict: true, finalModel: {}, selfAppr: true });
  });
});

describe('T-P4-101 높은 역할 부여 · 담당 넓히기(R-03 · D-017)', () => {
  const o = { activeOwners: 1, targetAfter: { status: 'active' as const, until: null }, today: '2026-12-13' };
  it('[BH-settings-100] 모델러 → DA 부여: DA는 확인 대기, 나머지는 바로 — before = 바로 적용한 값, after = 요청한 전체 값', () => {
    const g = highRoleGate({ roles: ['modeler'], systems: ['ERP'], areas: [] }, { roles: ['modeler', 'da'], systems: ['ERP', 'RQMS'], areas: [] }, o);
    expect(g).toEqual({ kind: 'confirm', reqKind: 'role_grant', roles: ['da'], systems: [], areas: [], applyNow: { roles: ['modeler'], systems: ['ERP', 'RQMS'], areas: [] }, after: { roles: ['modeler', 'da'], systems: ['ERP', 'RQMS'], areas: [] } });
  });
  it('[BH-settings-101] 높은 역할을 가진 채 담당 시스템 더함 = 담당 넓히기(넓히는 시스템은 확인 대기), 지금 ‘전체’면 넓히기 없음', () => {
    const g = highRoleGate({ roles: ['da'], systems: ['ERP'], areas: [] }, { roles: ['da'], systems: ['ERP', 'RQMS'], areas: [] }, o);
    expect(g).toMatchObject({ kind: 'confirm', reqKind: 'role_widen', roles: [], systems: ['RQMS'], applyNow: { roles: ['da'], systems: ['ERP'], areas: [] } });
    expect(highRoleGate({ roles: ['da'], systems: ['전체'] }, { roles: ['da'], systems: ['전체'] }, o)).toEqual({ kind: 'ok' });
    // 모델러만이면 시스템을 더해도 바로
    expect(highRoleGate({ roles: ['modeler'], systems: ['ERP'] }, { roles: ['modeler'], systems: ['ERP', 'RQMS'] }, o)).toEqual({ kind: 'ok' });
  });
  it('[BH-settings-102] 업무 담당자 할당 영역 넓히기도 확인 대기(F7-01) — 줄이기는 바로', () => {
    const g = highRoleGate({ roles: ['biz'], systems: ['ERP'], areas: ['a1'] }, { roles: ['biz'], systems: ['ERP'], areas: ['a1', 'a2'] }, o);
    expect(g).toMatchObject({ kind: 'confirm', reqKind: 'role_widen', areas: ['a2'], applyNow: { roles: ['biz'], systems: ['ERP'], areas: ['a1'] }, after: { areas: ['a1', 'a2'] } });
    expect(highRoleGate({ roles: ['biz'], systems: ['ERP'], areas: ['a1', 'a2'] }, { roles: ['biz'], systems: ['ERP'], areas: ['a1'] }, o)).toEqual({ kind: 'ok' });
    // 업무 담당자가 아니면 영역은 비운다
    expect(highRoleGate({ roles: ['modeler'], systems: ['ERP'] }, { roles: ['modeler'], systems: ['ERP'], areas: ['a1'] }, o)).toEqual({ kind: 'ok' });
  });
  it('[N-01] 기관 담당자 0명이면 첫 기관 담당자 한 명만 바로(boot) — 중지 · 기한 지난 사람에게는 예외 없음(TP105-04)', () => {
    const z = { ...o, activeOwners: 0 };
    expect(highRoleGate({ roles: ['modeler'], systems: ['ERP'] }, { roles: ['modeler', 'owner'], systems: ['ERP'] }, z)).toEqual({ kind: 'boot' });
    expect(highRoleGate(null, { roles: ['owner'], systems: ['전체'] }, z)).toEqual({ kind: 'boot' });
    expect(highRoleGate(null, { roles: ['owner'], systems: ['전체'] }, { ...z, targetAfter: { status: 'stopped', until: null } })).toMatchObject({ kind: 'confirm', reqKind: 'role_grant' });
    expect(highRoleGate(null, { roles: ['owner'], systems: ['전체'] }, { ...z, targetAfter: { status: 'active', until: '2026-12-12' } })).toMatchObject({ kind: 'confirm' });
    expect(highRoleGate(null, { roles: ['owner', 'da'], systems: ['전체'] }, z)).toMatchObject({ kind: 'confirm', roles: ['owner', 'da'] });
    expect(countsAsActiveOwner({ status: 'locked', until: '2026-12-13' }, '2026-12-13')).toBe(true);
  });
  it('새 계정 등록 — 높은 역할은 모두 확인 대기, 업무 담당자를 새로 주면 영역도 함께', () => {
    expect(highRoleGate(null, { roles: ['modeler', 'biz'], systems: ['ERP'], areas: ['a1'] }, o)).toEqual({
      kind: 'confirm', reqKind: 'role_grant', roles: ['biz'], systems: [], areas: ['a1'], applyNow: { roles: ['modeler'], systems: ['ERP'], areas: [] }, after: { roles: ['modeler', 'biz'], systems: ['ERP'], areas: ['a1'] },
    });
  });
  it('[BH-approvals-152] 확인 대기 역할은 결재 판정 밖 — 받는 사람의 대기 부여만 모아 보이고(계정 패널), 판정은 지금 역할(user_roles)로', () => {
    const reqs = [
      { kind: 'role_grant' as const, status: 'wait' as const, target: 'mod', after: { roles: ['modeler', 'da'] as Actor['roles'], systems: ['ERP'], areas: [] }, applyNow: null },
      { kind: 'role_grant' as const, status: 'no' as const, target: 'mod', after: { roles: ['owner'] as Actor['roles'], systems: ['ERP'], areas: [] } },
      { kind: 'profile' as const, status: 'wait' as const, target: 'mod', after: { name: 'x', org: 'y' } },
    ];
    expect(pendingGrantOf(reqs, 'mod', ['modeler'])).toEqual(['da']);
    expect(pendingGrantOf(reqs, 'own', [])).toEqual([]);
  });
});

describe('T-P4-101 확인할 수 있는 사람 · 상태 전이(BH-approvals-143 ~ 156)', () => {
  const users = [adm, own, own2, da, mod, U({ id: 'ownTmp', roles: ['owner'], pwTemp: true }), U({ id: 'ownOff', roles: ['owner'], status: 'stopped' })];
  const c = ctxOf(users);
  const role = { kind: 'role_grant' as const, status: 'wait' as const, requester: 'adm', target: 'own2' };
  it('[BH-approvals-150] 신청자 · 받는 사람은 확인 불가, 기관 담당자(admin.confirm)만 — 임시 비밀번호 · 중지 제외', () => {
    expect(adminConfirmPerm('role_grant')).toBe('admin.confirm');
    expect(adminConfirmPerm('policy_loosen')).toBe('admin.confirm');
    expect(adminConfirmPerm('profile')).toBe('users');
    expect(adminConfirmDeny(c, own, role)).toBeNull();
    expect(adminConfirmDeny(c, own2, role)).toBe('self_target');
    expect(adminConfirmDeny(c, adm, role)).toBe('self_request');
    expect(adminConfirmDeny(c, da, role)).toBe('no_perm');
    expect(adminConfirmersOf(c, role).map((u) => u.id)).toEqual(['own']);
    expect(canConfirmAdminRequest(c, own, role)).toBe(true);
    expect(canConfirmAdminRequest(c, own, { ...role, status: 'ok' })).toBe(false);
    // 기관 담당자가 직접 신청한 정책 변경은 다른 기관 담당자가
    expect(adminConfirmersOf(c, { kind: 'policy_loosen', status: 'wait', requester: 'own', target: null }).map((u) => u.id)).toEqual(['own2']);
  });
  it('[BH-mypage-075] 이름 · 부서 수정은 Admin(users)이 확인 — 신청한 Admin 자신은 불가', () => {
    const p = { kind: 'profile' as const, status: 'wait' as const, requester: 'mod', target: 'mod' };
    expect(adminConfirmersOf(c, p).map((u) => u.id)).toEqual(['adm']);
    expect(adminConfirmDeny(c, adm, { ...p, requester: 'adm', target: 'adm' })).toBe('self_request');
  });
  it('상태 머신 — wait에서만 움직이고, 기한이 지나면 무엇을 해도 expired', () => {
    const w = { status: 'wait' as const, until: '2026-12-20T00:00:00.000Z' };
    const now = '2026-12-13T00:00:00.000Z';
    expect(adminRequestNext(w, 'confirm', { now, deny: null, isRequester: false, stale: false })).toEqual({ ok: true, to: 'ok' });
    expect(adminRequestNext(w, 'confirm', { now, deny: null, isRequester: false, stale: true })).toEqual({ ok: false, error: 'stale', to: 'stale' }); // TP4101-01 — stale 저장 + 감사 뒤 409 CONFLICT_STATE(D-130 ④)
    expect(adminRequestNext(w, 'reject', { now, deny: null, isRequester: false })).toEqual({ ok: true, to: 'no' });
    expect(adminRequestNext(w, 'confirm', { now, deny: 'self_request', isRequester: true })).toEqual({ ok: false, error: 'self_request' });
    expect(adminRequestNext(w, 'reject', { now, deny: 'no_perm', isRequester: false })).toEqual({ ok: false, error: 'no_perm' });
    expect(adminRequestNext(w, 'withdraw', { now, deny: 'self_request', isRequester: true })).toEqual({ ok: true, to: 'withdrawn' });
    expect(adminRequestNext(w, 'withdraw', { now, deny: null, isRequester: false })).toEqual({ ok: false, error: 'not_requester' });
    expect(adminRequestNext(w, 'expire', { now, deny: null, isRequester: false })).toEqual({ ok: false, error: 'not_due' });
    const late = '2026-12-20T00:00:00.000Z';
    expect(adminRequestNext(w, 'expire', { now: late, deny: null, isRequester: false })).toEqual({ ok: true, to: 'expired' });
    for (const a of ['confirm', 'reject', 'withdraw'] as const) expect(adminRequestNext(w, a, { now: late, deny: null, isRequester: true })).toEqual({ ok: false, error: 'already_decided', to: 'expired' });
    for (const s of ['ok', 'no', 'withdrawn', 'expired', 'stale'] as const) for (const a of ADMIN_REQUEST_ACTIONS_R) expect(adminRequestNext({ ...w, status: s }, a, { now, deny: null, isRequester: true })).toEqual({ ok: false, error: 'already_decided' });
  });
});

describe('T-P4-101 수정 1 — 결재 정책 저장 본문 · 이름 · 부서 요청 취소', () => {
  it('[TP4101-03] approvalsUpdatePolicy 본문(finalDict · selfAppr — finalModel 없음)은 지금 정책에 덮어써 판정하고 시스템별 최종 승인 설정을 보존한다', () => {
    const cur = { finalDict: true, finalModel: { ERP: false, RQMS: true }, selfAppr: false };
    expect(policyUpdateLoosening(cur, { finalDict: true, selfAppr: false })).toEqual({ loosen: null, applyNow: { finalDict: true, finalModel: { ERP: false }, selfAppr: false } });
    expect(policyUpdateLoosening(cur, { finalDict: false, selfAppr: true })).toEqual({
      loosen: { before: { finalDict: true, selfAppr: false }, after: { finalDict: false, selfAppr: true } },
      applyNow: { finalDict: true, finalModel: { ERP: false }, selfAppr: false },
    });
    // 조이기는 바로 — 시스템별 꺼짐(ERP)은 그대로
    expect(policyUpdateLoosening({ finalDict: false, finalModel: { ERP: false }, selfAppr: true }, { finalDict: true, selfAppr: false }).applyNow).toEqual({ finalDict: true, finalModel: { ERP: false }, selfAppr: false });
    // 원본은 바꾸지 않는다
    expect(cur).toEqual({ finalDict: true, finalModel: { ERP: false, RQMS: true }, selfAppr: false });
  });
  it('[TP4101-02][F11-05] 이름 · 부서 요청 취소 — 요청 id와 rev를 함께 본다(끝난 요청 A 화면에서 새 요청 B를 취소하지 못함)', () => {
    const b = { id: 'B', rev: 1 };
    expect(profileWithdrawCheck(b, { id: 'B', rev: 1 })).toBe('ok');
    expect(profileWithdrawCheck(b, { id: 'A', rev: 1 })).toBe('request_changed');
    expect(profileWithdrawCheck(b, { id: 'B', rev: 2 })).toBe('stale_revision');
    expect(profileWithdrawCheck(null, { id: 'A', rev: 1 })).toBe('not_found');
  });
});

describe('T-P4-101 시작 값이 바뀌면 적용 안 함(목업 arStale — Codex R-01)', () => {
  it('정책 — 요청 뒤 같은 칸을 누가 바꿨으면 stale', () => {
    const before = { finalDict: true, finalModel: { ERP: true }, selfAppr: false };
    const cur = { finalDict: true, finalModel: {}, selfAppr: false };
    expect(adminRequestStale('policy_loosen', before, cur)).toBe(false);
    expect(adminRequestStale('policy_loosen', before, { ...cur, finalDict: false })).toBe(true);
    expect(adminRequestStale('policy_loosen', before, { ...cur, finalModel: { ERP: false } })).toBe(true);
    expect(adminRequestStale('policy_loosen', before, { ...cur, selfAppr: true })).toBe(true);
    expect(adminRequestStale('policy_loosen', before, { ...cur, selfAppr: undefined })).toBe(true);
    // 요청과 상관없는 칸은 보지 않는다
    expect(adminRequestStale('policy_loosen', { selfAppr: false }, { ...cur, finalDict: false })).toBe(false);
  });
  it('역할 — 대상이 없음 · 중지 · 기한 지남 · 역할 · 담당 · 영역이 바뀜(순서 무관)', () => {
    const before = { roles: ['modeler', 'biz'] as Actor['roles'], systems: ['ERP', 'RQMS'], areas: ['a1'] };
    const cur = { status: 'active' as const, until: null, roles: ['biz', 'modeler'] as Actor['roles'], systems: ['RQMS', 'ERP'], areas: ['a1'] };
    const t = '2026-12-13';
    expect(adminRequestStale('role_grant', before, cur, t)).toBe(false);
    expect(adminRequestStale('role_widen', before, null, t)).toBe(true);
    expect(adminRequestStale('role_grant', before, { ...cur, status: 'stopped' }, t)).toBe(true);
    expect(adminRequestStale('role_grant', before, { ...cur, until: '2026-12-12' }, t)).toBe(true);
    expect(adminRequestStale('role_grant', before, { ...cur, roles: ['modeler'] }, t)).toBe(true);
    expect(adminRequestStale('role_grant', before, { ...cur, systems: ['ERP'] }, t)).toBe(true);
    expect(adminRequestStale('role_grant', before, { ...cur, areas: [] }, t)).toBe(true);
  });
  it('이름 · 부서 — 지금 이름 · 부서가 요청 때와 다르면', () => {
    expect(adminRequestStale('profile', { name: 'a', org: 'b' }, { name: 'a', org: 'b' })).toBe(false);
    expect(adminRequestStale('profile', { name: 'a', org: 'b' }, { name: 'a', org: 'c' })).toBe(true);
    expect(adminRequestStale('profile', { name: 'a', org: 'b' }, null)).toBe(true);
  });
});

describe('T-P4-101 역할 · 담당 변경 영향 보기(R-16 — 목업 previewHtml)', () => {
  const kim = U({ id: 'kim', roles: ['da'] });
  const lee2 = U({ id: 'lee2', roles: ['da'] });
  const doc = (id: string, o: Partial<ApprovalDoc> = {}): ApprovalDoc => ({ id, type: 'dict', step: 'da', req: 'mod', line: ['da', 'final'], ...o });
  it('[BH-settings-110] 늘어나는 일 · 줄어드는 일 · 담당 시스템 · 처리하던 결재에서 빠짐 · 다른 처리자 없음', () => {
    const c = ctxOf([kim, mod, own]);
    const r = roleChangeImpact(c, kim, { roles: ['modeler'], systems: ['ERP'] }, [doc('D-1'), doc('D-2', { step: 'done' })]);
    expect(r.plus).toContain('model.edit');
    expect(r.minus).toContain('appr.da');
    expect(r.plus).not.toContain('model.view'); // 모두가 가진 일('*')은 세지 않는다
    expect(r.systems).toEqual({ before: ['전체'], after: ['ERP'] });
    expect(r.lostDocs).toEqual(['D-1']);
    expect(r.orphanDocs).toEqual(['D-1']);
    const c2 = ctxOf([kim, lee2, mod, own]);
    expect(roleChangeImpact(c2, kim, { roles: ['modeler'], systems: ['ERP'] }, [doc('D-1')]).orphanDocs).toEqual([]);
  });
  it('새 계정은 이전 일 없음 · 바뀐 것이 없으면 빈 영향', () => {
    const r = roleChangeImpact(ctxOf([]), null, { roles: ['modeler'], systems: ['ERP'] }, []);
    expect(r.minus).toEqual([]);
    expect(r.plus).toContain('model.edit');
    expect(r.systems).toBeNull();
    expect(roleChangeImpact(ctxOf([kim]), kim, { roles: ['da'], systems: ['전체'] }, [])).toEqual({ plus: [], minus: [], systems: null, lostDocs: [], orphanDocs: [], risky: null });
  });
  it('[BH-settings-112] 위험한 겸임 문구(목업 riskyCombo)', () => {
    expect(riskyCombo(['admin', 'da'])).toBe('Admin + DA — 설정을 바꾸는 사람이 결재도 합니다');
    expect(riskyCombo(['admin', 'owner'])).toBe('Admin + 기관 담당자 — 설정을 바꾸는 사람이 최종 승인도 합니다');
    expect(riskyCombo(['da', 'owner'])).toBe('DA + 기관 담당자 — 한 문서의 두 단계를 같은 사람이 맡을 수 없어 결재선이 좁아집니다');
    expect(riskyCombo(['modeler', 'da'])).toBeNull();
    expect(roleChangeImpact(ctxOf([]), null, { roles: ['admin', 'da'], systems: ['전체'] }, []).risky).toBe('Admin + DA — 설정을 바꾸는 사람이 결재도 합니다');
  });
});

describe('T-P4-101 사업 종료 인계 → 일괄 중지(N-03 · R-10 · S-12)', () => {
  const pj = { id: 'PJ-01', systems: ['ERP'], endedAt: null };
  const out1 = { ...U({ id: 'out1', roles: ['modeler'], systems: ['ERP'], kind: 'out' }), projectId: 'PJ-01' };
  const out2 = { ...U({ id: 'out2', roles: ['modeler', 'admin'], systems: ['ERP'], kind: 'out' }), projectId: 'PJ-01' };
  const aud1 = { ...U({ id: 'aud1', roles: ['auditor'], systems: ['ERP'], kind: 'aud' }), projectId: 'PJ-01' };
  const inner = { ...U({ id: 'inn', roles: ['modeler'], systems: ['ERP'], kind: 'in' }), projectId: 'PJ-01' };
  const gone = { ...U({ id: 'gone', roles: ['modeler'], systems: ['ERP'], kind: 'out', status: 'stopped' }), projectId: 'PJ-01' };
  const heir = { ...U({ id: 'heir', roles: ['modeler'], systems: ['ERP', 'RQMS'], kind: 'in' }), projectId: null };
  const admin2 = { ...U({ id: 'adm2', roles: ['admin'] }), projectId: null };
  const users = [out1, out2, aud1, inner, gone, heir, admin2];
  const base = { project: pj, me: 'adm2', users, pick: ['out1', 'aud1'], heir: 'heir', docs: [{ id: 'D-1', req: 'out1', heirInLine: false }], areas: [{ id: 'a1', owner: 'out1' }], batches: [{ id: 'b1', by: 'aud1' }, { id: 'b2', by: 'inn' }], today: '2026-12-13' };
  it('[BH-settings-031] 고른 외부 계정 중지 · 내부 계정은 사업 연결만 풀기 · 신청 · 영역 · 엑셀 묶음은 인수자에게', () => {
    expect(projectClosePlan(base)).toEqual({ ok: true, stop: ['out1', 'aud1'], unlink: ['inn'], docs: ['D-1'], areas: ['a1'], batches: ['b1'] });
  });
  it('[BH-settings-032] 인수자 조건 — 내부 · 사용 중 · 임시 비밀번호 아님 · 모델러 · 사업 대상 시스템을 모두 담당 · 중지 대상 아님', () => {
    expect(isProjectHeir(heir, pj, '2026-12-13', [])).toBe(true);
    expect(isProjectHeir(out1, pj, '2026-12-13', [])).toBe(false);
    expect(isProjectHeir({ ...heir, systems: ['RQMS'] }, pj, '2026-12-13', [])).toBe(false);
    expect(isProjectHeir({ ...heir, pwTemp: true }, pj, '2026-12-13', [])).toBe(false);
    expect(isProjectHeir({ ...heir, until: '2026-12-01' }, pj, '2026-12-13', [])).toBe(false);
    expect(isProjectHeir({ ...heir, roles: ['da'] }, pj, '2026-12-13', [])).toBe(false);
    expect(isProjectHeir(heir, pj, '2026-12-13', ['heir'])).toBe(false);
    expect(isProjectHeir({ ...heir, kind: undefined }, pj, '2026-12-13', [])).toBe(true);
  });
  it('[BH-settings-033] 막는 경우 — 고른 계정 없음 · 인계할 일이 있는데 인수자 없음 · 인수자 조건 · 결재선(CI-14) · 마지막 Admin · 이미 끝난 사업', () => {
    expect(projectClosePlan({ ...base, pick: [] })).toEqual({ ok: false, reason: 'pick_required' });
    expect(projectClosePlan({ ...base, pick: ['inn'] })).toEqual({ ok: false, reason: 'pick_required' });
    expect(projectClosePlan({ ...base, pick: ['gone'] })).toEqual({ ok: false, reason: 'pick_required' });
    expect(projectClosePlan({ ...base, heir: null })).toEqual({ ok: false, reason: 'heir_required' });
    expect(projectClosePlan({ ...base, heir: 'out2' })).toEqual({ ok: false, reason: 'heir_invalid' });
    expect(projectClosePlan({ ...base, heir: 'nobody' })).toEqual({ ok: false, reason: 'heir_invalid' });
    expect(projectClosePlan({ ...base, docs: [{ id: 'D-1', req: 'out1', heirInLine: true }, { id: 'D-2', req: 'out1', heirInLine: false }] })).toEqual({ ok: false, reason: 'heir_in_line', docs: ['D-1'] });
    expect(projectClosePlan({ ...base, users: [out1, out2, aud1, inner, heir], pick: ['out2'], me: 'x' })).toEqual({ ok: false, reason: 'last_admin' });
    expect(projectClosePlan({ ...base, project: { ...pj, endedAt: '2026-12-01' } })).toEqual({ ok: false, reason: 'project_ended' });
    // 인계할 일이 없으면 인수자 없이 된다 — 나 자신(외부 계정이어도)은 중지 대상이 아니라 연결만 푼다
    expect(projectClosePlan({ ...base, pick: ['aud1'], heir: null, batches: [], me: 'out2' })).toEqual({ ok: true, stop: ['aud1'], unlink: ['out2', 'inn'], docs: [], areas: [], batches: [] });
  });
});
