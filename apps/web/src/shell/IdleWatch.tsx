/**
 * 세션 만료 감시(BH-_shell-061 · SC-57 — 목업 app.js 3832 ~ 3852). 셸 안에 하나 — 로그인 · 오류 화면은 셸 밖이라 재지 않는다.
 * 입력 없이 25분이면 닫힐 때까지 남는 알림(role=alert) + [계속 쓰기], 아무 입력이나 세션을 잇는다(WCAG 2.2.1).
 * 30분이면 서버 세션을 끝내고(authLogout — 결과와 상관없이) 만료 화면으로, 복귀 주소는 그 순간의 주소.
 */
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useApi } from '../context';
import { exitState } from '../session/sessionExit';
import { useToastCtl } from './Toast';
import { FIRST_TICK_MS, KEEP_LABEL, KEEP_TEXT, TICK_MS, expiredPath, idleWatch } from './idleRules';

const INPUTS = ['keydown', 'pointerdown', 'wheel'] as const;

export function IdleWatch() {
  const { show, dismiss } = useToastCtl();
  const api = useApi();
  const qc = useQueryClient();
  const nav = useNavigate();
  // 효과는 한 번만 건다 — 바뀌는 값은 ref로
  const L = useRef({ show, dismiss, api, qc, nav });
  L.current = { show, dismiss, api, qc, nav };
  useEffect(() => {
    let warnId: number | null = null;
    const w = idleWatch({
      now: () => Date.now(),
      warn: (text) => {
        warnId = L.current.show(text, 'danger', [{ label: KEEP_LABEL, fn: () => w.input() }]);
      },
      dropWarn: () => {
        if (warnId !== null) L.current.dismiss(warnId);
        warnId = null;
      },
      kept: () => void L.current.show(KEEP_TEXT, 'info'),
      expire: () => {
        const to = expiredPath(window.location);
        const { api: a, qc: q, nav: n } = L.current;
        void a
          .call('authLogout', {})
          .catch(() => null)
          .then(() => {
            q.clear();
            void n(to, { replace: true, state: exitState(null) });
          });
      },
    });
    const on = () => w.input();
    INPUTS.forEach((e) => document.addEventListener(e, on, true));
    const first = setTimeout(() => w.tick(), FIRST_TICK_MS);
    const every = setInterval(() => w.tick(), TICK_MS);
    return () => {
      INPUTS.forEach((e) => document.removeEventListener(e, on, true));
      clearTimeout(first);
      clearInterval(every);
    };
  }, []);
  return null;
}
