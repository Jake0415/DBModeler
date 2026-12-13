// @vitest-environment jsdom
// [TP4107-R05] 날짜 경계 나누기 — 공용 오늘(useToday: 권한 · 계정 사용 기한 · 그 밖)은 브라우저 시간대 날짜(서버 세션 판정 session.service와 같은 쪽),
// 한국 시간(KST) 날짜는 결재 머문 일 · 기한(SLA) · 기관 집계 계산에만(useApprToday — rules appr-stats dayNo와 같은 경계, F-1400).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient } from '@tanstack/react-query';
import { createApiClient } from '@neodb/api-client';
import { AppProviders } from '../src/App';
import { MeContext, localToday, orgToday, useApprToday, useToday } from '../src/context';
import { RequirePerm } from '../src/session/RequirePerm';
import { docAge, docLate } from '../src/pages/approvals/apprRules';
import { meOf } from './fixtures';

const prevTz = process.env.TZ;
beforeEach(() => {
  process.env.TZ = 'UTC'; // 브라우저 · 서버 모두 UTC인 환경
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-13T15:30:00.000Z')); // KST로는 이미 12-14 00:30
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  if (prevTz === undefined) delete process.env.TZ;
  else process.env.TZ = prevTz;
});

const providers = (children: ReturnType<typeof createElement>) => createElement(AppProviders, { api: createApiClient(), queryClient: new QueryClient(), children });

describe('[TP4107-R05] 공용 오늘은 브라우저 시간대 · 결재 날짜만 KST', () => {
  it('시험 환경이 UTC다(전제)', () => {
    expect(new Date().getTimezoneOffset()).toBe(0);
    expect(localToday()).toBe('2026-12-13');
    expect(orgToday()).toBe('2026-12-14');
  });

  it('사용 기한이 오늘(12-13)인 계정은 15:30 UTC에도 사전 진입 가능(RequirePerm — 서버 세션도 유효)', () => {
    const me = { ...meOf('tmod'), until: '2026-12-13' };
    render(
      providers(
        createElement(
          MeContext.Provider,
          { value: me },
          createElement(
            MemoryRouter,
            { initialEntries: ['/dictionary'] },
            createElement(
              Routes,
              null,
              createElement(Route, { path: '/dictionary', element: createElement(RequirePerm, { perm: 'dict.view', need: '사전 조회', what: '표준 사전', children: '사전 화면' }) }),
              createElement(Route, { path: '/error', element: '403 화면' }),
            ),
          ),
        ),
      ),
    );
    expect(screen.queryByText('사전 화면')).not.toBeNull();
    expect(screen.queryByText('403 화면')).toBeNull();
  });

  it('기본값 — useToday = 브라우저 날짜(12-13), useApprToday = KST 날짜(12-14)', () => {
    const seen: string[] = [];
    const Probe = () => {
      seen.push(useToday(), useApprToday());
      return null;
    };
    render(providers(createElement(Probe)));
    expect(seen).toEqual(['2026-12-13', '2026-12-14']);
  });

  it('결재 머문 일은 KST 경계 유지 — KST 12-11 00:30(UTC 12-10 15:30) 단계 진입 → KST 오늘 12-14에 3일 · 넘김', () => {
    const d = { step: 'final' as const, createdAt: '2026-12-01T00:00:00.000Z', stepAt: '2026-12-10T15:30:00.000Z' };
    expect(docAge(d, orgToday())).toBe(3);
    expect(docLate(d, orgToday())).toBe(true);
  });

  it('시험이 오늘을 정해 주면(today만) 결재 날짜도 그 값 — apprToday를 따로 주면 그 값', () => {
    const seen: string[] = [];
    const Probe = () => {
      seen.push(useToday(), useApprToday());
      return null;
    };
    render(createElement(AppProviders, { api: createApiClient(), queryClient: new QueryClient(), today: () => '2026-12-03', children: createElement(Probe) }));
    cleanup();
    render(createElement(AppProviders, { api: createApiClient(), queryClient: new QueryClient(), today: () => '2026-12-03', apprToday: () => '2026-12-04', children: createElement(Probe) }));
    expect(seen).toEqual(['2026-12-03', '2026-12-03', '2026-12-03', '2026-12-04']);
  });
});
