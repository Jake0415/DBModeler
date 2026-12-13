import { describe, expect, it } from 'vitest';
import {
  ADMIN_REQUEST_KINDS, DELEG_DENY, DELEG_OWNER_ROLES, DELEG_SHARED_ROLES, PROXY_DENY, ROLE_CHANGE_ROLES, TEST_ACCOUNTS, type Actor, type ApprovalDoc,
} from '@neodb/domain';
import {
  ADMIN_REQUEST_KINDS_R, AUDIT_SCOPE_TARGETS, DELEG_DENY_R, DELEG_OWNER_ROLES_R, DELEG_SHARED_ROLES_R, PROXY_DENY_R, ROLE_CHANGE_ROLES_R,
  adminConfirmPerm, adminRequestStale, auditRowVisible, auditScopeFilter, auditScopeOf, buildAuditScopeMatrix, canDelegate, canUserAct, canUserActFor, docMatchesVisibility, docVisibility,
  delegCandidates, delegationDeny, delegationEnd, highRoleGate, myPermTable, projectPeriodFollowers, proxyDeny, roleChangeDeny, roleChangeOptions, roleChangePrefill,
  type RulesCtx,
} from '../src/index.js';

/**
 * T-P4-201 위임 · 감리 · 마이페이지 계약 — 순수 판정.
 * 기준: 목업 app.js 154 ~ 162줄(delegActive · delegFor · canUserAct · delegCandidates) · mypage.html 186 ~ 210 · 286 ~ 311줄 · audit.html 52 ~ 63줄 ·
 * settings.html 778줄(사업 기간 변경) · error.html 46 ~ 57줄(403 요청 버튼). 15-rbac · 29 R-08 · R-11 · R-12 · R-15.
 */
const U = (o: Partial<Actor> & Pick<Actor, 'id' | 'roles'>): Actor => ({ name: o.id, systems: ['ERP'], status: 'active', kind: 'in', ...o });
const TODAY = '2026-12-13';
const ctxOf = (users: Actor[], today = TODAY): RulesCtx => ({ today, org: { finalDict: true, finalModel: {} }, users, systemOfArea: (a) => ({ e_hr: 'ERP', rq: 'RQMS' })[a] ?? null });
const doc = (id: string, step: ApprovalDoc['step'], req: string, extra: Partial<ApprovalDoc> = {}): ApprovalDoc => ({ id, type: 'model', step, req, line: ['da', 'final'], area: 'e_hr', sysAt: { code: 'ERP' }, hist: [], ...extra });

describe('T-P4-201 값 목록이 domain과 같다', () => {
  it('위임 역할 · 거절 이유 · 대리 거절 이유 · 역할 변경 요청 역할 · 관리 변경 종류(role_change 더함)', () => {
    expect([...DELEG_OWNER_ROLES_R]).toEqual([...DELEG_OWNER_ROLES]);
    expect([...DELEG_SHARED_ROLES_R]).toEqual([...DELEG_SHARED_ROLES]);
    expect([...DELEG_DENY_R]).toEqual([...DELEG_DENY]);
    expect([...PROXY_DENY_R]).toEqual([...PROXY_DENY]);
    expect([...ROLE_CHANGE_ROLES_R]).toEqual([...ROLE_CHANGE_ROLES]);
    expect([...ADMIN_REQUEST_KINDS_R]).toEqual([...ADMIN_REQUEST_KINDS]);
    expect(ADMIN_REQUEST_KINDS_R).toContain('role_change');
  });
});

