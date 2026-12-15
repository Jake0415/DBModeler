// @vitest-environment jsdom
// 설정 › 기관 탭 › 결재 › 운영 목표(T-P5-005 · F-1508 — BH-settings-024 · 025 ~ 029 · 039). 목업 docs/ux/mockups/settings.html 86 ~ 89(행) · 264 ~ 267(칸 검사) · 486 ~ 511(저장 · 감사).
// 계약: approvalsGetPolicy · approvalsUpdatePolicy의 goalPct · slaDays(T-P4-201 · 0038) — 400 detail.fields(OpsGoalFields, T-P5-001).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalPolicy } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAppr, sentOf } from './apprServer';
import { meOf, userItem } from './fixtures';
import { orgChanges, orgDirtyN, orgEdit, orgRebase, orgSavedToastText, goalView } from '../src/pages/settings/org/orgRules';
import { fakeCatalog, sentOf as sentCat, sys } from './catalogServer';

afterEach(() => cleanup());

const POLICY = { finalDict: true, selfAppr: false, ver: 3, updatedAt: '2026-12-01T02:00:00.000Z', updatedBy: 'tadm', goalPct: 90, slaDays: 3 } as ApprovalPolicy;
const ev = (act: string, id: string, name: string, at: string) => ({ id: String(Math.random()), at, actor: { id, name }, act, target: '기관·시스템 설정', why: '' });
const AUDIT = [ev('설정 변경 — 운영 목표', 'tadm', '시험 Admin', '2026-12-04T02:00:00.000Z')];
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const toasts = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');

function open(policy: Partial<ApprovalPolicy> = POLICY, wrap?: (base: Responder) => Responder) {
  const f = fakeAppr(meOf('tadm'), [], policy);
  const users = [userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'] }), userItem({ id: 'town', roles: ['owner'] })];
  const base: Responder = (url, init) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === '/api/v1/users') return { status: 200, body: { items: users, nextCursor: null } };
    if (u.pathname === '/api/v1/audit/events') {
      const q = (u.searchParams.get('q') ?? '').replace(/^설정 변경 — /, '');
      return { status: 200, body: { items: AUDIT.filter((x) => x.act.endsWith(q)), nextCursor: null } };
    }
    return f.responder(url, init);
  };
  renderApp('/settings#org', wrap ? wrap(base) : base, '2026-12-07');
  return f;
}
const type = (sel: string, v: string) => fireEvent.change($(sel)!, { target: { value: v } });

describe('운영 목표 — 규칙', () => {
  it('goalView · orgEdit · orgDirtyN — 입력 글자 그대로, 저장값과 같아지면 편집에서 뺀다', () => {
    expect(goalView(POLICY, null)).toEqual({ goalPct: '90', slaDays: '3' });
    const d = orgEdit(POLICY, null, { goalPct: '95' });
    expect(d).toEqual({ goalPct: '95' });
    expect(orgDirtyN(POLICY, d)).toBe(1);
    expect(goalView(POLICY, d)).toEqual({ goalPct: '95', slaDays: '3' });
    expect(orgEdit(POLICY, d, { goalPct: '90' })).toBeNull();
    // 칸이 없던 판 = 기본값(목업 org.goal || 90 · org.sla || 3)
    expect(goalView({ finalDict: true, selfAppr: false }, null)).toEqual({ goalPct: '90', slaDays: '3' });
  });

  it('orgChanges — 운영 목표가 맨 앞(목업 511줄 순서) · 바뀐 칸만', () => {
    expect(orgChanges(POLICY, { ...POLICY, goalPct: 95, slaDays: 5, selfAppr: true })).toEqual(['운영 목표: 준수율 90% → 95% · 결재 기한 3일 → 5일', '자기 승인: 비허용 → 허용']);
    expect(orgChanges(POLICY, { ...POLICY, slaDays: 7 })).toEqual(['운영 목표: 결재 기한 3일 → 7일']);
  });

  it('orgSavedToastText — 운영 목표는 진행 중인 결재에도 바로(D-144 ⑥), 결재선 · 자기 승인은 다음 신청부터', () => {
    expect(orgSavedToastText(['운영 목표: 결재 기한 3일 → 7일'], ['기관'])).toBe('저장했습니다 — 운영 목표: 결재 기한 3일 → 7일. 진행 중인 결재에도 바로 적용되고 감사 로그에 남았습니다');
    expect(orgSavedToastText(['운영 목표: 결재 기한 3일 → 7일', '자기 승인: 비허용 → 허용'], ['기관'])).toBe('저장했습니다 — 운영 목표: 결재 기한 3일 → 7일 · 자기 승인: 비허용 → 허용. 운영 목표는 진행 중인 결재에도 바로, 나머지는 다음 신청부터 적용되고 감사 로그에 남았습니다');
    expect(orgSavedToastText(['자기 승인: 비허용 → 허용'], ['기관'])).toBe('저장했습니다 — 자기 승인: 비허용 → 허용. 다음 신청부터 적용되고 감사 로그에 남았습니다');
    expect(orgSavedToastText([], ['기관'])).toBe('저장했습니다 — 기관');
  });

  it('orgRebase — 내가 고친 운영 목표 칸을 그사이 다른 사람이 바꿨으면 빼고 알린다', () => {
    expect(orgRebase(POLICY, { ...POLICY, goalPct: 80 }, { goalPct: '95', slaDays: '5' })).toEqual({ draft: { slaDays: '5' }, clash: ['목표 준수율'] });
  });
});

