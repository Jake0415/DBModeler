// @vitest-environment jsdom
// 마이페이지 › 프로필 연락처 · 표시 이름 저장 · 보안 접속 중인 세션 · 최근 로그인(T-P4-203b · F-1441 · F-1442) — 서버 API 연결.
// 목업 mypage.html 39 ~ 43(기본 정보 · 연락처 · 표시 이름) · 87 ~ 92(세션 · 최근 로그인) · 171 ~ 186(PROF_CHECK · saveProfile) · 224 ~ 283줄(저장 막대).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderApp, type Responder } from './render';
import { meOf } from './fixtures';
import { fakeIam } from './iamServer';
import { fakeMy, myCalls, type FakeMy } from './myServer';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const type = (el: Element | null, v: string) => fireEvent.change(el!, { target: { value: v } });
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');

/** 알림 설정도 함께 쓰는 가짜 서버(저장 막대 시험) */
function open(path = '/mypage', setup?: (m: FakeMy) => void, hold?: { get?: Promise<void>; put?: Promise<void> }) {
  const me = meOf('tmodin');
  const f = fakeIam(me, []);
  const my = fakeMy(me, f.responder, setup);
  const np = { prefs: { rev: 1, appOff: [] as string[], mailOff: [] as string[] }, puts: 0 };
  const responder: Responder = async (url, init) => {
    // 시험이 응답을 붙잡아 두는 동안(저장 응답 대기 · 프로필 읽는 중) 화면을 본다
    if (new URL(url, 'http://x').pathname === '/api/v1/me/profile') await (init.method === 'PUT' ? hold?.put : hold?.get);
    if (url.endsWith('/notify-prefs') && init.method === 'PUT') {
      np.puts++;
      np.prefs = { rev: np.prefs.rev + 1, ...(JSON.parse(String(init.body)) as { appOff: string[]; mailOff: string[] }) };
      return { status: 200, body: np.prefs };
    }
    if (url.endsWith('/notify-prefs')) return { status: 200, body: np.prefs };
    return my.responder(url, init);
  };
  renderApp(path, responder);
  return { my, np, me };
}
const loaded = async () => {
  await waitFor(() => expect($<HTMLInputElement>('#p-mail')!.value).not.toBe(''));
  return { disp: $<HTMLInputElement>('#p-disp')!, phone: $<HTMLInputElement>('#p-phone')!, mail: $<HTMLInputElement>('#p-mail')! };
};

describe('[BH-mypage-003][BH-mypage-010] 기본 정보 · 표시 이름 — 서버 값', () => {
  it('[BH-mypage-003] 회사명 = 내 계정 company(읽기 전용) · [BH-mypage-010] 표시 이름 = 저장값 · 칸은 바꿀 수 있음(흐리게 · 이유 없음)', async () => {
    open('/mypage', (m) => {
      m.profile = { ...m.profile, dispName: '김모델' };
    });
    await waitFor(() => expect($<HTMLInputElement>('#p-company')!.value).toBe('한국데이터진흥원'));
    expect($<HTMLInputElement>('#p-company')!.readOnly).toBe(true);
    const f = await loaded();
    expect(f.disp.value).toBe('김모델');
    expect(f.phone.value).toBe('010-1234-5678');
    for (const el of [f.disp, f.phone, f.mail]) {
      expect(el.disabled).toBe(false);
      expect(el.getAttribute('aria-disabled')).toBeNull();
    }
    expect($('#p-contact-why')).toBeNull();
    // F-1442 — 목업 안내 그대로
    expect(document.body.textContent).toContain('아래 [저장]을 누르면 바로 적용되고 감사 로그에 남습니다.');
    expect(document.body.textContent).toContain('결재 알림 메일이 이 주소로 갑니다.');
  });
});

