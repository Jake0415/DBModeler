// @vitest-environment jsdom
// 설정 › 기관 · 사업(T-P4-103 — SC-40 · N-03 · R-01 · R-09 · R-10): 기관 정보 저장 · 사업 표 · 기간 변경 · 사업 추가 · 사업 종료 창 ·
// 확인 대기 띠 · 느슨해지는 결재 정책 → 기관 담당자 확인 요청 · 저장 바(변경 보기 · Ctrl+S · 탭 점) · 옛 주소.
// 서버는 org 조각 모의(test/orgServer.ts) — 실제 서버 E2E는 e2e/behaviors/settings-org.spec.ts(102 병합 뒤 실행).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ApprovalPolicy } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { adminReq, fakeOrg, orgSent, project, type FakeOrg } from './orgServer';
import { arBanText, daysUntil, dropLoose, hasConfirmer, infoEdit, looseOf } from '../src/pages/settings/org/orgRules';
import { pjBadge, pjCloseCheck, pjCloseConflictText, pjToConfirmBody } from '../src/pages/settings/org/projRules';

afterEach(() => cleanup());

const POLICY: Partial<ApprovalPolicy> = { finalDict: true, selfAppr: false, ver: 3, updatedAt: '2026-12-01T02:00:00.000Z', updatedBy: 'tadm' };
const NO_CONFIRMER_T = '최종 승인 끄기 · 자기 승인 허용은 기관 담당자 확인이 필요한데, 확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const loc = () => screen.getByTestId('location').textContent ?? '';
const toastText = (t: string) => screen.findByText(t, { selector: '.toast *' });
const open = (setup: (f: FakeOrg) => void = () => {}, who = 'tadm', hash = '#org') => {
  const f = fakeOrg(meOf(who, '2026-12-07'), POLICY);
  setup(f);
  const view = renderApp(`/settings${hash}`, f.responder, '2026-12-07');
  return { f, view };
};
const ready = () => waitFor(() => expect($('#fin-dict')).not.toBeNull());
const pjRow = (id: string) => waitFor(() => {
  const r = $(`[data-pj="${id}"]`);
  expect(r).not.toBeNull();
  return r!;
});

describe('순수 함수', () => {
  it('[BH-settings-006][N-03] 종료일 배지 — 30일 안 D-n · 끝난 사업 끝남 · 그 밖 없음', () => {
    expect(pjBadge({ to: '2026-12-20', endedAt: null }, '2026-12-07')).toEqual({ text: 'D-13', warn: true });
    expect(pjBadge({ to: '2026-12-07', endedAt: null }, '2026-12-07')).toEqual({ text: 'D-0', warn: true });
    expect(pjBadge({ to: '2027-06-30', endedAt: null }, '2026-12-07')).toBeNull();
    expect(pjBadge({ to: '2025-12-31', endedAt: '2025-12-31' }, '2026-12-07')).toEqual({ text: '끝남', warn: false });
  });
  it('[BH-settings-008] 기간 변경 확인 문장 — 연결 계정이 있으면 함께 바뀐다는 문장(수치 없음 — 정확한 수를 주는 계약이 없다, TP4103-03)', () => {
    expect(pjToConfirmBody('차세대', '2026-12-20', '2027-03-31', true)).toBe('차세대 종료일을 2026-12-20 → 2027-03-31로 바꿉니다. 사용 기한이 옛 종료일과 같은 이 사업 계정의 기한도 함께 바뀝니다. 바로 적용되고 감사 로그에 남습니다.');
    expect(pjToConfirmBody('차세대', '2026-12-20', '2027-03-31', false)).toBe('차세대 종료일을 2026-12-20 → 2027-03-31로 바꿉니다. 바로 적용되고 감사 로그에 남습니다.');
  });
  it('[BH-settings-013][BH-settings-014][BH-settings-015] 사업 종료 실행 전 검사 순서 — 계정 · 사유 · 인수자', () => {
    const work = { docs: [{ req: 'out1' }], areas: [], batches: [] };
    expect(pjCloseCheck({ pick: [], why: 'x', heir: 'm1', work })).toEqual({ ok: false, text: '중지할 계정을 고르세요' });
    expect(pjCloseCheck({ pick: ['out1'], why: ' ', heir: 'm1', work })).toEqual({ ok: false, field: 'why' });
    expect(pjCloseCheck({ pick: ['out1'], why: '끝', heir: null, work })).toEqual({ ok: false, text: '인계할 일이 있습니다 — 인수자를 고르세요' });
    expect(pjCloseCheck({ pick: ['out2'], why: '끝', heir: null, work })).toEqual({ ok: true });
  });
  it('[BH-settings-016][BH-settings-017] 사업 종료 409 이유 → 문구', () => {
    expect(pjCloseConflictText('last_admin')).toBe('마지막 Admin은 중지할 수 없습니다');
    expect(pjCloseConflictText('heir_in_line', ['REQ-2026-0011', 'REQ-2026-0012'])).toBe('인수자가 결재선에 있는 문서가 있습니다(REQ-2026-0011, REQ-2026-0012) — 신청자가 되면 직무 분리가 깨집니다. 다른 인수자를 고르세요');
    expect(pjCloseConflictText('모름')).toBeNull();
  });
  it('[BH-settings-040][BH-settings-044] 느슨해지는 칸 · 확인할 기관 담당자', () => {
    expect(looseOf({ finalDict: true, selfAppr: false }, { finalDict: false, selfAppr: true })).toEqual({ keys: ['finalDict', 'selfAppr'], what: '사전 신청 최종 승인 끔 · 자기 승인 허용' });
    expect(looseOf({ finalDict: false, selfAppr: true }, { finalDict: true, selfAppr: false })).toEqual({ keys: [], what: '' });
    expect(dropLoose({ finalDict: false, selfAppr: true }, ['selfAppr'])).toEqual({ finalDict: false });
    expect(dropLoose({ selfAppr: true }, ['selfAppr'])).toBeNull();
    const u = (id: string, o: Partial<{ roles: string[]; status: string; pwTemp: boolean }> = {}) => ({ id, roles: ['owner'], status: 'active', pwTemp: false, ...o });
    expect(hasConfirmer([u('me')], 'me')).toBe(false);
    expect(hasConfirmer([u('me'), u('o2', { pwTemp: true }), u('o3', { status: 'stopped' })], 'me')).toBe(false);
    expect(hasConfirmer([u('me'), u('o2')], 'me')).toBe(true);
    expect(hasConfirmer(undefined, 'me')).toBeNull();
  });
  it('[BH-settings-019][BH-settings-042] 띠 문장 · 기한 날 수', () => {
    const t = arBanText({ no: 'AR-003', title: '결재 정책 — 자기 승인 허용', createdAt: '2026-12-07T01:30:00', requesterName: '시험 Admin' });
    expect(t).toEqual({ head: '기관 담당자 확인 대기 · AR-003', sub: '결재 정책 — 자기 승인 허용 · 2026-12-07 01:30 시험 Admin' });
    expect(daysUntil('2026-12-14T00:00:00.000Z', new Date('2026-12-07T00:00:00.000Z'))).toBe(7);
    expect(daysUntil('엉뚱', new Date())).toBe(7);
  });
  it('[BH-settings-005] 기관 정보 편집값 — 저장값과 같아지면 빠진다', () => {
    const base = { name: 'A', dictName: 'B' };
    expect(infoEdit(base, null, { dictName: 'C' })).toEqual({ dictName: 'C' });
    expect(infoEdit(base, { dictName: 'C' }, { dictName: 'B' })).toBeNull();
  });
});

