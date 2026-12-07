// @vitest-environment jsdom
// 판 정보 꼬리 · 기관명 · 성공 토스트 표지 색(T-P1-26 — G6 보강 E2E가 찾은 불일치, D-027 결정 2)
// - BH-login-002 · BH-error-001: 목업 login.html 109줄 · error.html 49줄 ‘{제품} {버전} · build {빌드} · {환경}’
// - SC-00: 목업 app.js 3527줄 상단 바 span.org(기관명)
// - UIR-09: 목업 app.js 3722줄 성공 표지 = var(--success) 선 아이콘(흰색 아님)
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
  it('define이 없으면 기본값 — 제품 NeoDB · 빌드 dev · 환경 개발 · 기관명 한국데이터진흥원', () => {
    expect(resolveBuildInfo(undefined)).toEqual(BUILD_DEFAULTS);
    expect(BUILD_DEFAULTS).toMatchObject({ product: 'NeoDB', build: 'dev', env: '개발', org: '한국데이터진흥원' });
    expect(ORG_NAME).toBe(BUILD_INFO.org);
  });

  it('빌드 때 값이 있으면 그 값, 빈 값 · 공백은 기본값', () => {
    const b = resolveBuildInfo({ version: '1.2.3', build: ' a1b2c3d ', env: '', org: '  ' });
    expect(b).toEqual({ product: 'NeoDB', version: '1.2.3', build: 'a1b2c3d', env: '개발', org: '한국데이터진흥원' });
  });

  it('판 정보 꼬리 글 — 목업 PRODUCT 값이면 목업과 같은 글', () => {
    expect(versionLine({ product: 'NeoDB', version: '1.0.0', build: '20261117.a1b2c3', env: '운영', org: 'x' })).toBe('NeoDB 1.0.0 · build 20261117.a1b2c3 · 운영');
    expect(versionLine()).toMatch(LINE);
  });
});

describe('[BH-login-002] 로그인 화면 하단 판 정보 · 기관명', () => {
  it('#lg-foot에 판 정보 꼬리, 로고 옆 기관명은 ORG_NAME', async () => {
    renderApp('/login', fakeAuth(null).responder);
    expect(await screen.findByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
    const foot = document.querySelector<HTMLElement>('main.lg #lg-foot')!;
    expect(foot.classList.contains('foot')).toBe(true);
    expect(foot.textContent).toBe(versionLine());
    expect(foot.textContent).toMatch(LINE);
    expect(document.querySelector('main.lg .brand')!.textContent).toContain(ORG_NAME);
  });
});

describe('[BH-error-001] 오류 화면 하단 판 정보', () => {
  it.each([
    ['404', null],
    ['500', 'tmod'],
    ['logout', null],
    ['403', 'tmod'],
  ] as const)('code=%s — #err .foot에 판 정보 꼬리(셸 안 · 밖 모두)', async (code, who) => {
    renderApp(`/error?code=${code}`, fakeAuth(who ? meOf(who) : null).responder);
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    const foot = document.querySelector<HTMLElement>('#err .foot')!;
    expect(foot.textContent).toBe(versionLine());
    expect(foot.previousElementSibling!.classList.contains('acts')).toBe(true);
  });
});

describe('[SC-00] 상단 바 기관명', () => {
  it('로고 옆 span.org = ORG_NAME(목업 app.js 3527줄)', async () => {
    renderApp('/', fakeAuth(meOf('tadm')).responder);
    expect(await screen.findByRole('button', { name: '사용자 메뉴 · 시험 Admin' })).toBeTruthy();
    const org = document.querySelector<HTMLElement>('header.topbar > span.org')!;
    expect(org.textContent).toBe(ORG_NAME);
    expect(org.previousElementSibling!.classList.contains('brand')).toBe(true);
  });
});

describe('[UIR-09] 토스트 표지 아이콘 색', () => {
  const dir = resolve(process.cwd(), 'apps/web/src/styles') + '/';
  const css = ['neodb.css', 'shell.css', 'pages.css'].map((f) => readFileSync(dir + f, 'utf-8')).join('\n');
  function Fire({ type }: { type: ToastType }) {
    const show = useToast();
    useEffect(() => void show('복사했습니다', type), [show, type]);
    return null;
  }
  it.each(['success', 'info', 'danger'] as const)('%s — 표지 svg는 흰색이 아니라 표지 칸(.toast-mark)의 상태 색을 따른다', async (type) => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    try {
      render(createElement(ToastProvider, null, createElement(Fire, { type }), createElement(Toasts)));
      const svg = await screen.findByText('복사했습니다').then(() => document.querySelector<SVGElement>('.toast .toast-mark svg')!);
      const mark = svg.parentElement!;
      expect(mark.style.color).toBe({ success: 'var(--success)', info: 'var(--fg-3)', danger: 'var(--danger)' }[type]);
      const c = getComputedStyle(svg).color;
      expect(c).not.toBe('rgb(255, 255, 255)');
      expect(c).toBe(getComputedStyle(mark).color);
    } finally {
      style.remove();
    }
  });
});