describe('[BH-mypage-004 ~ 009] 연락처 · 표시 이름 검사', () => {
  it('[BH-mypage-004] 전화번호 — 숫자만(최대 11자리) + 하이픈, 02는 2자리 지역번호', async () => {
    open();
    const f = await loaded();
    type(f.phone, '0101234567899');
    expect(f.phone.value).toBe('010-1234-5678');
    type(f.phone, '02 1234 567');
    expect(f.phone.value).toBe('02-123-4567');
  });

  it('[BH-mypage-005][BH-mypage-006][BH-mypage-008][BH-mypage-058] [저장] 때 오류 — 칸 아래 문구 · aria-invalid · 첫 오류 칸 초점 · 토스트 N건 · 아무것도 저장하지 않음(알림 설정도)', async () => {
    const { my, np } = open('/mypage#notify');
    fireEvent.click(await screen.findByRole('checkbox', { name: '참조 앱 알림' }));
    fireEvent.click(screen.getByRole('tab', { name: '프로필' }));
    const f = await loaded();
    type(f.disp, '  ');
    type(f.phone, '010-12');
    type(f.mail, 'not-mail');
    fireEvent.click(screen.getByRole('tab', { name: /^알림 설정/ }));
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(toastText()).toContain('저장하지 않았습니다 — 프로필의 오류 3건을 고쳐 주세요'));
    // 프로필 탭을 열고 첫 오류 칸(표시 이름)에 초점
    await waitFor(() => expect(screen.getByRole('tab', { name: /^프로필/ }).getAttribute('aria-selected')).toBe('true'));
    const g = await loaded();
    await waitFor(() => expect(document.activeElement).toBe(g.disp));
    expect($('#p-disp-e')!.textContent).toBe('표시 이름을 입력하세요');
    expect($('#p-phone-e')!.textContent).toBe('전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)');
    expect($('#p-mail-e')!.textContent).toBe('이메일 형식이 맞지 않습니다');
    for (const [el, id] of [[g.disp, 'p-disp-e'], [g.phone, 'p-phone-e'], [g.mail, 'p-mail-e']] as const) {
      expect(el.getAttribute('aria-invalid')).toBe('true');
      expect(el.getAttribute('aria-describedby')).toBe(id);
    }
    expect(myCalls(my, 'PUT', '/api/v1/me/profile')).toHaveLength(0);
    expect(np.puts).toBe(0);
  });

  it('[BH-mypage-009] 오류가 보이는 칸을 고치면 바로 다시 검사 — 고친 오류는 사라짐', async () => {
    open();
    const f = await loaded();
    type(f.phone, '010-12');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#p-phone-e')!.textContent).not.toBe(''));
    type(f.phone, '01098765432');
    expect($('#p-phone-e')!.textContent).toBe('');
    expect(f.phone.getAttribute('aria-invalid')).toBeNull();
  });

  it('[BH-mypage-007] 다른 사용자가 쓰는 이메일(대소문자 무시) — 중복 검사 API로 막고 저장하지 않음 · 다른 값으로 고치면 사라짐', async () => {
    const { my } = open();
    const f = await loaded();
    type(f.mail, 'Taken@Example.go.kr');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#p-mail-e')!.textContent).toBe('다른 사용자가 쓰는 이메일입니다'));
    expect(toastText()).toContain('저장하지 않았습니다 — 프로필의 오류 1건을 고쳐 주세요');
    expect(myCalls(my, 'GET', '/api/v1/me/profile/mail-check')[0]!.query.mail).toBe('taken@example.go.kr');
    expect(myCalls(my, 'PUT', '/api/v1/me/profile')).toHaveLength(0);
    expect(document.activeElement).toBe(f.mail);
    type(f.mail, 'Taken@Example.go.k');
    expect($('#p-mail-e')!.textContent).toBe('');
  });

  it('[BH-mypage-007] 검사 뒤 그사이 다른 사람이 같은 메일을 쓰면(PUT 409) 같은 칸 오류 · 저장 안 함', async () => {
    const { my } = open('/mypage', (m) => {
      m.queue['mail-check'] = [{ status: 200, body: { mail: 'race@example.go.kr', taken: false } }];
      m.otherMails.push('race@example.go.kr');
    });
    const f = await loaded();
    type(f.mail, 'race@example.go.kr');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#p-mail-e')!.textContent).toBe('다른 사용자가 쓰는 이메일입니다'));
    expect(toastText()).toContain('저장하지 않았습니다 — 프로필의 오류 1건을 고쳐 주세요');
    expect(my.profile.rev).toBe(1);
  });
});

