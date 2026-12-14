// @vitest-environment jsdom
// 설정 › 사용자(T-P4-104) — 목업 settings.html 520 ~ 553(높은 역할 · 영향 띠) · 576 ~ 581(확인 대기) · 620 · 670(사업) · 649 · 738 ~ 746(이름 · 부서 수정 요청) · 714(사용 중지 결재 n건).
// 계약: iam(projectId · pendingRoles · adminRequest — T-P4-102) · org(orgGetRoleImpact · orgListProjects · orgListAdminRequests · orgConfirm/RejectAdminRequest).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { UserItem as UserItemBase } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam, noImpact, sentOf, type FakeIam } from './iamServer';
import { iamFailure, PENDING_EXISTS, PROJECT_ENDED } from '../src/session/iamError';
import {
  BOOT_LINE,
  applyProject,
  createBody,
  emptyForm,
  filterUsers,
  formOf,
  hasPending,
  impactBody,
  impactLines,
  impactWhy,
  needsImpact,
  patchOf,
  pendingBanner,
  pendingToast,
  profileRequestOf,
  projectChoices,
  showImpact,
  type ProjectPick,
  type UserItem,
} from '../src/pages/settings/userRules';
import type { AdminRequest, Project } from '../src/pages/settings/org/orgApi';
import { USERS_QUERY_KEY } from '../src/pages/settings/useUsers';
import { editPatch } from '../src/pages/settings/userRules';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const type = (el: Element | null, v: string) => fireEvent.change(el!, { target: { value: v } });
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');
const panelTitle = () => $('#pn-acct h2')?.textContent;
const listed = () => [...document.querySelectorAll('#u-rows tr[data-u]')].map((r) => r.getAttribute('data-u'));
const ux = (o: Partial<UserItem> & { id: string }): UserItem => ({ ...userItem(o as Partial<UserItemBase> & { id: string }), ...o });

const PJ = (o: Partial<Project> & { id: string }): Project => ({
  name: `사업${o.id}`,
  vendor: '가나SI',
  kind: 'out',
  from: '2026-01-01',
  to: '2027-03-31',
  systems: ['ERP'],
  endedAt: null,
  endWhy: null,
  accounts: 0,
  rev: 1,
  ...o,
});
const REQ = (o: Partial<AdminRequest> & { id: string }): AdminRequest => ({
  no: 'AR-0001',
  kind: 'profile',
  status: 'wait',
  title: '이름 · 부서 수정',
  requester: 'tmod',
  requesterName: '시험 모델러(외주)',
  target: 'tmod',
  targetName: '시험 모델러(외주)',
  why: '개명',
  impact: '',
  before: { name: '시험 모델러(외주)', org: '1팀' },
  after: { name: '김새이름', org: '2팀' },
  createdAt: '2026-12-02T01:00:00.000Z',
  until: '2026-12-09T01:00:00.000Z',
  decidedAt: null,
  decidedBy: null,
  decidedByName: null,
  rejectWhy: null,
  rev: 3,
  canConfirm: true,
  deny: null,
  ...o,
});

const USERS = () => [
  ux({ id: 'tadm', name: '시험 Admin', roles: ['admin'], systems: ['전체'] }),
  ux({ id: 'tmod', name: '시험 모델러(외주)', roles: ['modeler'], systems: ['ERP'], kind: 'out', until: '2027-02-01', company: '가나SI', org: '1팀' }),
  ux({ id: 'tin', name: '시험 내부', roles: ['modeler'], systems: ['ERP'] }),
  ux({ id: 'twait', name: '시험 대기', roles: ['modeler'], systems: ['ERP'], pendingRoles: ['da'] }),
];

function open(path: string, who = 'tadm', setup?: (f: FakeIam) => void, wrap?: (f: FakeIam, base: FakeIam['responder']) => FakeIam['responder']) {
  const f = fakeIam(meOf(who), USERS());
  f.projects = [PJ({ id: 'PJ-01', name: '통합ERP 2단계', to: '2027-03-31', systems: ['ERP', 'HR'] }), PJ({ id: 'PJ-02', name: '감리 사업', kind: 'aud', to: '2027-01-31' }), PJ({ id: 'PJ-09', name: '끝난 사업', endedAt: '2026-11-01' })];
  setup?.(f);
  const view = renderApp(path, wrap ? wrap(f, f.responder) : f.responder);
  return { f, view };
}

/* ---------- 규칙(순수 함수) ---------- */

