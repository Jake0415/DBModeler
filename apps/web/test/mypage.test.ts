// @vitest-environment jsdom
// 마이페이지(SC-51) — 목업 mypage.html. 머리 · 탭(프로필 · 보안 — 조정자 판정 ②) · 프로필(Me 값만 조회 전용 — 판정 ①) · 보안 › 비밀번호 변경(authChangePassword).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { fakeIam, sentOf, type FakeIam } from './iamServer';
import { fakeMy, type FakeMy } from './myServer';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const location = () => screen.getByTestId('location').textContent;
const type = (el: Element | null, v: string) => fireEvent.change(el!, { target: { value: v } });
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');
const CUR = 'Old!pw1234';
const NEXT = 'Fresh!pw2y';

function open(path: string, who = 'tmodin', setup?: (f: FakeIam, me: ReturnType<typeof meOf>) => void, mySetup?: (m: FakeMy) => void) {
  const me = meOf(who);
  const f = fakeIam(me, []);
  setup?.(f, me);
  const my = fakeMy(me, f.responder, mySetup);
  const view = renderApp(path, my.responder);
  return { f, view, my };
}

describe('머리 · 탭 — mypage.html 22 ~ 34줄', () => {
  it('[BH-mypage-001][SC-51] 아바타(이름 첫 글자) · 이름 · 역할 배지', async () => {
    open('/mypage', 'tmulti');
    expect(await screen.findByRole('heading', { level: 1, name: '시험 겸임(모델러+DA)' })).toBeTruthy();
    expect($('#av')!.textContent).toBe('시');
    expect([...document.querySelectorAll('#rb .badge')].map((b) => b.textContent)).toEqual(['모델러', 'DA']);
  });

  it('[BH-mypage-001] 역할이 없으면 ‘조회만’', async () => {
    open('/mypage', 'tview');
    await screen.findByRole('heading', { level: 1, name: '시험 조회만' });
    expect($('#rb')!.textContent).toBe('조회만');
  });

  it('[BH-mypage-002] 탭은 목업 순서 — 프로필 · 내 신청(T-P3-042) · 복구 사본(T-P2-406r D-051) · 알림 설정(T-P3-703) · 보안 (밑줄 탭 — tablist · aria-selected · 화살표 키) · 주소 #security로 바로 열기', async () => {
    open('/mypage#security');
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['프로필', '내 신청', '내 작업', '복구 사본', '알림 설정', '보안', '환경']);
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(tabs[5]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tabs[5]!.id);
    expect(screen.getByLabelText('지금 비밀번호')).toBeTruthy();
    fireEvent.keyDown(tabs[5]!, { key: 'ArrowLeft' });
    expect(tabs[4]!.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tabs[4]);
    expect(screen.queryByLabelText('지금 비밀번호')).toBeNull();
    fireEvent.click(tabs[5]!);
    expect(tabs[5]!.getAttribute('aria-selected')).toBe('true');
  });

  it('[BH-mypage-002] 맞는 탭이 없는 해시는 첫 탭(프로필)', async () => {
    open('/mypage#nowhere');
    const tabs = await screen.findAllByRole('tab');
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('저장하지 않은 변경이 없으면 저장 바가 보이지 않는다', async () => {
    open('/mypage');
    await screen.findAllByRole('tab');
    expect($('#setbar')!.classList.contains('show')).toBe(false);
    expect($('#sb-save')).toBeNull();
  });
});

describe('프로필 — mypage.html 38 ~ 47 · 286 ~ 296줄', () => {
  it('[BH-mypage-003] 회사명 · 부서명(내 계정 org) · 이름 · ID 읽기 전용 + 안내 두 줄(회사명은 계약에 없어 빈 칸 — BE 후속)', async () => {
    open('/mypage', 'tmod');
    const nm = await screen.findByLabelText<HTMLInputElement>('이름');
    expect(nm.readOnly).toBe(true);
    expect(nm.value).toBe('시험 모델러(외주)');
    expect(screen.getByLabelText<HTMLInputElement>('ID').value).toBe('tmod');
    expect(screen.getByLabelText<HTMLInputElement>('ID').readOnly).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('회사명').readOnly).toBe(true);
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('부서명').value).toBe('정보화팀'));
    expect(screen.getByLabelText<HTMLInputElement>('부서명').readOnly).toBe(true);
    const page = document.body.textContent!;
    expect(page).toContain('회사 · 부서 · 이름은 관리자가 바꿉니다.');
    expect(page).toContain('틀렸으면 관리자에게 수정을 요청하세요.');
  });

  it('[BH-mypage-011] 역할 배지 · ‘담당 시스템: …’ · ‘자기 역할은 스스로 바꿀 수 없습니다.’(요청 버튼 없음)', async () => {
    open('/mypage', 'tmod');
    await screen.findAllByRole('tab');
    expect($('#p-roles')!.textContent).toBe('모델러');
    expect($('#p-sys')!.textContent).toBe('담당 시스템: ERP');
    expect(document.body.textContent).toContain('자기 역할은 스스로 바꿀 수 없습니다.');
    cleanup();
    open('/mypage', 'tadm');
    await screen.findAllByRole('tab');
    expect($('#p-sys')!.textContent).toBe('담당 시스템: 전체');
  });

  it('[BH-mypage-012] 계정 종류 · 사용 기한(30일 이하 D-n 경고 배지)', async () => {
    open('/mypage', 'tmod', (_f, me) => {
      me.until = '2026-12-20';
    });
    await screen.findAllByRole('tab');
    const acct = $('#p-acct')!;
    expect(acct.textContent).toContain('외주 · 사용 기한 2026-12-20');
    expect(within(acct).getByText('D-17').className).toBe('badge b-warning');
    cleanup();
    open('/mypage', 'tmodin');
    await screen.findAllByRole('tab');
    expect($('#p-acct')!.textContent).toContain('내부');
    expect($('#p-acct')!.textContent).not.toContain('사용 기한');
  });

  it('[BH-mypage-014] [권한표 보기] — 펼침 · 접힘(aria-expanded), 할 수 있는 일 × 역할 5 + 나(서버 권한표 iamGetMyPermissions — F-1444)', async () => {
    open('/mypage', 'tmod', (_f, me) => {
      me.can = ['model.edit'];
    });
    const btn = await screen.findByRole('button', { name: '권한표 보기' });
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    await waitFor(() => expect($('#p-perms table')).toBeTruthy());
    const tbl = $('#p-perms table')!;
    expect([...tbl.querySelectorAll('thead th')].map((t) => t.textContent)).toEqual(['할 수 있는 일', '모델러', 'DA', '기관 담당자', 'Admin', '감리', '나']);
    const row = [...tbl.querySelectorAll('tbody tr')].find((r) => r.firstElementChild!.textContent === '모델 편집 · 표준 맞추기 · DDL 가져오기')!;
    expect([...row.querySelectorAll('td')].map((t) => t.textContent)).toEqual(['모델 편집 · 표준 맞추기 · DDL 가져오기', '●', '—', '—', '—', '—', '●']);
    const settings = [...tbl.querySelectorAll('tbody tr')].find((r) => r.firstElementChild!.textContent === '사용자 · 역할 · 인증 관리')!;
    expect(settings.lastElementChild!.textContent).toBe('—');
    expect(document.body.textContent).toContain('설정 › 권한표와 같은 데이터입니다.');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect($('#p-perms')!.hidden).toBe(true);
  });
});

