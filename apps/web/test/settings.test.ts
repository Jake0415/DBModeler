// @vitest-environment jsdom
// 설정 › 사용자 · 역할(SC-42) — 목업 settings.html. 계약: iamListUsers · iamCreateUser · iamUpdateUser · iamResetUserPassword · iamUnlockUser ·
// iamResumeUser · iamStopUser(@neodb/api-client, perm users). 진입 가드는 PERMS settings(Admin) — 없으면 403 화면(F-190).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { formatMessage } from '@neodb/domain';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam, sentOf, type FakeIam } from './iamServer';
import { ME_QUERY_KEY } from '../src/session/SessionGate';
import { USERS_QUERY_KEY } from '../src/pages/settings/useUsers';

// 임시 비밀번호 창이 그려질 때마다 받은 값과 그 순간의 목록 요청 상태를 적는다(실제 창을 그대로 그린다 — 세션 오류 렌더에서 창이 그려지는지 보려고, TP109-16)
const dialogLog: Array<{ value: string | null; listStatus: number | undefined }> = [];
const probe: { listStatus: () => number | undefined } = { listStatus: () => undefined };
vi.mock('../src/pages/settings/TempPasswordDialog', async (orig) => {
  const m = await orig<typeof import('../src/pages/settings/TempPasswordDialog')>();
  return {
    ...m,
    TempPasswordDialog: (p: Parameters<typeof m.TempPasswordDialog>[0]) => {
      dialogLog.push({ value: p.value, listStatus: probe.listStatus() });
      return m.TempPasswordDialog(p);
    },
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const location = () => screen.getByTestId('location').textContent;
const type = (el: Element | null, v: string) => fireEvent.change(el!, { target: { value: v } });
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');

const USERS = () => [
  userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'], systems: ['전체'], company: '한국데이터진흥원', org: '정보화팀' }),
  userItem({ id: 'tmod', name: '시험 모델러(외주)', roles: ['modeler'], systems: ['ERP'], kind: 'out', until: '2027-02-01', company: '가나SI', org: '1팀' }),
  userItem({ id: 'tlock', name: '시험 잠김', roles: ['modeler'], systems: ['RQMS'], status: 'locked' }),
  userItem({ id: 'tstop', name: '시험 사용 중지', roles: ['modeler'], systems: ['ERP'], status: 'stopped' }),
  userItem({ id: 'tsoon', name: '시험 곧 만료', roles: [], systems: ['ERP'], kind: 'aud', until: '2026-12-08' }),
];

function open(path: string, who = 'tadm', setup?: (f: FakeIam) => void) {
  const f = fakeIam(meOf(who), USERS());
  setup?.(f);
  const view = renderApp(path, f.responder);
  return { f, view };
}
const listed = () => [...document.querySelectorAll('#u-rows tr[data-u]')].map((r) => r.getAttribute('data-u'));
const panelTitle = () => $('#pn-acct h2')?.textContent;
/** 저장 전 영향 띠(T-P4-104)의 [이대로 저장] */
const clickThrough = async () => {
  await waitFor(() => expect($('#pv-yes')).not.toBeNull());
  fireEvent.click($('#pv-yes')!);
};

describe('설정 진입 가드 — F-190 · settings.html 204줄', () => {
  for (const who of ['tview', 'tmod', 'tmodin', 'tda', 'tda2', 'town', 'town2', 'taud', 'tbiz', 'tmulti', 'texp']) {
    it(`[BH-settings-001][SC-42] ${who}가 /settings를 열면 설정 내용 없이 403(need Admin · what 설정)으로 바뀐다`, async () => {
      const { f } = open('/settings#users', who);
      await waitFor(() => expect(location()).toBe(`/error?${new URLSearchParams({ code: '403', need: 'Admin', what: '설정' }).toString()}`));
      expect(screen.queryByText('사용자 · 역할')).toBeNull();
      expect(sentOf(f, 'GET', '/api/v1/users')).toHaveLength(0);
    });
  }

  it('[BH-settings-001][SC-42] tadm은 설정 화면 — 머리 ‘설정’ + 사용자 · 역할 탭', async () => {
    open('/settings#users');
    expect(await screen.findByRole('tab', { name: '사용자 · 역할' })).toHaveProperty('ariaSelected', 'true');
    expect(screen.getByRole('heading', { level: 1, name: '설정' })).toBeTruthy();
    expect(location()).toBe('/settings');
  });
});

describe('목록 — settings.html 129 ~ 146 · 574 ~ 581줄', () => {
  it('[BH-settings-081] 열 · (나) · 소속 배지 · 역할(없으면 조회만) · 상태 배지 — 커서를 따라 모두 불러 한 목록', async () => {
    const { f } = open('/settings#users', 'tadm', (x) => {
      x.pageSize = 2;
    });
    await waitFor(() => expect(listed()).toEqual(['tadm', 'tmod', 'tlock', 'tstop', 'tsoon']));
    expect(sentOf(f, 'GET', '/api/v1/users')).toHaveLength(3);
    const heads = [...document.querySelectorAll('#u-table thead th')].map((t) => t.textContent);
    expect(heads).toEqual(['이름', 'ID', '회사 · 부서', '역할', '담당 시스템', '인증', '상태', '마지막 접속']);
    const me = $('#u-rows tr[data-u="tadm"]')!;
    expect(me.textContent).toContain('(나)');
    const mod = $('#u-rows tr[data-u="tmod"]')!;
    expect(within(mod).getByText('외주').className).toContain('badge');
    expect(mod.textContent).toContain('가나SI · 1팀');
    expect($('#u-rows tr[data-u="tsoon"]')!.textContent).toContain('조회만');
    expect($('#u-rows tr[data-u="tsoon"]')!.textContent).toContain('D-5');
    expect($('#u-rows tr[data-u="tlock"]')!.textContent).toContain('잠김');
    expect($('#u-rows tr[data-u="tstop"]')!.textContent).toContain('사용 중지');
    expect($('#u-count')!.textContent).toBe('5명');
  });

  it('[BH-settings-082][BH-settings-083][BH-settings-084] 찾기 · 상태 칩 → ‘N명 중 M명’ + 거름 칩 · 모두 지우기 · 맞는 사람 없음', async () => {
    open('/settings#users');
    await waitFor(() => expect(listed()).toHaveLength(5));
    expect([...document.querySelectorAll('#u-st button')].map((b) => b.textContent)).toEqual(['전체', '사용', '중지', '잠김', '7일 안 만료', '확인 대기']);
    fireEvent.click(screen.getByRole('button', { name: '잠김' }));
    expect(listed()).toEqual(['tlock']);
    expect($('#u-count')!.textContent).toContain('5명 중 1명');
    expect(screen.getByRole('button', { name: '상태 필터 지우기' }).textContent).toContain('상태: 잠김');
    type(screen.getByLabelText('사용자 찾기'), '없는사람');
    expect(listed()).toEqual([]);
    expect(screen.getByText('필터에 맞는 사용자가 없습니다')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: '모두 지우기' })[0]!);
    expect(listed()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: '7일 안 만료' }));
    expect(listed()).toEqual(['tsoon']);
  });

  it('[BH-settings-085] 행 클릭 · Enter → 오른쪽 패널에 그 계정', async () => {
    open('/settings#users');
    await waitFor(() => expect(listed()).toHaveLength(5));
    fireEvent.click($('#u-rows tr[data-u="tlock"]')!);
    expect(panelTitle()).toBe('시험 잠김');
    fireEvent.keyDown($('#u-rows tr[data-u="tmod"]')!, { key: 'Enter' });
    expect(panelTitle()).toBe('시험 모델러(외주)');
    expect($('#pn-acct .rp-sub')!.textContent).toBe('가나SI · 1팀 · tmod');
  });

  it('[BH-settings-002][BH-settings-086] ?user=ID는 사용자 · 역할 탭에서 그 계정 선택, 없으면 나 아닌 첫 계정', async () => {
    open('/settings?user=tstop');
    await waitFor(() => expect(panelTitle()).toBe('시험 사용 중지'));
    cleanup();
    open('/settings?tab=users');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
  });

  it('목록을 못 불러오면 §11.2 실패 문구', async () => {
    open('/settings#users', 'tadm', (x) => {
      x.queue.list = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' } }];
    });
    expect(await screen.findByText('사용자 목록을 불러오지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요')).toBeTruthy();
  });
});

