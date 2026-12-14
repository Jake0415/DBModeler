// @vitest-environment jsdom
// 마이페이지 › 프로필(T-P4-203) — 계정 줄 · 역할 변경 요청(403에서 미리 채움 — F-1260) · 이름 · 부서 수정 요청 · 결재 위임 · 보안 인증 방식.
// 목업 mypage.html 36 ~ 49 · 76 ~ 79 · 112 ~ 123 · 187 ~ 210 · 286 ~ 311줄.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { fakeIam } from './iamServer';
import { adminReq, fakeMy, myCalls, type FakeMy } from './myServer';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const type = (el: Element | null, v: string) => fireEvent.change(el!, { target: { value: v } });
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');
const toastRole = (t: string) => [...document.querySelectorAll('.toasts .toast')].find((x) => x.textContent?.includes(t))?.getAttribute('role') ?? '';

function open(path: string, who = 'tmodin', setup?: (m: FakeMy) => void, meSetup?: (me: ReturnType<typeof meOf>) => void) {
  const me = meOf(who);
  meSetup?.(me);
  const f = fakeIam(me, []);
  const my = fakeMy(me, f.responder, setup);
  const view = renderApp(path, my.responder);
  return { my, view, me };
}

describe('[BH-mypage-012 · 013] 계정 줄 — 내 계정(iamGetMyAccount)', () => {
  it('[BH-mypage-012] 종류 · 사업 · 사용 기한 · D-n · ‘조회 범위: 담당 시스템만 — 외주 기본’', async () => {
    open('/mypage', 'tmod', (m) => {
      m.account = { ...m.account, kind: 'out', project: { id: 'p1', name: '차세대 구축' }, until: '2026-12-20', daysLeft: 17, viewScope: 'sys' };
    });
    await waitFor(() => expect($('#p-scope')).not.toBeNull());
    const acct = $('#p-acct')!;
    expect(acct.textContent).toContain('외주 · 사업 차세대 구축 · 사용 기한 2026-12-20');
    expect(within(acct).getByText('D-17').className).toBe('badge b-warning');
    expect($('#p-scope')!.textContent).toBe('조회 범위: 담당 시스템만 — 외주 기본');
    expect($('#p-scope b')!.textContent).toBe('담당 시스템만');
  });

  it('[BH-mypage-012] 예외 범위 → ‘(예외 — 사유)’', async () => {
    open('/mypage', 'tmod', (m) => {
      m.account = { ...m.account, viewScope: 'org', viewScopeException: true, viewWhy: '전사 표준 검토' };
    });
    await waitFor(() => expect($('#p-scope')!.textContent).toBe('조회 범위: 기관 전체 (예외 — 전사 표준 검토)'));
  });

  it('[BH-mypage-013] 역할 확인 대기 배지 + 내용 · 임시 비밀번호 배지 + 안내', async () => {
    open('/mypage', 'tmodin', (m) => {
      m.account = { ...m.account, pendingRoles: [{ no: 'AR-2026-003', title: 'DA 부여 — 김모델' }], pwTemp: true };
    });
    await waitFor(() => expect($('#p-scope')!.textContent).toContain('역할 확인 대기 DA 부여 — 김모델'));
    const badges = [...$('#p-scope')!.querySelectorAll('.badge.b-warning')].map((b) => b.textContent);
    expect(badges).toEqual(['역할 확인 대기', '임시 비밀번호']);
    expect($('#p-scope')!.textContent).toContain('임시 비밀번호 바꾸기 전에는 결재 역할이 열리지 않습니다');
  });

  it('내 계정을 못 받으면 Me의 종류 · 기한만(화면은 열림)', async () => {
    open('/mypage', 'tmodin', (m) => {
      m.queue.account = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    });
    await screen.findAllByRole('tab');
    expect($('#p-acct')!.textContent).toContain('내부');
    expect($('#p-scope')).toBeNull();
  });
});

