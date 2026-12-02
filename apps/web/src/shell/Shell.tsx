/**
 * 레이아웃 셸 — 목업 buildShell(app.js 3505~3565줄) · 01 디자인 가이드 §5:
 * 상단 바 48(그리드 첫 줄 전체) · 왼쪽 모델 트리(홈 · 시스템 · 모델 화면만, 1920 = 380px · 1600~1919 = 280px · 접으면 56px) · 본문(#content).
 */
import { Outlet, useLocation } from 'react-router';
import { useMeData } from '../context';
import { screenOf } from '../screens';
import { ModelTree, useTreeMin } from './ModelTree';
import { TopBar } from './TopBar';

export function Shell() {
  const me = useMeData();
  const { pathname } = useLocation();
  const screen = screenOf(pathname);
  const showTree = !!screen?.tree;
  const [min, setMin] = useTreeMin(me.id, showTree);
  const cls = ['ready', showTree ? (min ? 'treemin' : '') : 'notree'].filter(Boolean).join(' ');
  return (
    <div id="app" className={cls}>
      <TopBar family={screen?.family} pathname={pathname} />
      {showTree && <ModelTree min={min} onToggle={() => setMin(!min)} pathname={pathname} />}
      <main id="content">
        <Outlet />
      </main>
    </div>
  );
}