async function openNew(f?: (x: FakeIam) => void) {
  const r = open('/settings#users', 'tadm', f);
  await waitFor(() => expect(listed()).toHaveLength(5));
  fireEvent.click(screen.getByRole('button', { name: '사용자 등록' }));
  return r;
}
function fillNew(o: Partial<Record<'org' | 'name' | 'phone' | 'mail' | 'id', string>> = {}) {
  type($('#uf-org'), o.org ?? '데이터팀');
  type($('#uf-name'), o.name ?? '새 사람');
  type($('#uf-phone'), o.phone ?? '01011112222');
  type($('#uf-mail'), o.mail ?? 'New@KDA.or.kr');
  type($('#uf-id'), o.id ?? 'newbie');
  fireEvent.click($('#pn-acct input[data-role="modeler"]')!);
  fireEvent.click($('#pn-acct input[data-sys="ERP"]')!);
}

describe('등록 · 임시 비밀번호 창 — settings.html 609 ~ 635 · 686 ~ 693 · 735 ~ 737줄', () => {
  it('[BH-settings-087][BH-settings-088] 사용자 등록 양식 — 회사명 기본값 · 부서명 포커스 · ID 안내 · 비밀번호 안내', async () => {
    await openNew();
    expect(panelTitle()).toBe('사용자 등록');
    expect($<HTMLInputElement>('#uf-company')!.value).toBe('한국데이터진흥원');
    expect(document.activeElement).toBe($('#uf-org'));
    expect($('#pn-acct')!.textContent).toContain('로그인 때는 대문자로 쳐도 소문자로 읽습니다 · 등록 뒤 바꿀 수 없습니다');
    expect($('#pn-acct')!.textContent).toContain('비밀번호는 관리자가 정하지 않습니다.');
  });

  it('[BH-settings-089] 전화번호 자동 하이픈', async () => {
    await openNew();
    type($('#uf-phone'), '0212345678');
    expect($<HTMLInputElement>('#uf-phone')!.value).toBe('02-1234-5678');
  });

  it('[BH-settings-090] 필수 칸을 비우고 등록 → 칸 아래 오류 + 맨 위 요약 한 곳 + 첫 오류 칸 포커스, 요청 없음', async () => {
    const { f } = await openNew();
    type($('#uf-company'), '');
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect($('#uf-sum')!.getAttribute('role')).toBe('alert');
    expect($('#uf-sum')!.textContent).toBe('입력을 확인하세요 — 회사명 · 부서명 · 이름 · 전화번호 · 이메일 · ID · 역할 · 담당 시스템');
    expect($('#ue-company')!.textContent).toBe('회사명을 입력하세요');
    expect($('#uf-company')!.getAttribute('aria-invalid')).toBe('true');
    expect($('#uf-company')!.getAttribute('aria-describedby')).toBe('ue-company');
    expect(document.activeElement).toBe($('#uf-company'));
    expect(sentOf(f, 'POST', '/api/v1/users')).toHaveLength(0);
  });

  it('[BH-settings-093][BH-settings-096] 이미 쓰는 ID · 이메일은 화면이 먼저, 서버 409(field)는 그 칸에', async () => {
    const { f } = await openNew((x) => {
      x.queue.create = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: 'x', field: 'id' } }];
    });
    fillNew({ id: 'tmod', mail: 'TADM@kda.or.kr' });
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect($('#ue-id')!.textContent).toBe('이미 쓰는 ID입니다');
    expect($('#ue-mail')!.textContent).toBe('이미 등록된 이메일입니다');
    type($('#uf-id'), 'racer');
    type($('#uf-mail'), 'racer@kda.or.kr');
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    await waitFor(() => expect($('#ue-id')!.textContent).toBe(formatMessage('error.conflict.duplicate', { label: 'ID' })));
    await waitFor(() => expect(document.activeElement).toBe($('#uf-id')));
    expect(sentOf(f, 'POST', '/api/v1/users')).toHaveLength(1);
  });

  it('[BH-settings-113][BH-settings-115][BH-settings-116][BH-settings-117] 등록 → 목록 · 선택 · 토스트 → 임시 비밀번호 창(복사 포커스 · 복사) → 닫으면 값이 어디에도 없다', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { f, view } = await openNew();
    fillNew();
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 새 사람' });
    expect(sentOf(f, 'POST', '/api/v1/users')[0]!.body).toEqual({
      id: 'newbie',
      company: '한국데이터진흥원',
      org: '데이터팀',
      name: '새 사람',
      phone: '010-1111-2222',
      mail: 'new@kda.or.kr',
      kind: 'in',
      roles: ['modeler'],
      viewOnly: false,
      systems: ['ERP'],
      until: null,
      viewScope: null,
      viewWhy: null,
    });
    expect(within(dlg).getByText(f.temp)).toBeTruthy();
    expect(dlg.textContent).toContain('이 창을 닫으면 다시 볼 수 없습니다. 본인에게 직접 전달하세요.');
    expect(document.activeElement).toBe(within(dlg).getByRole('button', { name: '복사' }));
    expect(toastText()).toContain('새 사람(newbie) 계정을 만들었습니다 · 감사 로그에 기록');
    await waitFor(() => expect(listed()).toContain('newbie'));
    expect(panelTitle()).toBe('새 사람');
    fireEvent.click(within(dlg).getByRole('button', { name: '복사' }));
    await waitFor(() => expect(toastText()).toContain('임시 비밀번호를 복사했습니다'));
    expect(writeText).toHaveBeenCalledWith(f.temp);
    fireEvent.click(within(dlg).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.innerHTML).not.toContain(f.temp);
    expect(JSON.stringify(view.queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(f.temp);
    expect(JSON.stringify(view.queryClient.getMutationCache().getAll().map((m) => m.state))).not.toContain(f.temp);
    expect(JSON.stringify({ ...localStorage, ...sessionStorage }) + location()).not.toContain(f.temp);
  });

  it('[BH-settings-116] 복사하지 못하면 ‘직접 선택해서 복사하세요’ · Esc로 닫으면 값을 지우고 연 버튼으로 포커스', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('no')) }, configurable: true });
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    const opener = screen.getByRole('button', { name: '비밀번호 초기화' });
    fireEvent.click(opener);
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    fireEvent.click(within(dlg).getByRole('button', { name: '복사' }));
    await waitFor(() => expect(toastText()).toContain('직접 선택해서 복사하세요'));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.innerHTML).not.toContain(f.temp);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '비밀번호 초기화' }));
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/password-reset')).toHaveLength(1);
  });

  it('[BH-settings-114] 취소 → 보던 계정으로', async () => {
    await openNew();
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(panelTitle()).toBe('시험 모델러(외주)');
  });
});