describe('T-P4-201 위임 등록 판정(R-08 · 목업 mypage 297 ~ 309줄)', () => {
  const da = U({ id: 'da', roles: ['da'] });
  const da2 = U({ id: 'da2', roles: ['da'], systems: ['RQMS'] });
  const daOut = U({ id: 'daOut', roles: ['da'], kind: 'out', until: '2027-06-30' });
  const daTmp = U({ id: 'daTmp', roles: ['da'], pwTemp: true });
  const daStop = U({ id: 'daStop', roles: ['da'], status: 'stopped' });
  const daExp = U({ id: 'daExp', roles: ['da'], until: '2026-12-01' });
  const own = U({ id: 'own', roles: ['owner'] });
  const own2 = U({ id: 'own2', roles: ['owner'] });
  const biz = U({ id: 'biz', roles: ['biz'], areas: ['e_hr'] });
  const mod = U({ id: 'mod', roles: ['modeler'] });
  const all = [da, da2, daOut, daTmp, daStop, daExp, own, own2, biz, mod];
  const ctx = ctxOf(all);

  it('[BH-mypage-023] 위임은 DA · 기관 담당자만(업무 담당자 · 모델러 · 중지 · 기한 지남은 안 됨)', () => {
    expect([da, own, biz, mod, daStop, daExp].map((u) => canDelegate(ctx, u))).toEqual([true, true, false, false, false, false]);
  });
  it('[BH-mypage-024] 대리인 후보 = 나와 같은 결재 역할 · 내부 · 활성 · 임시 비밀번호 아님 · 나 아님(담당 범위는 따지지 않음 — 대리 범위는 원 담당자 범위)', () => {
    expect(delegCandidates(ctx, da).map((u) => u.id)).toEqual(['da2']);
    expect(delegCandidates(ctx, own).map((u) => u.id)).toEqual(['own2']);
  });
  it('[BH-mypage-025] 후보가 없으면 빈 목록', () => {
    expect(delegCandidates(ctxOf([da, mod]), da)).toEqual([]);
  });
  it('[BH-mypage-026] 대리인 · 시작일 · 종료일이 비었거나 종료일이 시작일보다 앞이면 bad_period', () => {
    expect(delegationDeny(ctx, da, { to: 'da2', from: '2026-12-20', until: '2026-12-19' })).toBe('bad_period');
    expect(delegationDeny(ctx, da, { to: '', from: '2026-12-20', until: '2026-12-21' })).toBe('bad_period');
    expect(delegationDeny(ctx, da, { to: 'da2', from: '', until: '2026-12-21' })).toBe('bad_period');
    expect(delegationDeny(ctx, da, { to: 'da2', from: '2026-12-20', until: '2026-12-20' })).toBeNull();
  });
  it('[BH-mypage-027] 고른 사람이 후보가 아니면 not_candidate(외주 · 임시 비밀번호 · 중지 · 다른 역할), 자기 자신은 self, 결재 역할이 없으면 not_approver', () => {
    for (const to of ['daOut', 'daTmp', 'daStop', 'own', 'nobody']) expect(delegationDeny(ctx, da, { to, from: TODAY, until: '2026-12-31' }), to).toBe('not_candidate');
    expect(delegationDeny(ctx, da, { to: 'da', from: TODAY, until: '2026-12-31' })).toBe('self');
    expect(delegationDeny(ctx, mod, { to: 'da', from: TODAY, until: '2026-12-31' })).toBe('not_approver');
  });
  it('[BH-mypage-028] 고른 사람이 나에게 위임 중(기간이 겹침)이면 mutual — 서로 위임할 수 없다', () => {
    const daB = { ...da2, deleg: { to: 'da', from: '2026-12-10', until: '2026-12-15' } };
    const c = ctxOf([da, daB]);
    expect(delegationDeny(c, da, { to: 'da2', from: '2026-12-14', until: '2026-12-20' })).toBe('mutual');
    // 기간이 겹치지 않으면 된다
    expect(delegationDeny(c, da, { to: 'da2', from: '2026-12-16', until: '2026-12-20' })).toBeNull();
  });
  it('위임 끝 판정(worker iam.delegations_end) — 기간 지남 = period, 위임한 사람 · 대리인 자격 잃음 = invalid, 임시 비밀번호는 끝내지 않음', () => {
    const d = (x: Actor, to: string, until = '2026-12-31'): Actor => ({ ...x, deleg: { to, from: '2026-12-01', until } });
    expect(delegationEnd(ctxOf([d(da, 'da2', '2026-12-12'), da2]), d(da, 'da2', '2026-12-12'))).toBe('period');
    expect(delegationEnd(ctxOf([d(da, 'da2'), da2]), d(da, 'da2'))).toBeNull();
    expect(delegationEnd(ctxOf([d(da, 'da2'), { ...da2, status: 'stopped' }]), d(da, 'da2'))).toBe('invalid');
    expect(delegationEnd(ctxOf([d(da, 'da2'), { ...da2, roles: ['modeler'] }]), d(da, 'da2'))).toBe('invalid');
    expect(delegationEnd(ctxOf([d({ ...da, roles: ['modeler'] }, 'da2'), da2]), d({ ...da, roles: ['modeler'] }, 'da2'))).toBe('invalid');
    expect(delegationEnd(ctxOf([d(da, 'da2'), { ...da2, pwTemp: true }]), d(da, 'da2'))).toBeNull();
    expect(delegationEnd(ctxOf([da]), da)).toBeNull();
  });
});

