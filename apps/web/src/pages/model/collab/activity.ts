/**
 * 유휴 만료 방지(F-393) — collab 연결은 api 세션의 lastSeen을 갱신하지 않는다(apps/api session.service.ts 144 ~ 145는 인증된 api 요청만).
 * 사용자가 편집 · 포인터 · 키로 활동하면 최대 5분에 한 번 인증된 요청(api-client authGetMe — 새 엔드포인트 없음)을 보낸다.
 * 활동이 없으면 부르지 않는다 — 유휴 만료(SESSION_IDLE_MIN 30분)는 그대로 동작한다. 주기는 시각 비교로 본다(F-468) — 타이머는 맡긴 확인의 답을 기다릴 때만.
 * 응답 401이면 닫기 사유와 같이 로그인으로(onDenied).
 * 셸의 세션 만료 감시(shell/idleRules — TP4004-01)도 입력마다 같은 요청을 보낸다 — 공유된 마지막 확인 시각(TOUCH_KEY)이 간격 안이면 보내지 않는다.
 * 같은 탭에서 답을 기다리는 확인(셸 감시 · 이 요청)이 있으면 서로 겹쳐 보내지 않는다(trackTouch · touchInFlight — F-1346).
 * 겹친 확인에 맡긴 주기는 그 확인이 **성공했을 때만** 채운 것으로 본다(TPG4F1-01): 실패하면 곧 이 요청을 보내고,
 * 답이 없으면(무응답) RETRY_MS 타이머로 새 입력을 기다리지 않고 보낸다 — 활동이 있으면 5분 + RETRY_MS 안에 한 번은 반드시 보낸다.
 * 맡긴 확인이 401이면 셸이 만료 처리를 맡으므로 다시 보내지 않는다(TPG4F1-R11). 활동이 없으면 타이머도 걸지 않는다(맡기는 것은 활동 때만).
 */
import type { OpenLocal } from '../collabPort';
import { RETRY_MS, TOUCH_KEY, readSession, readShared, touchOutcome, trackTouch, writeShared } from '../../../shell/idleRules';

export const ACTIVITY_GAP = 5 * 60_000;

export interface Activity {
  /** 활동이 있었다 — 마지막 요청에서 5분이 지났으면 지금 요청 */
  poke(): void;
  /** 멈춤 — 이후 poke · 늦게 온 응답 · 걸어 둔 타이머는 무시(타이머는 치운다) */
  stop(): void;
}

type Touch = NonNullable<OpenLocal['touch']>;

export function createActivity(o: {
  touch?: OpenLocal['touch'];
  now: () => number;
  onDenied: (code: 'AUTH_REQUIRED' | 'SESSION_EXPIRED' | 'SESSION_REVOKED') => void;
  gap?: number;
  touched?: { read: () => number; write: (t: number) => void };
  session?: () => string;
  /** 타이머(기본 setTimeout) — 돌려준 함수로 치운다. 시험은 가상 시계로 바꾼다 */
  later?: (fn: () => void, ms: number) => () => void;
}): Activity {
  const gap = o.gap ?? ACTIVITY_GAP;
  const store = typeof localStorage === 'undefined' ? null : localStorage;
  const touched = o.touched ?? { read: () => (store ? readShared(store, TOUCH_KEY) : 0), write: (t: number) => store && writeShared(store, t, TOUCH_KEY) };
  const session = o.session ?? (() => (store ? readSession(store) : ''));
  const later =
    o.later ??
    ((fn: () => void, ms: number) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    });
  // 열 때 화면이 막 api를 불렀다(영역 · 사전 조회) — 첫 요청은 5분 뒤 활동부터
  let last = o.now();
  let stopped = false;
  // 진행 중인 다른 확인에 이 주기를 맡긴 시각(TPG4F1-01) — 그 확인이 성공하면 비우고, 실패 · 무응답이면 이 요청을 보낸다. 한 주기에 한 번만 맡긴다
  let deferred: number | null = null;
  // 맡긴 확인의 답을 RETRY_MS까지 기다리는 타이머 — 무응답이면 새 입력을 기다리지 않고 보낸다(활동이 있었던 주기)
  let cancel: (() => void) | null = null;
  const clear = () => {
    cancel?.();
    cancel = null;
  };
  /** failed = 맡긴 확인이 실패 · 무응답이다 — 기다리지 않고 보낸다 */
  const run = (touch: Touch, failed = false) => {
    if (stopped) return;
    const now = o.now();
    const t = touched.read();
    if (now - Math.max(last, t <= now ? t : 0) < gap) {
      // 그 사이 다른 탭 · 셸의 성공 확인이 이 주기를 채웠다 — 맡긴 것을 끝낸다
      if (failed) {
        deferred = null;
        clear();
      }
      return;
    }
    // 셸 감시가 같은 입력으로 이미 확인을 보냈다(아직 답 없음 — F-1346) — 겹쳐 보내지 않고 그 결과에 맡긴다.
    // 맡긴 확인의 답을 기다리는 중(RETRY_MS 안 — 같은 입력의 다른 이벤트 등)이면 그대로 기다린다(타이머가 RETRY_MS에 마무리한다).
    // 맡긴 지 RETRY_MS가 지나도 답이 없다(무응답 — 셸도 이 시각이면 새 확인으로 대신한다) — 진행 중 확인과 상관없이 보낸다
    if (!failed && deferred !== null && deferred <= now && now - deferred < RETRY_MS) return;
    const wait = deferred === null ? touchOutcome(now) : null;
    if (wait) {
      deferred = now;
      clear();
      cancel = later(() => {
        cancel = null;
        if (stopped || deferred !== now) return;
        // RETRY_MS가 지나도 맡긴 확인이 답하지 않았다(무응답) — 새 입력을 기다리지 않고 보낸다
        run(touch, true);
      }, RETRY_MS);
      void wait.then((r) => {
        if (stopped || deferred !== now) return;
        clear();
        if (r === 'ok' || r === 'denied') {
          // ok = 겹친 확인이 서버 활동을 갱신했다 — 이 주기를 채웠다.
          // denied = 겹친 셸 확인이 401 — 셸이 만료 처리를 시작했다(TPG4F1-R11). 같은 요청을 다시 보내지 않는다
          last = Math.max(last, now);
          deferred = null;
          return;
        }
        // 겹친 확인이 실패 — 다음 활동을 기다리지 않고 곧 보낸다
        run(touch, true);
      });
      return;
    }
    deferred = null;
    clear();
    last = now;
    send(touch, now);
  };
  const send = (touch: Touch, now: number) => {
    const mark = session();
    trackTouch(now, touch()).then(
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
  };
  return {
    poke() {
      if (stopped || !o.touch) return;
      run(o.touch);
    },
    stop() {
      stopped = true;
      clear();
    },
  };
}