describe('수정 — settings.html 646 ~ 713줄', () => {
  it('[BH-settings-118] 패널 — 로그인 계정 kv(ID · 인증 · 비밀번호 변경일 + 임시 배지 · 상태) · 할 수 있는 일', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.users[1]!.pwTemp = true;
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    const kv = $('#pn-acct dl.kv')!.textContent!;
    expect(kv).toContain('tmod');
    expect(kv).toContain('ID · 비밀번호');
    expect(kv).toContain('2026-11-01 변경');
    expect(kv).toContain('임시 비밀번호');
    expect($('#pn-acct')!.textContent).toContain('할 수 있는 일');
  });

  it('[BH-settings-126] 바뀐 칸만 보내고 ‘(이름) 정보를 저장했습니다 · 감사 로그에 기록’', async () => {
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-org'), '2팀');
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect(toastText()).toContain('시험 모델러(외주) 정보를 저장했습니다 · 감사 로그에 기록'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')[0]!.body).toEqual({ org: '2팀' });
  });

  it('[BH-settings-126] 바뀐 것이 없으면 요청 없이(또는 서버 changed=false면) ‘바뀐 내용이 없습니다’', async () => {
    const { f } = open('/settings?user=tmod', 'tadm', (x) => {
      x.queue.patch = [{ status: 200, body: { changed: false, user: x.users[1] } }];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect(toastText()).toContain('바뀐 내용이 없습니다'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')).toHaveLength(0);
    type($('#uf-name'), '시험 모델러(외주)2');
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect(toastText().filter((t) => t === '바뀐 내용이 없습니다')).toHaveLength(2));
  });

  it('[BH-settings-105] 역할과 조회만은 서로 풀린다', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    const vo = $<HTMLInputElement>('#uf-viewonly')!;
    fireEvent.click(vo);
    expect($<HTMLInputElement>('#pn-acct input[data-role="modeler"]')!.checked).toBe(false);
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    expect(vo.checked).toBe(false);
  });

  it('오류 매핑 — 저장 응답 409 last_admin → 목업 696줄 문구(역할)', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.queue.patch = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'last_admin' } } }];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await clickThrough();
    await waitFor(() => expect(toastText()).toContain('마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요'));
    expect($('.toasts .toast')!.getAttribute('role')).toBe('alert');
  });

  it('[BH-settings-119] 자기 계정 — 경고 배너 · 역할 · 조회만 · 소속 · 기한 · 조회 범위 · 담당 흐리게(이유 연결) · 계정 관리 없음 · ‘내 정보 저장’', async () => {
    open('/settings?user=tadm');
    await waitFor(() => expect(panelTitle()).toContain('시험 Admin'));
    expect(panelTitle()).toContain('(나)');
    expect($('#pn-acct .banner.warning')!.textContent).toBe('자기 역할과 계정 상태는 스스로 바꿀 수 없습니다. 연락처는 바꿀 수 있습니다.');
    for (const sel of ['input[data-role="admin"]', '#uf-viewonly', '#uf-kind', '#uf-until', '#uf-scx', 'input[data-sys="전체"]']) {
      const el = $<HTMLInputElement>(`#pn-acct ${sel}`)!;
      expect(el.disabled).toBe(true);
      expect(el.getAttribute('aria-describedby')).toContain('self-why');
    }
    expect($<HTMLInputElement>('#uf-phone')!.disabled).toBe(false);
    expect(screen.queryByText('계정 관리')).toBeNull();
    expect(screen.queryByRole('button', { name: '비밀번호 초기화' })).toBeNull();
    expect(screen.getByRole('button', { name: '내 정보 저장' })).toBeTruthy();
  });

  it('서버 403(FORBIDDEN_STALE_PERMISSION)은 ‘권한이 바뀌었습니다 — 새로고침…’ + 나를 다시 읽는다', async () => {
    const { f, view } = open('/settings?user=tmod', 'tadm', (x) => {
      x.queue.patch = [{ status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: 'x' } }];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    const before = f.sent.filter((s) => s.url.endsWith('/auth/me')).length;
    type($('#uf-name'), '다른 이름');
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect(toastText()).toContain('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요'));
    await waitFor(() => expect(f.sent.filter((s) => s.url.endsWith('/auth/me')).length).toBeGreaterThan(before));
    expect(view.queryClient.getQueryState(ME_QUERY_KEY)).toBeTruthy();
  });

  it('[BH-settings-085] 저장하지 않은 입력이 있으면 다른 행으로 가기 전에 확인 창 — [버리고 이동]', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    fireEvent.click($('#u-rows tr[data-u="tlock"]')!);
    const dlg = screen.getByRole('dialog', { name: '저장하지 않은 입력' });
    expect(dlg.textContent).toContain('이 계정에 저장하지 않은 입력이 있습니다. 버리면 되돌릴 수 없습니다.');
    fireEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    expect(panelTitle()).toBe('시험 모델러(외주)');
    expect($<HTMLInputElement>('#uf-name')!.value).toBe('고치는 중');
    fireEvent.click($('#u-rows tr[data-u="tlock"]')!);
    fireEvent.click(within(screen.getByRole('dialog', { name: '저장하지 않은 입력' })).getByRole('button', { name: '버리고 이동' }));
    expect(panelTitle()).toBe('시험 잠김');
  });

  it('[BH-settings-141] 저장하지 않은 입력이 있는 채 떠나면 브라우저 떠나기 확인 · 앱 안 링크도 확인', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    type($('#uf-name'), '고치는 중');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
    const home = document.querySelector<HTMLAnchorElement>('a[href="/"]')!;
    fireEvent.click(home);
    expect(location()).toBe('/settings?user=tmod');
    fireEvent.click(within(screen.getByRole('dialog', { name: '저장하지 않은 입력' })).getByRole('button', { name: '버리고 이동' }));
    expect(location()).toBe('/');
  });
});