describe('T-P4-201 대리 처리 — 재위임 금지 · 자기 신청 대리 승인 금지 · 범위(29 R-08)', () => {
  // 원 담당자 da(ERP)가 da2(RQMS)에게 위임. da2는 원 담당자 범위(ERP)의 da 단계를 대리한다
  const da = U({ id: 'da', roles: ['da'], deleg: { to: 'da2', from: '2026-12-10', until: '2026-12-20' } });
  const da2 = U({ id: 'da2', roles: ['da'], systems: ['RQMS'], deleg: { to: 'da3', from: '2026-12-10', until: '2026-12-20' } });
  const da3 = U({ id: 'da3', roles: ['da'], systems: ['RQMS'] });
  const ctx = ctxOf([da, da2, da3]);
  const erp = doc('D1', 'da', 'mod');

  it('[BH-approvals-033] 대리인은 원 담당자 범위(ERP)의 차례를 대리한다 — 대리인 자신의 범위로 넓어지지 않는다', () => {
    expect(canUserAct(ctx, da2, erp, 'da')).toBe(true);
    expect(canUserActFor(ctx, da2, 'da', erp, 'da')).toBe(true);
    expect(proxyDeny(ctx, da2, 'da', erp, 'da')).toBeNull();
    // 원 담당자 범위 밖(RQMS 문서)은 원 담당자 자격이 없으니 대리로 처리할 수 없다(da2는 자기 자격으로는 된다)
    const rq = doc('D2', 'da', 'mod', { area: 'rq', sysAt: { code: 'RQMS' } });
    expect(proxyDeny(ctx, da2, 'da', rq, 'da')).toBe('orig_cannot');
  });
  it('재위임 금지 — da → da2 → da3여도 da3은 da의 차례를 대리할 수 없다', () => {
    expect(canUserAct(ctx, da3, erp, 'da')).toBe(false);
    expect(proxyDeny(ctx, da3, 'da', erp, 'da')).toBe('not_delegated');
  });
  it('[BH-approvals-033] 자기 신청 대리 승인 금지 — 대리인이 신청한 문서는 원 담당자 차례여도 대리 승인할 수 없다', () => {
    const own = doc('D3', 'da', 'da2');
    expect(canUserAct(ctx, da2, own, 'da')).toBe(false);
    expect(proxyDeny(ctx, da2, 'da', own, 'da')).toBe('own_request');
  });
  it('[BH-approvals-111] 실행 순간 위임이 바뀜 — 기간이 지났거나 대리인이 같은 역할을 잃으면 거절 이유를 준다', () => {
    const late = ctxOf([da, da2, da3], '2026-12-21');
    expect(proxyDeny(late, da2, 'da', erp, 'da')).toBe('not_delegated');
    const lost = { ...da2, roles: ['modeler' as const] };
    expect(proxyDeny(ctxOf([da, lost, da3]), lost, 'da', erp, 'da')).toBe('agent_role');
  });
  it('최종 단계 독립성 — 1단계를 승인한 사람은 최종을 대리할 수 없다(independence)', () => {
    const own = U({ id: 'own', roles: ['owner'], deleg: { to: 'own2', from: '2026-12-10', until: '2026-12-20' } });
    const own2 = U({ id: 'own2', roles: ['owner', 'da'] });
    const c = ctxOf([own, own2]);
    const fin = doc('D4', 'final', 'mod', { hist: [{ step: 'da', act: 'DA 승인', whoId: 'own2' }] });
    expect(canUserAct(c, own2, fin, 'final')).toBe(false);
    expect(proxyDeny(c, own2, 'own', fin, 'final')).toBe('independence');
  });
});

