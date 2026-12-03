// 브라우저 진입점 — 같은 출처(/api는 개발 서버 프록시 · 운영 nginx)로 @neodb/api-client를 쓴다
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { createApiClient } from '@neodb/api-client';
import { AppProviders, AppRoutes } from './App';
import './styles/tokens.css';
import './styles/neodb.css';
import './styles/shell.css';
import './styles/pages.css';

const api = createApiClient();
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders api={api} queryClient={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  </StrictMode>,
);