describe('계정 관리 — settings.html 654 ~ 660 · 717 ~ 725줄', () => {
  it('[BH-settings-130] 다른 사람 계정 — 상태에 맞는 버튼 + [삭제](목업 672 ~ 676줄, T-P5-005)', async () => {
    open('/settings?user=tlock');
    await waitFor(() => expect(panelTitle()).toBe('시험 잠김'));
    const dz = $('#pn-acct .dz')!;
    expect([...dz.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['비밀번호 초기화', '잠금 해제', '사용 중지', '삭제']);
    fireEvent.click($('#u-rows tr[data-u="tstop"]')!);
    expect([...$('#pn-acct .dz')!.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['비밀번호 초기화', '다시 사용', '삭제']);
  });

  it('[BH-settings-132] 잠금 해제 → 요청 · 토스트 ‘(이름) 계정 잠금을 풀었습니다’ · 상태 사용', async () => {
    const { f } = open('/settings?user=tlock');
    await waitFor(() => expect(panelTitle()).toBe('시험 잠김'));
    fireEvent.click(screen.getByRole('button', { name: '잠금 해제' }));
    await waitFor(() => expect(toastText()).toContain('시험 잠김 계정 잠금을 풀었습니다'));
    expect(sentOf(f, 'POST', '/api/v1/users/tlock/unlock')).toHaveLength(1);
    await waitFor(() => expect($('#u-rows tr[data-u="tlock"]')!.textContent).toContain('사용'));
  });

  it('[BH-settings-133] 다시 사용 → ‘(이름) 계정을 다시 사용합니다’', async () => {
    const { f } = open('/settings?user=tstop');
    await waitFor(() => expect(panelTitle()).toBe('시험 사용 중지'));
    fireEvent.click(screen.getByRole('button', { name: '다시 사용' }));
    await waitFor(() => expect(toastText()).toContain('시험 사용 중지 계정을 다시 사용합니다'));
    expect(sentOf(f, 'POST', '/api/v1/users/tstop/resume')).toHaveLength(1);
  });

  it('[BH-settings-135][BH-settings-136][BH-settings-137] 사용 중지 확인 띠 — 사유 비우면 오류 · 포커스, 확정하면 why와 함께', async () => {
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect($('#ua-why')).not.toBeNull()); // 영향 보기(결재 n건)를 읽은 뒤 띠가 열린다
    const band = $('#ua-ask')!;
    expect(band.textContent).toContain('시험 모델러(외주) 계정 사용 중지 — 로그인이 막히고, 이력은 그대로 남습니다. 열려 있는 세션은 바로 끝납니다.');
    expect(document.activeElement).toBe($('#ua-why'));
    fireEvent.click($('#ua-yes')!);
    expect($('#ua-whyerr')!.textContent).toBe('사유를 입력하세요');
    expect(document.activeElement).toBe($('#ua-why'));
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/stop')).toHaveLength(0);
    type($('#ua-why'), '퇴사');
    fireEvent.click($('#ua-yes')!);
    await waitFor(() => expect(toastText()).toContain('시험 모델러(외주) 계정을 사용 중지했습니다 · 감사 로그에 기록'));
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/stop')[0]!.body).toEqual({ why: '퇴사' });
  });

  it('오류 매핑 — 사용 중지 응답 409 last_admin → ‘마지막 Admin은 중지할 수 없습니다’', async () => {
    open('/settings?user=tmod', 'tadm', (x) => {
      x.queue.stop = [{ status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'last_admin' } } }];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect($('#ua-why')).not.toBeNull()); // 영향 보기(결재 n건)를 읽은 뒤 띠가 열린다
    type($('#ua-why'), '전출');
    fireEvent.click($('#ua-yes')!);
    await waitFor(() => expect(toastText()).toContain('마지막 Admin은 중지할 수 없습니다'));
  });

  it('[BH-settings-131] 비밀번호 초기화 → 임시 비밀번호 창(이름) · 닫으면 값 없음', async () => {
    const { f, view } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    expect(dlg.textContent).toContain(f.temp);
    fireEvent.click(within(dlg).getByRole('button', { name: '닫기' }));
    await act(async () => {});
    expect(document.body.innerHTML).not.toContain(f.temp);
    expect(JSON.stringify(view.queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(f.temp);
    expect(JSON.stringify(view.queryClient.getMutationCache().getAll().map((m) => m.state))).not.toContain(f.temp);
  });
});

describe('수정 1 — 리뷰 높음 TP109-01 ~ 03 · 05', () => {
  const refetch = async (view: ReturnType<typeof renderApp>, f: FakeIam) => {
    const before = sentOf(f, 'GET', '/api/v1/users').length;
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/users').length).toBeGreaterThan(before));
  };

  it('[TP109-01][SC-42] 편집 중 목록이 다시 읽혀도 저장은 사용자가 바꾼 칸만 — 그사이 바뀐 전화번호를 되돌리지 않는다', async () => {
    const { f, view } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '시험 모델러 새이름');
    f.users[1]!.phone = '010-9999-0000';
    await refetch(view, f);
    fireEvent.click(screen.getByRole('button', { name: '시험 모델러(외주) 저장' }));
    await waitFor(() => expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')).toHaveLength(1));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')[0]!.body).toEqual({ name: '시험 모델러 새이름' });
    expect(f.users[1]!.phone).toBe('010-9999-0000');
  });

  it('[TP109-01][SC-42] 같은 칸을 그사이 서버에서도 바꿨으면 덮어쓰지 않고 충돌 문구 · PATCH 안 보냄', async () => {
    const { f, view } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '내가 고친 이름');
    f.users[1]!.name = '남이 고친 이름';
    await refetch(view, f);
    fireEvent.click(screen.getByRole('button', { name: '남이 고친 이름 저장' }));
    await waitFor(() => expect(toastText()).toContain(formatMessage('error.conflict.state', { action: '저장' })));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tmod')).toHaveLength(0);
    expect($<HTMLInputElement>('#uf-name')!.value).toBe('내가 고친 이름');
  });

  it('[TP109-02][BH-settings-131] 임시 비밀번호 창 — Tab · Shift+Tab은 창 안에서 돌고, 배경은 조작 불가(inert)', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    const copy = within(dlg).getByRole('button', { name: '복사' });
    const close = within(dlg).getByRole('button', { name: '닫기' });
    expect(document.activeElement).toBe(copy);
    fireEvent.keyDown(copy, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(document.activeElement).toBe(copy);
    expect($('#u-rows tr[data-u="tlock"]')!.closest('[inert]')).not.toBeNull();
    expect($('#pn-acct')!.closest('[inert]')).not.toBeNull();
    expect(dlg.closest('[inert]')).toBeNull();
    expect($('#toasts')!.closest('[inert]')).toBeNull();
    fireEvent.click(close);
    await act(async () => {});
    expect(document.querySelector('[inert]')).toBeNull();
  });

  it('[TP109-02][BH-settings-131] 창이 열린 채 선택 계정이 바뀌면 임시 값을 지운다', async () => {
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    fireEvent.keyDown($('#u-rows tr[data-u="tlock"]')!, { key: 'Enter' });
    await act(async () => {});
    expect(screen.queryByRole('dialog', { name: /임시 비밀번호/ })).toBeNull();
    expect(document.body.innerHTML).not.toContain(f.temp);
  });

  it('[TP109-03][BH-settings-131] 초기화 응답을 기다리는 동안 다른 계정으로 못 바꾸고, 응답이 오면 창 · 목록 갱신', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeIam(meOf('tadm'), USERS());
    let hit = false;
    const slow: typeof f.responder = async (url, init) => {
      if (url.includes('/password-reset')) {
        hit = true;
        await gate;
      }
      return f.responder(url, init);
    };
    renderApp('/settings?user=tmod', slow);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(hit).toBe(true));
    const lists = sentOf(f, 'GET', '/api/v1/users').length;
    fireEvent.click($('#u-rows tr[data-u="tlock"]')!);
    fireEvent.keyDown($('#u-rows tr[data-u="tstop"]')!, { key: 'Enter' });
    fireEvent.click($('#u-new')!);
    expect(panelTitle()).toBe('시험 모델러(외주)');
    expect($('#u-table')!.getAttribute('aria-busy')).toBe('true');
    await act(async () => release());
    expect(await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' })).toBeTruthy();
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/users').length).toBeGreaterThan(lists));
    expect($('#u-table')!.getAttribute('aria-busy')).toBeNull();
  });

  it('[TP109-03][BH-settings-113] 등록 응답을 기다리는 동안 다른 계정으로 못 바꾸고, 응답이 오면 새 계정 · 창', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeIam(meOf('tadm'), USERS());
    let hit = false;
    const slow: typeof f.responder = async (url, init) => {
      if (url.endsWith('/api/v1/users') && init.method === 'POST') {
        hit = true;
        await gate;
      }
      return f.responder(url, init);
    };
    renderApp('/settings#users', slow);
    await waitFor(() => expect(listed()).toHaveLength(5));
    fireEvent.click($('#u-new')!);
    type($('#uf-org'), '2팀');
    type($('#uf-name'), '새 사람');
    type($('#uf-phone'), '01012345678');
    type($('#uf-mail'), 'new@x.kr');
    type($('#uf-id'), 'tnew');
    fireEvent.click($('#pn-acct input[data-role="modeler"]')!);
    fireEvent.click($('#pn-acct input[data-sys="ERP"]')!);
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(hit).toBe(true));
    fireEvent.click($('#u-rows tr[data-u="tlock"]')!);
    expect(screen.queryByRole('dialog', { name: '저장하지 않은 입력' })).toBeNull();
    expect(panelTitle()).toBe('사용자 등록');
    await act(async () => release());
    expect(await screen.findByRole('dialog', { name: '임시 비밀번호 · 새 사람' })).toBeTruthy();
    await waitFor(() => expect(listed()).toContain('tnew'));
    expect(panelTitle()).toBe('새 사람');
  });
});