describe('기관 정보', () => {
  it('[BH-settings-005][F-779] 기관명 · 기관 사전 이름 수정 → 저장 바 변경 수 · 저장하면 orgUpdateInfo(If-Match rev) · 값이 남는다', async () => {
    const { f } = open();
    await ready();
    const dict = await waitFor(() => {
      const d = screen.getByLabelText('기관 사전 이름') as HTMLInputElement;
      expect(d.value).toBe('KDA 표준사전');
      return d;
    });
    expect(d0(dict)).toBe(false);
    fireEvent.change(dict, { target: { value: 'KDA 기관 표준사전' } });
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건 · 기관');
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() => expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(1));
    const s = orgSent(f, 'PUT', '/api/v1/org/info')[0]!;
    expect(s.headers.get('if-match')).toBe('2');
    expect(s.body).toEqual({ name: '한국데이터진흥원', dictName: 'KDA 기관 표준사전' });
    expect(await toastText('저장했습니다 — 기관 정보. 다음 신청부터 적용되고 감사 로그에 남았습니다')).toBeTruthy();
    expect((screen.getByLabelText('기관 사전 이름') as HTMLInputElement).value).toBe('KDA 기관 표준사전');
    expect(f.info.rev).toBe(3);
    // 결재 정책은 보내지 않는다(사유 창 없음)
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
  });
  /** 저장 직전 /auth/me — switched면 다른 사용자(tmulti), fail이면 500 */
  const openSwitch = (mode: { switched: boolean; fail?: boolean; gone?: boolean; network?: boolean }) => {
    const f = fakeOrg(meOf('tadm', '2026-12-07'), POLICY);
    const base = f.responder;
    let booted = false;
    const responder: typeof base = async (url, init) => {
      if (new URL(url, 'http://x').pathname.endsWith('/auth/me')) {
        if (!booted) booted = true;
        else if (mode.network) throw new TypeError('Failed to fetch');
        else if (mode.gone) return { status: 401, body: { code: 'SESSION_EXPIRED', message: '로그인이 필요합니다' } };
        else if (mode.fail) return { status: 500, body: { error: { code: 'INTERNAL', message: 'x' } } };
        else if (mode.switched) return { status: 200, body: meOf('tmulti', '2026-12-07') };
      }
      return base(url, init);
    };
    renderApp('/settings#org', responder, '2026-12-07');
    return f;
  };
  it('[BH-settings-038] 다른 탭에서 사용자가 바뀐 뒤 저장 → 안내 + [새로고침] · 보내지 않음 · 입력은 그대로(목업 staleRoleToast)', async () => {
    const f = openSwitch({ switched: true });
    await ready();
    const name = await waitFor(() => {
      const d = screen.getByLabelText('기관명') as HTMLInputElement;
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    fireEvent.change(name, { target: { value: '다른 탭 기관' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const t = await screen.findByText(/^다른 탭에서 사용자가 바뀌었습니다\(지금 .+\) — 새로고침한 뒤 다시 처리하세요$/, { selector: '.toast *' });
    expect(t.closest('.toast')!.querySelector('button')?.textContent).toBe('새로고침');
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(0);
    expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('다른 탭 기관');
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건 · 기관');
    expect(loc()).toContain('/settings');
  });
  it('[BH-settings-038] 사용자 확인 실패 → ‘지금 사용자를 확인하지 못했습니다’ · 보내지 않음', async () => {
    const f = openSwitch({ switched: false, fail: true });
    await ready();
    const name = await waitFor(() => {
      const d = screen.getByLabelText('기관명') as HTMLInputElement;
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    fireEvent.change(name, { target: { value: '다른 탭 기관' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await toastText('지금 사용자를 확인하지 못했습니다 — 잠시 뒤 다시 누르세요')).toBeTruthy();
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(0);
  });
  const editName = async () => {
    await ready();
    const name = await waitFor(() => {
      const d = screen.getByLabelText('기관명') as HTMLInputElement;
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    fireEvent.change(name, { target: { value: '다른 탭 기관' } });
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
  };
  it('[BH-settings-038] 통신 실패로 사용자를 확인하지 못해도 보내지 않는다', async () => {
    const f = openSwitch({ switched: false, network: true });
    await editName();
    expect(await toastText('지금 사용자를 확인하지 못했습니다 — 잠시 뒤 다시 누르세요')).toBeTruthy();
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(0);
  });
  it('[BH-settings-038] 로그인이 끝났으면(401) 보내지 않고 로그인 화면으로', async () => {
    const f = openSwitch({ switched: false, gone: true });
    await editName();
    await waitFor(() => expect(loc()).toMatch(/^\/login/));
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(0);
  });
  /** 결재 정책(조이기 — 사유 창) 경로: /auth/me 호출 순서대로 응답을 정한다 — 1번째 = 화면 시작, 2번째 = [저장], 3번째 = 사유 창 [저장] */
  const openPolicyCheck = (third: 'switched' | 'same', hold?: Promise<void>) => {
    const f = fakeOrg(meOf('tadm', '2026-12-07'), { ...POLICY, finalDict: false });
    const base = f.responder;
    let n = 0;
    const responder: typeof base = async (url, init) => {
      if (new URL(url, 'http://x').pathname.endsWith('/auth/me')) {
        n += 1;
        if (n === 3) {
          if (hold) await hold;
          if (third === 'switched') return { status: 200, body: meOf('tmulti', '2026-12-07') };
        }
      }
      return base(url, init);
    };
    renderApp('/settings#org', responder, '2026-12-07');
    return f;
  };
  const tightenAndReason = async () => {
    await ready();
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false));
    fireEvent.click($('#fin-dict')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 저장' });
    fireEvent.change(within(dlg).getByLabelText(/변경 사유/), { target: { value: '최종 승인 켜기' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    return dlg;
  };
  it('[BH-settings-038][TP4G6S7-01] 사유 창을 연 뒤 다른 탭에서 사용자가 바뀌면 사유 창 [저장]에서 다시 확인 → 안내 + [새로고침] · 보내지 않음 · 입력 유지', async () => {
    const f = openPolicyCheck('switched');
    const dlg = await tightenAndReason();
    const t = await screen.findByText(/^다른 탭에서 사용자가 바뀌었습니다\(지금 .+\) — 새로고침한 뒤 다시 처리하세요$/, { selector: '.toast *' });
    expect(t.closest('.toast')!.querySelector('button')?.textContent).toBe('새로고침');
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
    // 사유 창 · 사유 · 편집값은 그대로
    expect(dlg.isConnected).toBe(true);
    expect((within(dlg).getByLabelText(/변경 사유/) as HTMLTextAreaElement).value).toBe('최종 승인 켜기');
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건 · 기관');
  });
  it('[BH-settings-038][TP4G6S7-02] 사유 창 [저장] 뒤 사용자 확인을 기다리는 동안 편집 · 되돌리기는 잠기고, 확인되면 그 값으로 저장', async () => {
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    const f = openPolicyCheck('same', hold);
    await tightenAndReason();
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.disabled).toBe(true));
    expect($<HTMLButtonElement>('#sb-revert')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#org-name')!.disabled).toBe(true);
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
    release();
    await waitFor(() => expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(1));
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy')[0]!.body).toMatchObject({ finalDict: true, why: '최종 승인 켜기' });
  });
  it('[BH-settings-038][TP4G6S7-R01] 사유 창 [저장] 뒤 사용자 확인 중에는 사유 입력도 잠긴다 — 화면 사유 = 감사 로그(요청) 사유', async () => {
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    const f = openPolicyCheck('same', hold);
    const dlg = await tightenAndReason();
    const why = within(dlg).getByLabelText(/변경 사유/) as HTMLTextAreaElement;
    await waitFor(() => expect(why.readOnly).toBe(true));
    fireEvent.change(why, { target: { value: '바꾼 사유' } });
    expect(why.value).toBe('최종 승인 켜기');
    release();
    await waitFor(() => expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(1));
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy')[0]!.body).toMatchObject({ why: '최종 승인 켜기' });
  });
  it('[BH-settings-004][BH-settings-038][TP4G6S7-R02] 시스템 탭이 DOM에 반영된 직후 도착한 사용자 확인 응답은 이전 탭의 정책을 저장하지 않는다', async () => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    const f = openPolicyCheck('same', hold);
    const dlg = await tightenAndReason();
    await waitFor(() => expect((within(dlg).getByLabelText(/변경 사유/) as HTMLTextAreaElement).readOnly).toBe(true));

    // DOM 변경 직후의 마이크로태스크에서 응답한다. fireEvent의 act는 지연된 effect 정리까지 먼저 실행한다.
    const observer = new MutationObserver(() => {
      if ($('#st-pane-sys')) release();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    try {
      screen.getByRole('tab', { name: /^시스템/ }).click();
      await hold;
      await screen.findByRole('tabpanel', { name: /^시스템/ });
      expect(orgSent(f, 'PUT', '/api/v1/approval-policy')).toHaveLength(0);
      expect(screen.getByRole('tab', { name: '기관 — 저장하지 않은 변경 1건' })).toBeTruthy();
    } finally {
      observer.disconnect();
    }
  });
  it('[BH-settings-038][TP4G6S7-R02] 사용자 확인 중 다른 탭으로 가면 그 확인은 취소 — 늦은 응답이 쓰지 않고, 돌아와 만든 새 초안이 지워지지 않는다', async () => {
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    const f = openPolicyCheck('same', hold);
    await tightenAndReason();
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.disabled).toBe(true));
    fireEvent.click(screen.getByRole('tab', { name: /^시스템/ }));
    await waitFor(() => expect($('#fin-dict')).toBeNull());
    release();
    await hold;
    await new Promise((r) => setTimeout(r, 50));
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
    // 기관 탭으로 돌아와 새 초안(기관명)을 만든다 — 이전 확인 응답이 이를 저장하거나 지우지 않는다
    fireEvent.click(screen.getByRole('tab', { name: /^기관/ }));
    await ready();
    await waitFor(() => expect($<HTMLInputElement>('#org-name')!.disabled).toBe(false));
    fireEvent.change($<HTMLInputElement>('#org-name')!, { target: { value: '새 기관명' } });
    await new Promise((r) => setTimeout(r, 50));
    expect($<HTMLInputElement>('#org-name')!.value).toBe('새 기관명');
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(0);
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
  });
});
const d0 = (i: HTMLInputElement) => i.disabled || i.readOnly;

describe('해시 없이 들어올 때 여는 탭(MS-settings-1)', () => {
  const selected = () => screen.findByRole('tab', { selected: true });
  it('[MS-settings-1] Admin이 /settings로 들어오면 기관 탭이 열린다(목업 — 첫 탭)', async () => {
    open(() => {}, 'tadm', '');
    expect((await selected()).textContent).toContain('기관');
    await ready();
  });
  it('[MS-settings-1] 사용자를 가리키는 주소(?user= · ?tab=users)는 사용자 · 역할 탭', async () => {
    renderApp('/settings?user=town', fakeOrg(meOf('tadm', '2026-12-07'), POLICY).responder, '2026-12-07');
    expect((await selected()).textContent).toContain('사용자 · 역할');
    cleanup();
    renderApp('/settings?tab=users', fakeOrg(meOf('tadm', '2026-12-07'), POLICY).responder, '2026-12-07');
    expect((await selected()).textContent).toContain('사용자 · 역할');
  });
});

describe('사업 · 외부 계정', () => {
  it('[BH-settings-006][N-03] 사업 표 — 사업 · 용역사 · 구분 · 기간 · 대상 시스템 · 계정, D-n · 끝남(칸 흐림 · 종료 버튼 없음)', async () => {
    open();
    const r1 = await pjRow('PJ-01');
    expect([...document.querySelectorAll('#pj-box thead th')].map((t) => t.textContent)).toEqual(['사업', '용역사', '구분', '기간', '대상 시스템', '계정', '']);
    expect(r1.textContent).toContain('차세대 1단계');
    expect(r1.textContent).toContain('(주)데이터웍스');
    expect(r1.textContent).toContain('외주');
    expect(r1.textContent).toContain('D-13');
    await waitFor(() => expect(r1.textContent).toContain('전사 ERP'));
    expect(within(r1).getByRole('button', { name: '사업 종료…' })).toBeTruthy();
    const r2 = (await pjRow('PJ-02'))!;
    expect(r2.textContent).toContain('감리');
    expect(r2.textContent).toContain('끝남');
    expect(r2.querySelector<HTMLInputElement>('[data-pjto]')!.disabled).toBe(true);
    expect(within(r2).queryByRole('button', { name: '사업 종료…' })).toBeNull();
  });
  it('[BH-settings-007] 종료일을 시작일보다 앞으로 → 오류 · 원래 값', async () => {
    const { f } = open();
    const r = await pjRow('PJ-01');
    fireEvent.change(r.querySelector('[data-pjto]')!, { target: { value: '2025-06-30' } });
    expect(await toastText('종료일을 바꾸지 않았습니다. 종료일이 시작일보다 앞섭니다. 시작일 뒤 날짜를 고르세요')).toBeTruthy();
    await waitFor(() => expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.value).toBe('2026-12-20'));
    expect(orgSent(f, 'PATCH', '/api/v1/projects/PJ-01').length).toBe(0);
  });
  it('[BH-settings-008] 올바른 날짜 → ‘사업 기간 변경’ 확인 창, 취소하면 원래 값', async () => {
    const { f } = open();
    const r = await pjRow('PJ-01');
    fireEvent.change(r.querySelector('[data-pjto]')!, { target: { value: '2027-03-31' } });
    const dlg = await screen.findByRole('dialog', { name: '사업 기간 변경' });
    expect(dlg.textContent).toContain('차세대 1단계 종료일을 2026-12-20 → 2027-03-31로 바꿉니다. 사용 기한이 옛 종료일과 같은 이 사업 계정의 기한도 함께 바뀝니다. 바로 적용되고 감사 로그에 남습니다.');
    // 연결 계정 전체 수(3)를 ‘바뀔 계정 수’처럼 보이지 않는다(TP4103-03)
    expect(dlg.textContent).not.toContain('3명');
    expect(within(dlg).getByRole('button', { name: '기간 변경' })).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    await waitFor(() => expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.value).toBe('2026-12-20'));
    expect(orgSent(f, 'PATCH', '/api/v1/projects/PJ-01').length).toBe(0);
  });
  it('[BH-settings-009][R-09] ‘기간 변경’ → orgUpdateProject(If-Match rev) · 계정 기한도 함께 문구', async () => {
    const { f } = open();
    const r = await pjRow('PJ-01');
    fireEvent.change(r.querySelector('[data-pjto]')!, { target: { value: '2027-03-31' } });
    fireEvent.click(within(await screen.findByRole('dialog', { name: '사업 기간 변경' })).getByRole('button', { name: '기간 변경' }));
    await waitFor(() => expect(orgSent(f, 'PATCH', '/api/v1/projects/PJ-01').length).toBe(1));
    const s = orgSent(f, 'PATCH', '/api/v1/projects/PJ-01')[0]!;
    expect(s.headers.get('if-match')).toBe('1');
    expect(s.body).toEqual({ to: '2027-03-31' });
    expect(await toastText('차세대 1단계 종료일을 2027-03-31로 바꿨습니다 — 계정 2명의 기한도 함께')).toBeTruthy();
    await waitFor(() => expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.value).toBe('2027-03-31'));
  });
  it('[BH-settings-009] 기간 변경 요청 중에는 그 행 종료일 칸을 잠그고, 성공 응답의 사업으로 바로 갱신(TP4103-06)', async () => {
    const { f } = open();
    let go!: () => void;
    f.hold.updateProject = new Promise<void>((r) => (go = r));
    const r = await pjRow('PJ-01');
    fireEvent.change(r.querySelector('[data-pjto]')!, { target: { value: '2027-03-31' } });
    fireEvent.click(within(await screen.findByRole('dialog', { name: '사업 기간 변경' })).getByRole('button', { name: '기간 변경' }));
    await waitFor(() => expect(orgSent(f, 'PATCH', '/api/v1/projects/PJ-01').length).toBe(1));
    expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.disabled).toBe(true);
    go();
    await waitFor(() => expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.value).toBe('2027-03-31'));
    expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.disabled).toBe(false);
  });
  it('[BH-settings-009][TP4103-R03] 두 사업 기간 변경이 겹쳐도 각 행 잠금은 자기 응답까지 유지', async () => {
    const { f } = open((x) => {
      x.projects.push(project({ id: 'PJ-03', name: '차세대 2단계', to: '2026-12-31', accounts: 0 }));
    });
    let go1!: () => void;
    let go3!: () => void;
    f.hold.updateProject = new Promise<void>((r) => (go1 = r));
    const r1 = await pjRow('PJ-01');
    fireEvent.change(r1.querySelector('[data-pjto]')!, { target: { value: '2027-03-31' } });
    fireEvent.click(within(await screen.findByRole('dialog', { name: '사업 기간 변경' })).getByRole('button', { name: '기간 변경' }));
    await waitFor(() => expect(orgSent(f, 'PATCH', '/api/v1/projects/PJ-01').length).toBe(1));
    f.hold.updateProject = new Promise<void>((r) => (go3 = r));
    const r3 = await pjRow('PJ-03');
    fireEvent.change(r3.querySelector('[data-pjto]')!, { target: { value: '2027-06-30' } });
    fireEvent.click(within(await screen.findByRole('dialog', { name: '사업 기간 변경' })).getByRole('button', { name: '기간 변경' }));
    await waitFor(() => expect(orgSent(f, 'PATCH', '/api/v1/projects/PJ-03').length).toBe(1));
    // 두 요청이 모두 대기 중 — 두 행 다 잠김
    expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.disabled).toBe(true);
    expect($<HTMLInputElement>('[data-pj="PJ-03"] [data-pjto]')!.disabled).toBe(true);
    go3();
    await waitFor(() => expect($<HTMLInputElement>('[data-pj="PJ-03"] [data-pjto]')!.value).toBe('2027-06-30'));
    expect($<HTMLInputElement>('[data-pj="PJ-03"] [data-pjto]')!.disabled).toBe(false);
    // PJ-03 응답이 먼저 와도 PJ-01은 자기 응답까지 잠김
    expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.disabled).toBe(true);
    go1();
    await waitFor(() => expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.value).toBe('2027-03-31'));
    expect($<HTMLInputElement>('[data-pj="PJ-01"] [data-pjto]')!.disabled).toBe(false);
  });
  it('[BH-settings-010] 사업 추가 — 빈 값 · 종료일이 앞이면 오류, 보내지 않음', async () => {
    const { f } = open();
    await pjRow('PJ-01');
    fireEvent.click(screen.getByRole('button', { name: '사업 추가' }));
    expect(await toastText('사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('사업명'), { target: { value: '차세대 2단계' } });
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByRole('button', { name: '사업 추가' }));
    await waitFor(() => expect(screen.getAllByText('사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요').length).toBeGreaterThanOrEqual(1));
    expect(orgSent(f, 'POST', '/api/v1/projects').length).toBe(0);
  });
  it('[BH-settings-011][N-03] 사업 추가 — 대상 시스템 = 지금 고른 시스템, 표에 붙고 등록 문구', async () => {
    const { f } = open();
    await pjRow('PJ-01');
    await waitFor(() => expect($('#pj-box')?.textContent).toContain('대상 시스템은 지금 고른 시스템(전사 ERP)으로 만들고, 계정의 담당 시스템 기본값이 됩니다.'));
    fireEvent.change(screen.getByLabelText('사업명'), { target: { value: '차세대 2단계' } });
    fireEvent.change(screen.getByLabelText('용역사'), { target: { value: '(주)모델링' } });
    fireEvent.change(screen.getByLabelText('구분'), { target: { value: 'aud' } });
    fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2027-06-30' } });
    fireEvent.click(screen.getByRole('button', { name: '사업 추가' }));
    await waitFor(() => expect(orgSent(f, 'POST', '/api/v1/projects').length).toBe(1));
    const s = orgSent(f, 'POST', '/api/v1/projects')[0]!;
    expect(s.body).toEqual({ name: '차세대 2단계', vendor: '(주)모델링', kind: 'aud', from: '2027-01-01', to: '2027-06-30', systems: ['ERP'] });
    expect(s.headers.get('idempotency-key')).toBeTruthy();
    expect(await toastText('사업 ‘차세대 2단계’을(를) 등록했습니다 — 계정 양식의 사업에서 고를 수 있습니다')).toBeTruthy();
    await pjRow('PJ-03');
    expect((screen.getByLabelText('사업명') as HTMLInputElement).value).toBe('');
  });
});

describe('사업 종료 창', () => {
  const withPlan = (f: FakeOrg, o: { heirs?: boolean; docs?: boolean } = {}) => {
    const p = f.projects[0]!;
    f.plans[p.id] = {
      project: p,
      stop: [{ id: 'out1', name: '외주 김', kind: 'out', roles: ['modeler'] }, { id: 'out2', name: '외주 이', kind: 'out', roles: [] }],
      inner: [{ id: 'in1', name: '내부 박', kind: 'in', roles: ['modeler'] }],
      docs: o.docs === false ? [] : [{ id: 'REQ-2026-0011', title: '고객번호 등록', req: 'out1' }],
      areas: [{ id: 'a-1', name: '고객', owner: 'out1' }],
      batches: [],
      heirs: o.heirs === false ? [] : [{ id: 'm1', name: '모델러 최', kind: 'in', roles: ['modeler', 'da'] }],
    };
  };
  const openClose = async () => {
    const r = await pjRow('PJ-01');
    fireEvent.click(within(r).getByRole('button', { name: '사업 종료…' }));
    const dlg = await screen.findByRole('dialog', { name: '사업 종료 — 차세대 1단계' });
    await waitFor(() => expect(dlg.textContent).toContain('중지할 외부 계정 2명'));
    return dlg;
  };
  it('[BH-settings-012][R-10] 창 — 중지할 외부 계정(기본 모두) · 내부 계정 연결만 · 인계할 일 · 인수자 · 종료 사유 기본값', async () => {
    open((f) => withPlan(f));
    const dlg = await openClose();
    const boxes = dlg.querySelectorAll<HTMLInputElement>('[data-pje-u]');
    expect([...boxes].map((b) => [b.dataset.pjeU, b.checked])).toEqual([['out1', true], ['out2', true]]);
    expect(dlg.textContent).toContain('외주 김 out1 · 외주 · 모델러');
    expect(dlg.textContent).toContain('외주 이 out2 · 외주 · 조회만');
    expect(dlg.textContent).toContain('내부 계정 1명(내부 박)은 중지하지 않고 사업 연결만 풉니다.');
    expect(dlg.textContent).toContain('진행 중 신청 1건 — REQ-2026-0011 고객번호 등록');
    expect(dlg.textContent).toContain('업무 영역 담당 1곳 — 고객');
    expect(dlg.textContent).toContain('남은 엑셀 묶음 없음');
    expect(dlg.textContent).toContain('후보 큐의 발생 기록은 신청자 이름 그대로 남고, DA가 판단합니다.');
    expect((within(dlg).getByLabelText('인수자') as HTMLSelectElement).value).toBe('m1');
    expect((within(dlg).getByLabelText(/종료 사유/) as HTMLInputElement).value).toBe('차세대 1단계 종료');
    expect(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' })).toBeTruthy();
  });
  it('[BH-settings-012] 인수자 후보가 없으면 ‘넘겨받을 내부 모델러 · DA가 없습니다’', async () => {
    open((f) => withPlan(f, { heirs: false }));
    const dlg = await openClose();
    expect(dlg.textContent).toContain('넘겨받을 내부 모델러 · DA가 없습니다');
  });
  it('[BH-settings-013] 계정을 모두 해제하고 실행 → ‘중지할 계정을 고르세요’', async () => {
    const { f } = open((x) => withPlan(x));
    const dlg = await openClose();
    for (const b of dlg.querySelectorAll<HTMLInputElement>('[data-pje-u]')) fireEvent.click(b);
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    expect(await toastText('중지할 계정을 고르세요')).toBeTruthy();
    expect(orgSent(f, 'POST', '/api/v1/projects/PJ-01/close').length).toBe(0);
  });
  it('[BH-settings-014] 종료 사유를 비우고 실행 → 사유 칸 포커스 · 실행 안 됨', async () => {
    const { f } = open((x) => withPlan(x));
    const dlg = await openClose();
    const why = within(dlg).getByLabelText(/종료 사유/);
    fireEvent.change(why, { target: { value: '  ' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    expect(document.activeElement).toBe(why);
    expect(orgSent(f, 'POST', '/api/v1/projects/PJ-01/close').length).toBe(0);
  });
  it('[BH-settings-015] 인계할 일이 있는데 인수자가 없으면 → ‘인계할 일이 있습니다 — 인수자를 고르세요’', async () => {
    const { f } = open((x) => withPlan(x, { heirs: false }));
    const dlg = await openClose();
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    expect(await toastText('인계할 일이 있습니다 — 인수자를 고르세요')).toBeTruthy();
    expect(orgSent(f, 'POST', '/api/v1/projects/PJ-01/close').length).toBe(0);
  });
  it('[BH-settings-016] 마지막 Admin을 중지하게 되면(서버 409 last_admin) → ‘마지막 Admin은 중지할 수 없습니다’, 창은 그대로', async () => {
    open((x) => {
      withPlan(x);
      x.queue.close = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'last_admin' } } }];
    });
    const dlg = await openClose();
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    expect(await toastText('마지막 Admin은 중지할 수 없습니다')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '사업 종료 — 차세대 1단계' })).toBeTruthy();
  });
  it('[BH-settings-017][CI-14] 인수자가 넘겨받을 신청의 결재선에 있으면(409 heir_in_line) → 문서 ID와 다른 인수자 안내', async () => {
    open((x) => {
      withPlan(x);
      x.queue.close = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'heir_in_line', docs: ['REQ-2026-0011'] } } }];
    });
    const dlg = await openClose();
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    expect(await toastText('인수자가 결재선에 있는 문서가 있습니다(REQ-2026-0011) — 신청자가 되면 직무 분리가 깨집니다. 다른 인수자를 고르세요')).toBeTruthy();
  });
  it('[BH-settings-018][N-03] ‘인계하고 계정 일괄 중지’ → orgCloseProject(pick · heir · why · If-Match · 멱등 키) · 결과 문구 · 사업 끝남', async () => {
    const { f } = open((x) => withPlan(x));
    const dlg = await openClose();
    fireEvent.click(dlg.querySelector('[data-pje-u="out2"]')!);
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    await waitFor(() => expect(orgSent(f, 'POST', '/api/v1/projects/PJ-01/close').length).toBe(1));
    const s = orgSent(f, 'POST', '/api/v1/projects/PJ-01/close')[0]!;
    expect(s.body).toEqual({ pick: ['out1'], heir: 'm1', why: '차세대 1단계 종료' });
    expect(s.headers.get('if-match')).toBe('1');
    expect(s.headers.get('idempotency-key')).toBeTruthy();
    expect(await toastText('차세대 1단계: 계정 1명을 중지했습니다 · 인계 2건 · 감사 로그에 기록')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '사업 종료 — 차세대 1단계' })).toBeNull());
    await waitFor(() => expect($('[data-pj="PJ-01"]')?.textContent).toContain('끝남'));
    expect(within($('[data-pj="PJ-01"]')!).queryByRole('button', { name: '사업 종료…' })).toBeNull();
  });
});

