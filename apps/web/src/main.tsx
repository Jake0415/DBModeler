// 브라우저 진입점 — 같은 출처(/api는 개발 서버 프록시 · 운영 nginx)로 @neodb/api-client를 쓴다
// 라우터는 데이터 라우터(createBrowserRouter) — 화면이 useBlocker로 뒤로 · 앞으로 · 링크 이동을 막을 수 있게(TP109-04). 경로 표는 AppRoutes 한 곳
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient } from '@tanstack/react-query';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders, AppRoutes } from './App';
import { apiCheckpointPort } from './pages/model/history/apiCheckpointPort';
import { installCheckpointPort } from './pages/model/history/checkpointPort';
import './styles/tokens.css';
import './styles/neodb.css';
import './styles/shell.css';
import './styles/pages.css';

const api = createApiClient();
// 작업본 기록(406kb API) — 포트가 있으면 모델 화면이 더 보기 › 작업본 기록 · 패널 탭을 보인다(T-P2-406r2 · D-051)
installCheckpointPort(apiCheckpointPort(api));
const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }]);
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders api={api} queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