describe('수정 1 — TP109-05 마지막 Admin(실제 조건)', () => {
  /** 사용 중 Admin이 나 · tadm2 둘인 목록. 서버는 상태로 판정(마지막 사용 중 Admin이 빠지면 409 last_admin — users.service leavesNoAdmin) */
  const TWO = () => [userItem({ id: 'tadm', name: '시험 Admin', roles: ['admin'], systems: ['전체'] }), userItem({ id: 'tadm2', name: '둘째 Admin', roles: ['admin'], systems: ['전체'] })];
  const judged = (f: FakeIam): FakeIam['responder'] => (url, init) => {
    const m = /\/api\/v1\/users\/([^/?]+)(\/stop)?$/.exec(new URL(url, 'http://x').pathname);
    if (m && (init.method === 'PATCH' || m[2])) {
      const id = decodeURIComponent(m[1]!);
      const b = (typeof init.body === 'string' ? JSON.parse(init.body) : {}) as { roles?: string[] };
      const after = f.users.map((u) => (u.id !== id ? u : m[2] ? { ...u, status: 'stopped' as const } : { ...u, roles: (b.roles ?? u.roles) as typeof u.roles }));
      if (!after.some((u) => u.status !== 'stopped' && u.roles.includes('admin'))) {
        f.sent.push({ url, method: init.method ?? 'GET', body: b });
        return { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'last_admin' } } };
      }
    }
    return f.responder(url, init);
  };
  const openTwo = () => {
    const f = fakeIam(meOf('tadm'), TWO());
    const view = renderApp('/settings?user=tadm2', judged(f));
    return { f, view };
  };

  it('[BH-settings-125] Admin이 한 명뿐인 목록(그사이 내 Admin 역할이 빠짐)에서 그 Admin의 역할을 빼면 → 서버 409 last_admin → 막고 문구', async () => {
    const { f } = openTwo();
    await waitFor(() => expect(panelTitle()).toBe('둘째 Admin'));
    f.users[0]!.roles = [];
    fireEvent.click($('#pn-acct input[data-role="admin"]')!);
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    fireEvent.click(screen.getByRole('button', { name: '둘째 Admin 저장' }));
    await clickThrough();
    await waitFor(() => expect(toastText()).toContain('마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tadm2')).toHaveLength(1);
    expect(f.users[1]!.roles).toEqual(['admin']);
  });

  it('[BH-settings-125] 목록에 사용 중 Admin이 그 사람 하나면 화면이 먼저 막는다(요청 없음)', async () => {
    const { f, view } = openTwo();
    await waitFor(() => expect(panelTitle()).toBe('둘째 Admin'));
    f.users[0]!.roles = [];
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect($('#u-rows tr[data-u="tadm"]')!.textContent).toContain('조회만'));
    fireEvent.click($('#pn-acct input[data-role="admin"]')!);
    fireEvent.click($('#pn-acct input[data-role="da"]')!);
    fireEvent.click(screen.getByRole('button', { name: '둘째 Admin 저장' }));
    await waitFor(() => expect(toastText()).toContain('마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요'));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tadm2')).toHaveLength(0);
  });

  it('[BH-settings-134] Admin이 한 명뿐인 목록(그사이 내 Admin 역할이 빠짐)에서 그 Admin을 사용 중지 → 서버 409 last_admin → 막고 문구', async () => {
    const { f } = openTwo();
    await waitFor(() => expect(panelTitle()).toBe('둘째 Admin'));
    f.users[0]!.roles = [];
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect($('#ua-why')).not.toBeNull()); // 영향 보기(결재 n건)를 읽은 뒤 띠가 열린다
    type($('#ua-why'), '전출');
    fireEvent.click($('#ua-yes')!);
    await waitFor(() => expect(toastText()).toContain('마지막 Admin은 중지할 수 없습니다'));
    expect(sentOf(f, 'POST', '/api/v1/users/tadm2/stop')).toHaveLength(1);
    expect(f.users[1]!.status).toBe('active');
  });

  it('[BH-settings-134] 목록에 사용 중 Admin이 그 사람 하나면 [사용 중지]를 화면이 먼저 막는다(요청 없음)', async () => {
    const { f, view } = openTwo();
    await waitFor(() => expect(panelTitle()).toBe('둘째 Admin'));
    f.users[0]!.roles = [];
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect($('#u-rows tr[data-u="tadm"]')!.textContent).toContain('조회만'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    expect(toastText()).toContain('마지막 Admin은 중지할 수 없습니다');
    expect($('#ua-why')).toBeNull();
    expect(sentOf(f, 'POST', '/api/v1/users/tadm2/stop')).toHaveLength(0);
  });
});

describe('수정 1 — TP109-04 뒤로 · 앞으로 이동 막기(useBlocker)', () => {
  const discardDlg = () => screen.queryByRole('dialog', { name: '저장하지 않은 입력' });

  it('[TP109-04][BH-settings-141] 미저장 편집 중 뒤로 → 확인 창 — 취소면 편집 · 주소 유지, [버리고 이동]이면 이동', async () => {
    const { view } = open('/mypage');
    await screen.findByRole('tab', { name: '프로필' });
    view.go('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    view.go(-1);
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(discardDlg()).toBeNull());
    await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    expect($<HTMLInputElement>('#uf-name')!.value).toBe('고치는 중');
    view.go(-1);
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '버리고 이동' }));
    await waitFor(() => expect(location()).toBe('/mypage'));
  });

  it('[TP109-04][BH-settings-141] 미저장 편집 중 앞으로 → 확인 창 — 취소면 유지, [버리고 이동]이면 이동', async () => {
    const { view } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    view.go('/mypage');
    await waitFor(() => expect(location()).toBe('/mypage'));
    view.go(-1);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    view.go(1);
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(discardDlg()).toBeNull());
    await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    expect($<HTMLInputElement>('#uf-name')!.value).toBe('고치는 중');
    view.go(1);
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '버리고 이동' }));
    await waitFor(() => expect(location()).toBe('/mypage'));
  });

  it('[TP109-04] 저장하지 않은 입력이 없으면 뒤로 가기를 막지 않는다', async () => {
    const { view } = open('/mypage');
    await screen.findByRole('tab', { name: '프로필' });
    view.go('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    view.go(-1);
    await waitFor(() => expect(location()).toBe('/mypage'));
    expect(discardDlg()).toBeNull();
  });
});