describe('[BH-mypage-059][BH-mypage-060] 저장 — 서버 저장 · 감사는 서버', () => {
  it('[BH-mypage-060] 연락처 · 표시 이름 저장 — If-Match · 본문 · 토스트 ‘표시 이름 ‘…’ · 연락처 · 알림 설정’ · 저장값(공백 · 소문자) 화면 반영', async () => {
    const { my, np } = open();
    const f = await loaded();
    type(f.disp, ' 김모델 ');
    type(f.phone, '0212345678');
    type(f.mail, ' New.Me@Example.go.kr ');
    expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 3건 · 프로필');
    fireEvent.click(screen.getByRole('tab', { name: '알림 설정' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: '참조 앱 알림' }));
    expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 4건 · 프로필, 알림 설정');
    // 변경 보기 — 탭 · 항목 · 이전 → 새 값
    fireEvent.click($('#sb-diff')!);
    const items = [...document.querySelectorAll('#sb-pop li')].map((li) => li.textContent);
    expect(items).toEqual([
      '프로필 · 연락처 · 전화번호 010-1234-5678 → 02-1234-5678',
      // type=email 칸은 브라우저가 앞뒤 공백을 지운 값을 준다(값 정리 규칙)
      '프로필 · 연락처 · 이메일 tmodin@example.go.kr → New.Me@Example.go.kr',
      '프로필 · 표시 이름 시험 모델러(내부) →  김모델 ',
      '알림 설정 · 알림 받기 · 참조 앱 알림 켬 → 끔',
    ]);
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(toastText()).toContain('저장했습니다 — 표시 이름 ‘김모델’ · 연락처 · 알림 설정'));
    const put = myCalls(my, 'PUT', '/api/v1/me/profile')[0]!;
    expect(put.headers['if-match']).toBe('1');
    expect(put.body).toEqual({ dispName: '김모델', phone: '02-1234-5678', mail: 'new.me@example.go.kr' });
    expect(np.puts).toBe(1);
    await waitFor(() => expect($('#sb-msg')!.textContent).toMatch(/^저장됨 · \d\d:\d\d$/));
    fireEvent.click(screen.getByRole('tab', { name: '프로필' }));
    const g = await loaded();
    expect([g.disp.value, g.phone.value, g.mail.value]).toEqual(['김모델', '02-1234-5678', 'new.me@example.go.kr']);
  });

  it('[BH-mypage-057] 되돌리기 — 프로필 값 · 오류 표시 지움', async () => {
    open();
    const f = await loaded();
    type(f.phone, '010-12');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#p-phone-e')!.textContent).not.toBe(''));
    fireEvent.click($('#sb-revert')!);
    expect(toastText()).toContain('마지막 저장값으로 되돌렸습니다');
    expect(f.phone.value).toBe('010-1234-5678');
    expect($('#p-phone-e')!.textContent).toBe('');
    expect($('#setbar')!.classList.contains('show')).toBe(false);
  });

  it('저장이 다른 곳에서 먼저 바뀌어 409(rev)면 서버 문구 · 다시 읽기', async () => {
    const { my } = open('/mypage', (m) => {
      m.queue['profile-set'] = [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 곳에서 바뀌었습니다' } }];
    });
    const f = await loaded();
    type(f.disp, '다른 이름');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(toastText().some((t) => t.includes('그사이 다른 곳에서 바뀌었습니다'))).toBe(true));
    await waitFor(() => expect(myCalls(my, 'GET', '/api/v1/me/profile').length).toBeGreaterThan(1));
  });
});