describe('T-P4-201 F-1366 highRoleGate — 높은 역할 담당을 ‘전체’로 넓힐 때 지금 담당을 지우지 않는다', () => {
  const o = { activeOwners: 2, targetAfter: { status: 'active' as const, until: null }, today: TODAY };
  it('[F-1366] DA 담당 ERP → 전체: 확인 요청(role_widen, systems 전체) + 지금 적용은 ERP 그대로', () => {
    const g = highRoleGate({ roles: ['da'], systems: ['ERP'], areas: [] }, { roles: ['da'], systems: ['전체'], areas: [] }, o);
    expect(g).toMatchObject({ kind: 'confirm', reqKind: 'role_widen', systems: ['전체'], applyNow: { roles: ['da'], systems: ['ERP'] }, after: { systems: ['전체'] } });
  });
  it('[F-1366] 여러 시스템 담당 → 전체: 지금 담당 둘 다 유지', () => {
    const g = highRoleGate({ roles: ['owner'], systems: ['ERP', 'RQMS'], areas: [] }, { roles: ['owner'], systems: ['전체'], areas: [] }, o);
    expect(g).toMatchObject({ kind: 'confirm', applyNow: { systems: ['ERP', 'RQMS'] } });
  });
  it('[F-1366] 일부를 빼고 전체로(ERP · RQMS → 전체) 넓혀도 지금 담당은 그대로, 전체가 아닌 넓히기는 기존 동작(새 시스템만 뺌)', () => {
    const g = highRoleGate({ roles: ['da'], systems: ['ERP'], areas: [] }, { roles: ['da'], systems: ['ERP', 'RQMS'], areas: [] }, o);
    expect(g).toMatchObject({ kind: 'confirm', systems: ['RQMS'], applyNow: { systems: ['ERP'] } });
  });
});

describe('T-P4-201 F-003 감사 조회 범위(29 R-12 · R-15 · 목업 audit.html 52 ~ 63줄)', () => {
  const tda = U({ id: 'tda', roles: ['da'] });
  const taud = U({ id: 'taud', roles: ['auditor'], kind: 'aud', until: '2027-02-01' });
  const taudOrg = U({ id: 'taudOrg', roles: ['auditor'], kind: 'aud', viewScope: 'org', until: '2027-02-01' });
  const both = U({ id: 'both', roles: ['auditor', 'owner'], kind: 'in' });
  const tview = U({ id: 'tview', roles: [], systems: [] });
  const ctx = ctxOf([tda, taud, taudOrg, both, tview]);

  it('[F-003][BH-audit-001] 범위: DA · Admin · 기관 담당자 = 전체, 감리만 = 감리(담당 시스템), 조회 범위 예외면 기관 전체 시스템, 권한 없음 = none', () => {
    expect(auditScopeOf(ctx, tda)).toEqual({ kind: 'all' });
    expect(auditScopeOf(ctx, taud)).toEqual({ kind: 'auditor', systems: ['ERP'] });
    expect(auditScopeOf(ctx, taudOrg)).toEqual({ kind: 'auditor', systems: 'all' });
    expect(auditScopeOf(ctx, both)).toEqual({ kind: 'all' });
    expect(auditScopeOf(ctx, tview)).toEqual({ kind: 'none' });
    expect(auditScopeOf(ctxOf([taud], '2027-02-02'), taud)).toEqual({ kind: 'none' });
  });
  it('[F-003][BH-audit-003] 감리: 기관 관리 기록(kind admin) 제외 · 담당 밖 시스템 제외 · 진행 중 문서 기록 제외 · 끝난 문서 기록은 act와 상관없이 보임', () => {
    const s = auditScopeOf(ctx, taud);
    const v = (row: Parameters<typeof auditRowVisible>[1]) => auditRowVisible(s, row);
    expect(v({ kind: 'work', sysCode: 'ERP', act: '내려받기 — DDL', docDone: null })).toBe(true);
    expect(v({ kind: 'work', sysCode: 'RQMS', act: '내려받기 — DDL', docDone: null })).toBe(false);
    expect(v({ kind: 'work', sysCode: null, act: '사전 공표', docDone: null })).toBe(true);
    expect(v({ kind: 'work', sysCode: null, act: '영구 삭제', docDone: null })).toBe(true);
    expect(v({ kind: 'admin', sysCode: null, act: '설정 변경 — 결재선', docDone: null })).toBe(false);
    expect(v({ kind: 'admin', sysCode: 'ERP', act: '내려받기 — DDL', docDone: null })).toBe(false);
    expect(v({ kind: 'work', sysCode: 'ERP', act: '모델 작업 버전 시작', docDone: null })).toBe(false);
    expect(v({ kind: 'work', sysCode: 'ERP', act: '확정 신청', docDone: true })).toBe(true);
    expect(v({ kind: 'work', sysCode: 'ERP', act: '확정 신청', docDone: false })).toBe(false);
    expect(v({ kind: 'work', sysCode: 'RQMS', act: '확정 신청', docDone: true })).toBe(false);
    // 전체 범위는 모두, none은 아무것도
    expect(auditRowVisible({ kind: 'all' }, { kind: 'admin', sysCode: 'RQMS', act: '역할 변경', docDone: false })).toBe(true);
    expect(auditRowVisible({ kind: 'none' }, { kind: 'work', sysCode: null, act: '사전 공표', docDone: null })).toBe(false);
  });
  it('[BH-approvals-041][F-003] 감리 열람 — 조회 범위 안의 끝난 문서 전체(사전 포함), 진행 중 · 범위 밖은 볼 수 없다', () => {
    const v = docVisibility(ctx, taud);
    const see = (d: ApprovalDoc) => docMatchesVisibility(v, d, ctx.systemOfArea);
    expect(see(doc('A', 'done', 'x'))).toBe(true);
    expect(see(doc('B', 'rejected', 'x'))).toBe(true);
    expect(see({ ...doc('C', 'done', 'x'), type: 'dict', area: undefined, sysAt: undefined })).toBe(true);
    expect(see(doc('D', 'da', 'x'))).toBe(false);
    expect(see(doc('E', 'final', 'x'))).toBe(false);
    expect(see(doc('F', 'done', 'x', { area: 'rq', sysAt: { code: 'RQMS' } }))).toBe(false);
  });
  it('[F-003] SQL 조건 설명(auditScopeFilter) — 서버가 같은 범위를 질의로 옮긴다', () => {
    expect(auditScopeFilter({ kind: 'all' })).toBeNull();
    expect(auditScopeFilter({ kind: 'none' })).toBe('none');
    expect(auditScopeFilter(auditScopeOf(ctx, taud))).toEqual({
      kinds: ['work'], systems: ['ERP'], nullSystem: true, docDoneOnly: true,
      acts: [{ prefix: '내려받기' }, { contains: '공표' }, { contains: '사전 반영' }, { prefix: '영구 삭제' }],
    });
  });
  it('[F-003] 권한 검사 표가 감사 범위를 검사한다 — 시험 계정 × 대상(담당 안 · 밖 · 기관 관리 기록 · 끝난 · 진행 중 문서)', () => {
    const rows = buildAuditScopeMatrix(TEST_ACCOUNTS);
    expect(AUDIT_SCOPE_TARGETS.map((t) => t.key)).toEqual(['work:dl:ERP', 'work:dl:RQMS', 'work:publish', 'work:edit:ERP', 'admin:settings', 'admin:role', 'doc:done:ERP', 'doc:done:RQMS', 'doc:open:ERP']);
    const allow = (a: string) => rows.filter((r) => r.account === a && r.allow).map((r) => r.target);
    expect(allow('taud')).toEqual(['work:dl:ERP', 'work:publish', 'doc:done:ERP']);
    expect(allow('tda')).toEqual(AUDIT_SCOPE_TARGETS.map((t) => t.key));
    expect(allow('tadm')).toEqual(AUDIT_SCOPE_TARGETS.map((t) => t.key));
    for (const a of ['tview', 'tmod', 'texp', 'tstop', 'tbiz']) expect(allow(a), a).toEqual([]);
    expect(rows).toHaveLength(TEST_ACCOUNTS.length * AUDIT_SCOPE_TARGETS.length);
  });
});