describe('수정 2 — 재리뷰 1 높음 TP109-07 ~ 10 · UX-1', () => {
  const discardDlg = () => screen.queryByRole('dialog', { name: '저장하지 않은 입력' });
  const tempDlg = () => screen.queryByRole('dialog', { name: /임시 비밀번호/ });
  const refetch = async (view: ReturnType<typeof renderApp>, f: FakeIam) => {
    const before = sentOf(f, 'GET', '/api/v1/users').length;
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/users').length).toBeGreaterThan(before));
    await act(async () => {});
  };
  /** 응답을 release()까지 붙잡는 가짜 서버 — hold(url, method)가 참인 요청만 */
  const held = (f: FakeIam, hold: (url: string, method: string) => boolean) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const s = { hit: false, release: () => release() };
    const responder: typeof f.responder = async (url, init) => {
      if (hold(url, init.method ?? 'GET')) {
        s.hit = true;
        await gate;
      }
      return f.responder(url, init);
    };
    return { s, responder };
  };
  const EARLY = () => userItem({ id: 'taaa', name: '앞선 계정', roles: ['modeler'], systems: ['ERP'] });

  it('[TP109-07][SC-42] 내부 계정의 조회 범위 예외를 켠 사이 서버에서 소속이 외주로 바뀌면 PATCH 없이 충돌 문구(예외 · 사유를 지우지 않음)', async () => {
    const { f, view } = open('/settings?user=tlock');
    await waitFor(() => expect(panelTitle()).toBe('시험 잠김'));
    fireEvent.click($('#uf-scx')!);
    type($('#uf-scwhy'), '특수 조회');
    Object.assign(f.users[2]!, { kind: 'out', until: '2027-02-01' });
    await refetch(view, f);
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(toastText()).toContain(formatMessage('error.conflict.state', { action: '저장' })));
    expect(sentOf(f, 'PATCH', '/api/v1/users/tlock')).toHaveLength(0);
    expect($<HTMLInputElement>('#uf-scwhy')!.value).toBe('특수 조회');
  });

  it('[TP109-08][BH-settings-131] 기본 선택은 한 번 정하면 고정 — 초기화 응답 대기 중 목록에 앞선 ID가 생겨도 패널 · 응답 유지', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url) => url.includes('/password-reset'));
    const view = renderApp('/settings#users', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    f.users.splice(1, 0, EARLY());
    await refetch(view, f);
    expect(listed()).toContain('taaa');
    expect(panelTitle()).toBe('시험 모델러(외주)');
    await act(async () => s.release());
    expect(await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' })).toBeTruthy();
    expect(panelTitle()).toBe('시험 모델러(외주)');
  });

  it('[TP109-08][BH-settings-131] 창이 열린 채 목록에 앞선 ID가 생겨도 선택 · 창은 그 계정 그대로', async () => {
    const { f, view } = open('/settings#users');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    f.users.splice(1, 0, EARLY());
    await refetch(view, f);
    expect(listed()).toContain('taaa');
    expect(panelTitle()).toBe('시험 모델러(외주)');
    expect(tempDlg()?.textContent).toContain(f.temp);
    expect($('#u-rows tr[data-u="tmod"]')!.getAttribute('aria-selected')).toBe('true');
  });

  it('[TP109-08][BH-settings-131] 초기화 응답 대기 중 선택 계정이 목록에서 빠져도 대상 고정 — 응답을 버리지 않는다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url) => url.includes('/password-reset'));
    const view = renderApp('/settings#users', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    f.queue.list = [{ status: 200, body: { items: f.users.filter((u) => u.id !== 'tmod'), nextCursor: null } }];
    await refetch(view, f);
    expect(listed()).not.toContain('tmod');
    expect(panelTitle()).toBe('시험 모델러(외주)');
    await act(async () => s.release());
    expect(await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' })).toBeTruthy();
  });

  it('[TP109-08][BH-settings-131] 창이 열린 채 선택 계정이 목록에서 빠지면(행 이벤트 없이) 선택이 바뀌고 임시 값을 지운다', async () => {
    const { f, view } = open('/settings#users');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    f.users = f.users.filter((u) => u.id !== 'tmod');
    await refetch(view, f);
    await waitFor(() => expect(panelTitle()).toBe('시험 잠김'));
    expect(tempDlg()).toBeNull();
    expect(document.body.innerHTML).not.toContain(f.temp);
  });

  it('[TP109-09][BH-settings-141] 미저장 편집 중 로그아웃이 성공하면 확인 창 없이 바로 로그아웃 안내로', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const responder: typeof f.responder = (url, init) =>
      url.endsWith('/api/v1/auth/logout') && init.method === 'POST' ? { status: 200, body: { ok: true } } : f.responder(url, init);
    renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    fireEvent.click(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' }));
    fireEvent.click(within(screen.getByRole('menu', { name: '사용자 메뉴' })).getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
    expect(discardDlg()).toBeNull();
  });

  it('[TP109-09][BH-settings-141] 미저장 편집 중 세션이 끝나면(401) 확인 창 없이 로그인으로', async () => {
    const { f, view } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    f.me = null;
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    });
    await waitFor(() => expect(location()).toMatch(/^\/login/));
    expect(discardDlg()).toBeNull();
  });

  it('[TP109-10][BH-settings-141] 저장 응답 대기 중 다른 화면으로 가려다 확인 창이 열려도, 저장이 성공하면 창을 닫고 이동을 이어 간다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url, m) => m === 'PATCH' && url.includes('/api/v1/users/tmod'));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '저장할 이름');
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    view.go('/mypage');
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await act(async () => s.release());
    await waitFor(() => expect(location()).toBe('/mypage'));
    expect(discardDlg()).toBeNull();
    expect(f.users[1]!.name).toBe('저장할 이름');
  });

  it('[F-343][TP109-10] 이동이 막힌 직후(확인 창을 그리기 전) 계정 저장이 성공해도 막힌 이동을 이어 간다 — 그려진 최신 차단 상태로', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url, m) => m === 'PATCH' && url.includes('/api/v1/users/tmod'));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '저장할 이름');
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    await act(async () => {
      // 라우터는 바로 막는다 — 다시 그리기는 act가 끝난 뒤. 그 사이 저장 응답이 처리된다
      void view.router.navigate('/mypage');
      s.release();
      for (let i = 0; i < 100 && f.users[1]!.name !== '저장할 이름'; i++) await new Promise((r) => setTimeout(r, 10));
      await new Promise((r) => setTimeout(r, 20));
    });
    await waitFor(() => expect(location()).toBe('/mypage'));
    expect(discardDlg()).toBeNull();
  });

  it('[TP109-10][BH-settings-141] 저장 응답 대기 중 확인 창이 열린 뒤 저장이 실패하면 창 그대로(이동 안 함)', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    f.queue.patch = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } }];
    const { s, responder } = held(f, (url, m) => m === 'PATCH' && url.includes('/api/v1/users/tmod'));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '저장할 이름');
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    view.go('/mypage');
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await act(async () => s.release());
    await waitFor(() => expect($('#uf-save')!.getAttribute('aria-busy')).toBeNull());
    expect(discardDlg()).not.toBeNull();
    expect(location()).toBe('/settings?user=tmod');
    expect($<HTMLInputElement>('#uf-name')!.value).toBe('저장할 이름');
  });

  it('[UX-1][SC-42] 패널 머리 ‘회사 · 부서 · ID’ — 빈 회사 · 부서는 목록 칸과 같은 ‘—’', async () => {
    open('/settings?user=tlock', 'tadm', (f) => Object.assign(f.users[2]!, { company: '', org: '' }));
    await waitFor(() => expect(panelTitle()).toBe('시험 잠김'));
    expect($('#pn-acct .rp-sub')!.textContent).toBe('— · — · tlock');
    expect($('#u-rows tr[data-u="tlock"] td:nth-child(3)')!.textContent).toBe('— · —');
  });
});

describe('수정 2 — 선택 고정과 등록 직후', () => {
  it('[TP109-08][BH-settings-113] 등록 직후 목록을 다시 읽기 전에도 새 계정이 선택되고 임시 비밀번호 창이 남는다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    let lists = 0;
    let releaseList: () => void = () => {};
    const listGate = new Promise<void>((r) => (releaseList = r));
    const responder: typeof f.responder = async (url, init) => {
      if (url.includes('/api/v1/users') && (init.method ?? 'GET') === 'GET' && !url.includes('/users/') && ++lists > 1) await listGate;
      return f.responder(url, init);
    };
    renderApp('/settings#users', responder);
    await waitFor(() => expect(listed()).toHaveLength(5));
    fireEvent.click($('#u-new')!);
    type($('#uf-org'), '2팀');
    type($('#uf-name'), '새 사람');
    type($('#uf-phone'), '01012345678');
    type($('#uf-mail'), 'new@x.kr');
    type($('#uf-id'), 'tnew');
    fireEvent.click($('#pn-acct input[data-role="modeler"]')!);
    fireEvent.click($('#pn-acct input[data-sys="ERP"]')!);
    fireEvent.click($('#uf-save')!);
    expect(await screen.findByRole('dialog', { name: '임시 비밀번호 · 새 사람' })).toBeTruthy();
    expect(panelTitle()).toBe('새 사람');
    await act(async () => releaseList());
    await waitFor(() => expect(lists).toBeGreaterThan(1));
    expect(panelTitle()).toBe('새 사람');
    expect(screen.getByRole('dialog', { name: '임시 비밀번호 · 새 사람' }).textContent).toContain(f.temp);
  });
});

