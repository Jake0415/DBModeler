/**
 * 앱 뿌리 — 공급자(API · Query · 오늘) + 경로.
 * /login · /error 는 세션 없이, 나머지는 SessionGate(authGetMe) 뒤 셸 안에서 그린다.
 */
import type { ReactNode } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Navigate, Route, Routes } from 'react-router';
import type { ApiClient } from '@neodb/api-client';
import { ApiContext, TodayContext, localToday } from './context';
import { ErrorPage } from './pages/ErrorPage';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/home/HomePage';
import { MyPage } from './pages/mypage/MyPage';
import { ScreenPlaceholder } from './pages/Placeholders';
import { SettingsPage } from './pages/settings/SettingsPage';
import { SCREENS } from './screens';
import { SessionGate } from './session/SessionGate';

/** 내용을 채운 화면 — 나머지는 자리(ScreenPlaceholder) */
const PAGES: Readonly<Record<string, () => ReactNode>> = {
  '/': () => <HomePage />,
  '/mypage': () => <MyPage />,
  '/settings': () => <SettingsPage />,
};

export function AppProviders(props: { api: ApiClient; queryClient: QueryClient; today?: () => string; children: ReactNode }) {
  return (
    <ApiContext.Provider value={props.api}>
      <TodayContext.Provider value={props.today ?? (() => localToday())}>
        <QueryClientProvider client={props.queryClient}>{props.children}</QueryClientProvider>
      </TodayContext.Provider>
    </ApiContext.Provider>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/error" element={<ErrorPage />} />
      <Route element={<SessionGate />}>
        {SCREENS.map((s) => (
          <Route key={s.path} path={s.path} element={PAGES[s.path]?.() ?? <ScreenPlaceholder screen={s} />} />
        ))}
        <Route path="*" element={<Navigate to="/error?code=404" replace />} />
      </Route>
    </Routes>
  );
}
