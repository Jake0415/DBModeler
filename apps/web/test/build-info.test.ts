// @vitest-environment jsdom
// 판 정보 꼬리 · 기관명 · 토스트 표지 색(T-P1-26 — G6 보강 E2E가 찾은 불일치, D-027 결정 2)
// - BH-login-002 · BH-error-001: 목업 login.html 109줄 · error.html 49줄 ‘{제품} {버전} · build {빌드} · {환경}’
// - SC-00: 목업 app.js 3527줄 상단 바 span.org(기관명)
// - UIR-09: 목업 app.js 3722 ~ 3723줄 종류별 표지 색 — 성공 var(--success) · 정보 var(--fg-3) · 오류 var(--danger)(경고 종류 없음)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createElement, useEffect } from 'react';
import { renderApp } from './render';
import { fakeAuth } from './authServer';
import { meOf } from './fixtures';
import { BUILD_DEFAULTS, BUILD_INFO, ORG_NAME, resolveBuildInfo, versionLine } from '../src/lib/buildInfo';
import { ToastProvider, Toasts, useToast, type ToastType } from '../src/shell/Toast';

const LINE = /^NeoDB \S+ · build \S+ · \S+$/;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('buildInfo 모듈', () => {
  it('[BH-login-002][BH-error-001] define이 없으면 기본값 — 제품 NeoDB · 빌드 dev · 환경 개발 · 기관명 한국데이터진흥원', () => {
    expect(resolveBuildInfo(undefined)).toEqual(BUILD_DEFAULTS);
    expect(BUILD_DEFAULTS).toMatchObject({ product: 'NeoDB', build: 'dev', env: '개발', org: '한국데이터진흥원' });
    expect(ORG_NAME).toBe(BUILD_INFO.org);
  });

  it('[BH-login-002][BH-error-001] 빌드 때 값이 있으면 그 값, 빈 값 · 공백은 기본값', () => {
    const b = resolveBuildInfo({ version: '1.2.3', build: ' a1b2c3d ', env: '', org: '  ' });
    expect(b).toEqual({ product: 'NeoDB', version: '1.2.3', build: 'a1b2c3d', env: '개발', org: '한국데이터진흥원' });
  });

  it('[BH-login-002][BH-error-001] 판 정보 꼬리 글 — 목업 PRODUCT 값이면 목업과 같은 글', () => {
    expect(versionLine({ product: 'NeoDB', version: '1.0.0', build: '20261117.a1b2c3', env: '운영', org: 'x' })).toBe('NeoDB 1.0.0 · build 20261117.a1b2c3 · 운영');
    expect(versionLine()).toMatch(LINE);
  });
});

describe('로그인 화면 하단 판 정보 · 기관명', () => {
  it('[BH-login-002] #lg-foot에 판 정보 꼬리, 로고 옆 기관명은 ORG_NAME', async () => {
    renderApp('/login', fakeAuth(null).responder);
    expect(await screen.findByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
    const foot = document.querySelector<HTMLElement>('main.lg #lg-foot')!;
    expect(foot.classList.contains('foot')).toBe(true);
    expect(foot.textContent).toBe(versionLine());
    expect(foot.textContent).toMatch(LINE);
    expect(document.querySelector('main.lg .brand')!.textContent).toContain(ORG_NAME);
  });
});

describe('오류 화면 하단 판 정보', () => {
  it.each([
    ['404', null],
    ['500', 'tmod'],
    ['logout', null],
    ['403', 'tmod'],
  ] as const)('[BH-error-001] code=%s — #err .foot에 판 정보 꼬리(셸 안 · 밖 모두)', async (code, who) => {
    renderApp(`/error?code=${code}`, fakeAuth(who ? meOf(who) : null).responder);
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    const foot = document.querySelector<HTMLElement>('#err .foot')!;
    expect(foot.textContent).toBe(versionLine());
    expect(foot.previousElementSibling!.classList.contains('acts')).toBe(true);
  });
});

describe('상단 바 기관명', () => {
  it('[SC-00] 로고 옆 span.org = ORG_NAME(목업 app.js 3527줄)', async () => {
    renderApp('/', fakeAuth(meOf('tadm')).responder);
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' })).toBeTruthy();
    const org = document.querySelector<HTMLElement>('header.topbar > span.org')!;
    expect(org.textContent).toBe(ORG_NAME);
    expect(org.previousElementSibling!.classList.contains('brand')).toBe(true);
  });
});

describe('토스트 표지 아이콘 색', () => {
  const root = process.cwd();
  const dir = resolve(root, 'apps/web/src/styles') + '/';
  const css = ['neodb.css', 'shell.css', 'pages.css'].map((f) => readFileSync(dir + f, 'utf-8')).join('\n');
  // 기준 = 목업 toast()의 종류별 색 표(app.js 3723줄 `const colors = { … }`)
  const mockJs = readFileSync(resolve(root, 'docs/ux/mockups/assets/app.js'), 'utf-8');
  const mockColors: Record<string, string> = Object.fromEntries(
    [...mockJs.match(/const colors = \{([^}]*)\};/)![1]!.matchAll(/(\w+):\s*'([^']+)'/g)].map((m) => [m[1]!, m[2]!]),
  );
  function Fire({ type }: { type: ToastType }) {
    const show = useToast();
    useEffect(() => void show('복사했습니다', type), [show, type]);
    return null;
  }
  async function markOf(type: ToastType) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    try {
      render(createElement(ToastProvider, null, createElement(Fire, { type }), createElement(Toasts)));
      await screen.findByText('복사했습니다');
      const svg = document.querySelector<SVGElement>('.toast .toast-mark svg')!;
      const mark = svg.parentElement!;
      return { declared: mark.style.color, svg: getComputedStyle(svg).color, mark: getComputedStyle(mark).color };
    } finally {
      style.remove();
    }
  }

  it('[UIR-09] 목업 색 표에 경고 종류가 없다 — 성공 · 정보 · 오류만(구현 ToastType과 같은 종류)', () => {
    expect(Object.keys(mockColors).filter((k) => k !== 'violet').sort()).toEqual(['danger', 'info', 'success']);
    expect(Object.values(mockColors)).not.toContain('var(--warning)');
  });

  it.each(['success', 'info', 'danger'] as const)('[UIR-09] %s — 표지 색이 목업 색 표와 같고, svg는 흰색이 아니라 그 색을 따른다', async (type) => {
    const m = await markOf(type);
    expect(m.declared).toBe(mockColors[type]);
    expect(m.svg).not.toBe('rgb(255, 255, 255)');
    expect(m.svg).toBe(m.mark);
  });

  it('[UIR-09] 종류별 색 회귀 — 성공만 var(--success), 정보 var(--fg-3) · 오류 var(--danger), 어느 종류도 경고 색이 아니다', async () => {
    const want = { success: 'var(--success)', info: 'var(--fg-3)', danger: 'var(--danger)' } as const;
    for (const type of ['success', 'info', 'danger'] as const) {
      const m = await markOf(type);
      expect(m.declared, type).toBe(want[type]);
      expect(m.declared, type).not.toBe('var(--warning)');
      cleanup();
    }
  });
});
