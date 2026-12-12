/**
 * 세션 만료 감시 규칙(BH-_shell-061 · SC-57 — 목업 app.js 3832 ~ 3852, T-P4-010 정정 · F-1294 · TP4004-01 · 02 · 04 · R1 · R2).
 * 입력(키 · 누름 · 휠) 없이 25분이면 만료 5분 전 알림(닫힐 때까지 남음 + [계속 쓰기]), 30분이면 만료 화면으로.
 * 서버 유휴 만료(apps/api session.service SESSION_IDLE_MIN 기본 30분)와 같은 길이다.
 * - 서버 연장(TP4004-01): 서버는 인증 요청의 마지막 사용 시각(lastSeen)으로 만료한다 — 브라우저 시계만 되돌리면 서버는 그대로 끝난다.
 *   그래서 입력이 있으면 PING_MS마다 한 번 인증 요청(touch — 나 조회)을 보내고, 알림 중 입력은 곧바로 보낸 뒤 **성공한 다음에만** 알림을 닫고 ‘세션을 이어 갑니다’.
 *   서버가 401이면(서버 쪽 유휴 만료 · 로그아웃) 같은 만료 화면으로. 실패(네트워크 · 5xx)면 알림을 남기고 다음 입력에서 다시 묻는다.
 *   - 실패한 확인은 아무 시각도 갱신하지 않는다: 알림 중 입력은 확인이 성공해야 활동 시각이 되고, 공유 확인 시각(TOUCH_KEY)은 성공한 요청만 쓴다.
 *   - 재는 기준은 **서버가 확인했을 가장 이른 시각**이다: 마지막 성공 확인을 보낸 시각 − SEEN_LAG_MS(서버는 60초 안의 요청이면 lastSeen을
 *     다시 쓰지 않는다 — guards.ts · session.service resolve). 브라우저 활동이 그보다 이르면 그 시각. 그래서 서버 만료는 화면이 안내한 시각보다 먼저 오지 않는다.
 * - 탭 사이 공유(TP4004-02): 같은 브라우저의 탭들은 서버 세션 하나를 함께 쓴다. 마지막 활동 시각을 공유 저장소(localStorage)에 쓰고,
 *   잴 때마다 공유된 최신 값으로 다시 본다 — 다른 탭에서 작업 중이면 이 탭이 알리거나 끝내지 않는다(25분 알림도 공유 시각 기준).
 * - 절전 복귀(TP4004-04): 30분 넘게 멈췄다 돌아온 첫 입력은 시각을 덮기 전에 만료부터 본다.
 * - 세션 표지(TP4004-R1 · R2): 로그인할 때 새 표지를 쓰고 공유 시각을 비운다 · 로그아웃하면 지운다. 스스로 로그아웃하기 전에 표지가 바뀌었으면(다른 탭이 다시 로그인) 로그아웃하지 않는다.
 */
export const IDLE_MS = 30 * 60e3;
export const WARN_MS = 25 * 60e3;
/** 재는 간격(목업 setInterval 15초) · 화면을 연 뒤 첫 재기(300ms) */
export const TICK_MS = 15e3;
export const FIRST_TICK_MS = 300;
/**
 * 입력이 있을 때 서버 활동을 갱신하는 최소 간격.
 * 탭들과 모델 화면의 활동 요청(F-393 — collab/activity.ts)이 마지막 성공 확인 시각(TOUCH_KEY)을 함께 보아 같은 요청을 겹쳐 보내지 않는다.
 */
export const PING_MS = 2 * 60e3;
/** 서버가 lastSeen을 다시 쓰지 않는 간격(apps/api session.service — 60초) — 성공한 확인이라도 서버 시각은 이만큼 이를 수 있다 */
export const SEEN_LAG_MS = 60e3;
/** 알림 전 확인이 실패한 뒤 다시 보내는 최소 간격(키 입력마다 보내지 않게) — 알림 중에는 기다리지 않는다 */
export const RETRY_MS = 10e3;
/** 공유 시각을 다시 쓰는 최소 간격(키 입력마다 다른 탭을 깨우지 않게) */
const SHARE_MS = 1000;
export const SHARED_KEY = 'neodb.idle.last';
/** 마지막으로 서버 세션 활동을 갱신한(성공한) 확인 요청을 보낸 시각(공유) */
export const TOUCH_KEY = 'neodb.idle.touch';
/** 로그인마다 새로 쓰는 세션 표지(공유) */
export const SESSION_KEY = 'neodb.idle.session';

export const KEEP_TEXT = '세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다';
export const KEEP_LABEL = '계속 쓰기';
export const warnText = (idle: number): string =>
  `${Math.max(1, Math.ceil((IDLE_MS - idle) / 60e3))}분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).`;

/** 만료 화면 주소 — 복귀 주소는 만료되는 순간의 경로 · 쿼리 · #(화면 안에서 바뀐 탭 · 고른 항목 그대로 — 14 §4) */
export const expiredPath = (l: { pathname: string; search: string; hash: string }): string =>
  `/error?code=expired&from=${encodeURIComponent(l.pathname + l.search + l.hash)}`;