describe('규칙 — 확인 대기 · 사업 · 영향 띠 · 문구', () => {
  it('[BH-settings-110][BH-settings-083] 확인 대기 = 대기 역할 또는 서버의 대기 역할 확인 요청(role_grant · role_widen — 처리된 요청 · 이름 수정 요청은 아님)', () => {
    const u = ux({ id: 'tmod', roles: ['da'], pendingRoles: [] });
    expect(hasPending(u)).toBe(false);
    expect(hasPending(u, [REQ({ id: 'w1', kind: 'role_widen', target: 'tmod' })])).toBe(true);
    expect(hasPending(u, [REQ({ id: 'w1', kind: 'role_widen', target: 'tmod', status: 'ok' })])).toBe(false);
    expect(hasPending(u, [REQ({ id: 'p1', kind: 'profile', target: 'tmod' })])).toBe(false);
    expect(hasPending(u, [REQ({ id: 'w1', kind: 'role_widen', target: 'tin' })])).toBe(false);
    expect(filterUsers([u], '', 'wait', '2026-12-03', [REQ({ id: 'g1', kind: 'role_grant', target: 'tmod' })]).map((x) => x.id)).toEqual(['tmod']);
  });

  it('[BH-settings-112][N-01] 영향 보기 본문의 until(D-137) — 수정은 기한이 바뀐 때만, 등록은 기한이 있으면', () => {
    const u = ux({ id: 'tmod', until: '2026-01-01' });
    const edit = (f: ReturnType<typeof formOf>) => impactBody(u, f, editPatch(formOf(u), f, u, false).patch);
    expect(edit(formOf(u))).not.toHaveProperty('until');
    expect(edit({ ...formOf(u), until: '2099-12-31' }).until).toBe('2099-12-31');
    expect(edit({ ...formOf(u), until: '' }).until).toBeNull();
    expect(impactBody(null, { ...emptyForm(), until: '2027-03-31' }).until).toBe('2027-03-31');
    expect(impactBody(null, emptyForm())).not.toHaveProperty('until');
  });

  it('[BH-settings-112][TP4104-R01] 영향 보기 until = 저장(editPatch)이 보낼 기한 — 편집 중 다른 Admin이 기한을 연장해도 옛 기한을 보내지 않는다', () => {
    const old = ux({ id: 'tmod', roles: ['modeler'], until: '2026-01-01' });
    const base = formOf(old);
    const form = { ...base, roles: ['modeler', 'biz'] as UserItem['roles'] };
    const latest = { ...old, until: '2027-06-30' };
    const { patch } = editPatch(base, form, latest, false);
    expect(patch).not.toHaveProperty('until');
    expect(impactBody(latest, form, patch)).not.toHaveProperty('until');
    // 기한을 직접 바꿨으면 저장과 같은 값(서버도 같은 칸을 바꿨으면 editPatch가 충돌로 멈춘다)
    const moved = { ...form, until: '2027-12-31' };
    expect(editPatch(base, moved, latest, false).conflict).toBe(true);
    const p2 = editPatch(base, moved, old, false).patch;
    expect(p2.until).toBe('2027-12-31');
    expect(impactBody(old, moved, p2).until).toBe('2027-12-31');
  });

  it('[BH-settings-110][TP4104-04] 사용자 목록의 확인 대기 여부(pendingWait) — 요청을 읽지 못하는 다른 Admin에게도 배지 · 칩', () => {
    const u = ux({ id: 'tmod', roles: ['da'], pendingRoles: [], pendingWait: true });
    expect(hasPending(u)).toBe(true);
    expect(hasPending(u, [])).toBe(true);
    expect(filterUsers([u, ux({ id: 'tin' })], '', 'wait', '2026-12-03', []).map((x) => x.id)).toEqual(['tmod']);
    expect(hasPending(ux({ id: 'tin', pendingRoles: [], pendingWait: false }), [])).toBe(false);
  });

  it('[BH-settings-083][BH-settings-081] 상태 칩 ‘확인 대기’ = 기관 담당자 확인을 기다리는 역할이 있는 사람만', () => {
    const list = USERS();
    expect(hasPending(list[3]!)).toBe(true);
    expect(hasPending(list[0]!)).toBe(false);
    expect(filterUsers(list, '', 'wait', '2026-12-03').map((u) => u.id)).toEqual(['twait']);
  });

  it('[BH-settings-104][N-06] 사업 고르기 — 기한 = 종료일, 담당 = 대상 시스템, 새 내부 계정은 소속이 사업 구분으로 · 저장된 내부 직원은 그대로 · 끝난 사업은 선택지에 없음', () => {
    const p: ProjectPick = { id: 'PJ-01', name: 'x', to: '2027-03-31', kind: 'out', systems: ['ERP', 'HR'], endedAt: null };
    const nf = applyProject(emptyForm(), p, true);
    expect(nf).toMatchObject({ project: 'PJ-01', until: '2027-03-31', systems: ['ERP', 'HR'], kind: 'out' });
    const saved = formOf(USERS()[2]!);
    const ef = applyProject(saved, p, false);
    expect(ef.kind).toBe('in'); // N-06: 이미 내부로 저장된 직원은 내부 그대로
    expect(ef.until).toBe('2027-03-31');
    expect(applyProject(ef, null, false)).toMatchObject({ project: '', until: '2027-03-31' });
    const all = [PJ({ id: 'PJ-01' }), PJ({ id: 'PJ-09', endedAt: '2026-11-01' })];
    expect(projectChoices(all, '').map((x) => x.id)).toEqual(['PJ-01']);
    expect(projectChoices(all, 'PJ-09').map((x) => x.id)).toEqual(['PJ-01', 'PJ-09']); // 지금 연결된 사업은 그대로 둘 수 있다
  });

  it('[BH-settings-104] 등록 · 수정 본문에 projectId(D-135 ①) — 바뀐 때만, 비우면 null', () => {
    expect(createBody({ ...emptyForm(), project: 'PJ-01' }).projectId).toBe('PJ-01');
    expect('projectId' in createBody(emptyForm())).toBe(false);
    const u = ux({ id: 'tmod', projectId: 'PJ-01' });
    expect(patchOf(u, { ...formOf(u), project: '' }, false)).toEqual({ projectId: null });
    expect(patchOf(u, formOf(u), false)).toEqual({});
    expect(patchOf(u, { ...formOf(u), project: 'PJ-02' }, true)).toEqual({}); // 자기 계정은 사업을 바꿀 수 없다
  });

  it('[BH-settings-106][BH-settings-108] 영향 띠 줄 — 늘어나는 일 · 줄어드는 일(권한표 이름) · 담당 전 → 후 · 빠지는 결재(다른 처리자 없음) · 확인 대기 · 위험한 겸임', () => {
    const lines = impactLines(
      noImpact({
        plus: ['model.submit'],
        minus: ['model.edit'],
        systems: { before: ['ERP'], after: ['ERP', 'HR'] },
        lostDocs: ['REQ-1', 'REQ-2'],
        orphanDocs: ['REQ-2'],
        gate: 'confirm',
        confirm: { roles: ['da'], systems: ['HR'], areas: ['a1'] },
        risky: 'Admin + DA — 설정을 바꾸는 사람이 결재도 합니다',
      }),
      (id) => (id === 'a1' ? '인사' : id),
    );
    const t = lines.map((l) => `${l.head ?? ''}${l.text}${l.tail ? ` · ${l.tail}` : ''}`);
    expect(t[0]).toMatch(/^늘어나는 일: \S/);
    expect(t[0]).not.toContain('model.submit'); // 권한 id가 아니라 이름
    expect(t[1]).toMatch(/^줄어드는 일: \S/);
    expect(t[2]).toBe('담당 시스템: ERP → ERP, HR');
    expect(t[3]).toBe('처리하던 결재 2건에서 빠집니다 — REQ-1, REQ-2 · 그중 다른 처리자가 없는 문서가 있습니다');
    expect(lines[3]!.warn).toBe(true);
    expect(t[4]).toBe('기관 담당자 확인 대기: DA · 담당 시스템 넓히기(HR) · 할당 업무 영역 넓히기(인사) — 확인 전에는 나머지 역할로 일합니다');
    expect(t[5]).toBe('위험한 겸임 — Admin + DA — 설정을 바꾸는 사람이 결재도 합니다');
    expect(impactWhy(noImpact({ risky: 'x' }))).toBe('겸임 · 부여 사유');
    expect(impactWhy(noImpact({ gate: 'confirm' }))).toBe('부여 사유');
    expect(impactWhy(noImpact())).toBeNull();
  });

  it('[BH-settings-112][N-01] 첫 기관 담당자 — 띠에 바로 지정 문구 + 부여 사유', () => {
    const imp = noImpact({ gate: 'boot', activeOwners: 0 });
    expect(impactLines(imp).map((l) => l.text)).toContain(BOOT_LINE);
    expect(BOOT_LINE).toBe('기관 담당자가 아무도 없어 첫 1명은 바로 지정합니다(감사 로그 · 알림).');
    expect(impactWhy(imp)).toBe('부여 사유');
  });

  it('[BH-settings-106][BH-settings-119] 영향을 물을 때 · 띠를 보일 때 — 자기 계정은 묻지 않음, 연락처만 바뀌면 띠 없음', () => {
    const u = USERS()[2]!;
    const f = formOf(u);
    expect(needsImpact(u, f, false)).toBe(false);
    expect(needsImpact(u, { ...f, roles: ['modeler', 'da'] }, false)).toBe(true);
    expect(needsImpact(u, { ...f, roles: ['modeler', 'da'] }, true)).toBe(false);
    expect(needsImpact(null, emptyForm(), false)).toBe(false);
    expect(needsImpact(null, { ...emptyForm(), roles: ['modeler'] }, false)).toBe(true);
    expect(showImpact(u, { ...f, systems: ['ERP', 'HR'] }, noImpact())).toBe(true);
    expect(showImpact(null, { ...emptyForm(), roles: ['modeler'] }, noImpact())).toBe(false);
    expect(showImpact(null, { ...emptyForm(), roles: ['da'] }, noImpact({ gate: 'confirm' }))).toBe(true);
  });

  it('[BH-settings-110] 확인 요청 알림 · 계정 패널 확인 대기 띠 문구', () => {
    expect(pendingToast('김철수', ['da'], { systems: true, areas: false })).toBe('김철수: DA · 담당 시스템 넓히기는 기관 담당자 확인 뒤 적용됩니다');
    const u = USERS()[3]!;
    expect(pendingBanner(u, undefined)).toBe('역할 부여 — 시험 대기: DA');
    expect(pendingBanner(u, [REQ({ id: 'r1', kind: 'role_grant', target: 'twait', title: '역할 부여 — 시험 대기: DA' })])).toBe('역할 부여 — 시험 대기: DA');
    expect(pendingBanner(USERS()[2]!, [])).toBeNull();
  });

  it('[BH-settings-156] 이름 · 부서 수정 요청 문구 — 바뀌는 것만 · 대기 중 · 그 계정 것만', () => {
    const r = profileRequestOf([REQ({ id: 'p1' }), REQ({ id: 'p2', target: 'tin' }), REQ({ id: 'p3', status: 'ok' })], 'tmod');
    expect(r?.id).toBe('p1');
    expect(r?.text).toBe('이름 시험 모델러(외주) → 김새이름 · 부서 1팀 → 2팀');
    expect(profileRequestOf([REQ({ id: 'p4', after: { name: '시험 모델러(외주)', org: '3팀' } })], 'tmod')?.text).toBe('부서 1팀 → 3팀');
    expect(profileRequestOf([REQ({ id: 'p5', kind: 'role_grant' })], 'tmod')).toBeNull();
  });

  it('[BH-settings-111][BH-settings-104] 409 사유 갈래 — no_confirmer · project_ended(사업 칸) · pending_exists', () => {
    const e = (reason: string) => ({ ok: false as const, status: 409, error: { code: 'CONFLICT_STATE' as const, message: 'x', detail: { reason } } });
    expect(iamFailure(e('no_confirmer'), 'save')).toEqual({ kind: 'no_confirmer' });
    expect(iamFailure(e('project_ended'), 'create')).toEqual({ kind: 'field', field: 'project', text: PROJECT_ENDED });
    expect(iamFailure(e('pending_exists'), 'save')).toEqual({ kind: 'text', text: PENDING_EXISTS });
    expect(iamFailure({ status: 400, error: { code: 'VALIDATION_FORMAT', field: 'projectId', message: '없는 사업' } }, 'save')).toEqual({ kind: 'field', field: 'project', text: '없는 사업' });
  });
});