describe('[BH-mypage-048 ~ 050] 보안 — 접속 중인 세션 · 최근 로그인(F-1442)', () => {
  it('[BH-mypage-048] 세션 표 — 기기 · 브라우저 · IP · 마지막 활동, 이 기기는 ‘이 기기’ 배지 · 로그아웃 버튼 없음', async () => {
    open('/mypage#security');
    const t = await screen.findByRole('table', { name: '접속 중인 세션' });
    const rows = within(t).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('Windows · Chrome');
    expect(within(rows[0]!).getByText('이 기기').className).toBe('badge b-success');
    expect(rows[0]!.textContent).toContain('방금');
    expect(within(rows[0]!).queryByRole('button')).toBeNull();
    expect(rows[1]!.textContent).toContain('10.12.7.18');
    expect(rows[1]!.querySelectorAll('td')[2]!.textContent).toMatch(/^\d\d\/\d\d \d\d:\d\d$/);
    expect(document.body.textContent).toContain('[로그아웃]을 누르면 그 기기의 세션이 바로 끝납니다.');
  });

  it('[BH-mypage-049] 다른 세션 [로그아웃] → 행이 사라지고 토스트 ‘{기기} 세션을 로그아웃했습니다 — 그 기기는 다시 로그인해야 합니다’', async () => {
    const { my } = open('/mypage#security');
    const btn = await screen.findByRole('button', { name: 'Windows · Edge 세션 로그아웃 — 바로 적용' });
    fireEvent.click(btn);
    await waitFor(() => expect(toastText()).toContain('Windows · Edge 세션을 로그아웃했습니다 — 그 기기는 다시 로그인해야 합니다'));
    expect(myCalls(my, 'POST', '/api/v1/me/sessions/end')[0]!.query.sessionId).toBe('s-edge');
    const t = screen.getByRole('table', { name: '접속 중인 세션' });
    await waitFor(() => expect(within(t).getAllByRole('row')).toHaveLength(2));
    expect(t.textContent).not.toContain('Windows · Edge');
  });

  it('[BH-mypage-049] 이미 끝난 세션(404)이면 서버 문구 · 목록 다시 읽기', async () => {
    const { my } = open('/mypage#security', (m) => {
      m.queue['session-end'] = [{ status: 404, body: { code: 'NOT_FOUND', message: '요청을 처리하지 않았습니다. 찾을 수 없습니다' } }];
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Windows · Edge 세션 로그아웃 — 바로 적용' }));
    await waitFor(() => expect(toastText().some((t) => t.includes('찾을 수 없습니다'))).toBe(true));
    await waitFor(() => expect(myCalls(my, 'GET', '/api/v1/me/sessions').length).toBeGreaterThan(1));
  });

  it('[BH-mypage-050] 최근 로그인 — 일시 · IP · 결과(성공 · 실패)', async () => {
    open('/mypage#security');
    const box = await screen.findByTestId('sec-logins');
    await waitFor(() => expect(box.querySelectorAll('div')).toHaveLength(2));
    const lines = [...box.querySelectorAll('div')].map((d) => d.textContent);
    expect(lines[0]).toMatch(/^\d\d\/\d\d \d\d:\d\d · 10\.12\.3\.41 · 성공$/);
    expect(lines[1]).toMatch(/ · 실패$/);
  });
});

describe('G6 전 보강 — 저장 대기 중 입력 · 중복 메일 재확인 · 읽는 중 / 실패(F-1487 · F-1488 · F-1489)', () => {
  const gate = () => {
    let go!: () => void;
    const p = new Promise<void>((r) => { go = r; });
    return { p, go };
  };

  it('[F-1487] 저장 응답을 기다리는 동안 고친 내용은 성공 뒤에도 남는다 — 요청에 실린 변경만 지움', async () => {
    const g = gate();
    const { my } = open('/mypage', undefined, { put: g.p });
    const f = await loaded();
    type(f.disp, '새 이름');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#sb-save')!.getAttribute('aria-busy')).toBe('true'));
    // 응답 대기 중 — 같은 칸을 더 고치고 다른 칸도 고친다
    type(f.disp, '새 이름 둘');
    type(f.phone, '0311112222');
    g.go();
    await waitFor(() => expect(toastText()).toContain('저장했습니다 — 표시 이름 ‘새 이름’ · 연락처'));
    expect(myCalls(my, 'PUT', '/api/v1/me/profile')[0]!.body).toEqual({ dispName: '새 이름', phone: '010-1234-5678', mail: 'tmodin@example.go.kr' });
    await waitFor(() => expect($('#sb-save')!.getAttribute('aria-busy')).toBeNull());
    expect([f.disp.value, f.phone.value]).toEqual(['새 이름 둘', '031-111-2222']);
    expect($('#sb-msg')!.textContent).toBe('저장하지 않은 변경 2건 · 프로필');
    fireEvent.click($('#sb-diff')!);
    expect([...document.querySelectorAll('#sb-pop li')].map((li) => li.textContent)).toEqual([
      '프로필 · 연락처 · 전화번호 010-1234-5678 → 031-111-2222',
      '프로필 · 표시 이름 새 이름 → 새 이름 둘',
    ]);
  });

  it('[F-1488] 중복이던 주소를 상대가 바꾼 뒤 다시 저장하면 — 서버에 다시 물어 저장된다(다시 열 필요 없음)', async () => {
    const { my } = open();
    const f = await loaded();
    type(f.mail, 'taken@example.go.kr');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#p-mail-e')!.textContent).toBe('다른 사용자가 쓰는 이메일입니다'));
    // 상대가 그 주소를 바꿨다
    my.otherMails.splice(0);
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(toastText()).toContain('저장했습니다 — 표시 이름 ‘시험 모델러(내부)’ · 연락처'));
    expect(myCalls(my, 'GET', '/api/v1/me/profile/mail-check').map((c) => c.query.mail)).toEqual(['taken@example.go.kr', 'taken@example.go.kr']);
    expect(myCalls(my, 'PUT', '/api/v1/me/profile')).toHaveLength(1);
    expect(my.profile.mail).toBe('taken@example.go.kr');
    expect($('#p-mail-e')!.textContent).toBe('');
  });

  it('[F-1488] 다시 물어도 여전히 쓰는 주소면 오류 그대로 · 저장 안 함', async () => {
    const { my } = open();
    const f = await loaded();
    type(f.mail, 'taken@example.go.kr');
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect($('#p-mail-e')!.textContent).toBe('다른 사용자가 쓰는 이메일입니다'));
    fireEvent.click($('#sb-save')!);
    await waitFor(() => expect(myCalls(my, 'GET', '/api/v1/me/profile/mail-check')).toHaveLength(2));
    await waitFor(() => expect($('#sb-save')!.getAttribute('aria-busy')).toBeNull());
    expect($('#p-mail-e')!.textContent).toBe('다른 사용자가 쓰는 이메일입니다');
    expect(myCalls(my, 'PUT', '/api/v1/me/profile')).toHaveLength(0);
  });

  const reasonOf = (el: HTMLElement) => (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `(없음 ${id})`).join(' | ');

  it('[F-1489] 읽는 중 — 세 칸 모두 읽기 전용 · aria-busy · 칸마다 ‘불러오는 중…’ 이유 연결 → 다 읽으면 이유 없음', async () => {
    const g = gate();
    open('/mypage', undefined, { get: g.p });
    const d = await screen.findByLabelText<HTMLInputElement>('표시 이름');
    for (const l of ['전화번호', '이메일', '표시 이름']) {
      const el = screen.getByLabelText<HTMLInputElement>(l);
      expect(el.readOnly, l).toBe(true);
      expect(el.getAttribute('aria-busy'), l).toBe('true');
      expect(reasonOf(el), l).toBe('불러오는 중…');
    }
    g.go();
    await waitFor(() => expect(d.value).toBe('시험 모델러(내부)'));
    for (const l of ['전화번호', '이메일', '표시 이름']) {
      const el = screen.getByLabelText<HTMLInputElement>(l);
      expect([el.readOnly, el.getAttribute('aria-busy'), el.getAttribute('aria-describedby')], l).toEqual([false, null, null]);
    }
    expect($('#p-contact-why')).toBeNull();
    expect($('#p-disp-why')).toBeNull();
  });

  it('[F-1489] 읽기 실패 — 로딩 표시 없음 · 세 칸 읽기 전용 · 칸마다 실패 이유(공통 실패 문구) 연결', async () => {
    open('/mypage', (m) => {
      m.queue['profile'] = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '서버 오류' } }];
    });
    await waitFor(() => expect($('#p-contact-why')?.textContent ?? '').toMatch(/^연락처를 불러오지 못했습니다\. /));
    const why = $('#p-contact-why')!.textContent!;
    expect($('#p-contact-why')!.getAttribute('role')).toBe('alert');
    expect($('#p-disp-why')!.textContent).toBe(why.replace(/^연락처를/, '표시 이름을'));
    for (const l of ['전화번호', '이메일', '표시 이름']) {
      const el = screen.getByLabelText<HTMLInputElement>(l);
      expect(el.readOnly, l).toBe(true);
      expect(el.getAttribute('aria-busy'), l).toBeNull();
      expect(reasonOf(el), l).toBe(l === '표시 이름' ? $('#p-disp-why')!.textContent : why);
    }
  });
});