describe('운영 목표 — 화면(BH-settings-025 ~ 029 · 039 · 024)', () => {
  it('[BH-settings-024] 행 — 값 · 허용 범위 · 마지막 변경 · 안내', async () => {
    open();
    await waitFor(() => expect($<HTMLInputElement>('#org-goal')?.value).toBe('90'));
    expect($<HTMLInputElement>('#org-sla')!.value).toBe('3');
    expect($('#org-goal-r')!.textContent).toBe('허용 50~100 · 단위 %');
    expect($('#org-sla-r')!.textContent).toBe('허용 1~30 · 단위 일(달력 기준)');
    await waitFor(() => expect($('.lastchg[data-last="운영 목표"]')!.textContent).toBe('마지막 변경: 시험 Admin · 2026-12-04'));
    // 안내 — D-144 ⑥ · OpsGoalUpdate 계약: 저장 즉시 진행 중 문서 모두에 적용(목업 89줄 ‘다음 신청부터 · 진행 중 기한은 그대로’와 다름 — 계약을 따른다, TP5005-02)
    const aside = $('.lastchg[data-last="운영 목표"]')!.parentElement!;
    expect([...aside.querySelectorAll('span:not(.lastchg)')].map((x) => x.textContent)).toEqual(['저장하면 바로 적용됩니다.', '진행 중인 결재도 새 결재 기한으로 ‘기한 넘김’을 다시 셉니다.']);
    expect(aside.textContent).not.toContain('다음 신청부터');
    expect(aside.textContent).not.toContain('그대로');
  });

  it('[BH-settings-025][BH-settings-026][BH-settings-027][BH-settings-028] 칸 검사 — 입력 그대로 오류 · 빨간 테두리(aria-invalid), 고치면 지워짐', async () => {
    open();
    await waitFor(() => expect($('#org-goal')).not.toBeNull());
    type('#org-goal', '');
    expect($('#org-goal-e')!.textContent).toBe('값을 입력하세요 (50~100%)');
    expect($('#org-goal')!.getAttribute('aria-invalid')).toBe('true');
    type('#org-goal', '92.5');
    expect($('#org-goal-e')!.textContent).toBe('정수로 입력하세요 (50~100%)');
    type('#org-goal', '120');
    expect($('#org-goal-e')!.textContent).toBe('50~100% 사이로 입력하세요 — 지금 120%');
    expect($<HTMLInputElement>('#org-goal')!.value).toBe('120');
    type('#org-sla', '31');
    expect($('#org-sla-e')!.textContent).toBe('1~30일 사이로 입력하세요 — 지금 31일');
    type('#org-goal', '95');
    expect($('#org-goal-e')!.textContent).toBe('');
    expect($('#org-goal')!.hasAttribute('aria-invalid')).toBe(false);
  });

  it('[BH-settings-029] 범위 밖인 채 저장 → 아무것도 저장하지 않고 첫 칸에 포커스 · ‘허용 범위를 벗어난 값 n건’', async () => {
    const f = open();
    await waitFor(() => expect($('#org-goal')).not.toBeNull());
    fireEvent.click($('#self-on')!);
    type('#org-goal', '40');
    type('#org-sla', '0');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(toasts()).toContain('저장하지 않았습니다 — 허용 범위를 벗어난 값 2건을 고쳐 주세요'));
    expect(document.activeElement?.id).toBe('org-goal');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy')).toHaveLength(0);
  });

  it('[BH-settings-039] 운영 목표 저장 — 바뀐 칸만 숫자로 · 바로 적용 · ‘운영 목표: 준수율 a% → b% · …’ 알림', async () => {
    const f = open();
    await waitFor(() => expect($('#org-goal')).not.toBeNull());
    type('#org-goal', '95');
    type('#org-sla', '5');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 저장' });
    fireEvent.change(within(dlg).getByLabelText(/사유/), { target: { value: '목표 상향' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(sentOf(f, 'PUT', '/api/v1/approval-policy')).toHaveLength(1));
    expect(sentOf(f, 'PUT', '/api/v1/approval-policy')[0]!.body).toEqual({ finalDict: true, selfAppr: false, goalPct: 95, slaDays: 5, why: '목표 상향' });
    await waitFor(() => expect(toasts()).toContain('저장했습니다 — 운영 목표: 준수율 90% → 95% · 결재 기한 3일 → 5일. 진행 중인 결재에도 바로 적용되고 감사 로그에 남았습니다'));
    expect($<HTMLInputElement>('#org-goal')!.value).toBe('95');
    expect($('#sb-msg')?.textContent).toMatch(/저장됨 · \d\d:\d\d/);
  });

  it('[BH-settings-029] 서버 400 detail.fields(그사이 범위가 바뀜 등) → 같은 문구 · 첫 칸 포커스 · 편집 그대로', async () => {
    const f = open(POLICY, (base) => (url, init) => {
      if (url.includes('/approval-policy') && init.method === 'PUT') return { status: 400, body: { code: 'VALIDATION_FORMAT', field: 'slaDays', message: 'x', detail: { fields: ['slaDays'] } } };
      return base(url, init);
    });
    await waitFor(() => expect($('#org-goal')).not.toBeNull());
    type('#org-sla', '9');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 저장' });
    fireEvent.change(within(dlg).getByLabelText(/사유/), { target: { value: '기한 조정' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(toasts()).toContain('저장하지 않았습니다 — 허용 범위를 벗어난 값 1건을 고쳐 주세요'));
    expect(document.activeElement?.id).toBe('org-sla');
    expect($<HTMLInputElement>('#org-sla')!.value).toBe('9');
    void f;
  });
});

describe('운영 목표 — 시스템 탭 저장 전 검사(BH-settings-029 · 목업 R-01 saveAll, TP5005-03)', () => {
  it('[BH-settings-029] 기관 탭에 범위 밖 운영 목표를 둔 채 시스템 탭 [저장] → 시스템 변경도 보내지 않고 기관 탭의 첫 오류 칸으로 · ‘허용 범위를 벗어난 값 n건’', async () => {
    const a = fakeAppr(meOf('tadm'), [], POLICY);
    const c = fakeCatalog(meOf('tadm'), [sys({ code: 'ERP', name: '통합ERP', rev: 3 })]);
    const users = [userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'] }), userItem({ id: 'town', roles: ['owner'] })];
    renderApp('/settings#org', (url, init) => {
      const u = new URL(url, 'http://x');
      if (u.pathname === '/api/v1/users') return { status: 200, body: { items: users, nextCursor: null } };
      if (u.pathname === '/api/v1/audit/events') return { status: 200, body: { items: [], nextCursor: null } };
      if (u.pathname.startsWith('/api/v1/approval-policy')) return a.responder(url, init);
      return c.responder(url, init);
    }, '2026-12-07');
    await waitFor(() => expect($('#org-goal')).not.toBeNull());
    type('#org-sla', '45');
    expect($('#org-sla-e')!.textContent).toBe('1~30일 사이로 입력하세요 — 지금 45일');
    fireEvent.click(screen.getByRole('tab', { name: /시스템/ }));
    await waitFor(() => expect($('#fin-model-on')).not.toBeNull());
    fireEvent.click($('#fin-model-on')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(toasts()).toContain('저장하지 않았습니다 — 허용 범위를 벗어난 값 1건을 고쳐 주세요'));
    await waitFor(() => expect(document.activeElement?.id).toBe('org-sla'));
    expect(screen.getByRole('tab', { name: /기관/ }).getAttribute('aria-selected')).toBe('true');
    expect($<HTMLInputElement>('#org-sla')!.value).toBe('45');
    expect(sentCat(c, 'PATCH', '/api/v1/systems/ERP')).toHaveLength(0);
    expect(sentOf(a, 'PUT', '/api/v1/approval-policy')).toHaveLength(0);
  });
});