/* ---------- 화면 ---------- */

describe('목록 — 확인 대기 배지 · 칩', () => {
  it('[BH-settings-081][BH-settings-083] 확인 대기 역할이 있는 사람에 ‘확인 대기’ 배지, 칩으로 거름', async () => {
    open('/settings#users');
    await waitFor(() => expect(listed()).toHaveLength(4));
    const badge = $('#u-rows tr[data-u="twait"] .badge.b-warning');
    expect(badge?.textContent).toBe('확인 대기');
    expect(badge?.getAttribute('title')).toBe('기관 담당자 확인을 기다리는 역할');
    expect($('#u-rows tr[data-u="tin"]')!.textContent).not.toContain('확인 대기');
    fireEvent.click(screen.getByRole('button', { name: '확인 대기' }));
    expect(listed()).toEqual(['twait']);
    expect($('#u-count')!.textContent).toContain('4명 중 1명');
    expect(screen.getByRole('button', { name: '상태 필터 지우기' }).textContent).toContain('상태: 확인 대기');
  });

  it('[BH-settings-110][BH-settings-083] 담당 넓히기(role_widen) 대기도 — 대기 역할(pendingRoles)이 비어도 서버 대기 요청으로 배지 · ‘확인 대기’ 칩에 잡힘', async () => {
    open('/settings#users', 'tadm', (x) => {
      x.users[1] = { ...x.users[1]!, roles: ['da'], pendingRoles: [] } as UserItem;
      x.requests = [REQ({ id: 'w1', kind: 'role_widen', title: '담당 넓히기 — 시험 모델러(외주): HR', target: 'tmod', before: { roles: ['da'], systems: ['ERP'], areas: [] }, after: { roles: ['da'], systems: ['ERP', 'HR'], areas: [] } })];
    });
    await waitFor(() => expect($('#u-rows tr[data-u="tmod"] .badge.b-warning')?.textContent).toBe('확인 대기'));
    fireEvent.click(screen.getByRole('button', { name: '확인 대기' }));
    expect(listed()).toEqual(['tmod', 'twait']);
  });

  it('[BH-settings-110][TP4104-04] 다른 Admin — 대기 요청 API가 행을 숨기고 대기 역할도 비어도 목록의 확인 대기 여부(pendingWait)로 배지 · 칩', async () => {
    open('/settings#users', 'tadm', (x) => {
      x.users[1] = { ...x.users[1]!, roles: ['da'], pendingRoles: [], pendingWait: true } as UserItem;
      x.requests = [];
    });
    await waitFor(() => expect($('#u-rows tr[data-u="tmod"] .badge.b-warning')?.textContent).toBe('확인 대기'));
    fireEvent.click(screen.getByRole('button', { name: '확인 대기' }));
    expect(listed()).toEqual(['tmod', 'twait']);
  });
});

