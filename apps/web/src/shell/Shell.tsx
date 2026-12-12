/**
 * 레이아웃 셸 — 목업 buildShell(app.js 3505~3565줄) · 01 디자인 가이드 §5:
 * 상단 바 48(그리드 첫 줄 전체) · 왼쪽 모델 트리(홈 · 시스템 · 모델 화면만, 1920 = 380px · 1600~1919 = 280px · 접으면 56px) · 본문(#content).
 * 트리 접힘: 저장된 사용자 선택이 우선, 없으면 defaultTreeMin(홈 = model.edit 없으면 접힘 · 모델 화면 = 1920보다 좁으면 접힘).
 * 토스트 자리(#toasts)는 #app 안 하나 — 화면은 useToast()로 띄운다(목업 app.js 3512줄).
 * 셸 창(단축키 · 제품 정보 · 전체 검색 — ShellDialogs) · 전역 단축키 · 다른 탭 알림 · 테마/밀도 · 돌아가기 배너(ShellWatch) — T-P3-705.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router';
import { useMeData, useToday } from '../context';
import { screenOf } from '../screens';
import { canNow } from '../session/access';
import { ModelTree } from './ModelTree';
import { OpenedSystemCodeContext, OpenedSystemContext } from './openedSystem';
import { FlashFromNav, ToastProvider, Toasts } from './Toast';
import { IdleWatch } from './IdleWatch';
import { ActorMismatchWatch } from '../session/ActorMismatchWatch';
import { NotifyWatch } from '../notify/NotifyWatch';
import { TopBar } from './TopBar';
import { ShellDialogsProvider } from './ShellDialogs';
import { CrossTabWatch, GlobalKeys, PrefsApply, ReturnBanner } from './ShellWatch';
import { defaultTreeMin, useTreeMin, viewportWidth } from './treeMin';

/** children = 경로 밖에서 셸 안에 그릴 내용(오류 화면). 없으면 경로(Outlet) */
export function Shell({ children }: { children?: ReactNode } = {}) {
  const me = useMeData();
  const today = useToday();
  const { pathname, search } = useLocation();
  const screen = screenOf(pathname);
  const showTree = !!screen?.tree;
  const canEditModel = canNow(me, 'model.edit', today);
  const treeParam = new URLSearchParams(search).has('tree');
  // 화면에 들어올 때의 폭으로 정한다(목업은 화면을 열 때 한 번) — 창 크기를 바꿔도 다시 접거나 펴지 않는다
  const fallback = useMemo(
    () => !!screen?.tree && defaultTreeMin({ mockup: screen.mockup, canEditModel, treeParam, width: viewportWidth() }),
    [screen, canEditModel, treeParam],
  );
  // 캔버스 760 + 트리 240이 들어가지 않아 저절로 접힌 화면(들어올 때마다 새로 — location.pathname). 사용자가 펼치면 다시 잰다
  const [noRoom, setNoRoom] = useState<string | null>(null);
  const clearNoRoom = useCallback(() => setNoRoom(null), []);
  const [min, setMin] = useTreeMin(me.id, showTree, fallback, noRoom === pathname, clearNoRoom);
  useEffect(() => setNoRoom((v) => (v === pathname ? v : null)), [pathname]);
  const [openedSys, setOpenedSys] = useState<string | null>(null);
  const cls = ['ready', showTree ? (min ? 'treemin' : '') : 'notree'].filter(Boolean).join(' ');
  return (
    <ToastProvider>
      <ShellDialogsProvider>
      <OpenedSystemContext.Provider value={setOpenedSys}>
      <OpenedSystemCodeContext.Provider value={openedSys}>
      <div id="app" className={cls}>
        <TopBar family={screen?.family} pathname={pathname} />
        {showTree && <ModelTree min={min} onToggle={() => setMin(!min)} onNoRoom={() => setNoRoom(pathname)} pathname={pathname} curSys={openedSys} />}
        <main id="content" className="page">
          <ReturnBanner />
          {children ?? <Outlet />}
        </main>
        <Toasts />
        <FlashFromNav />
        <ActorMismatchWatch />
        <GlobalKeys />
        <CrossTabWatch />
        <NotifyWatch />
        <PrefsApply />
        <IdleWatch />
      </div>
      </OpenedSystemCodeContext.Provider>
      </OpenedSystemContext.Provider>
      </ShellDialogsProvider>
    </ToastProvider>
  );
}
