/**
 * 세션 만료 감시 규칙(BH-_shell-061 · SC-57 — 목업 app.js 3832 ~ 3852, T-P4-010 정정 · F-1294).
 * 입력(키 · 누름 · 휠) 없이 25분이면 만료 5분 전 알림(닫힐 때까지 남음 + [계속 쓰기]), 30분이면 만료 화면으로.
 * 서버 유휴 만료(apps/api session.service SESSION_IDLE_MIN 기본 30분)와 같은 길이다.
 */
export const IDLE_MS = 30 * 60e3;
export const WARN_MS = 25 * 60e3;
/** 재는 간격(목업 setInterval 15초) · 화면을 연 뒤 첫 재기(300ms) */
export const TICK_MS = 15e3;
export const FIRST_TICK_MS = 300;

export const KEEP_TEXT = '세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다';
export const KEEP_LABEL = '계속 쓰기';
export const warnText = (idle: number): string =>
  `${Math.max(1, Math.ceil((IDLE_MS - idle) / 60e3))}분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).`;

/** 만료 화면 주소 — 복귀 주소는 만료되는 순간의 경로 · 쿼리 · #(화면 안에서 바뀐 탭 · 고른 항목 그대로 — 14 §4) */
export const expiredPath = (l: { pathname: string; search: string; hash: string }): string =>
  `/error?code=expired&from=${encodeURIComponent(l.pathname + l.search + l.hash)}`;

export interface IdleHooks {
  now: () => number;
  warn: (text: string) => void;
  dropWarn: () => void;
  kept: () => void;
  expire: () => void;
}
export interface IdleWatch {
  /** 사용자 입력 — 센 시간을 되돌리고, 알림 중이면 알림을 닫고 ‘세션을 이어 갑니다’ */
  input(): void;
  tick(): void;
}
export function idleWatch(h: IdleHooks): IdleWatch {
  let last = h.now();
  let warned = false;
  let done = false;
  return {
    input() {
      if (done) return;
      last = h.now();
      if (!warned) return;
      warned = false;
      h.dropWarn();
      h.kept();
    },
    tick() {
      if (done) return;
      const idle = h.now() - last;
      if (idle >= IDLE_MS) {
        done = true;
        h.expire();
      } else if (idle >= WARN_MS && !warned) {
        warned = true;
        h.warn(warnText(idle));
      }
    },
  };
}