describe('등록 · 양식 — 사업', () => {
  it('[BH-settings-104][N-06] 새 계정에서 사업을 고르면 기한 · 담당 · 소속이 채워지고 등록 본문에 projectId, 끝난 사업은 고를 수 없다', async () => {
    const { f } = open('/settings#users');
    await waitFor(() => expect(listed()).toHaveLength(4));
    fireEvent.click(screen.getByRole('button', { name: '사용자 등록' }));
    const proj = await waitFor(() => {
      const s = $<HTMLSelectElement>('#uf-proj')!;
      expect(s.options.length).toBe(3);
      return s;
    });
    expect([...proj.options].map((o) => o.textContent)).toEqual(['— 없음', '통합ERP 2단계 (~2027-03-31)', '감리 사업 (~2027-01-31)']);
    fireEvent.change(proj, { target: { value: 'PJ-01' } });
    expect($<HTMLInputElement>('#uf-until')!.value).toBe('2027-03-31');
    expect($<HTMLSelectElement>('#uf-kind')!.value).toBe('out');
    expect($<HTMLInputElement>('#pn-acct input[data-sys="ERP"]')!.checked).toBe(true);
    expect($<HTMLInputElement>('#pn-acct input[data-sys="HR"]')!.checked).toBe(true);
    type($('#uf-org'), '1팀');
    type($('#uf-name'), '새 외주');
    type($('#uf-phone'), '01012345678');
    type($('#uf-mail'), 'new@x.co.kr');
    type($('#uf-id'), 'newout');
    fireEvent.click($('#pn-acct input[data-role="modeler"]')!);
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/users')).toHaveLength(1));
    expect(sentOf(f, 'POST', '/api/v1/users')[0]!.body).toMatchObject({ projectId: 'PJ-01', kind: 'out', until: '2027-03-31', systems: ['ERP', 'HR'] });
    expect(sentOf(f, 'POST', '/api/v1/role-impact')[0]!.body).toEqual({ userId: null, roles: ['modeler'], systems: ['ERP', 'HR'], areas: [], until: '2027-03-31' }); // D-137: 저장할 기한
  });

  it('[BH-settings-104][N-06] 저장된 내부 직원에게 외주 사업을 고르면 소속은 내부 그대로', async () => {
    open('/settings?user=tin');
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    await waitFor(() => expect($<HTMLSelectElement>('#uf-proj')!.options.length).toBe(3));
    fireEvent.change($('#uf-proj')!, { target: { value: 'PJ-01' } });
    expect($<HTMLSelectElement>('#uf-kind')!.value).toBe('in');
    expect($<HTMLInputElement>('#uf-until')!.value).toBe('2027-03-31');
  });

  it('[BH-settings-104] 저장 응답 409 project_ended → 사업 칸 오류 · 포커스', async () => {
    const { f } = open('/settings?user=tin', 'tadm', (x) => {
      x.queue.patch = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'project_ended' } } }];
    });
    await waitFor(() => expect($<HTMLSelectElement>('#uf-proj')!.options.length).toBe(3));
    fireEvent.change($('#uf-proj')!, { target: { value: 'PJ-02' } });
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect($('#ue-project')!.textContent).toBe(PROJECT_ENDED));
    expect(document.activeElement).toBe($('#uf-proj'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')[0]!.body).toMatchObject({ projectId: 'PJ-02' });
  });
});

