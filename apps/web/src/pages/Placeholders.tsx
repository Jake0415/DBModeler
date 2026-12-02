/**
 * 화면 자리 — 셸 작업(T-P1-07)에서는 페이지 헤더(제목)만. 내용은 화면마다 뒤 작업이 채운다.
 * 로그인(SC-56) · 오류(SC-57) 화면 자체는 T-P1-08 — 지금은 상품 셸 없는 빈 자리 + 경로만(목업도 로그인 · 로그아웃에는 셸이 없다, app.js 3510줄).
 */
import { useSearchParams } from 'react-router';
import type { Screen } from '../screens';

export function ScreenPlaceholder({ screen }: { screen: Screen }) {
  return (
    <>
      <div className="page-header">
        <h1>{screen.title}</h1>
      </div>
      <section className="pad" aria-label={`${screen.title} 내용`} data-screen={screen.mockup} />
    </>
  );
}

export function LoginPlaceholder() {
  return (
    <div id="app" className="bare">
      <main className="pad">
        <h1>로그인</h1>
      </main>
    </div>
  );
}

export function ErrorPlaceholder() {
  const [sp] = useSearchParams();
  const code = sp.get('code') ?? '';
  return (
    <div id="app" className="bare">
      <main className="pad">
        <h1>오류</h1>
        {code && <p className="caption muted mono">{code}</p>}
      </main>
    </div>
  );
}
