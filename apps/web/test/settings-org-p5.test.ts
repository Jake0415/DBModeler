// @vitest-environment jsdom
// 설정 › 기관 탭 › 결재 › 운영 목표(T-P5-005 · F-1508 — BH-settings-024 · 025 ~ 029 · 039). 목업 docs/ux/mockups/settings.html 86 ~ 89(행) · 264 ~ 267(칸 검사) · 486 ~ 511(저장 · 감사).
// 계약: approvalsGetPolicy · approvalsUpdatePolicy의 goalPct · slaDays(T-P4-201 · 0038) — 400 detail.fields(OpsGoalFields, T-P5-001).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalPolicy } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { fakeAppr, sentOf } from './apprServer';
import { meOf, userItem } from './fixtures';
import { orgChanges, orgDirtyN, orgEdit, orgRebase, goalView } from '../src/pages/settings/org/orgRules';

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
    await waitFor(() => expect(toasts()).toContain('저장했습니다 — 운영 목표: 준수율 90% → 95% · 결재 기한 3일 → 5일. 다음 신청부터 적용되고 감사 로그에 남았습니다'));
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