describe('T-P4-201 내 계정 — 권한표 읽기 · 역할 변경 요청(R-09 · F-1260 · 목업 mypage 187 ~ 210 · 286 ~ 296줄)', () => {
  const me = U({ id: 'me', roles: ['modeler'], systems: ['ERP'] });
  const ctx = ctxOf([me]);
  const SYS = [{ code: 'ERP', name: '통합ERP' }, { code: 'RQMS', name: '요구사항관리' }];

  it('[BH-mypage-014] 권한표 — PERMS 줄마다 역할 열(모델러 · DA · 기관 담당자 · Admin · 감리)과 나(canUser, 대상 없음)', () => {
    const t = myPermTable(ctx, me);
    expect(t.cols).toEqual([['modeler', '모델러'], ['da', 'DA'], ['owner', '기관 담당자'], ['admin', 'Admin'], ['auditor', '감리']]);
    const row = (id: string) => t.rows.find((r) => r.id === id)!;
    expect(row('model.edit')).toMatchObject({ cells: [true, false, false, false, false], mine: true });
    expect(row('users')).toMatchObject({ cells: [false, false, false, true, false], mine: false });
    expect(row('model.view').cells).toEqual([true, true, true, true, true]);
  });
  it('[BH-mypage-016] 요청 역할 목록 — 내게 없는 역할 추가 + 담당 아닌 시스템 + 역할 해제', () => {
    expect(roleChangeOptions(me, SYS)).toEqual([
      { key: 'owner', label: '기관 담당자 추가' }, { key: 'da', label: 'DA 추가' }, { key: 'admin', label: 'Admin 추가' },
      { key: 'sys:RQMS', label: '담당 시스템 추가 — 요구사항관리' }, { key: 'off', label: '역할 해제' },
    ]);
  });
  it('[BH-mypage-021][F-1260] 403에서 ?req=<역할>&what=<화면> — 그 역할을 고르고 사유 ‘{화면} 화면 사용 필요’', () => {
    const opts = roleChangeOptions(me, SYS);
    expect(roleChangePrefill({ req: 'DA · 기관 담당자 · Admin · 감리', what: '감사 로그' }, opts)).toEqual({ key: 'owner', why: '감사 로그 화면 사용 필요' }); // 목록 순서대로 처음 맞는 값(목업 209줄 RQ.find)
    expect(roleChangePrefill({ req: 'Admin', what: '' }, opts)).toEqual({ key: 'admin', why: '' });
    expect(roleChangePrefill({}, opts)).toBeNull();
  });
  it('[BH-mypage-022][F-1260] ?req=sys&sys=<시스템> — ‘담당 시스템 추가’를 고르고 사유 ‘{시스템} 모델 편집 필요’, 이미 담당이면 열지 않음', () => {
    const opts = roleChangeOptions(me, SYS);
    expect(roleChangePrefill({ req: 'sys', sys: 'RQMS' }, opts, SYS)).toEqual({ key: 'sys:RQMS', why: '요구사항관리 모델 편집 필요' });
    expect(roleChangePrefill({ req: 'sys', sys: 'ERP' }, opts, SYS)).toBeNull();
    expect(roleChangePrefill({ req: 'sys', sys: 'NOPE' }, opts, SYS)).toBeNull();
  });
  it('[BH-mypage-018] 요청 본문은 목록에 있는 값만 — 아니면 not_option(서버 400)', () => {
    const opts = roleChangeOptions(me, SYS);
    expect(roleChangeDeny(opts, { want: 'role', role: 'da' })).toBeNull();
    expect(roleChangeDeny(opts, { want: 'role', role: 'modeler' })).toBe('not_option');
    expect(roleChangeDeny(opts, { want: 'system', system: 'RQMS' })).toBeNull();
    expect(roleChangeDeny(opts, { want: 'system', system: 'ERP' })).toBe('not_option');
    expect(roleChangeDeny(opts, { want: 'off' })).toBeNull();
  });
  it('역할 변경 요청(role_change)은 Admin(users)이 처리 — 시작 값(역할 · 담당)이 바뀌면 stale', () => {
    expect(adminConfirmPerm('role_change')).toBe('users');
    const before = { roles: ['modeler'], systems: ['ERP'], areas: [] };
    expect(adminRequestStale('role_change', before, { ...before, status: 'active', until: null }, TODAY)).toBe(false);
    expect(adminRequestStale('role_change', before, { roles: ['modeler', 'da'], systems: ['ERP'], areas: [], status: 'active', until: null }, TODAY)).toBe(true);
    expect(adminRequestStale('role_change', before, null, TODAY)).toBe(true);
  });
});

describe('T-P4-201 F-1365 사업 기간 변경 미리보기 — 기한이 함께 바뀔 계정(목업 settings.html 778줄)', () => {
  it('[F-1365] 이 사업 · 외주 · 감리 · 사용 기한 = 지금 종료일인 계정만(중지 포함 — 서버 updateProject와 같은 조건)', () => {
    const users = [
      { id: 'a', projectId: 'PJ-01', kind: 'out' as const, until: '2026-12-31' },
      { id: 'b', projectId: 'PJ-01', kind: 'aud' as const, until: '2026-12-31' },
      { id: 'c', projectId: 'PJ-01', kind: 'out' as const, until: '2026-12-20' },
      { id: 'd', projectId: 'PJ-01', kind: 'in' as const, until: '2026-12-31' },
      { id: 'e', projectId: 'PJ-02', kind: 'out' as const, until: '2026-12-31' },
      { id: 'f', projectId: null, kind: 'out' as const, until: '2026-12-31' },
    ];
    expect(projectPeriodFollowers(users, { id: 'PJ-01', to: '2026-12-31' })).toEqual(['a', 'b']);
    expect(projectPeriodFollowers(users, { id: 'PJ-03', to: '2026-12-31' })).toEqual([]);
  });
});
