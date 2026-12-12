/**
 * 유휴 만료 방지(F-393) — collab 연결은 api 세션의 lastSeen을 갱신하지 않는다(apps/api session.service.ts 144 ~ 145는 인증된 api 요청만).
 * 사용자가 편집 · 포인터 · 키로 활동하면 최대 5분에 한 번 인증된 요청(api-client authGetMe — 새 엔드포인트 없음)을 보낸다.
 * 활동이 없으면 부르지 않는다 — 유휴 만료(SESSION_IDLE_MIN 30분)는 그대로 동작한다. 타이머 없이 시각 비교만 한다(F-468).
 * 응답 401이면 닫기 사유와 같이 로그인으로(onDenied).
 * 셸의 세션 만료 감시(shell/idleRules — TP4004-01)도 입력마다 같은 요청을 보낸다 — 공유된 마지막 확인 시각(TOUCH_KEY)이 간격 안이면 보내지 않는다.
 * 같은 탭에서 답을 기다리는 확인(셸 감시 · 이 요청)이 있으면 서로 겹쳐 보내지 않는다(trackTouch · touchInFlight — F-1346).
 */
import type { OpenLocal } from '../collabPort';
import { TOUCH_KEY, readSession, readShared, touchInFlight, trackTouch, writeShared } from '../../../shell/idleRules';

export const ACTIVITY_GAP = 5 * 60_000;

export interface Activity {
  /** 활동이 있었다 — 마지막 요청에서 5분이 지났으면 지금 요청 */
  poke(): void;
  /** 멈춤 — 이후 poke · 늦게 온 응답은 무시 */
  stop(): void;
}

export function createActivity(o: { touch?: OpenLocal['touch']; now: () => number; onDenied: (code: 'AUTH_REQUIRED' | 'SESSION_EXPIRED' | 'SESSION_REVOKED') => void; gap?: number; touched?: { read: () => number; write: (t: number) => void }; session?: () => string }): Activity {
  const gap = o.gap ?? ACTIVITY_GAP;
  const store = typeof localStorage === 'undefined' ? null : localStorage;
  const touched = o.touched ?? { read: () => (store ? readShared(store, TOUCH_KEY) : 0), write: (t: number) => store && writeShared(store, t, TOUCH_KEY) };
  const session = o.session ?? (() => (store ? readSession(store) : ''));
  // 열 때 화면이 막 api를 불렀다(영역 · 사전 조회) — 첫 요청은 5분 뒤 활동부터
  let last = o.now();
  let stopped = false;
  return {
    poke() {
      if (stopped || !o.touch) return;
      const now = o.now();
      const t = touched.read();
      if (now - Math.max(last, t <= now ? t : 0) < gap) return;
      // 셸 감시가 같은 입력으로 이미 확인을 보냈다(아직 답 없음 — F-1346) — 겹쳐 보내지 않는다. 그 확인이 성공하면 공유 시각으로 간격을 다시 센다
      if (touchInFlight(now)) return;
      last = now;
      const mark = session();
      trackTouch(now, o.touch()).then(
        (r) => {
          // 공유 확인 시각은 성공한 요청만(보낸 시각) — 실패한 요청이 셸의 재확인 · 만료 계산을 막지 않게(TP4004-01)
          // 요청을 보낸 세션 표지 = 지금 표지이고 더 최신일 때만(늦은 응답 · 다른 탭의 재로그인이 덮지 않게 — TP4004-R2 · R22). 지금보다 뒤의 값은 믿지 않는다
          if (r.ok) {
            const cur = touched.read();
            if (session() === mark && (now > cur || cur > o.now())) touched.write(now);
            return;
          }
          if (stopped || r.status !== 401) return;
          const code = r.error.code === 'SESSION_EXPIRED' || r.error.code === 'SESSION_REVOKED' ? r.error.code : 'AUTH_REQUIRED';
          o.onDenied(code);
        },
        () => {
          // 네트워크 실패는 조용히 — 다음 활동 때 다시
        },
      );
    },
    stop() {
      stopped = true;
    },
  };
}