describe('사업 종료 창 — 제출 중 잠금(TP4103-02)', () => {
  const plan = (f: FakeOrg, id: string) => {
    const p = f.projects.find((x) => x.id === id)!;
    f.plans[id] = { project: p, stop: [{ id: `o-${id}`, name: `외주 ${id}`, kind: 'out', roles: [] }], inner: [], docs: [], areas: [], batches: [], heirs: [{ id: 'm1', name: '모델러 최', kind: 'in', roles: ['modeler'] }] };
  };
  const setup = (x: FakeOrg) => {
    x.projects = [...x.projects, project({ id: 'PJ-03', name: '차세대 2단계' })];
    plan(x, 'PJ-01');
    plan(x, 'PJ-03');
  };
  const openFor = async (id: string, name: string) => {
    fireEvent.click(within(await pjRow(id)).getByRole('button', { name: '사업 종료…' }));
    const dlg = await screen.findByRole('dialog', { name: `사업 종료 — ${name}` });
    await waitFor(() => expect(dlg.textContent).toContain('중지할 외부 계정 1명'));
    return dlg;
  };
  it('[BH-settings-018] 제출 중에는 취소 · Esc · 입력이 잠기고, 응답이 오면 닫힌다', async () => {
    const { f } = open(setup);
    let go!: () => void;
    f.hold.close = new Promise<void>((r) => (go = r));
    const dlg = await openFor('PJ-01', '차세대 1단계');
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    await waitFor(() => expect(orgSent(f, 'POST', '/api/v1/projects/PJ-01/close').length).toBe(1));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    expect(screen.getByRole('dialog', { name: '사업 종료 — 차세대 1단계' })).toBeTruthy();
    expect(within(dlg).getByRole('button', { name: '취소' }).getAttribute('aria-disabled')).toBe('true');
    expect((within(dlg).getByLabelText(/종료 사유/) as HTMLInputElement).disabled).toBe(true);
    expect((dlg.querySelector('[data-pje-u]') as HTMLInputElement).disabled).toBe(true);
    expect((within(dlg).getByLabelText('인수자') as HTMLSelectElement).disabled).toBe(true);
    go();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '사업 종료 — 차세대 1단계' })).toBeNull());
  });
  it('[BH-settings-018] 늦은 성공은 제출한 사업의 창에만 — 다른 사업 창을 닫지 않는다', async () => {
    const { f } = open(setup);
    let go!: () => void;
    f.hold.close = new Promise<void>((r) => (go = r));
    const dlg = await openFor('PJ-01', '차세대 1단계');
    fireEvent.click(within(dlg).getByRole('button', { name: '인계하고 계정 일괄 중지' }));
    await waitFor(() => expect(orgSent(f, 'POST', '/api/v1/projects/PJ-01/close').length).toBe(1));
    // (잠금을 우회해) 다른 사업 종료 창이 열린 상태에서 앞 요청이 성공한다
    const other = await openFor('PJ-03', '차세대 2단계');
    go();
    expect(await toastText('차세대 1단계: 계정 1명을 중지했습니다 · 인계 0건 · 감사 로그에 기록')).toBeTruthy();
    await waitFor(() => expect($('[data-pj="PJ-01"]')?.textContent).toContain('끝남'));
    expect(screen.getByRole('dialog', { name: '사업 종료 — 차세대 2단계' })).toBe(other);
    expect((within(other).getByLabelText(/종료 사유/) as HTMLInputElement).value).toBe('차세대 2단계 종료');
    expect((within(other).getByLabelText(/종료 사유/) as HTMLInputElement).disabled).toBe(false);
  });
});