describe('수정 3 — 재리뷰 2 높음 TP109-13 ~ 15(발급 보관소 · 세션 종료 표지 · 자동 진행 범위)', () => {
  const discardDlg = () => screen.queryByRole('dialog', { name: '저장하지 않은 입력' });
  const tempDlg = () => screen.queryByRole('dialog', { name: /임시 비밀번호/ });
  const LIST_500 = { status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } };
  const refetch = async (view: ReturnType<typeof renderApp>, f: FakeIam) => {
    const before = sentOf(f, 'GET', '/api/v1/users').length;
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/users').length).toBeGreaterThan(before));
    await act(async () => {});
  };
  const held = (f: FakeIam, hold: (url: string, method: string) => boolean) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const s = { hit: false, release: () => release() };
    const responder: typeof f.responder = async (url, init) => {
      if (hold(url, init.method ?? 'GET')) {
        s.hit = true;
        await gate;
      }
      return f.responder(url, init);
    };
    return { s, responder };
  };
  const fillCreate = () => {
    type($('#uf-org'), '2팀');
    type($('#uf-name'), '새 사람');
    type($('#uf-phone'), '01012345678');
    type($('#uf-mail'), 'new@x.kr');
    type($('#uf-id'), 'tnew');
    fireEvent.click($('#pn-acct input[data-role="modeler"]')!);
    fireEvent.click($('#pn-acct input[data-sys="ERP"]')!);
  };

  it('[TP109-13][BH-settings-131] 초기화 응답 대기 중 목록 다시 읽기가 500이어도 목록 · 패널은 그대로(오류는 토스트), 뒤에 온 초기화 성공 → 창에 값', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url) => url.includes('/password-reset'));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    f.queue.list = [LIST_500];
    await refetch(view, f);
    await waitFor(() => expect(toastText().some((t) => t.startsWith('사용자 목록을 불러오지 않았습니다'))).toBe(true));
    expect(listed()).toHaveLength(5);
    expect(panelTitle()).toBe('시험 모델러(외주)');
    await act(async () => s.release());
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    expect(dlg.textContent).toContain(f.temp);
  });

  it('[TP109-13][BH-settings-113] 등록 응답 대기 중 목록 다시 읽기가 500이어도, 뒤에 온 등록 성공 → 새 계정 선택 · 창에 값', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url, m) => m === 'POST' && url.endsWith('/api/v1/users'));
    const view = renderApp('/settings#users', responder);
    await waitFor(() => expect(listed()).toHaveLength(5));
    fireEvent.click($('#u-new')!);
    fillCreate();
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    f.queue.list = [LIST_500];
    await refetch(view, f);
    expect(listed()).toHaveLength(5);
    expect(panelTitle()).toBe('사용자 등록');
    await act(async () => s.release());
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 새 사람' });
    expect(dlg.textContent).toContain(f.temp);
    expect(panelTitle()).toBe('새 사람');
  });

  it('[TP109-14][BH-settings-141] 500 오류 화면 [다시 시도]로 설정에 돌아와 편집 → 뒤로 → 확인 창(세션이 유효하면 오류 경로도 묻는다), 취소면 그대로', async () => {
    const { view } = open('/error?code=500&from=%2Fsettings%3Fuser%3Dtmod');
    fireEvent.click(await screen.findByRole('link', { name: '다시 시도' }));
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    await view.go(-1);
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(discardDlg()).toBeNull());
    await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    expect($<HTMLInputElement>('#uf-name')!.value).toBe('고치는 중');
  });

  it('[TP109-14][BH-settings-141] 표지 없는 /login · /error 이동은 미저장 확인을 묻는다', async () => {
    const { view } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    for (const to of ['/login', '/error?code=logout', '/error?code=403']) {
      await view.go(to);
      await waitFor(() => expect(discardDlg()).not.toBeNull());
      fireEvent.click(within(discardDlg()!).getByRole('button', { name: '취소' }));
      await waitFor(() => expect(discardDlg()).toBeNull());
      await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    }
  });

  it('[TP109-14][BH-settings-141] 저장 요청이 401이면(SessionGate는 아직 나를 다시 읽지 않음) 세션 종료 표지로 확인 없이 로그인으로', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    f.queue.patch = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: '세션이 끝났습니다' } }];
    let meHang = false;
    const responder: typeof f.responder = (url, init) => (meHang && url.endsWith('/api/v1/auth/me') ? new Promise(() => {}) : f.responder(url, init));
    renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    meHang = true; // 나(me)를 다시 읽어도 응답하지 않는다 — SessionGate가 화면을 지워 차단기가 사라지는 경로가 아니다
    type($('#uf-phone'), '01099998888');
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(location()).toBe('/login?from=%2Fsettings%3Fuser%3Dtmod&expired=1'));
    expect(discardDlg()).toBeNull();
  });

  it('[TP109-14][BH-settings-141] 목록 다시 읽기가 401이면 미저장 편집이 있어도 확인 없이 로그인으로(표지 이동)', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    let meHang = false;
    const responder: typeof f.responder = (url, init) => (meHang && url.endsWith('/api/v1/auth/me') ? new Promise(() => {}) : f.responder(url, init));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '고치는 중');
    meHang = true;
    f.queue.list = [{ status: 401, body: { code: 'unauthenticated', message: 'x' } }];
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect(location()).toBe('/login?from=%2Fsettings%3Fuser%3Dtmod'));
    expect(discardDlg()).toBeNull();
  });

  it('[TP109-15][BH-settings-113] 등록 응답 대기 중 이동 확인 창이 열린 뒤 등록이 성공하면 자동 이동하지 않고 임시 비밀번호 창이 먼저 — 닫으면 이동 확인을 다시 묻는다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url, m) => m === 'POST' && url.endsWith('/api/v1/users'));
    const view = renderApp('/settings#users', responder);
    await waitFor(() => expect(listed()).toHaveLength(5));
    fireEvent.click($('#u-new')!);
    fillCreate();
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    await view.go('/mypage');
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await act(async () => s.release());
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 새 사람' });
    expect(dlg.textContent).toContain(f.temp);
    expect(location()).toBe('/settings');
    expect(discardDlg()).toBeNull();
    fireEvent.click(within(dlg).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(tempDlg()).toBeNull());
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await waitFor(() => expect(location()).toBe('/settings'));
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(discardDlg()).toBeNull());
    await waitFor(() => expect(location()).toBe('/settings'));
    expect(panelTitle()).toBe('새 사람');
  });

  it('[TP109-15][BH-settings-141] 기존 계정 저장(PATCH) 대기 중 이동 확인 → 저장 성공 → 이동을 이어 간다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, (url, m) => m === 'PATCH' && url.includes('/api/v1/users/tmod'));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    type($('#uf-name'), '저장할 이름');
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    await view.go('/mypage');
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await act(async () => s.release());
    await waitFor(() => expect(location()).toBe('/mypage'));
    expect(f.users[1]!.name).toBe('저장할 이름');
  });
});

