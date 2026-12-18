/**
 * 셸이 화면마다 붙이는 동작 — 목업 app.js wire() · DOMContentLoaded(3816 ~ 3824 · 3879 · 3949 ~ 3962줄):
 * - GlobalKeys: ?(입력 칸 밖 · 화면 안내가 먼저 받지 않았을 때) → 단축키 창(BH-_shell-051), Ctrl+K · Cmd+K → 전체 검색 창(BH-_shell-020)
 * - CrossTabWatch: 다른 탭에서 계정이 바뀜(오류 토스트) · 상태가 바뀜(안내 토스트) — 화면마다 한 번 + [새로고침](BH-_shell-062 · 063)
 * - PrefsApply: 저장한 테마 · 표 밀도를 문서에(BH-_shell-042 · 077), 시스템 테마는 OS 설정이 바뀌면 따라간다
 * - ReturnBanner: &ret=<화면>으로 연 화면에 ‘하던 작업이 있습니다.’ 배너(BH-_shell-066) — 이 탭(sessionStorage)에서 주소가 바뀌어도 유지
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useMeData } from '../context';
import { screenOf } from '../screens';
import { safeReturnTo } from '../session/returnTo';
import { identityOf, ME_QUERY_KEY } from '../session/sessionIdentity';
import { onCrossTab, postCrossTab } from './crossTab';
import { applyDensity, applyTheme, useDensity, useTheme } from './prefs';
import { useShellDialogs } from './ShellDialogs';
import { useToast } from './Toast';

const inField = (t: EventTarget | null) => t instanceof Element && !!t.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""]');

export function GlobalKeys() {
  const dialogs = useShellDialogs();
  useEffect(() => {
    // window(버블 끝)에서 받는다 — 화면 안내 · 모델 캔버스가 document에서 먼저 처리하면(defaultPrevented) 건드리지 않는다
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        dialogs.open('search');
        return;
      }
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !inField(e.target) && !document.querySelector('.overlay.open')) {
        e.preventDefault();
        dialogs.open('keys');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogs]);
  return null;
}

export const CROSS_ACTOR_TEXT = '다른 탭에서 사용자가 바뀌었습니다 — 이 화면의 처리 버튼은 새로고침할 때까지 막힙니다';
/** 계정 전환 안내 토스트의 이름 — 감시와 종 버튼이 같은 토스트 하나를 쓴다(TP6G6B4-02) */
export const CROSS_ACTOR_TOAST = 'cross-actor';
export const CROSS_STATE_TEXT = '다른 탭에서 상태가 바뀌었습니다 — 최신 상태로 다시 불러오세요';

export function CrossTabWatch() {
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const { pathname } = useLocation();
  const shown = useRef(false);
  // 화면(경로)이 바뀌면 다시 한 번 알릴 수 있다 — 목업은 화면을 열 때마다 한 번
  useEffect(() => {
    shown.current = false;
  }, [pathname]);
  // 정체 서명 = 사용자 · 역할 · 담당 시스템 · 구분(D-056) — 같은 id라도 역할 · 조회 범위가 바뀌면 다른 정체(TP3705-04)
  const sig = identityOf(me);
  useEffect(() => postCrossTab({ kind: 'actor', id: me.id, sig }), [me.id, sig]);
  useEffect(
    () =>
      onCrossTab((m) => {
        if (m.kind === 'actor') {
          if (m.sig !== undefined ? m.sig === sig : m.id === me.id) return;
          // 같은 id의 역할 · 담당 시스템 변경만 세션을 다시 확인한다 — /auth/me를 다시 물어 SessionGate(useMe → applyIdentity)가 캐시를 비우고 epoch를 올린다.
          // 다른 id 로그인은 다시 묻지 않는다(TP3705-R1-01 · BH-_shell-062): 세션 캐시 id(= 쓰기 행위자 헤더, session/actor.ts)를 옛 계정으로 두어
          // 새로고침 전까지 이 탭의 쓰기는 서버가 행위자 불일치(409)로 막는다.
          if (m.id === me.id) void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        }
        if (shown.current) return;
        shown.current = true;
        const reload = [{ label: '새로고침', fn: () => window.location.reload() }];
        if (m.kind === 'actor') toast(CROSS_ACTOR_TEXT, 'danger', reload, { key: CROSS_ACTOR_TOAST });
        else toast(CROSS_STATE_TEXT, 'info', reload);
      }),
    [me.id, sig, toast, qc],
  );
  return null;
}

export function PrefsApply() {
  const theme = useTheme();
  const density = useDensity();
  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;
    let mq: MediaQueryList | null = null;
    try {
      mq = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }
    const f = () => applyTheme('system');
    mq.addEventListener?.('change', f);
    return () => mq?.removeEventListener?.('change', f);
  }, [theme]);
  useEffect(() => applyDensity(density), [density]);
  return null;
}

const retKey = (path: string) => `neodb-ret:${path}`;
function readRet(path: string): string | null {
  try {
    return sessionStorage.getItem(retKey(path));
  } catch {
    return null;
  }
}

export function ReturnBanner() {
  const { pathname, search } = useLocation();
  const [, bump] = useState(0);
  // &ret=를 받으면 이 탭에 이 화면의 돌아갈 곳으로 적는다(검사한 값만)
  const ret0 = new URLSearchParams(search).get('ret');
  const okRet0 = ret0 ? safeReturnTo(ret0) : null;
  useEffect(() => {
    if (!okRet0) return;
    try {
      sessionStorage.setItem(retKey(pathname), okRet0);
    } catch {
      /* 저장이 막힘 — 배너 없음 */
    }
    bump((x) => x + 1);
  }, [okRet0, pathname]);
  const stored = readRet(pathname);
  // 그릴 때 다시 검사한다(저장된 값이 바뀌었을 수 있다)
  const r = stored ? safeReturnTo(stored) : null;
  if (!r || r.split(/[?#]/)[0] === pathname) return null;
  const drop = () => {
    try {
      sessionStorage.removeItem(retKey(pathname));
    } catch {
      /* 무시 */
    }
    bump((x) => x + 1);
  };
  const wizard = screenOf(r.split(/[?#]/)[0]!)?.mockup === 'term-wizard.html';
  return (
    <div className="banner info" role="status">
      <span>하던 작업이 있습니다.</span>{' '}
      <Link to={r} onClick={drop}>
        {wizard ? '용어 자동분석으로 돌아가기' : '이전 작업으로 돌아가기'}
      </Link>{' '}
      <button className="btn sm ghost" type="button" onClick={drop}>
        닫기
      </button>
    </div>
  );
}