describe('결재 정책 — 확인 대기 띠 · 느슨해지는 변경', () => {
  it('[BH-settings-019][R-01] 확인 대기 띠 — 번호 · 제목 · 일시 신청자 · 적용 안내, 신청자 본인에게만 [요청 취소]', async () => {
    open((f) => {
      f.reqs = [adminReq({ id: 'ar-1', no: 'AR-001', createdAt: '2026-12-07T01:30:00' }), adminReq({ id: 'ar-2', no: 'AR-002', requester: 'town', requesterName: '기관 담당', createdAt: '2026-12-06T09:05:00' })];
    });
    await ready();
    const b1 = await waitFor(() => {
      const b = $('[data-ar="AR-001"]');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(b1.textContent).toContain('기관 담당자 확인 대기 · AR-001 — 결재 정책 — 자기 승인 허용 · 2026-12-07 01:30 시험 Admin');
    expect(b1.textContent).toContain('지금 적용 중인 값은 그대로입니다. 확인되면 적용되고, 7일 안에 확인이 없으면 자동 취소됩니다.');
    expect(within(b1).getByRole('button', { name: '요청 취소' })).toBeTruthy();
    expect(within($('[data-ar="AR-002"]')!).queryByRole('button', { name: '요청 취소' })).toBeNull();
  });
  it('[BH-settings-020] [요청 취소] → orgWithdrawAdminRequest(If-Match rev) · 띠가 사라지고 문구', async () => {
    const { f } = open((x) => {
      x.reqs = [adminReq({ id: 'ar-1', no: 'AR-001', rev: 4 })];
    });
    const b = await waitFor(() => {
      const x = $('[data-ar="AR-001"]');
      expect(x).not.toBeNull();
      return x!;
    });
    fireEvent.click(within(b).getByRole('button', { name: '요청 취소' }));
    await waitFor(() => expect(orgSent(f, 'POST', '/api/v1/admin-requests/ar-1/withdraw').length).toBe(1));
    expect(orgSent(f, 'POST', '/api/v1/admin-requests/ar-1/withdraw')[0]!.headers.get('if-match')).toBe('4');
    expect(await toastText('AR-001 확인 요청을 취소했습니다')).toBeTruthy();
    await waitFor(() => expect($('[data-ar="AR-001"]')).toBeNull());
  });
  it('[BH-settings-020] 이미 처리된 요청(409 already_decided) → ‘요청이 이미 처리됐거나 취소됐습니다’', async () => {
    open((x) => {
      x.reqs = [adminReq({ id: 'ar-1', no: 'AR-001' })];
      x.queue.withdraw = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'already_decided', status: 'ok' } } }];
    });
    const b = await waitFor(() => {
      const x = $('[data-ar="AR-001"]');
      expect(x).not.toBeNull();
      return x!;
    });
    fireEvent.click(within(b).getByRole('button', { name: '요청 취소' }));
    expect(await toastText('요청이 이미 처리됐거나 취소됐습니다')).toBeTruthy();
  });
  it('[BH-settings-040] 자기 승인 허용 저장 → ‘결재 정책 — 기관 담당자 확인 요청’ 사유 창(무엇 + 안내 + 사유 *)', async () => {
    open();
    await ready();
    fireEvent.click($('#self-on')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    expect(dlg.textContent).toContain('자기 승인 허용 — 결재 통제가 느슨해지는 변경이라 기관 담당자가 확인한 뒤 적용됩니다. 나머지 변경도 이 사유로 함께 저장합니다 — 취소하면 아무것도 저장하지 않고 저장 바에 남깁니다.');
    // D-132 ③ — 실제 동작과 다른 ‘나머지 변경은 지금 저장합니다’를 남기지 않는다(TP4103-01)
    expect(dlg.textContent).not.toContain('나머지 변경은 지금 저장합니다');
    expect(within(dlg).getByLabelText(/^사유/)).toBeTruthy();
  });
  it('[BH-settings-041] 사유를 비우고 ‘확인’ → ‘사유을(를) 적어 주세요’ · 칸 포커스 · 보내지 않음', async () => {
    const { f } = open();
    await ready();
    fireEvent.click($('#fin-dict')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(dlg.textContent).toContain('사유을(를) 적어 주세요');
    expect(document.activeElement).toBe(within(dlg).getByLabelText(/^사유/));
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
  });
  it('[BH-settings-042][BH-settings-040] 사유 입력 후 확인 → 저장 응답의 확인 요청 · 폼은 적용 중 값 · 요청 문구 · 확인 대기 띠', async () => {
    const { f } = open();
    await ready();
    fireEvent.click($('#self-on')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByLabelText(/^사유/), { target: { value: '겸임자 업무 지원' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    await waitFor(() => expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(1));
    const s = orgSent(f, 'PUT', '/api/v1/approval-policy')[0]!;
    expect(s.body).toEqual({ finalDict: true, selfAppr: true, why: '겸임자 업무 지원' });
    expect(s.headers.get('if-match')).toBe('3');
    expect(await toastText('기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)')).toBeTruthy();
    // 폼은 지금 적용된 값(비허용) — 확인 대기 부분은 적용되지 않음
    await waitFor(() => expect($<HTMLInputElement>('#self-off')!.checked).toBe(true));
    expect($('#sb-msg')?.textContent ?? '').not.toContain('저장하지 않은 변경');
    await waitFor(() => expect($('[data-ar="AR-001"]')?.textContent).toContain('기관 담당자 확인 대기 · AR-001 — 결재 정책 — 자기 승인 허용'));
  });
  it('[BH-settings-040][BH-settings-039] 조이기 + 느슨해짐 함께 — 조이기는 바로 적용(저장 문구), 느슨해짐은 확인 요청', async () => {
    const { f } = open(undefined, 'tadm');
    f.appr.policy = { ...f.appr.policy, finalDict: false, selfAppr: false };
    await ready();
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false));
    fireEvent.click($('#fin-dict')!); // 켬 = 조이기
    fireEvent.click($('#self-on')!); // 허용 = 느슨해짐
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByLabelText(/^사유/), { target: { value: '정책 정비' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(await toastText('저장했습니다 — 결재선: 사전 최종 승인 켬. 다음 신청부터 적용되고 감사 로그에 남았습니다')).toBeTruthy();
    expect(await toastText('기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)')).toBeTruthy();
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
  });
  it('[BH-settings-043] 사유 창 ‘취소’ · Esc → ‘확인 요청을 만들지 않았습니다 …’ · 느슨해지는 변경은 적용 안 됨', async () => {
    const { f } = open();
    await ready();
    fireEvent.click($('#self-on')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.keyDown(dlg, { key: 'Escape' });
    expect(await toastText('확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다')).toBeTruthy();
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
    // 취소 버튼도 같다
    fireEvent.click($('#fin-dict')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' })).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.getAllByText('확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다').length).toBeGreaterThanOrEqual(1));
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
  });
  it('[BH-settings-043][TP4103-01] 기관 정보 · 조이기와 함께일 때 사유 창 취소 → 아무것도 보내지 않고 나머지는 저장 바에 남았다고 안내', async () => {
    const { f } = open();
    f.appr.policy = { ...f.appr.policy, finalDict: false, selfAppr: false };
    await ready();
    await waitFor(() => expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(false));
    const name = await waitFor(() => {
      const d = screen.getByLabelText('기관명') as HTMLInputElement;
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    fireEvent.change(name, { target: { value: '한국데이터원' } });
    fireEvent.click($('#fin-dict')!); // 조이기
    fireEvent.click($('#self-on')!); // 느슨해짐
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' })).getByRole('button', { name: '취소' }));
    expect(await toastText('확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다. 나머지 변경 2건도 저장하지 않았습니다 — 저장 바에 남아 있습니다')).toBeTruthy();
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(0);
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 2건');
    expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('한국데이터원');
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
  });
  it('[TP4103-01] 기관 정보 + 결재 정책 함께 저장 — 정책이 실패하면 기관 정보는 저장됨 · 결재 정책은 저장 안 됨(이유)으로 나눠 안내', async () => {
    const { f } = open((x) => {
      x.appr.policy = { ...x.appr.policy, selfAppr: true };
    });
    await ready();
    await waitFor(() => expect($<HTMLInputElement>('#self-on')!.checked).toBe(true));
    const name = await waitFor(() => {
      const d = screen.getByLabelText('기관명') as HTMLInputElement;
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    fireEvent.change(name, { target: { value: '한국데이터원' } });
    fireEvent.click($('#self-off')!); // 조이기 — 사유를 받아 저장(계약 그대로)
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 저장' });
    fireEvent.change(within(dlg).getByLabelText(/변경 사유/), { target: { value: '자기 승인 막기' } });
    f.queue.updatePolicy = [{ status: 500 }];
    fireEvent.click(within(dlg).getByRole('button', { name: '저장' }));
    expect(await toastText('기관 정보는 저장했습니다 — 결재 정책은 저장하지 않았습니다(이유는 다음 알림). 결재 정책 변경은 저장 바에 남아 있습니다')).toBeTruthy();
    expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(1);
    expect(f.info.name).toBe('한국데이터원');
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy')[0]!.body).toMatchObject({ selfAppr: false, why: '자기 승인 막기' });
    // 저장 바에는 결재 정책 1건만 남는다(기관 정보는 저장됨)
    await waitFor(() => expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건'));
    expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('한국데이터원');
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    // ‘저장했습니다 — 기관 정보 …’ 한 줄로 전부 저장된 것처럼 보이지 않는다
    expect(screen.queryByText(/^저장했습니다 — 기관 정보/)).toBeNull();
  });
  it('[BH-settings-044] 나 말고 확인할 기관 담당자가 없으면 → 사유를 묻지 않고 오류 · 느슨해지는 부분은 그대로', async () => {
    const { f } = open((x) => {
      x.users = [userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'] }), userItem({ id: 'town', roles: ['owner'], pwTemp: true })];
    });
    await ready();
    await waitFor(() => expect($('#fin-dict-t')?.textContent).toBe('사용 · 기관 담당자 역할 1명'));
    fireEvent.click($('#self-on')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    expect(await toastText('최종 승인 끄기 · 자기 승인 허용은 기관 담당자 확인이 필요한데, 확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' })).toBeNull();
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    expect(orgSent(f, 'PUT', '/api/v1/approval-policy').length).toBe(0);
  });
  it('[BH-settings-044] 서버가 409 no_confirmer로 거절(그사이 담당자가 빠짐) → 같은 문구 · 아무것도 저장 안 됨 · 느슨해지는 칸은 되돌림', async () => {
    const { f } = open((x) => {
      x.noConfirmer = true;
    });
    await ready();
    fireEvent.click($('#self-on')!);
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByLabelText(/^사유/), { target: { value: '겸임' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
    expect(await toastText('최종 승인 끄기 · 자기 승인 허용은 기관 담당자 확인이 필요한데, 확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다')).toBeTruthy();
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    expect(f.appr.policy.ver).toBe(3);
    // 정책 다시 받기(경합 복구)로 가지 않는다
    expect(screen.queryByText('최신 정책을 확인하는 중')).toBeNull();
  });
  const editName = async (v: string) => {
    const name = await waitFor(() => {
      const d = screen.getByLabelText('기관명') as HTMLInputElement;
      expect(d.value).toBe('한국데이터진흥원');
      return d;
    });
    fireEvent.change(name, { target: { value: v } });
  };
  const confirmLoose = async () => {
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
    const dlg = await screen.findByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    fireEvent.change(within(dlg).getByLabelText(/^사유/), { target: { value: '겸임' } });
    fireEvent.click(within(dlg).getByRole('button', { name: '확인' }));
  };
  it('[BH-settings-044][TP4103-R01] 기관 정보 + 느슨해지는 정책만 → 409 no_confirmer: 저장 바에 남는 것이 없다고 사실대로 안내', async () => {
    const { f } = open((x) => {
      x.noConfirmer = true;
    });
    await ready();
    await editName('한국데이터원');
    fireEvent.click($('#self-on')!);
    await confirmLoose();
    expect(await toastText('기관 정보는 저장했습니다 — 결재 정책은 저장하지 않았습니다(이유는 다음 알림). 느슨해지는 변경은 확인할 기관 담당자가 없어 뺐습니다 — 저장 바에 남은 변경은 없습니다')).toBeTruthy();
    expect(await toastText(NO_CONFIRMER_T)).toBeTruthy();
    expect(screen.queryByText(/결재 정책 변경은 저장 바에 남아 있습니다/)).toBeNull();
    expect(f.info.name).toBe('한국데이터원');
    expect(f.appr.policy.ver).toBe(3);
    await waitFor(() => expect($<HTMLInputElement>('#self-off')!.checked).toBe(true));
    expect($('#sb-msg')?.textContent ?? '').not.toContain('저장하지 않은 변경');
  });
  it('[BH-settings-044][TP4103-R01] 기관 정보 + 느슨해지는 정책 + 조이는 정책 → 409 no_confirmer: 조이는 변경만 저장 바에 남았다고 안내', async () => {
    const { f } = open((x) => {
      x.noConfirmer = true;
      x.appr.policy = { ...x.appr.policy, finalDict: false };
    });
    await ready();
    await editName('한국데이터원');
    fireEvent.click($('#fin-dict')!); // 조이기 — 최종 승인 켜기
    fireEvent.click($('#self-on')!); // 느슨 — 자기 승인 허용
    await confirmLoose();
    expect(await toastText('기관 정보는 저장했습니다 — 결재 정책은 저장하지 않았습니다(이유는 다음 알림). 느슨해지는 변경은 확인할 기관 담당자가 없어 뺐고, 나머지 결재 정책 변경 1건은 저장 바에 남아 있습니다')).toBeTruthy();
    expect(await toastText(NO_CONFIRMER_T)).toBeTruthy();
    expect(f.info.name).toBe('한국데이터원');
    expect(f.appr.policy.ver).toBe(3);
    await waitFor(() => expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 1건'));
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
    expect($<HTMLInputElement>('#fin-dict')!.checked).toBe(true);
  });
});

describe('저장 바 · 탭 · 주소', () => {
  it('[BH-settings-004] 기관 탭에 저장하지 않은 변경이 있으면 탭 점 · ‘기관 — 저장하지 않은 변경 n건’', async () => {
    open();
    await ready();
    fireEvent.click($('#self-off')!);
    fireEvent.click($('#fin-dict')!);
    const tab = screen.getByRole('tab', { name: '기관 — 저장하지 않은 변경 1건' });
    expect(tab.classList.contains('dirty')).toBe(true);
    expect(tab.getAttribute('title')).toBe('저장하지 않은 변경 1건');
    expect(tab.querySelector('.tabdot')).not.toBeNull();
  });
  it('[BH-settings-033][BH-settings-034] 저장 바 [변경 보기] — 팝오버에 줄마다 ‘(탭) · (행 · 칸) 전 → 후’, Esc · 바깥 클릭으로 닫힘', async () => {
    open();
    await ready();
    await waitFor(() => expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('한국데이터진흥원'));
    fireEvent.change(screen.getByLabelText('기관명'), { target: { value: '' } });
    fireEvent.click($('#fin-dict')!);
    expect($('#sb-msg')?.textContent).toContain('저장하지 않은 변경 2건 · 기관');
    fireEvent.click(screen.getByRole('button', { name: '변경 보기' }));
    const pop = $('#sb-pop')!;
    expect(pop.classList.contains('open')).toBe(true);
    expect(pop.textContent).toContain('저장하지 않은 변경 2건');
    expect([...pop.querySelectorAll('li')].map((l) => l.textContent)).toEqual(['기관 · 기관 정보 · 기관명 한국데이터진흥원 → (빈 값)', '기관 · 사전 신청 최종 승인 켬 → 끔']);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(pop.classList.contains('open')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: '변경 보기' }));
    fireEvent.click(document.body);
    await waitFor(() => expect($('#sb-pop')!.classList.contains('open')).toBe(false));
  });
  it('[BH-settings-035] [되돌리기] — 기관 정보 · 결재 정책 모두 마지막 저장값', async () => {
    open();
    await ready();
    await waitFor(() => expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('한국데이터진흥원'));
    fireEvent.change(screen.getByLabelText('기관명'), { target: { value: '바뀐 기관' } });
    fireEvent.click($('#self-on')!);
    fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
    expect(await toastText('마지막 저장값으로 되돌렸습니다')).toBeTruthy();
    expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('한국데이터진흥원');
    expect($<HTMLInputElement>('#self-off')!.checked).toBe(true);
  });
  it('[BH-settings-036] Ctrl+S — 변경이 없으면 ‘바뀐 설정이 없습니다’, 있으면 저장(사유 창) · 저장됨 · HH:MM', async () => {
    const { f } = open();
    await ready();
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    expect(await toastText('바뀐 설정이 없습니다')).toBeTruthy();
    fireEvent.click($('#self-off')!);
    fireEvent.click($('#fin-dict')!);
    fireEvent.click($('#fin-dict')!);
    await waitFor(() => expect((screen.getByLabelText('기관명') as HTMLInputElement).value).toBe('한국데이터진흥원'));
    fireEvent.change(screen.getByLabelText('기관 사전 이름'), { target: { value: 'KDA 사전' } });
    fireEvent.keyDown(window, { key: 's', ctrlKey: true });
    await waitFor(() => expect(orgSent(f, 'PUT', '/api/v1/org/info').length).toBe(1));
    await waitFor(() => expect($('#sb-msg')?.textContent).toMatch(/저장됨 · \d\d:\d\d/));
  });
  it('[BH-settings-022][BH-settings-032] 결재선 템플릿 카드(읽기 전용) · 도메인 그룹 · 분류 링크와 안내', async () => {
    open();
    await ready();
    const cards = document.querySelectorAll('.tl-cards .card');
    expect(cards.length).toBe(2);
    expect(cards[0]!.textContent).toContain('사전 신청');
    expect(cards[0]!.textContent).toContain('위 토글');
    expect(cards[1]!.textContent).toContain('모델 확정');
    expect(cards[1]!.textContent).toContain('신청 조건: 미준수 0건(사유 있는 예외 제외)');
    expect(document.querySelectorAll('.tl-cards input, .tl-cards button').length).toBe(0);
    const a = screen.getByRole('link', { name: '표준 사전 › 도메인 그룹 · 분류에서 관리합니다' });
    expect(a.getAttribute('href')).toBe('/domain-groups');
    expect($('.set-wrap')?.textContent).toContain('그룹은 DA가 바로 저장합니다(사유 기록).');
    expect($('.set-wrap')?.textContent).toContain('분류는 결재를 거칩니다.');
  });
  it('[BH-settings-003][R-19] 옛 주소 #rules · #policy · #exclude → 검수 기준(/rules)', async () => {
    for (const h of ['#rules', '#policy', '#exclude']) {
      open(undefined, 'tadm', h);
      await waitFor(() => expect(loc()).toBe('/rules'));
      cleanup();
    }
  });
  it('[BH-settings-001][MS-settings-3] settings 없는 사용자(DA · 모델러) → 403 화면, 사업 · 기관 정보를 부르지 않는다', async () => {
    for (const who of ['tda', 'tmod']) {
      const { f } = open(undefined, who);
      await waitFor(() => expect(loc()).toBe('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95'));
      expect(orgSent(f, 'GET', '/api/v1/projects').length).toBe(0);
      // 상단 바 기관명(F-1364 — T-P4-107)만 기관 정보를 한 번 읽는다(dict.view). 설정 화면은 부르지 않는다
      await waitFor(() => expect(orgSent(f, 'GET', '/api/v1/org/info').length).toBe(1));
      cleanup();
    }
  });
  it('[N-03] 사업 목록을 읽지 못하면(403) 사업 칸에만 이유 — 결재 절은 그대로', async () => {
    open((x) => {
      x.queue.listProjects = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }];
    });
    await ready();
    await waitFor(() => expect($('#pj-err')?.textContent).toBe('Admin만 할 수 있습니다 — 권한이 바뀌었으면 새로고침하세요'));
    expect($('#fin-dict')).not.toBeNull();
  });
});

describe('사업 D-n — 기관 날짜(KST) 기준', () => {
  it('[BH-settings-006][N-03][F-1536] KST 새벽(브라우저 날짜는 UTC 전날)에도 D-n은 기관 오늘로 센다', async () => {
    const f = fakeOrg(meOf('tadm', '2026-12-07'), POLICY);
    f.projects = [project({ id: 'PJ-KST', name: '경계 사업', to: '2026-12-17' })];
    // 브라우저 날짜(today) = 12-06(UTC 17:15) · 기관 날짜(apprToday, KST 02:15) = 12-07 → 종료일 12-17은 D-10
    renderApp('/settings#org', f.responder, '2026-12-06', undefined, { apprToday: '2026-12-07' });
    const r = await pjRow('PJ-KST');
    await waitFor(() => expect(r.textContent).toContain('D-10'));
    expect(r.textContent).not.toContain('D-11');
  });
});