describe('저장 전 영향 띠 · 높은 역할', () => {
  it('[BH-settings-106][BH-settings-107] 역할을 바꿔 저장 → 띠(늘어나는 일 · 담당) → 취소하면 띠가 사라지고 저장 안 됨', async () => {
    const { f } = open('/settings?user=tin', 'tadm', (x) => {
      x.impact = noImpact({ plus: ['dict.request'], minus: [], systems: { before: ['ERP'], after: ['ERP'] } });
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    fireEvent.click($('#pn-acct input[data-role="biz"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    const band = await waitFor(() => {
      const b = $('#uf-preview');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(band.textContent).toContain('저장하면 이렇게 바뀝니다');
    expect(band.textContent).toMatch(/늘어나는 일: \S/);
    expect(sentOf(f, 'POST', '/api/v1/role-impact')[0]!.body).toEqual({ userId: 'tin', roles: ['modeler', 'biz'], systems: ['ERP'], areas: [] });
    expect(document.activeElement).toBe($('#pv-yes'));
    fireEvent.click($('#pv-no')!);
    expect($('#uf-preview')).toBeNull();
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')).toHaveLength(0);
  });

  it('[BH-settings-112][TP4104-R01] 역할만 편집하는 사이 목록이 다시 읽혀 기한이 연장됨 — 영향 보기도 저장도 기한을 보내지 않는다(D-137)', async () => {
    const { f, view } = open('/settings?user=tin', 'tadm', (x) => {
      x.users[2] = { ...x.users[2]!, until: '2026-01-01' } as UserItem;
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    fireEvent.click($('#pn-acct input[data-role="biz"]')!);
    // 다른 Admin이 기한 연장 → 목록 다시 읽기
    f.users[2] = { ...f.users[2]!, until: '2027-06-30' } as UserItem;
    await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    await waitFor(() => expect(view.queryClient.getQueryData<UserItem[]>(USERS_QUERY_KEY)?.find((u) => u.id === 'tin')?.until).toBe('2027-06-30'));
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect(sentOf(f, 'POST', '/api/v1/role-impact')).toHaveLength(1));
    expect(sentOf(f, 'POST', '/api/v1/role-impact')[0]!.body).toEqual({ userId: 'tin', roles: ['modeler', 'biz'], systems: ['ERP'], areas: [] });
    const band = await waitFor(() => {
      const b = $('#uf-preview');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(band).not.toBeNull();
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tin')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')[0]!.body).toEqual({ roles: ['modeler', 'biz'] });
  });

  it('[BH-settings-108][BH-settings-109] 위험한 겸임 → ‘겸임 · 부여 사유 *’ 칸 — 비우고 [이대로 저장]이면 빨간 표시 · 포커스 · 저장 안 됨, 채우면 저장', async () => {
    const { f } = open('/settings?user=tadm2', 'tadm', (x) => {
      x.users.push(ux({ id: 'tadm2', name: '둘째', roles: ['admin'], systems: ['전체'] }));
      x.impact = noImpact({ risky: 'Admin + DA — 설정을 바꾸는 사람이 결재도 합니다', gate: 'ok' });
    });
    await waitFor(() => expect(panelTitle()).toBe('둘째'));
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    fireEvent.click(screen.getByRole('button', { name: '둘째 저장' }));
    await waitFor(() => expect($('#uf-preview')).not.toBeNull());
    expect($('#uf-preview')!.textContent).toContain('위험한 겸임 — Admin + DA — 설정을 바꾸는 사람이 결재도 합니다');
    expect($('label[for="pv-why"]')!.textContent).toBe('겸임 · 부여 사유 *');
    expect(document.activeElement).toBe($('#pv-why'));
    fireEvent.click($('#pv-yes')!);
    expect($('#pv-why')!.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe($('#pv-why'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tadm2')).toHaveLength(0);
    type($('#pv-why'), '소규모 기관 — DA 1명');
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tadm2')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tadm2')[0]!.body).toEqual({ roles: ['admin', 'da'] });
    expect(sentOf(f, 'POST', '/api/v1/role-impact')).toHaveLength(1); // 띠를 지난 저장은 다시 묻지 않는다
  });

  it('[BH-settings-110] 높은 역할 → 띠 ‘기관 담당자 확인 대기’ → 저장 결과가 확인 요청이면 알림 · 목록 배지 · 패널 확인 대기 띠', async () => {
    const { f } = open('/settings?user=tin', 'tadm', (x) => {
      x.impact = noImpact({ gate: 'confirm', confirm: { roles: ['da'], systems: [], areas: [] } });
      x.queue.patch = [
        {
          status: 200,
          body: { changed: false, user: { ...x.users[2]!, pendingRoles: ['da'] }, adminRequest: { id: 'r1', no: 'AR-0009', kind: 'role_grant', until: '2026-12-10T00:00:00.000Z' } },
        },
      ];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect($('#uf-preview')).not.toBeNull());
    expect($('#uf-preview')!.textContent).toContain('기관 담당자 확인 대기: DA — 확인 전에는 나머지 역할로 일합니다');
    expect($('label[for="pv-why"]')!.textContent).toBe('부여 사유 *');
    type($('#pv-why'), '2단계 사업 DA');
    // 저장 뒤 다시 읽는 목록 · 요청은 확인 대기 상태
    f.users[2] = { ...f.users[2]!, pendingRoles: ['da'] } as UserItem;
    f.requests = [REQ({ id: 'r1', kind: 'role_grant', target: 'tin', title: '역할 부여 — 시험 내부: DA', before: { roles: ['modeler'], systems: ['ERP'], areas: [] }, after: { roles: ['modeler', 'da'], systems: ['ERP'], areas: [] } })];
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect(toastText()).toContain('시험 내부: DA는 기관 담당자 확인 뒤 적용됩니다'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')[0]!.body).toEqual({ roles: ['modeler', 'da'] });
    await waitFor(() => expect($('#uf-pending')?.textContent).toBe('역할 확인 대기 — 역할 부여 — 시험 내부: DA · 기관 담당자가 확인하면 적용됩니다'));
    await waitFor(() => expect($('#u-rows tr[data-u="tin"]')!.textContent).toContain('확인 대기'));
  });

  it('[BH-settings-111][N-01] 확인할 기관 담당자가 없으면 띠 대신 오류 — 저장 안 함, 서버 409 no_confirmer도 같은 오류', async () => {
    const { f } = open('/settings?user=tin', 'tadm', (x) => {
      x.impact = noImpact({ gate: 'confirm', confirmers: 0, confirm: { roles: ['owner'], systems: [], areas: [] } });
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    fireEvent.click($('#pn-acct input[data-role="owner"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect($('#uf-noconf')).not.toBeNull());
    expect($('#uf-noconf')!.textContent).toBe(
      '확인할 기관 담당자가 없습니다 — DA · 기관 담당자 · Admin · 감리를 주려면 신청자(나)와 받는 사람이 아닌 기관 담당자가 확인한 뒤 적용됩니다. 기관 담당자가 아무도 없을 때만 Admin이 첫 1명을 바로 지정할 수 있습니다.',
    );
    expect($('#uf-preview')).toBeNull();
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')).toHaveLength(0);
    // 그사이 서버 판정이 달라진 경우 — 영향은 확인자 1명이었지만 저장 응답이 409 no_confirmer
    f.impact = noImpact({ gate: 'confirm', confirmers: 1, confirm: { roles: ['owner'], systems: [], areas: [] } });
    f.queue.patch = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'no_confirmer' } } }];
    fireEvent.click($('#pn-acct input[data-role="owner"]')!);
    fireEvent.click($('#pn-acct input[data-role="owner"]')!);
    expect($('#uf-noconf')).toBeNull(); // 양식이 바뀌면 지운다
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect($('#pv-yes')).not.toBeNull());
    type($('#pv-why'), '첫 담당');
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect($('#uf-noconf')).not.toBeNull());
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')).toHaveLength(1);
  });

  it('[BH-settings-112][N-01] 기관 담당자가 0명 — 띠에 ‘첫 1명은 바로 지정’ + 부여 사유, 저장하면 확인 요청 없이 바로', async () => {
    const { f } = open('/settings?user=tin', 'tadm', (x) => {
      x.impact = noImpact({ gate: 'boot', activeOwners: 0, confirmers: 0 });
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    fireEvent.click($('#pn-acct input[data-role="owner"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect($('#uf-preview')).not.toBeNull());
    expect($('#uf-preview')!.textContent).toContain(BOOT_LINE);
    expect($('#uf-noconf')).toBeNull();
    type($('#pv-why'), '첫 기관 담당자');
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect(toastText()).toContain('시험 내부 정보를 저장했습니다 · 감사 로그에 기록'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')[0]!.body).toEqual({ roles: ['modeler', 'owner'] });
    expect(toastText().some((t) => t.includes('기관 담당자 확인 뒤'))).toBe(false);
  });

  it('[BH-settings-112][N-01] 만료된 계정의 기한을 늘리며 기관 담당자 — 영향 보기에 수정할 기한을 보내고(D-137) 첫 지정 띠를 거쳐 같은 양식으로 저장', async () => {
    const { f } = open('/settings?user=tmod', 'tadm', (x) => {
      x.users[1] = { ...x.users[1]!, until: '2026-01-01' } as UserItem;
      x.impact = noImpact({ gate: 'boot', activeOwners: 0, confirmers: 0 });
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-until'), '2099-12-31');
    fireEvent.click($('#pn-acct input[data-role="owner"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect($('#uf-preview')).not.toBeNull());
    expect(sentOf(f, 'POST', '/api/v1/role-impact')[0]!.body).toEqual({ userId: 'tmod', roles: ['modeler', 'owner'], systems: ['ERP'], areas: [], until: '2099-12-31' });
    expect($('#uf-preview')!.textContent).toContain(BOOT_LINE);
    expect($('#uf-noconf')).toBeNull();
    type($('#pv-why'), '첫 기관 담당자');
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')[0]!.body).toEqual({ roles: ['modeler', 'owner'], until: '2099-12-31' });
  });

  it('[BH-settings-106] 영향 보기 중에 양식을 바꾸면(DA 추가) 늦게 온 응답은 버림 — 띠 · 확인자 없음 안 뜨고 다른 양식 제출 안 함', async () => {
    let release: () => void = () => {};
    const hold = new Promise<void>((r) => (release = r));
    const { f, view } = open(
      '/settings?user=tin',
      'tadm',
      (x) => {
        x.impact = noImpact({ gate: 'confirm', confirm: { roles: ['owner'], systems: [], areas: [] }, confirmers: 0 });
      },
      (_f, base) => async (url, init) => {
        if (url.includes('/role-impact')) await hold;
        return base(url, init);
      },
    );
    await waitFor(() => expect(panelTitle()).toBe('시험 내부'));
    fireEvent.click($('#pn-acct input[data-role="owner"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 내부 저장' }));
    await waitFor(() => expect(view.calls.filter((c) => c.url.includes('/role-impact'))).toHaveLength(1));
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect($('#uf-preview')).toBeNull();
    expect($('#uf-noconf')).toBeNull();
    expect(sentOf(f, 'PATCH', '/api/v1/users/tin')).toHaveLength(0);
    expect($<HTMLInputElement>('#pn-acct input[data-role="da"]')!.checked).toBe(true);
  });

  it('[TP4G6S7-06] 할 수 있는 일 — 담당 배정이 남은 중지 시스템도 이름으로(조회 목록에 없으면 관리 목록 — 중지 포함)', async () => {
    const sys = (code: string, name: string, state: string) => ({ system: { code, name }, state, areas: {}, deletedAt: null, deletedByName: null, purgeAt: null });
    open('/settings?user=tmod', 'tadm', (x) => {
      x.users.find((u) => u.id === 'tmod')!.systems = ['ERP', 'OLD'];
    }, (_f, base) => async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      // 조회 목록 = 사용 중 시스템만(중지 OLD 없음) · 관리 목록 = 중지 포함
      if (p === '/api/v1/systems') return { status: 200, body: { items: [{ code: 'ERP', name: '통합ERP' }], nextCursor: null } };
      if (p === '/api/v1/system-admin/systems') return { status: 200, body: { items: [sys('ERP', '통합ERP', 'active'), sys('OLD', '옛 인사', 'stopped')], live: ['ERP'], total: 2 } };
      return base(url, init);
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    await waitFor(() => expect($('.ucan')!.textContent).toContain('모델 편집 · 표준 맞추기 · DDL 가져오기 — 통합ERP, 옛 인사'));
  });
  it('[BH-settings-102] 외주 계정에 담당 ‘전체’ — 첫 저장은 알림으로 멈추고 다시 누르면 영향 띠를 거쳐 저장', async () => {
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click($('#pn-acct input[data-sys="전체"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    expect($('#ue-systems')!.textContent).toBe('외주 · 감리에게 담당 ‘전체’를 주면 앞으로 등록되는 시스템도 포함됩니다 — 다시 [저장]을 누르면 그대로 저장합니다');
    expect(sentOf(f, 'POST', '/api/v1/role-impact')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect($('#pv-yes')).not.toBeNull());
    // 영향 보기는 ‘전체’를 다른 코드와 함께 받지 않는다(400) — ‘전체’ 하나로 묻는다
    expect(sentOf(f, 'POST', '/api/v1/role-impact')[0]!.body).toEqual({ userId: 'tmod', roles: ['modeler'], systems: ['전체'], areas: [] });
    fireEvent.click($('#pv-yes')!);
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')[0]!.body).toEqual({ systems: ['ERP', '전체'] });
  });

  it('[BH-settings-119] 자기 계정 — 사업 · 역할 · 담당이 흐리고 이유 연결, 연락처 저장은 영향을 묻지 않는다', async () => {
    const { f } = open('/settings?user=tadm');
    await waitFor(() => expect(panelTitle()).toContain('시험 Admin'));
    expect($<HTMLSelectElement>('#uf-proj')!.disabled).toBe(true);
    expect($('#uf-proj')!.getAttribute('aria-describedby')).toBe('self-why');
    expect($<HTMLInputElement>('#pn-acct input[data-role="da"]')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#pn-acct input[data-sys="ERP"]')!.disabled).toBe(true);
    expect($('.dz')).toBeNull();
    type($('#uf-phone'), '01099998888');
    fireEvent.click(screen.getByRole('button', { name: '내 정보 저장' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tadm')).toHaveLength(1));
    expect(sentOf(f, 'POST', '/api/v1/role-impact')).toHaveLength(0);
  });
});

describe('사용 중지 확인 — 결재 n건', () => {
  it('[BH-settings-135] 다른 처리자가 없는 결재가 있으면 띠에 건수 · 자동으로 넘어가지 않음', async () => {
    const { f } = open('/settings?user=tmod', 'tadm', (x) => {
      x.impact = noImpact({ lostDocs: ['REQ-1', 'REQ-2', 'REQ-3'], orphanDocs: ['REQ-1', 'REQ-3'] });
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect($('#ua-why')).not.toBeNull());
    expect($('#ua-ask')!.textContent).toContain(
      '시험 모델러(외주) 계정 사용 중지 — 로그인이 막히고, 이력은 그대로 남습니다. 지금 이 사람의 역할로 처리할 결재가 2건 있습니다 — 자동으로 넘어가지 않으니 중지 전에 처리하거나 결재선의 담당자를 바꾸세요. 열려 있는 세션은 바로 끝납니다.',
    );
    expect(sentOf(f, 'POST', '/api/v1/role-impact')[0]!.body).toEqual({ userId: 'tmod', roles: [], systems: ['ERP'] });
  });

  it('[BH-settings-135] 영향을 못 읽으면 건수 줄 없이 띠를 연다', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.queue.impact = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect($('#ua-why')).not.toBeNull());
    expect($('#ua-ask')!.textContent).not.toContain('처리할 결재가');
  });
});

describe('사용자 상세 — 이름 · 부서 수정 요청(FB-11)', () => {
  const withIfMatch = (f: FakeIam, base: FakeIam['responder']): FakeIam['responder'] => (url, init) => {
    const h = new Headers(init.headers);
    if (url.includes('/admin-requests/') && h.get('if-match') !== '3') return { status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match', message: 'If-Match' } };
    void f;
    return base(url, init);
  };

  it('[BH-settings-156] 요청이 있는 사용자를 Admin이 열면 띠 ‘이름 · 부서 수정 요청 — 바뀌는 것 · 시각 · 사유’ + [거절] [승인]', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.requests = [REQ({ id: 'p1' })];
    });
    await waitFor(() => expect($('#pr-ban')).not.toBeNull());
    expect($('#pr-ban')!.textContent).toMatch(/^이름 · 부서 수정 요청 — 이름 시험 모델러\(외주\) → 김새이름 · 부서 1팀 → 2팀 · 2026-12-02 \d\d:00개명/);
    expect(screen.getByRole('button', { name: '거절' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '승인' })).toBeTruthy();
  });

  it('[BH-settings-156] 본인 요청이면 버튼 대신 ‘본인 요청은 다른 Admin이 처리합니다’', async () => {
    open('/settings?user=tadm', 'tadm', (x) => {
      x.requests = [REQ({ id: 'p1', target: 'tadm', requester: 'tadm', before: { name: '시험 Admin', org: '데이터정책팀' }, after: { name: '시험 관리자', org: '데이터정책팀' } })];
    });
    await waitFor(() => expect($('#pr-ban')).not.toBeNull());
    expect($('#pr-ban')!.textContent).toContain('본인 요청은 다른 Admin이 처리합니다');
    expect($('#pr-ok')).toBeNull();
    expect($('#pr-deny')).toBeNull();
  });

  it('[BH-settings-157] [승인] → 확인 창(예전 이름 그대로 안내) → 승인 요청(If-Match) → 이름 · 부서가 바뀌고 띠가 사라짐', async () => {
    const { f } = open(
      '/settings?user=tmod',
      'tadm',
      (x) => {
        x.requests = [REQ({ id: 'p1' })];
      },
      withIfMatch,
    );
    await waitFor(() => expect($('#pr-ok')).not.toBeNull());
    fireEvent.click($('#pr-ok')!);
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toContain('이름 · 부서 수정 승인');
    expect(dlg.textContent).toContain('시험 모델러(외주)(tmod) — 이름 시험 모델러(외주) → 김새이름 · 부서 1팀 → 2팀');
    expect(dlg.textContent).toContain('결재 문서 · 감사 기록에 남은 예전 이름은 그대로입니다.');
    fireEvent.click([...dlg.querySelectorAll('button')].find((b) => b.textContent === '승인')!);
    await waitFor(() => expect(toastText()).toContain('승인했습니다 — 이름 · 부서를 바꾸고 신청자에게 알렸습니다'));
    expect(sentOf(f, 'POST', '/api/v1/admin-requests/p1/confirm')).toHaveLength(1);
    await waitFor(() => expect($('#pr-ban')).toBeNull());
    await waitFor(() => expect($('#u-rows tr[data-u="tmod"]')!.textContent).toContain('김새이름'));
  });

  it('[BH-settings-157] 요청 뒤 이름 · 부서가 이미 바뀌었으면(409 stale) 적용 안 함 알림', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.requests = [REQ({ id: 'p1' })];
      x.queue.confirm = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'stale' } } }];
    });
    await waitFor(() => expect($('#pr-ok')).not.toBeNull());
    fireEvent.click($('#pr-ok')!);
    const dlg = await screen.findByRole('dialog');
    fireEvent.click([...dlg.querySelectorAll('button')].find((b) => b.textContent === '승인')!);
    await waitFor(() => expect(toastText()).toContain('요청 뒤 이름 · 부서가 이미 바뀌어 적용하지 않았습니다 — 신청자에게 다시 요청하도록 알렸습니다'));
  });

  it('[BH-settings-158] [거절] → 사유 창(비우면 오류) → 거절 요청(why) → 알림 · 띠 사라짐', async () => {
    const { f } = open(
      '/settings?user=tmod',
      'tadm',
      (x) => {
        x.requests = [REQ({ id: 'p1' })];
      },
      withIfMatch,
    );
    await waitFor(() => expect($('#pr-deny')).not.toBeNull());
    fireEvent.click($('#pr-deny')!);
    const dlg = await screen.findByRole('dialog');
    expect(dlg.textContent).toContain('이름 · 부서 수정 요청 거절 — 시험 모델러(외주)');
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
    fireEvent.click([...dlg.querySelectorAll('button')].find((b) => b.textContent === '확인')!);
    expect(dlg.textContent).toContain('거절 사유을(를) 적어 주세요');
    expect(sentOf(f, 'POST', '/api/v1/admin-requests/p1/reject')).toHaveLength(0);
    type(dlg.querySelector('textarea'), '증빙 없음');
    fireEvent.click([...dlg.querySelectorAll('button')].find((b) => b.textContent === '확인')!);
    await waitFor(() => expect(toastText()).toContain('요청을 거절하고 신청자에게 알렸습니다'));
    expect(sentOf(f, 'POST', '/api/v1/admin-requests/p1/reject')[0]!.body).toEqual({ why: '증빙 없음' });
    await waitFor(() => expect($('#pr-ban')).toBeNull());
  });

  it('[BH-settings-157][BH-settings-158] 창을 연 사이 목록이 갱신돼 다른 요청이 들어오면 — 승인 · 거절을 보내지 않고 창을 닫고 다시 확인하라고 안내(F11-05)', async () => {
    for (const mode of ['ok', 'deny'] as const) {
      const { f, view } = open('/settings?user=tmod', 'tadm', (x) => {
        x.requests = [REQ({ id: 'p1' })];
      });
      await waitFor(() => expect($(mode === 'ok' ? '#pr-ok' : '#pr-deny')).not.toBeNull());
      fireEvent.click($(mode === 'ok' ? '#pr-ok' : '#pr-deny')!);
      const dlg = await screen.findByRole('dialog');
      f.requests = [REQ({ id: 'p2', rev: 1, after: { name: '박다른', org: '3팀' } })];
      await view.queryClient.invalidateQueries({ queryKey: ['org', 'admin-requests', 'wait', 'users'] });
      await waitFor(() => expect($('#pr-ban')!.textContent).toContain('박다른'));
      if (mode === 'deny') type(dlg.querySelector('textarea'), '증빙 없음');
      fireEvent.click([...dlg.querySelectorAll('button')].find((b) => b.textContent === (mode === 'ok' ? '승인' : '확인'))!);
      await waitFor(() => expect(toastText()).toContain('그사이 요청이 취소되거나 바뀌었습니다 — 다시 확인하세요'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(f.sent.filter((x) => x.method === 'POST' && x.url.includes('/admin-requests/'))).toHaveLength(0);
      cleanup();
    }
  });

  it('[BH-settings-157] 권한이 바뀌어 403이면 ‘Admin 권한이 없어 처리할 수 없습니다’', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.requests = [REQ({ id: 'p1' })];
      x.queue.reject = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }];
    });
    await waitFor(() => expect($('#pr-deny')).not.toBeNull());
    fireEvent.click($('#pr-deny')!);
    const dlg = await screen.findByRole('dialog');
    type(dlg.querySelector('textarea'), '사유');
    fireEvent.click([...dlg.querySelectorAll('button')].find((b) => b.textContent === '확인')!);
    await waitFor(() => expect(toastText()).toContain('Admin 권한이 없어 처리할 수 없습니다'));
  });
});