type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Clearable = Pick<Storage, 'setItem' | 'removeItem'>;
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
/** 세션 표지 읽기 — 없거나 못 읽으면 '' */
export function readSession(s: Pick<Storage, 'getItem'>): string {
  try {
    return s.getItem(SESSION_KEY) ?? '';
  } catch {
    return '';
  }
}
/** 지난 세션의 공유 시각을 지운다(로그인 · 로그아웃 — R2) */
function dropShared(s: Clearable): void {
  try {
    s.removeItem(SHARED_KEY);
    s.removeItem(TOUCH_KEY);
  } catch {
    /* 못 지우면 그대로 — 지난 값은 새 세션의 시각보다 이르다 */
  }
}
/** 로그인 성공 — 새 세션 표지를 쓰고 지난 세션의 공유 시각을 비운다 */
export function startSession(s: Clearable, id = `${Date.now()}-${Math.random().toString(36).slice(2)}`): void {
  dropShared(s);
  try {
    s.setItem(SESSION_KEY, id);
  } catch {
    /* 표지 없이 — 스스로 로그아웃 전 확인은 공유 시각으로만 */
  }
}
/** 로그아웃 — 표지와 공유 시각을 지운다 */
export function endSession(s: Clearable): void {
  dropShared(s);
  try {
    s.removeItem(SESSION_KEY);
  } catch {
    /* 그대로 */
  }
}

/** 서버 확인 결과 — ok = 세션 활동 갱신됨, expired = 401(세션 끝남), fail = 그 밖(네트워크 · 5xx) */
export type TouchResult = 'ok' | 'expired' | 'fail';
/** 끝내는 이유 — idle = 화면이 잰 30분(서버 세션을 끝낸다), server = 서버가 이미 끝냈다(401 — 추가 로그아웃 없음) */
export type ExpireReason = 'idle' | 'server';

export interface IdleHooks {
  now: () => number;
  warn: (text: string) => void;
  dropWarn: () => void;
  kept: () => void;
  expire: (reason: ExpireReason) => void;
  /** 서버 세션 활동을 실제로 갱신하는 인증 요청 */
  touch: () => Promise<TouchResult>;
  readShared: () => number;
  writeShared: (t: number) => void;
  /** 공유된 마지막 성공 확인 시각 읽기 · 쓰기(없으면 이 탭만) */
  readTouched?: () => number;
  writeTouched?: (t: number) => void;
}
export interface IdleWatch {
  /** 사용자 입력 — 센 시간을 되돌리고(공유), 알림 중이면 서버 확인이 성공한 뒤에 되돌리고 알림을 닫고 ‘세션을 이어 갑니다’ */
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
  // 화면을 연 요청(나 조회)이 이미 서버 활동을 갱신했다(성공한 확인으로 센다)
  let okAt = h.now();
  let failAt = -Infinity;
  // 확인 중에 들어온 알림 중 입력(성공하면 활동 시각이 된다)
  let heldInput = 0;
  // 지금보다 뒤의 공유 값(다른 탭의 시계가 앞섬 · 시계를 되돌림)은 믿지 않는다 — 영영 만료되지 않게 되므로
  const fresh = (v: number) => (v <= h.now() ? v : 0);
  const latest = () => {
    const s = fresh(h.readShared());
    if (s > last) last = s;
    return last;
  };
  const touchedAt = () => Math.max(okAt, fresh(h.readTouched?.() ?? 0));
  /** 재는 기준 — 브라우저 활동과 서버가 확인했을 가장 이른 시각 중 이른 쪽 */
  const base = () => Math.min(latest(), touchedAt() - SEEN_LAG_MS);
  const share = (t: number) => {
    if (t - written < SHARE_MS) return;
    written = t;
    h.writeShared(t);
  };
  const end = (reason: ExpireReason) => {
    done = true;
    h.expire(reason);
  };
  const ping = () => {
    if (pinging) return;
    pinging = true;
    const sentAt = h.now();
    void h.touch().then(
      (r) => settle(r, sentAt),
      () => settle('fail', sentAt),
    );
  };
  const settle = (r: TouchResult, sentAt: number) => {
    pinging = false;
    if (done) return;
    if (r === 'expired') return end('server');
    const held = heldInput;
    heldInput = 0;
    if (r === 'fail') {
      failAt = h.now(); // 아무 시각도 갱신하지 않는다 — 알림은 남고, 다음 입력에서 다시
      return;
    }
    okAt = Math.max(okAt, sentAt);
    h.writeTouched?.(okAt);
    if (held > last) {
      last = held;
      share(held);
    }
    if (warned && h.now() - base() < WARN_MS) {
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
      if (t - base() >= IDLE_MS) return end('idle');
      if (warned) {
        // 알림 중 — 서버가 이어 간다고 답해야 활동이 된다
        heldInput = t;
        return ping();
      }
      last = t;
      share(t);
      if (t - touchedAt() >= PING_MS && t - failAt >= RETRY_MS) ping();
    },
    tick() {
      if (done) return;
      const idle = h.now() - base();
      if (idle >= IDLE_MS) end('idle');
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