describe('수정 4 — 재리뷰 3 TP109-16 ~ 19(보관소 수명 · 선택 우선순위 · 발급 중 이탈 · 세션 판정)', () => {
  const discardDlg = () => screen.queryByRole('dialog', { name: '저장하지 않은 입력' });
  const tempDlg = () => screen.queryByRole('dialog', { name: /임시 비밀번호/ });
  const held = (f: FakeIam, hold: (url: string, method: string) => boolean, base: typeof f.responder = f.responder) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const s = { hit: false, release: () => release() };
    const responder: typeof f.responder = async (url, init) => {
      if (hold(url, init.method ?? 'GET')) {
        s.hit = true;
        await gate;
      }
      return base(url, init);
    };
    return { s, responder };
  };
  const isReset = (url: string) => url.includes('/password-reset');
  const isCreate = (url: string, m: string) => m === 'POST' && url.endsWith('/api/v1/users');
  const withLogout = (f: FakeIam): typeof f.responder => (url, init) =>
    url.endsWith('/api/v1/auth/logout') && init.method === 'POST' ? { status: 200, body: { ok: true } } : f.responder(url, init);
  const logout = async () => {
    fireEvent.click(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' }));
    fireEvent.click(within(screen.getByRole('menu', { name: '사용자 메뉴' })).getByRole('menuitem', { name: '로그아웃' }));
  };
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));
  const leaked = (f: FakeIam) => document.body.innerHTML.includes(f.temp);

  it('[TP109-16][BH-settings-131] 초기화 응답 대기 중 로그아웃 → 뒤에 온 성공 응답은 버린다(창 · DOM에 값 없음, 목록 다시 읽기 표시 없음)', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isReset, withLogout(f));
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    await logout();
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
    expect(discardDlg()).toBeNull();
    view.queryClient.setQueryData(USERS_QUERY_KEY, USERS());
    await act(async () => s.release());
    await settle();
    expect(tempDlg()).toBeNull();
    expect(leaked(f)).toBe(false);
    expect(view.queryClient.getQueryState(USERS_QUERY_KEY)?.isInvalidated).toBe(false);
  });

  it('[TP109-16][BH-settings-113] 등록 응답 대기 중 로그아웃 → 뒤에 온 등록 성공은 버린다(목록 캐시에 안 넣고 · 알림 · 값 없음)', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isCreate, withLogout(f));
    const view = renderApp('/settings#users', responder);
    await waitFor(() => expect(listed()).toHaveLength(5));
    fireEvent.click($('#u-new')!);
    type($('#uf-org'), '2팀');
    type($('#uf-name'), '새 사람');
    type($('#uf-phone'), '01012345678');
    type($('#uf-mail'), 'new@x.kr');
    type($('#uf-id'), 'tnew');
    fireEvent.click($('#pn-acct input[data-role="modeler"]')!);
    fireEvent.click($('#pn-acct input[data-sys="ERP"]')!);
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(s.hit).toBe(true));
    await logout();
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
    view.queryClient.setQueryData(USERS_QUERY_KEY, USERS());
    await act(async () => s.release());
    await settle();
    expect(leaked(f)).toBe(false);
    expect(toastText().some((t) => t.includes('계정을 만들었습니다'))).toBe(false);
    expect((view.queryClient.getQueryData(USERS_QUERY_KEY) as unknown[]).length).toBe(5);
  });

  it('[TP109-16][BH-settings-131] 창이 열린 채 목록 다시 읽기가 401이면 그 렌더부터 창을 그리지 않는다(이동 처리 전에도)', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    let meHang = false;
    const responder: typeof f.responder = (url, init) => (meHang && url.endsWith('/api/v1/auth/me') ? new Promise(() => {}) : f.responder(url, init));
    const view = renderApp('/settings?user=tmod', responder);
    probe.listStatus = () => (view.queryClient.getQueryState(USERS_QUERY_KEY)?.error as { status?: number } | null)?.status;
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(tempDlg()?.textContent).toContain(f.temp));
    dialogLog.length = 0;
    meHang = true;
    f.queue.list = [{ status: 401, body: { code: 'SESSION_EXPIRED', message: 'x' } }];
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect(location()).toBe('/login?from=%2Fsettings%3Fuser%3Dtmod&expired=1'));
    expect(dialogLog.filter((d) => d.listStatus === 401 && d.value !== null)).toEqual([]);
    expect(leaked(f)).toBe(false);
    probe.listStatus = () => undefined;
  });

  it('[TP109-17][BH-settings-131] 초기화 성공과 대상이 빠진 새 목록이 같은 렌더에 와도 창은 그 대상으로 열린다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isReset);
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    await act(async () => {
      view.queryClient.setQueryData(USERS_QUERY_KEY, USERS().filter((u) => u.id !== 'tmod'));
      s.release();
      await new Promise((r) => setTimeout(r, 20));
    });
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    expect(dlg.textContent).toContain(f.temp);
    expect(panelTitle()).toBe('시험 모델러(외주)');
  });

  it('[TP109-17][BH-settings-131] 초기화 대기 중 대상이 목록에서 빠진 뒤 초기화가 실패하면 최신 목록으로 다시 고른다(빠진 계정 패널이 남지 않음)', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isReset);
    const view = renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    f.users = f.users.filter((u) => u.id !== 'tmod');
    await act(async () => {
      await view.queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
    });
    await waitFor(() => expect(listed()).toHaveLength(4));
    expect(panelTitle()).toBe('시험 모델러(외주)');
    f.queue.reset = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } }];
    await act(async () => s.release());
    await waitFor(() => expect(panelTitle()).toBe('시험 잠김'));
    expect($('#u-rows tr[data-u="tlock"]')!.getAttribute('aria-selected')).toBe('true');
    expect(tempDlg()).toBeNull();
  });

  it('[TP109-18][BH-settings-131] 편집 없이 초기화 대기 중 뒤로 → 확인 창, [버리고 이동]이면 떠나고 뒤에 온 응답은 버린다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isReset);
    const view = renderApp('/', responder);
    await view.go('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    await view.go(-1);
    await waitFor(() => expect(discardDlg()).not.toBeNull());
    await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    fireEvent.click(within(discardDlg()!).getByRole('button', { name: '버리고 이동' }));
    await waitFor(() => expect(location()).toBe('/'));
    await act(async () => s.release());
    await settle();
    expect(leaked(f)).toBe(false);
    expect(view.queryClient.getQueryState(USERS_QUERY_KEY)?.isInvalidated).toBe(false);
  });

  it('[TP109-18][BH-settings-131] 초기화 대기 중 뒤로 · 다른 화면 링크 → 확인 창, [취소]면 남아서 창으로 값을 받는다', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isReset);
    const view = renderApp('/', responder);
    await view.go('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    for (const to of [-1, '/mypage'] as const) {
      await view.go(to);
      await waitFor(() => expect(discardDlg()).not.toBeNull());
      fireEvent.click(within(discardDlg()!).getByRole('button', { name: '취소' }));
      await waitFor(() => expect(discardDlg()).toBeNull());
      await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
    }
    await act(async () => s.release());
    const dlg = await screen.findByRole('dialog', { name: '임시 비밀번호 · 시험 모델러(외주)' });
    expect(dlg.textContent).toContain(f.temp);
  });

  it('[TP109-18][BH-settings-131] 초기화 대기 중이라도 세션 종료 표지 이동(로그아웃 성공)은 확인 없이 바로', async () => {
    const f = fakeIam(meOf('tadm'), USERS());
    const { s, responder } = held(f, isReset, withLogout(f));
    renderApp('/settings?user=tmod', responder);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    await waitFor(() => expect(s.hit).toBe(true));
    await logout();
    await waitFor(() => expect(location()).toBe('/error?code=logout'));
    expect(discardDlg()).toBeNull();
    await act(async () => s.release());
  });

  it('[TP109-19][SC-42] 저장 응답이 500인데 변경 전용 코드가 섞여 있어도 로그인으로 보내지 않는다(실패 알림만)', async () => {
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    f.queue.patch = [{ status: 500, body: { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', message: '요청을 처리하지 않았습니다' } }];
    type($('#uf-phone'), '01099998888');
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(toastText().some((t) => t.startsWith('저장하지 않았습니다'))).toBe(true));
    await waitFor(() => expect(location()).toBe('/settings?user=tmod'));
  });
});