describe('[BH-mypage-010] 연락처 · 표시 이름 — 저장 API 없음(흐리게 + 이유)', () => {
  it('표시 이름 = 계정 이름 · 안내 · 칸은 aria-disabled + 이유와 연결', async () => {
    open('/mypage', 'tmodin');
    const disp = await screen.findByLabelText<HTMLInputElement>('표시 이름');
    expect(disp.value).toBe('시험 모델러(내부)');
    expect(document.body.textContent).toContain('결재 문서 · 공동 편집 커서에 보이는 이름입니다.');
    for (const l of ['표시 이름', '전화번호', '이메일']) {
      const el = screen.getByLabelText<HTMLInputElement>(l);
      expect(el.getAttribute('aria-disabled')).toBe('true');
      expect(el.getAttribute('aria-describedby')).toBe('p-contact-why');
    }
    expect($('#p-contact-why')!.textContent).toContain('서버 연결 준비 중');
  });
});

describe('역할 변경 요청 — BH-mypage-015 ~ 022', () => {
  it('[BH-mypage-015 · 016] [역할 변경 요청] → 창(안내 · 요청 역할 · 사유 * · [취소] · [요청]) · 선택지는 서버 options 그대로', async () => {
    open('/mypage', 'tmod', (m) => {
      m.role = { ...m.role, options: [...m.role.options.slice(0, -1), { key: 'sys:HR', label: '담당 시스템 추가 — 인사' }, { key: 'off', label: '역할 해제' }] };
    });
    const btn = await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    const dlg = screen.getByRole('dialog', { name: '역할 변경 요청' });
    expect(dlg.textContent).toContain('관리자(이데이터)에게 요청합니다. 자기 역할은 스스로 바꿀 수 없습니다.');
    const sel = within(dlg).getByLabelText<HTMLSelectElement>('요청 역할');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['기관 담당자 추가', 'DA 추가', 'Admin 추가', '담당 시스템 추가 — 인사', '역할 해제']);
    expect(document.activeElement).toBe(sel);
    expect(within(dlg).getByLabelText('사유 *')).toBeTruthy();
    expect(within(dlg).getByRole('button', { name: '취소' })).toBeTruthy();
  });

  it('[BH-mypage-017] 사유가 비거나 공백만 → [요청] 흐리게 + ‘사유를 입력해야 합니다’', async () => {
    open('/mypage', 'tmod');
    const btn = await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    const go = screen.getByRole('button', { name: '요청' });
    expect(go.hasAttribute('disabled')).toBe(true);
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(within(screen.getByRole('dialog')).getByRole('status').textContent).toBe('사유를 입력해야 합니다');
    type(screen.getByLabelText('사유 *'), '   ');
    expect(go.hasAttribute('disabled')).toBe(true);
    type(screen.getByLabelText('사유 *'), '모델 검토');
    expect(go.hasAttribute('disabled')).toBe(false);
    expect(screen.queryByText('사유를 입력해야 합니다')).toBeNull();
  });

  it('[BH-mypage-018] [요청] → 창 닫힘 · 상태 줄 ‘요청 중 · {역할} · {일시} · 관리자 확인 대기 · [요청 취소]’ · 토스트(조사) · 본문 · Idempotency-Key', async () => {
    const { my } = open('/mypage', 'tmod');
    const btn = await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    fireEvent.change(screen.getByLabelText('요청 역할'), { target: { value: 'da' } });
    type(screen.getByLabelText('사유 *'), '  사전 검토 필요  ');
    fireEvent.click(screen.getByRole('button', { name: '요청' }));
    await waitFor(() => expect(toastText()).toContain('DA 추가를 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다'));
    expect(screen.queryByRole('dialog')).toBeNull();
    const sent = myCalls(my, 'POST', '/api/v1/me/role-request');
    expect(sent[0]!.body).toEqual({ want: 'role', role: 'da', why: '사전 검토 필요' });
    expect(sent[0]!.headers['idempotency-key']).toBeTruthy();
    await waitFor(() => expect($('#rr-state')!.textContent).toBe('요청 중 DA 추가 · 2026-12-03 09:05 · 관리자 확인 대기 요청 취소'));
    expect($('#rr-state .badge')!.className).toBe('badge b-info');
  });

  it('[BH-mypage-018][TP4203-02] 처리할 관리자가 없으면(confirmers 0) 요청은 남기고 ‘관리자 지정이 필요합니다’ 오류 알림 — 성공 문구 없음', async () => {
    const { my } = open('/mypage', 'tmod', (m) => {
      m.confirmers = 0;
    });
    const btn = await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    fireEvent.change(screen.getByLabelText('요청 역할'), { target: { value: 'da' } });
    type(screen.getByLabelText('사유 *'), '사전 검토 필요');
    fireEvent.click(screen.getByRole('button', { name: '요청' }));
    const t = '요청을 남겼지만 처리할 다른 관리자가 없습니다 — 관리자 지정이 필요합니다';
    await waitFor(() => expect(toastText()).toContain(t));
    expect(toastRole(t)).toBe('alert');
    expect(toastText()).not.toContain('처리되면 알림으로 알려 드립니다');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(myCalls(my, 'POST', '/api/v1/me/role-request')).toHaveLength(1);
    await waitFor(() => expect($('#rr-state')!.textContent).toContain('요청 중 DA 추가'));
  });

  it('[BH-mypage-018] 시스템 · 역할 해제 본문 — sys:코드 → want system, off → want off', async () => {
    const { roleBody } = await import('../src/pages/mypage/RoleRequest');
    expect(roleBody('sys:ERP', 'w')).toEqual({ want: 'system', system: 'ERP', why: 'w' });
    expect(roleBody('off', 'w')).toEqual({ want: 'off', why: 'w' });
    expect(roleBody('admin', 'w')).toEqual({ want: 'role', role: 'admin', why: 'w' });
  });

  it('[BH-mypage-018] 처리 중인 요청이 있으면(409) 서버 문구 토스트 · 창은 그대로', async () => {
    open('/mypage', 'tmod', (m) => {
      m.queue['role-create'] = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '요청하지 않았습니다. 처리 중인 요청이 있습니다 — 취소한 뒤 다시 요청하세요', detail: { reason: 'pending_exists' } } }];
    });
    const btn = await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    type(screen.getByLabelText('사유 *'), '검토');
    fireEvent.click(screen.getByRole('button', { name: '요청' }));
    await waitFor(() => expect(toastText()).toContain('요청하지 않았습니다. 처리 중인 요청이 있습니다 — 취소한 뒤 다시 요청하세요'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('[BH-mypage-019] [취소] · Esc → 창 닫힘, 요청 없음 · 초점은 [역할 변경 요청]으로', async () => {
    const { my } = open('/mypage', 'tmod');
    const btn = await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    btn.focus();
    fireEvent.click(btn);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(btn);
    fireEvent.click(btn);
    fireEvent.keyDown(screen.getByLabelText('사유 *'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(myCalls(my, 'POST', '/api/v1/me/role-request')).toHaveLength(0);
  });

  it('[BH-mypage-020] [요청 취소] → 상태 사라짐 · 토스트 · If-Match = rev · requestId', async () => {
    const { my } = open('/mypage', 'tmod', (m) => {
      m.role = { ...m.role, pending: adminReq({ id: 'rq9', rev: 4, kind: 'role_change', title: '역할 · 담당 변경 요청 — 시험: DA 추가' }) };
    });
    const c = await screen.findByRole('link', { name: '요청 취소' });
    fireEvent.click(c);
    await waitFor(() => expect(toastText()).toContain('역할 변경 요청을 취소했습니다'));
    await waitFor(() => expect($('#rr-state')!.textContent).toBe(''));
    const w = myCalls(my, 'POST', '/api/v1/me/role-request/withdraw')[0]!;
    expect(w.query).toEqual({ requestId: 'rq9' });
    expect(w.headers['if-match']).toBe('4');
  });

  it('[BH-mypage-020] 그사이 바뀌었으면(409) 서버 문구 + 다시 읽기', async () => {
    const { my } = open('/mypage', 'tmod', (m) => {
      m.role = { ...m.role, pending: adminReq({ kind: 'role_change', title: '역할 · 담당 변경 요청 — 시험: DA 추가' }) };
      m.queue['role-withdraw'] = [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다' } }];
    });
    fireEvent.click(await screen.findByRole('link', { name: '요청 취소' }));
    await waitFor(() => expect(toastText()).toContain('요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다'));
    await waitFor(() => expect(myCalls(my, 'GET', '/api/v1/me/role-request').length).toBeGreaterThan(1));
  });

  it('[BH-mypage-021][SC-57] 403에서 ?req=Admin&what=설정 → 창 자동으로 열림 · Admin 추가 선택 · 사유 ‘설정 화면 사용 필요’', async () => {
    open('/mypage?req=Admin&what=%EC%84%A4%EC%A0%95#profile', 'tmod');
    const dlg = await screen.findByRole('dialog', { name: '역할 변경 요청' });
    expect(within(dlg).getByLabelText<HTMLSelectElement>('요청 역할').value).toBe('admin');
    expect(within(dlg).getByLabelText<HTMLTextAreaElement>('사유 *').value).toBe('설정 화면 사용 필요');
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('[BH-mypage-021] 맞는 역할이 없으면 첫 선택지 · 화면 이름이 없으면 사유 빈 칸(창은 연다)', async () => {
    open('/mypage?req=%EA%B0%90%EB%A6%AC', 'tmod');
    const dlg = await screen.findByRole('dialog', { name: '역할 변경 요청' });
    expect(within(dlg).getByLabelText<HTMLSelectElement>('요청 역할').value).toBe('owner');
    expect(within(dlg).getByLabelText<HTMLTextAreaElement>('사유 *').value).toBe('');
  });

  it('[BH-mypage-022] 모델 화면에서 ?req=sys&sys=HR(조회 범위 안) → ‘담당 시스템 추가 — 인사’ · 사유 ‘인사 모델 편집 필요’', async () => {
    open('/mypage?req=sys&sys=HR', 'tmodin', (m) => {
      m.systems = [{ code: 'ERP', name: '통합ERP' }, { code: 'HR', name: '인사' }];
      m.role = { ...m.role, options: [...m.role.options, { key: 'sys:HR', label: '담당 시스템 추가 — 인사' }] };
    });
    const dlg = await screen.findByRole('dialog', { name: '역할 변경 요청' });
    expect(within(dlg).getByLabelText<HTMLSelectElement>('요청 역할').value).toBe('sys:HR');
    expect(within(dlg).getByLabelText<HTMLTextAreaElement>('사유 *').value).toBe('인사 모델 편집 필요');
  });

  it('[BH-mypage-022] 이미 담당인 시스템이면 창이 열리지 않는다', async () => {
    open('/mypage?req=sys&sys=ERP', 'tmodin', (m) => {
      m.systems = [{ code: 'ERP', name: '통합ERP' }];
    });
    await screen.findByRole('button', { name: '역할 변경 요청' });
    await waitFor(() => expect(screen.queryByText('담당 시스템: ERP')).not.toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('[BH-mypage-022][D-144 ③] 조회 범위가 담당인 외주 — 범위 밖 코드는 넣은 코드 그대로 선택지에 더해 고른 채로', async () => {
    open('/mypage?req=sys&sys=FIN', 'tmod', (m) => {
      m.systems = [{ code: 'ERP', name: '통합ERP' }];
      m.account = { ...m.account, kind: 'out', viewScope: 'sys' };
    });
    const dlg = await screen.findByRole('dialog', { name: '역할 변경 요청' });
    const sel = within(dlg).getByLabelText<HTMLSelectElement>('요청 역할');
    expect(sel.value).toBe('sys:FIN');
    expect(sel.selectedOptions[0]!.textContent).toBe('담당 시스템 추가 — FIN');
    expect(within(dlg).getByLabelText<HTMLTextAreaElement>('사유 *').value).toBe('FIN 모델 편집 필요');
  });
});

describe('이름 · 부서 수정 요청 — BH-mypage-074 ~ 076', () => {
  it('[BH-mypage-074] 행 · 안내 · [이름 · 부서 수정 요청]', async () => {
    open('/mypage', 'tmod');
    const b = await screen.findByRole('button', { name: '이름 · 부서 수정 요청' });
    await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
    expect($('#pr-state')!.textContent).toBe('이름 · 부서는 관리자(Admin)가 승인해야 바뀝니다.');
    expect(document.body.textContent).toContain('요청하면 처리 결과를 알림으로 알려 드립니다.');
  });

  it('[BH-mypage-074] 요청 중이면 상태 줄 + 버튼 흐리게(‘처리 중인 요청이 있습니다’)', async () => {
    open('/mypage', 'tmod', (m) => {
      m.prof = adminReq({ kind: 'profile', title: '이름 · 부서 수정 — 부서 정보화팀 → 데이터팀' });
    });
    await waitFor(() => expect($('#pr-state')!.textContent).toBe('요청 중 부서 정보화팀 → 데이터팀 · 2026-12-03 09:05 · 관리자 확인 대기 요청 취소'));
    const b = screen.getByRole('button', { name: '이름 · 부서 수정 요청' });
    expect(b.hasAttribute('disabled')).toBe(true);
    expect(b.getAttribute('title')).toContain('처리 중인 요청이 있습니다');
  });

  it('[BH-mypage-075] 창 — 지금 이름 · 부서 채움 · 창 안 오류(빈 칸 · 바뀐 것 없음 · 사유 없음) · 요청 → 저장 · 토스트 · 상태 줄', async () => {
    const { my } = open('/mypage', 'tmod');
    const b = await screen.findByRole('button', { name: '이름 · 부서 수정 요청' });
    await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(b);
    const dlg = screen.getByRole('dialog', { name: '이름 · 부서 수정 요청' });
    expect(within(dlg).getByLabelText<HTMLInputElement>('이름 *').value).toBe('시험 모델러(외주)');
    expect(within(dlg).getByLabelText<HTMLInputElement>('부서명 *').value).toBe('정보화팀');
    const go = within(dlg).getByRole('button', { name: '요청' });
    fireEvent.click(go);
    expect($('#pr-err')!.textContent).toBe('바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요');
    type(within(dlg).getByLabelText('부서명 *'), '');
    fireEvent.click(go);
    expect($('#pr-err')!.textContent).toBe('부서명을 입력하세요');
    type(within(dlg).getByLabelText('부서명 *'), '데이터팀');
    fireEvent.click(go);
    expect($('#pr-err')!.textContent).toBe('사유를 입력하세요');
    expect(myCalls(my, 'POST', '/api/v1/me/profile-request')).toHaveLength(0);
    type(within(dlg).getByLabelText('사유 *'), '인사 발령');
    fireEvent.click(go);
    await waitFor(() => expect(toastText()).toContain('관리자에게 이름 · 부서 수정을 요청했습니다 — 처리되면 알림으로 알려 드립니다'));
    expect(myCalls(my, 'POST', '/api/v1/me/profile-request')[0]!.body).toEqual({ name: '시험 모델러(외주)', org: '데이터팀', why: '인사 발령' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect($('#pr-state')!.textContent).toContain('요청 중 부서 정보화팀 → 데이터팀');
    expect(screen.getByRole('button', { name: '이름 · 부서 수정 요청' }).hasAttribute('disabled')).toBe(true);
  });

  it('[BH-mypage-075] 처리할 다른 Admin이 없으면 오류 알림 ‘관리자 지정이 필요합니다’', async () => {
    open('/mypage', 'tmod', (m) => {
      m.confirmers = 0;
    });
    const b = await screen.findByRole('button', { name: '이름 · 부서 수정 요청' });
    await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(b);
    type(screen.getByLabelText('이름 *'), '새이름');
    type(screen.getByLabelText('사유 *'), '개명');
    fireEvent.click(screen.getByRole('button', { name: '요청' }));
    const t = '요청을 남겼지만 처리할 다른 관리자가 없습니다 — 관리자 지정이 필요합니다';
    await waitFor(() => expect(toastText()).toContain(t));
    expect(toastRole(t)).toBe('alert');
  });

  it('[BH-mypage-075] 서버 거절(400 · 409)은 창 안 오류로', async () => {
    open('/mypage', 'tmod', (m) => {
      m.queue['prof-create'] = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '이름 · 부서 수정을 요청하지 않았습니다. 처리 중인 요청이 이미 있습니다' } }];
    });
    const b = await screen.findByRole('button', { name: '이름 · 부서 수정 요청' });
    await waitFor(() => expect((b as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(b);
    type(screen.getByLabelText('이름 *'), '새이름');
    type(screen.getByLabelText('사유 *'), '개명');
    fireEvent.click(screen.getByRole('button', { name: '요청' }));
    await waitFor(() => expect($('#pr-err')!.textContent).toContain('처리 중인 요청이 이미 있습니다'));
  });

  it('[BH-mypage-076] [요청 취소] → 요청 지움 · 토스트 · 버튼 다시 켜짐 · If-Match', async () => {
    const { my } = open('/mypage', 'tmod', (m) => {
      m.prof = adminReq({ id: 'pr7', rev: 2, kind: 'profile', title: '이름 · 부서 수정 — 부서 정보화팀 → 데이터팀' });
    });
    fireEvent.click(await screen.findByRole('link', { name: '요청 취소' }));
    await waitFor(() => expect(toastText()).toContain('이름 · 부서 수정 요청을 취소했습니다'));
    expect($('#pr-state')!.textContent).toBe('이름 · 부서는 관리자(Admin)가 승인해야 바뀝니다.');
    expect(screen.getByRole('button', { name: '이름 · 부서 수정 요청' }).hasAttribute('disabled')).toBe(false);
    const w = myCalls(my, 'POST', '/api/v1/me/profile-request/withdraw')[0]!;
    expect(w.query).toEqual({ requestId: 'pr7' });
    expect(w.headers['if-match']).toBe('2');
  });
});

describe('결재 위임 — BH-mypage-023 ~ 030 (역할별)', () => {
  const cands = [
    { id: 'tda2', name: '김DA', roles: ['da' as const] },
    { id: 'tmulti', name: '시험 겸임', roles: ['modeler' as const, 'da' as const] },
  ];
  const da = (setup?: (m: FakeMy) => void) =>
    open('/mypage', 'tda', (m) => {
      m.deleg = { canDelegate: true, candidates: cands, current: null };
      setup?.(m);
    });

  for (const who of ['tmodin', 'tadm', 'tview']) {
    it(`[BH-mypage-023] DA · 기관 담당자가 아니면(${who}) 행 숨김 · 위임 읽기 없음`, async () => {
      const { my } = open('/mypage', who);
      await waitFor(() => expect($('#p-scope')).not.toBeNull());
      expect(screen.queryByText('결재 위임')).toBeNull();
      expect(myCalls(my, 'GET', '/api/v1/me/delegation')).toHaveLength(0);
    });
  }

  it('[BH-mypage-024] DA — 대리인(이름 · 역할) · 시작일 기본 오늘 · 종료일 · [위임 저장](primary) · 바로 적용 · 규칙 안내', async () => {
    da();
    const sel = await screen.findByLabelText<HTMLSelectElement>('대리인');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['김DA · DA', '시험 겸임 · 모델러·DA']);
    expect(screen.getByLabelText<HTMLInputElement>('시작일').value).toBe('2026-12-03');
    expect(screen.getByLabelText<HTMLInputElement>('종료일').value).toBe('');
    expect(screen.getByRole('button', { name: '위임 저장' }).className).toBe('btn sm primary');
    const row = $('#dg-row')!;
    expect(row.textContent).toContain('바로 적용');
    expect(row.textContent).toContain('대리인은 자기 신청을 대리 승인할 수 없고, 다시 위임할 수 없습니다.');
    expect(row.textContent).toContain('대리인은 나와 같은 결재 역할(DA · 기관 담당자)을 가진 내부 사용자만 고를 수 있습니다.');
  });

  it('[BH-mypage-025] 후보가 없으면 경고', async () => {
    da((m) => {
      m.deleg = { ...m.deleg, candidates: [] };
    });
    await waitFor(() => expect(document.body.textContent).toContain('같은 결재 역할을 가진 다른 사용자가 없습니다 — Admin에게 역할 부여를 요청하세요.'));
  });

  it('[BH-mypage-026] 종료일 없음 · 시작일보다 앞 → 오류 토스트, 요청 없음', async () => {
    const { my } = da();
    await screen.findByLabelText('대리인');
    fireEvent.click(screen.getByRole('button', { name: '위임 저장' }));
    expect(toastText()).toContain('대리인 · 시작일 · 종료일(시작일 뒤)을 고르세요');
    type(screen.getByLabelText('종료일'), '2026-12-01');
    fireEvent.click(screen.getByRole('button', { name: '위임 저장' }));
    expect(myCalls(my, 'PUT', '/api/v1/me/delegation')).toHaveLength(0);
  });

  it('[BH-mypage-027] 저장 때 후보가 아님(409 not_candidate) → 오류 토스트 · 목록 다시 읽기', async () => {
    const { my } = da((m) => {
      m.queue['deleg-set'] = [{ status: 409, body: { code: 'CONFLICT_STATE', message: '저장하지 않았습니다. x', detail: { reason: 'not_candidate' } } }];
    });
    await screen.findByLabelText('대리인');
    type(screen.getByLabelText('종료일'), '2026-12-10');
    fireEvent.click(screen.getByRole('button', { name: '위임 저장' }));
    await waitFor(() => expect(toastText()).toContain('그 사람은 지금 대리인이 될 수 없습니다(역할 · 상태가 바뀜)'));
    await waitFor(() => expect(myCalls(my, 'GET', '/api/v1/me/delegation').length).toBeGreaterThan(1));
  });

  it('[BH-mypage-028] 고른 사람이 나에게 위임 중(409 mutual) → 오류 토스트', async () => {
    da((m) => {
      m.queue['deleg-set'] = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'mutual' } } }];
    });
    await screen.findByLabelText('대리인');
    type(screen.getByLabelText('종료일'), '2026-12-10');
    fireEvent.click(screen.getByRole('button', { name: '위임 저장' }));
    await waitFor(() => expect(toastText()).toContain('그 사람이 이미 나에게 위임 중입니다 — 서로 위임할 수 없습니다'));
  });

  it('[BH-mypage-029] 저장 성공 → 본문 · 상태 줄 ‘위임 중’ + 대리인 · 기간 + [위임 종료] · 토스트', async () => {
    const { my } = da();
    const sel = await screen.findByLabelText('대리인');
    fireEvent.change(sel, { target: { value: 'tmulti' } });
    type(screen.getByLabelText('종료일'), '2026-12-10');
    fireEvent.click(screen.getByRole('button', { name: '위임 저장' }));
    await waitFor(() => expect(toastText()).toContain('시험 겸임님에게 2026-12-03 ~ 2026-12-10 결재를 위임했습니다 · 이력에 ‘대리’로 남습니다'));
    expect(myCalls(my, 'PUT', '/api/v1/me/delegation')[0]!.body).toEqual({ to: 'tmulti', from: '2026-12-03', until: '2026-12-10' });
    expect($('#dg-state')!.textContent).toBe('위임 중 시험 겸임 · 2026-12-03 ~ 2026-12-10 위임 종료');
  });

  it('[BH-mypage-029] 시작일이 뒤면 ‘예약’', async () => {
    da((m) => {
      m.deleg = { ...m.deleg, current: { id: 'd1', rev: 3, to: 'tda2', toName: '김DA', from: '2026-12-08', until: '2026-12-10', state: 'scheduled', createdAt: '2026-12-03T00:00:00Z' } };
    });
    await waitFor(() => expect($('#dg-state')!.textContent).toBe('예약 김DA · 2026-12-08 ~ 2026-12-10 위임 종료'));
    expect(screen.getByLabelText<HTMLSelectElement>('대리인').value).toBe('tda2');
    expect(screen.getByLabelText<HTMLInputElement>('시작일').value).toBe('2026-12-08');
  });

  it('[BH-mypage-030] [위임 종료] → delegationId · If-Match · 상태 줄 사라짐 · 토스트', async () => {
    const { my } = da((m) => {
      m.deleg = { ...m.deleg, current: { id: 'd1', rev: 3, to: 'tda2', toName: '김DA', from: '2026-12-01', until: '2026-12-10', state: 'active', createdAt: '2026-12-01T00:00:00Z' } };
    });
    fireEvent.click(await screen.findByRole('button', { name: '위임 종료' }));
    await waitFor(() => expect(toastText()).toContain('위임을 끝냈습니다'));
    expect($('#dg-state')).toBeNull();
    const e = myCalls(my, 'POST', '/api/v1/me/delegation/end')[0]!;
    expect(e.query).toEqual({ delegationId: 'd1' });
    expect(e.headers['if-match']).toBe('3');
  });

  it('[BH-mypage-030] 종료 실패(5xx) → 일시적 오류 문구', async () => {
    da((m) => {
      m.deleg = { ...m.deleg, current: { id: 'd1', rev: 3, to: 'tda2', toName: '김DA', from: '2026-12-01', until: '2026-12-10', state: 'active', createdAt: '2026-12-01T00:00:00Z' } };
      m.queue['deleg-end'] = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    });
    fireEvent.click(await screen.findByRole('button', { name: '위임 종료' }));
    await waitFor(() => expect(toastText().some((t) => t.startsWith('위임을 끝내지 않았습니다'))).toBe(true));
  });
});

describe('보안 › 인증 방식 — BH-mypage-041 · 042', () => {
  it('[BH-mypage-041] SSO 계정 → ‘사내 SSO’ + 프로토콜, 비밀번호 변경 행 숨김', async () => {
    open(
      '/mypage#security',
      'tmodin',
      (m) => {
        m.options = { mode: 'sso', protocol: 'saml', protocolLabel: 'SAML 2.0' };
      },
      (me) => {
        me.auth = 'sso';
      },
    );
    await waitFor(() => expect($('#sec-auth')!.textContent).toBe('사내 SSO 비밀번호는 기관 통합 인증(SAML 2.0)에서 바꿉니다'));
    expect($('#sec-auth .badge')!.className).toBe('badge b-success');
    expect($('#sec-pwrow')).toBeNull();
  });

  it('[BH-mypage-042] 자체 계정 + SSO 겸용 → ‘ · 로그인 화면에서 SSO도 쓸 수 있습니다’ · 마지막 변경 = 오늘 − pwAgeDays', async () => {
    open(
      '/mypage#security',
      'tmodin',
      (m) => {
        m.options = { mode: 'both', protocol: 'oidc', protocolLabel: 'OIDC' };
      },
      (me) => {
        me.pwAgeDays = 10;
      },
    );
    await waitFor(() => expect($('#sec-auth')!.textContent).toBe('ID · 비밀번호 이 시스템의 자체 계정입니다 · 로그인 화면에서 SSO도 쓸 수 있습니다'));
    expect($('#sec-pwat')!.textContent).toBe('마지막 변경 2026-11-23 · 90일마다 바꿉니다');
  });
});

describe('[BH-error-003 → BH-mypage-021][F-1260] 403 화면 [역할 변경 요청] → 마이페이지 창 미리 채움', () => {
  it('설정(Admin 필요) 403 → 링크 → 창 열림 · Admin 추가 · ‘설정 화면 사용 필요’', async () => {
    open('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95', 'tmod');
    const link = await screen.findByRole('link', { name: '역할 변경 요청' });
    fireEvent.click(link);
    const dlg = await screen.findByRole('dialog', { name: '역할 변경 요청' });
    expect(within(dlg).getByLabelText<HTMLSelectElement>('요청 역할').value).toBe('admin');
    expect(within(dlg).getByLabelText<HTMLTextAreaElement>('사유 *').value).toBe('설정 화면 사용 필요');
  });
});
