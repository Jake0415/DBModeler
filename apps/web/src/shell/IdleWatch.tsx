/**
 * 세션 만료 감시(BH-_shell-061 · SC-57 — 목업 app.js 3832 ~ 3852). 셸 안에 하나 — 로그인 · 오류 화면은 셸 밖이라 재지 않는다.
 * 입력 없이 25분이면 닫힐 때까지 남는 알림(role=alert) + [계속 쓰기], 아무 입력이나 세션을 잇는다(WCAG 2.2.1).
 * 잇기는 서버 확인(나 조회 — 인증 요청이 서버 세션의 마지막 사용 시각을 갱신한다)이 성공한 뒤에만 안내한다(TP4004-01).
 * 서버가 401이면(서버 쪽 유휴 만료 등) 같은 만료 화면으로. 마지막 활동 시각은 같은 브라우저의 탭들이 공유한다(TP4004-02 — idleRules).
 * 30분이면 서버 세션을 끝내고(authLogout — 결과와 상관없이) 만료 화면으로, 복귀 주소는 그 순간의 주소.
 * - 시간 값(T-P4-304): 나(/auth/me)의 session.idleMin · warnMin(계약 SessionTiming — 302가 싣는다)을 따른다. 없으면 30분 · 25분 알림.
 * - TP4004-R1: 서버가 401로 답했으면 세션은 이미 끝났다 — 추가 로그아웃 없이 만료 화면만(늦게 온 지난 세션의 401이 다른 탭이 새로 로그인한 쿠키로 로그아웃하지 않게).
 *   30분으로 스스로 끝낼 때도 그 사이 다른 탭이 다시 로그인했으면(세션 표지가 바뀜) 로그아웃하지 않는다.
 */
import { useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { MeContext, useApi } from '../context';
import { exitState } from '../session/sessionExit';
import { markSessionExpired } from '../session/sessionExpiry';
import { endSession as endQuerySession } from '../session/sessionIdentity';
import { useToastCtl } from './Toast';
import { AUTO_KEY, FIRST_TICK_MS, KEEP_LABEL, claimAuto, keepText, timingOf, trackTouch, touchInFlight, SHARED_KEY, TICK_MS, TOUCH_KEY, endSession, expiredPath, idleWatch, readSession, readShared, writeShared, type TouchResult } from './idleRules';

const INPUTS = ['keydown', 'pointerdown', 'wheel'] as const;

export function IdleWatch() {
  const { show, dismiss } = useToastCtl();
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  const me = useContext(MeContext);
  // 세션 남은 시간 값 — 나(/auth/me)에 session이 있으면 그 값(302 앞에는 없다 → 기본값)
  const timing = timingOf((me as { session?: unknown } | null)?.session);
  // 효과는 한 번만 건다 — 바뀌는 값은 ref로
  const L = useRef({ show, dismiss, api, qc, nav, timing });
  L.current = { show, dismiss, api, qc, nav, timing };
  useEffect(() => {
    let warnId: number | null = null;
    // 이 화면이 열린 세션의 표지 — 스스로 로그아웃하기 전에 다른 탭이 다시 로그인했는지 본다
    const mine = readSession(window.localStorage);
    // 만료 시각에 확인 답을 기다릴 때 한 번 더 재는 타이머(01 — 하나만)
    let wakeT: ReturnType<typeof setTimeout> | undefined;
    const w = idleWatch({
      wake: (ms) => {
        clearTimeout(wakeT);
        wakeT = setTimeout(() => w.tick(), ms);
      },
      now: () => Date.now(),
      warn: (text) => {
        warnId = L.current.show(text, 'danger', [{ label: KEEP_LABEL, fn: () => w.input(), stay: true }]);
      },
      dropWarn: () => {
        if (warnId !== null) L.current.dismiss(warnId);
        warnId = null;
      },
      kept: () => void L.current.show(keepText(L.current.timing), 'info'),
      timing: () => L.current.timing,
      touch: async (): Promise<TouchResult> => {
        const r = await trackTouch(Date.now(), L.current.api.call('authGetMe', {}));
        return r.ok ? 'ok' : r.status === 401 ? 'expired' : 'fail';
      },
      readShared: () => readShared(window.localStorage),
      writeShared: (t) => writeShared(window.localStorage, t),
      readTouched: () => readShared(window.localStorage, TOUCH_KEY),
      writeTouched: (t) => writeShared(window.localStorage, t, TOUCH_KEY),
      session: () => readSession(window.localStorage),
      busy: () => touchInFlight(Date.now()),
      // 자동 확인은 탭 사이에서도 입력마다 한 번(R31) — 공유 기록 확인 · 쓰기를 Web Locks 안에서(없으면 바로)
      // 잠금을 얻은 뒤 차지 전에 입력 시각 · 5분 상한을 다시 본다(F-1330 — claimAuto)
      confirmOnce: (key, send, still) => {
        const claim = () => claimAuto(window.localStorage, key, send, still);
        const locks = 'locks' in navigator ? navigator.locks : undefined;
        if (!locks?.request) return claim();
        let ran = false;
        locks
          .request(AUTO_KEY, () => {
            ran = true;
            claim();
          })
          .catch(() => {
            if (!ran) claim();
          });
      },
      expire: (reason) => {
        const to = expiredPath(window.location);
        const { api: a, qc: q, nav: n } = L.current;
        const leave = () => {
          // 유휴 만료도 세션 만료 — 열린 영역 창 입력을 보관한다(F-1203 · D-200). 캐시를 비우기(창이 내려감) 전에 표지
          markSessionExpired();
          // 캐시와 계정 정체 epoch를 함께 버린다 — 만료 화면에서 로그인 화면을 거치지 않고 돌아와도 앞 세션 것이 남지 않게(TP6403-RR1-01)
          endQuerySession(q);
          void n(to, { replace: true, state: exitState(null) });
        };
        // 서버가 이미 끝냈다(401) · 다른 탭이 새로 로그인했다 — 지금 쿠키는 다른 세션일 수 있으니 로그아웃하지 않는다
        if (reason === 'server' || readSession(window.localStorage) !== mine) return leave();
        void a
          .call('authLogout', {})
          .catch(() => null)
          .then(() => {
            if (readSession(window.localStorage) === mine) endSession(window.localStorage);
            leave();
          });
      },
    });
    const on = () => w.input();
    // 다른 탭이 공유 시각을 바꿈 → 바로 다시 잰다(알림을 닫는 등)
    const onStore = (e: StorageEvent) => {
      if (e.key === SHARED_KEY || e.key === TOUCH_KEY) w.tick();
    };
    INPUTS.forEach((e) => document.addEventListener(e, on, true));
    window.addEventListener('storage', onStore);
    const first = setTimeout(() => w.tick(), FIRST_TICK_MS);
    const every = setInterval(() => w.tick(), TICK_MS);
    return () => {
      INPUTS.forEach((e) => document.removeEventListener(e, on, true));
      window.removeEventListener('storage', onStore);
      clearTimeout(first);
      clearTimeout(wakeT);
      clearInterval(every);
    };
  }, []);
  return null;
}
