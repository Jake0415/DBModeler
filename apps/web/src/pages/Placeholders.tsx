/**
 * 화면 자리 — 셸 작업(T-P1-07)에서는 페이지 헤더(제목)만. 내용은 화면마다 뒤 작업이 채운다.
 * 로그인(SC-56) · 오류(SC-57) 화면은 pages/LoginPage · pages/ErrorPage(T-P1-08).
 */
import type { Screen } from '../screens';
import { DictTabs } from '../shell/PageGuide';

export function ScreenPlaceholder({ screen }: { screen: Screen }) {
  return (
    <>
      <div className="page-header">
        <h1>{screen.title}</h1>
      </div>
      {/* 사전 계열 화면은 사전 화면 탭 줄 + 화면 안내(BH-_shell-053 · 056) */}
      {screen.family === 'dict' && <DictTabs />}
      <section className="pad" aria-label={`${screen.title} 내용`} data-screen={screen.mockup} />
    </>
  );
}