async function security(setup?: (f: FakeIam) => void) {
  const r = open('/mypage#security', 'tmodin', setup);
  await screen.findByLabelText('지금 비밀번호');
  return r;
}
const cur = () => screen.getByLabelText<HTMLInputElement>('지금 비밀번호');
const n1 = () => screen.getByLabelText<HTMLInputElement>('새 비밀번호');
const n2 = () => screen.getByLabelText<HTMLInputElement>('새 비밀번호 확인');
const submit = (c: string, a: string, b: string) => {
  type(cur(), c);
  type(n1(), a);
  type(n2(), b);
  fireEvent.click(screen.getByRole('button', { name: '비밀번호 변경' }));
};
const err = () => $('#s-err')!.textContent;
const allEmpty = () => [cur(), n1(), n2()].every((x) => x.value === '');

describe('보안 › 비밀번호 변경 — mypage.html 78 ~ 85 · 134 ~ 145줄', () => {
  it('[BH-mypage-042] 인증 방식 ‘ID · 비밀번호’ + 자체 계정 · 폼(autocomplete) · 규칙 · ‘마지막 변경 — · 90일마다 바꿉니다’ · 바로 적용', async () => {
    await security();
    expect($('#sec-auth')!.textContent).toBe('ID · 비밀번호 이 시스템의 자체 계정입니다');
    expect(cur().type).toBe('password');
    expect(cur().autocomplete).toBe('current-password');
    expect(n1().autocomplete).toBe('new-password');
    expect(n2().autocomplete).toBe('new-password');
    expect($('#s-rule')!.textContent).toBe('9자 이상 · 영문 · 숫자 · 특수문자 · ID 미포함 · 같은 문자 3번 연속 금지');
    expect($('#s-err')!.getAttribute('role')).toBe('alert');
    expect($('#sec-pwat')!.textContent).toBe('마지막 변경 — · 90일마다 바꿉니다');
    expect(document.body.textContent).toContain('바로 적용');
    expect(document.body.textContent).toContain('바꾸면 다른 기기의 세션은 다시 로그인해야 합니다.');
    // T-P4-203b(F-1442) — 접속 기록(접속 중인 세션 · 최근 로그인)도 목업대로 그린다(예전: API가 없어 빠짐)
    expect(screen.getByText('접속 중인 세션')).toBeTruthy();
    expect(screen.getByText('최근 로그인')).toBeTruthy();
  });

  it('[BH-mypage-044] 규칙 위반 → ‘비밀번호 규칙: …’ · 새 비밀번호 칸 포커스 · 세 칸 비움 · 요청 없음 · 칸이 오류와 연결', async () => {
    const { f } = await security();
    submit(CUR, 'short', 'short');
    expect(err()).toBe('비밀번호 규칙: 9자 이상 · 숫자 포함 · 특수문자(!@#$ 등) 포함');
    expect(document.activeElement).toBe(n1());
    expect(allEmpty()).toBe(true);
    for (const x of [cur(), n1(), n2()]) expect(x.getAttribute('aria-describedby')).toBe('s-err');
    expect(sentOf(f, 'POST', '/api/v1/auth/password')).toHaveLength(0);
  });

  it('[BH-mypage-045] 지금과 같음 → ‘지금 비밀번호와 같습니다’', async () => {
    await security();
    submit(NEXT, NEXT, NEXT);
    expect(err()).toBe('지금 비밀번호와 같습니다');
    expect(document.activeElement).toBe(n1());
  });

  it('[BH-mypage-046] 확인 불일치 → ‘새 비밀번호가 서로 다릅니다’ · 확인 칸 포커스', async () => {
    await security();
    submit(CUR, NEXT, `${NEXT}x`);
    expect(err()).toBe('새 비밀번호가 서로 다릅니다');
    expect(document.activeElement).toBe(n2());
    expect(allEmpty()).toBe(true);
  });

  it('[BH-mypage-043] 지금 비밀번호 틀림(domain AUTH_PASSWORD_MISMATCH) → 문구 · 지금 비밀번호 칸 포커스 · 칸 비움', async () => {
    const { f } = await security((x) => {
      x.queue.password = [{ status: 400, body: { code: 'AUTH_PASSWORD_MISMATCH', message: 'x' } }];
    });
    submit(CUR, NEXT, NEXT);
    await waitFor(() => expect(err()).toBe('지금 비밀번호가 맞지 않습니다'));
    await waitFor(() => expect(document.activeElement).toBe(cur()));
    expect(allEmpty()).toBe(true);
    expect(sentOf(f, 'POST', '/api/v1/auth/password')[0]!.body).toEqual({ current: CUR, next: NEXT });
    expect(location()).toBe('/mypage');
  });

  it('[BH-mypage-043] 지금 비밀번호 틀림(지금 서버 소문자 wrong_password)도 같은 문구', async () => {
    await security((x) => {
      x.queue.password = [{ status: 400, body: { code: 'wrong_password', message: 'x' } }];
    });
    submit(CUR, NEXT, NEXT);
    await waitFor(() => expect(err()).toBe('지금 비밀번호가 맞지 않습니다'));
  });

  it('[BH-mypage-047] 성공 → 칸 비움 · 오류 지움 · 마지막 변경 오늘 · 나 다시 읽기 · 토스트, 비밀번호가 캐시 · 저장소에 없음', async () => {
    const { f, view } = await security();
    submit(CUR, 'short', 'short');
    expect(err()).not.toBe('');
    const mes = () => f.sent.filter((s) => s.url.endsWith('/api/v1/auth/me')).length;
    const before = mes();
    submit(CUR, NEXT, NEXT);
    await waitFor(() => expect(toastText()).toContain('비밀번호를 바꿨습니다 · 다른 기기의 세션은 다시 로그인해야 합니다'));
    expect(err()).toBe('');
    expect(allEmpty()).toBe(true);
    expect($('#sec-pwat')!.textContent).toBe('마지막 변경 2026-12-03 · 90일마다 바꿉니다');
    await waitFor(() => expect(mes()).toBeGreaterThan(before));
    const dump = JSON.stringify(view.queryClient.getQueryCache().getAll().map((q) => q.state)) + JSON.stringify({ ...localStorage, ...sessionStorage }) + document.body.innerHTML;
    expect(dump).not.toContain(NEXT);
    expect(dump).not.toContain(CUR);
  });

  it('401 → 세션 갈래(나를 다시 읽어 SessionGate가 로그인으로)', async () => {
    const { f } = await security((x) => {
      x.queue.password = [{ status: 401, body: { code: 'SESSION_REVOKED', message: 'x' } }];
    });
    // 서버 세션이 끝났다 — 나를 다시 읽으면 401
    f.me = null;
    submit(CUR, NEXT, NEXT);
    await waitFor(() => expect(location()).toMatch(/^\/login\?/));
  });
});

describe('임시 비밀번호 세션 — T-P1-08 SessionGate', () => {
  for (const path of ['/', '/mypage', '/settings']) {
    it(`[SC-51] 임시 비밀번호 사용자(tdatmp)는 ${path}에서 셸 없이 로그인 변경 단계로`, async () => {
      open(path, 'tdatmp');
      await waitFor(() => expect(location()).toBe(`/login?from=${encodeURIComponent(path)}`));
      expect(document.querySelector('.topbar')).toBeNull();
    });
  }
});
