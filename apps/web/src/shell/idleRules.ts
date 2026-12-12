/**
 * 세션 만료 감시 규칙(BH-_shell-061 · SC-57 — 목업 app.js 3832 ~ 3852, T-P4-010 정정 · F-1294 · TP4004-01 · 02 · 04).
 * 입력(키 · 누름 · 휠) 없이 25분이면 만료 5분 전 알림(닫힐 때까지 남음 + [계속 쓰기]), 30분이면 만료 화면으로.
 * 서버 유휴 만료(apps/api session.service SESSION_IDLE_MIN 기본 30분)와 같은 길이다.
 * - 서버 연장(TP4004-01): 서버는 인증 요청의 마지막 사용 시각(lastSeen)으로 만료한다 — 브라우저 시계만 되돌리면 서버는 그대로 끝난다.
 *   그래서 입력이 있으면 PING_MS마다 한 번 인증 요청(touch — 나 조회)을 보내고, 알림 중 입력은 곧바로 보낸 뒤 **성공한 다음에만** 알림을 닫고 ‘세션을 이어 갑니다’.
 *   서버가 401이면(서버 쪽 유휴 만료 · 로그아웃) 같은 만료 화면으로. 실패(네트워크 · 5xx)면 알림을 남기고 다음 입력에서 다시 묻는다.
 * - 탭 사이 공유(TP4004-02): 같은 브라우저의 탭들은 서버 세션 하나를 함께 쓴다. 마지막 활동 시각을 공유 저장소(localStorage)에 쓰고,
 *   잴 때마다 공유된 최신 값으로 다시 본다 — 다른 탭에서 작업 중이면 이 탭이 알리거나 끝내지 않는다(25분 알림도 공유 시각 기준).
 * - 절전 복귀(TP4004-04): 30분 넘게 멈췄다 돌아온 첫 입력은 시각을 덮기 전에 만료부터 본다.
 */
export const IDLE_MS = 30 * 60e3;
export const WARN_MS = 25 * 60e3;
/** 재는 간격(목업 setInterval 15초) · 화면을 연 뒤 첫 재기(300ms) */
export const TICK_MS = 15e3;
export const FIRST_TICK_MS = 300;
/**
 * 입력이 있을 때 서버 활동을 갱신하는 최소 간격. 서버는 60초 안의 요청이면 lastSeen을 다시 쓰지 않으므로(session.service),
 * 서버의 마지막 사용 시각은 브라우저의 마지막 입력보다 많아야 약 3분 이르다 — 25분 알림 뒤 [계속 쓰기]가 서버 만료보다 먼저 닿는다.
 * 탭들과 모델 화면의 활동 요청(F-393 — collab/activity.ts)이 마지막 확인 시각(TOUCH_KEY)을 함께 보아 같은 요청을 겹쳐 보내지 않는다.
 */
export const PING_MS = 2 * 60e3;
/** 공유 시각을 다시 쓰는 최소 간격(키 입력마다 다른 탭을 깨우지 않게) */
const SHARE_MS = 1000;
export const SHARED_KEY = 'neodb.idle.last';
/** 마지막으로 서버 세션 활동을 갱신한 시각(공유) */
export const TOUCH_KEY = 'neodb.idle.touch';

export const KEEP_TEXT = '세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다';
export const KEEP_LABEL = '계속 쓰기';
export const warnText = (idle: number): string =>
  `${Math.max(1, Math.ceil((IDLE_MS - idle) / 60e3))}분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).`;

/** 만료 화면 주소 — 복귀 주소는 만료되는 순간의 경로 · 쿼리 · #(화면 안에서 바뀐 탭 · 고른 항목 그대로 — 14 §4) */
export const expiredPath = (l: { pathname: string; search: string; hash: string }): string =>
  `/error?code=expired&from=${encodeURIComponent(l.pathname + l.search + l.hash)}`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** 공유된 마지막 활동 시각 — 없거나 못 읽으면 0 */
export function readShared(s: Store, key = SHARED_KEY): number {
  try {
    const n = Number(s.getItem(key));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}
/** 공유 시각 쓰기 — 저장소를 못 쓰면(사생활 모드 · 가득 참) 이 탭만으로 잰다 */
export function writeShared(s: Store, t: number, key = SHARED_KEY): void {
  try {
    s.setItem(key, String(t));
  } catch {
    /* 이 탭만으로 잰다 */
  }
}

/** 서버 확인 결과 — ok = 세션 활동 갱신됨, expired = 401(세션 끝남), fail = 그 밖(네트워크 · 5xx) */
export type TouchResult = 'ok' | 'expired' | 'fail';

export interface IdleHooks {
  now: () => number;
  warn: (text: string) => void;
  dropWarn: () => void;
  kept: () => void;
  expire: () => void;
  /** 서버 세션 활동을 실제로 갱신하는 인증 요청 */
  touch: () => Promise<TouchResult>;
  readShared: () => number;
  writeShared: (t: number) => void;
  /** 공유된 마지막 서버 확인 시각 읽기 · 쓰기(없으면 이 탭만) */
  readTouched?: () => number;
  writeTouched?: (t: number) => void;
}
export interface IdleWatch {
  /** 사용자 입력 — 센 시간을 되돌리고(공유), 알림 중이면 서버 확인 뒤 알림을 닫고 ‘세션을 이어 갑니다’ */
  input(): void;
  /** 재기 — 다른 탭이 공유 시각을 바꿨을 때(storage 이벤트)도 부른다 */
  tick(): void;
}
export function idleWatch(h: IdleHooks): IdleWatch {
  let last = h.now();
  let written = 0;
  let warned = false;
  let done = false;
  let pinging = false;
  let pingAt = h.now(); // 화면을 연 요청(나 조회)이 이미 서버 활동을 갱신했다
  // 지금보다 뒤의 공유 값(다른 탭의 시계가 앞섬 · 시계를 되돌림)은 믿지 않는다 — 영영 만료되지 않게 되므로
  const latest = () => {
    const s = h.readShared();
    if (s > last && s <= h.now()) last = s;
    return last;
  };
  const share = (t: number) => {
    if (t - written < SHARE_MS) return;
    written = t;
    h.writeShared(t);
  };
  const end = () => {
    done = true;
    h.expire();
  };
  const ping = () => {
    if (pinging) return;
    pinging = true;
    pingAt = h.now();
    h.writeTouched?.(pingAt);
    void h.touch().then(
      (r) => settle(r),
      () => settle('fail'),
    );
  };
  const settle = (r: TouchResult) => {
    pinging = false;
    if (done) return;
    if (r === 'expired') return end();
    if (r === 'fail') {
      pingAt = -Infinity; // 다음 입력에서 다시
      return;
    }
    if (warned && h.now() - latest() < WARN_MS) {
      warned = false;
      h.dropWarn();
      h.kept();
    }
  };
  share(last);
  return {
    input() {
      if (done) return;
      const t = h.now();
      if (t - latest() >= IDLE_MS) return end();
      last = t;
      share(t);
      const touched = h.readTouched?.() ?? 0;
      if (warned || t - Math.max(pingAt, touched <= t ? touched : 0) >= PING_MS) ping();
    },
    tick() {
      if (done) return;
      const idle = h.now() - latest();
      if (idle >= IDLE_MS) end();
      else if (idle >= WARN_MS) {
        if (!warned) {
          warned = true;
          h.warn(warnText(idle));
        }
      } else if (warned && !pinging) {
        // 다른 탭에서 이어 갔다 — 이 탭의 알림만 조용히 닫는다(이어 간다는 안내는 그 탭에서)
        warned = false;
        h.dropWarn();
      }
    },
  };
}
