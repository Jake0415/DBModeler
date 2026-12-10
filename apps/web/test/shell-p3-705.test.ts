// @vitest-environment jsdom
/**
 * T-P3-705 셸 나머지 — 공용 설정(한 글자 단축키 · 테마 · 표 밀도 · 본 제품 버전) · 토스트 주소 재검사(F-652) · 토스트 타이머(F-653) · 다른 탭 알림 판정.
 * 화면 동작은 e2e/behaviors/shell.spec.ts(행 태그)가 확인하고, 여기서는 셸 모듈의 판정만 본다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { FlashFromNav, ToastProvider, Toasts, appPath, flashState } from '../src/shell/Toast';
import {
  SINGLE_KEYS_KEY,
  applyDensity,
  applyTheme,
  readDensity,
  readSeenVersion,
  readSingleKeys,
  readTheme,
  saveDensity,
  saveSeenVersion,
  saveSingleKeys,
  saveTheme,
} from '../src/shell/prefs';
import { isStateWrite } from '../src/shell/crossTab';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('한 글자 단축키 설정 — 저장 키 하나(F-675 · BH-model-228)', () => {
  // TP3705-01 — 결재함(apprRules singleKeysOn, T-P3-018)이 아직 옛 키를 읽는다. 018이 새 키로 바꿀 때까지 옛 키를 지우지 않고 새 키와 같게 둔다
  it('[F-675] 기본은 켬, 끄고 켜면 새 키와 옛 키(dbm-single-keys)에 같은 값을 쓴다', () => {
    expect(readSingleKeys()).toBe(true);
    saveSingleKeys(false);
    expect(SINGLE_KEYS_KEY).toBe('neodb-single-keys');
    expect(localStorage.getItem('neodb-single-keys')).toBe('0');
    expect(localStorage.getItem('dbm-single-keys')).toBe('0');
    expect(readSingleKeys()).toBe(false);
    saveSingleKeys(true);
    expect(localStorage.getItem('neodb-single-keys')).toBe('1');
    expect(localStorage.getItem('dbm-single-keys')).toBe('1');
  });
  it('[F-675][TP3705-01] 옛 키 0만 있으면 새 키로 이어받고 옛 키는 0 그대로 둔다(결재함 단축키가 다시 켜지지 않음)', () => {
    localStorage.setItem('dbm-single-keys', '0');
    expect(readSingleKeys()).toBe(false);
    expect(localStorage.getItem('neodb-single-keys')).toBe('0');
    expect(localStorage.getItem('dbm-single-keys')).toBe('0');
    expect(readSingleKeys()).toBe(false);
  });
  it('[F-675] 새 키가 있으면 새 키가 우선이고 옛 키를 새 키 값에 맞춘다', () => {
    localStorage.setItem('dbm-single-keys', '0');
    localStorage.setItem('neodb-single-keys', '1');
    expect(readSingleKeys()).toBe(true);
    expect(localStorage.getItem('dbm-single-keys')).toBe('1');
    localStorage.removeItem('dbm-single-keys');
    localStorage.setItem('neodb-single-keys', '0');
    expect(readSingleKeys()).toBe(false);
    expect(localStorage.getItem('dbm-single-keys')).toBe('0');
  });
});

describe('테마 · 표 밀도 · 본 버전(BH-_shell-042 · 077 · 040)', () => {
  it('[BH-_shell-042] 테마 기본은 라이트, 고르면 저장하고 문서에 data-theme을 단다(시스템은 OS 설정을 따른다)', () => {
    expect(readTheme()).toBe('light');
    saveTheme('dark');
    expect(readTheme()).toBe('dark');
    applyTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    applyTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    applyTheme('system');
    expect(['light', 'dark']).toContain(document.documentElement.dataset.theme);
    localStorage.setItem('neodb-theme', '<x>');
    expect(readTheme()).toBe('light');
  });
  it('[BH-_shell-077] 표 밀도 기본은 default, 저장 값만(compact · default · comfy) 문서 data-density로', () => {
    expect(readDensity()).toBe('default');
    saveDensity('compact');
    expect(readDensity()).toBe('compact');
    applyDensity('compact');
    expect(document.documentElement.dataset.density).toBe('compact');
    localStorage.setItem('neodb-density', 'huge');
    expect(readDensity()).toBe('default');
  });
  it('[BH-_shell-040] 본 제품 버전은 사용자별로 저장한다', () => {
    expect(readSeenVersion('u1')).toBe('');
    saveSeenVersion('u1', '1.2.3');
    expect(readSeenVersion('u1')).toBe('1.2.3');
    expect(readSeenVersion('u2')).toBe('');
  });
});

describe('토스트 이동 주소 재검사(F-652 — returnTo.ts 검사 재사용)', () => {
  it('[F-652] 인코딩으로 숨긴 프로토콜 상대 · 역슬래시 · 제어 문자 주소는 버린다', () => {
    expect(appPath('/%2F%2Fevil.example')).toBeNull();
    expect(appPath('/%5Cevil.example')).toBeNull();
    expect(appPath('/a%0Ab')).toBeNull();
    expect(appPath('/.//evil.example')).toBeNull();
    expect(appPath('//evil.example')).toBeNull();
    expect(appPath('javascript:alert(1)')).toBeNull();
  });
  it('[F-652] 앱 경로는 정규화한 주소 그대로', () => {
    expect(appPath('/mypage#recovery')).toBe('/mypage#recovery');
    expect(appPath('/model?area=A1')).toBe('/model?area=A1');
  });
});

function mount(state: unknown) {
  const Shell = () => createElement(ToastProvider, null, createElement(FlashFromNav), createElement(Toasts));
  const router = createMemoryRouter([{ path: '/', element: createElement(Shell) }, { path: '/mypage', element: createElement(Shell) }], { initialEntries: [{ pathname: '/', state }] });
  return render(createElement(RouterProvider, { router }));
}
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('토스트 타이머 — 포인터 · 초점 둘 다 벗어났을 때만 다시 센다(F-653)', () => {
  it('[F-653][BH-_shell-064] 포인터 · 초점이 겹친 뒤 포인터만 나가면 멈춘 채, 초점까지 나가면 남은 시간 뒤 닫힌다', () => {
    vi.useFakeTimers();
    mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to: '/mypage#recovery' }));
    const t = $('#toasts .toast')!;
    const b = t.querySelector('button')!;
    tick(1000);
    fireEvent.mouseEnter(t);
    fireEvent.focus(b);
    fireEvent.mouseLeave(t);
    tick(20000);
    expect($('#toasts .toast'), '초점이 남아 있는 동안은 닫히지 않는다').toBeTruthy();
    fireEvent.blur(b);
    tick(10900);
    expect($('#toasts .toast')).toBeTruthy();
    tick(200);
    expect($('#toasts .toast')).toBeNull();
  });
  it('[F-653] 들어오고 나가기를 되풀이해도 타이머는 하나 — 남은 시간이 두 번 줄지 않는다', () => {
    vi.useFakeTimers();
    mount(flashState('보관했습니다', 'info', undefined, { label: '복구 사본 보기', to: '/mypage#recovery' }));
    const t = $('#toasts .toast')!;
    const b = t.querySelector('button')!;
    tick(2000);
    fireEvent.focus(b);
    fireEvent.mouseLeave(t); // 포인터는 들어온 적 없음 — 재개하면 안 된다
    tick(15000);
    expect($('#toasts .toast')).toBeTruthy();
    fireEvent.mouseEnter(t);
    fireEvent.blur(b);
    fireEvent.mouseLeave(t);
    fireEvent.mouseLeave(t);
    tick(9900);
    expect($('#toasts .toast')).toBeTruthy();
    tick(200);
    expect($('#toasts .toast')).toBeNull();
  });
});

describe('다른 탭 알림 — 상태를 바꾼 쓰기만(BH-_shell-063)', () => {
  it('[BH-_shell-063] 성공한 쓰기(POST · PUT · PATCH · DELETE)만 알리고, 읽기 · 인증 · 검사 · 미리보기 · 실패는 알리지 않는다', () => {
    expect(isStateWrite('POST', '/api/v1/approvals/REQ-1/approve', 200)).toBe(true);
    expect(isStateWrite('PATCH', 'http://x/api/v1/dictionary/items/1', 204)).toBe(true);
    expect(isStateWrite('GET', '/api/v1/approvals', 200)).toBe(false);
    expect(isStateWrite('POST', '/api/v1/auth/login', 200)).toBe(false);
    expect(isStateWrite('POST', '/api/v1/approvals/REQ-1/approve', 409)).toBe(false);
    expect(isStateWrite('POST', '/api/v1/std-align/preview', 200)).toBe(false);
    expect(isStateWrite('POST', '/api/v1/dictionary/check', 200)).toBe(false);
    // TP3705-03 — 저장 없는 명명 미리보기(catalog.controller previewNaming) · 내려받기는 상태 변경이 아니다
    expect(isStateWrite('POST', '/api/v1/systems/SYS1/naming-preview', 200)).toBe(false);
    expect(isStateWrite('POST', '/api/v1/areas/A1/ddl/download', 200)).toBe(false);
    // 엑셀 업로드 성공(modelImportsUpload)은 상태 변경이다
    expect(isStateWrite('POST', '/api/v1/systems/SYS1/model-imports', 201)).toBe(true);
  });
});
