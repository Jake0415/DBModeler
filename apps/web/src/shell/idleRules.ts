/**
 * 세션 만료 감시 규칙(BH-_shell-061 · SC-57 — 목업 app.js 3832 ~ 3852, T-P4-010 정정 · F-1294 · TP4004-01 · 02 · 04 · R1 · R2).
 * 입력(키 · 누름 · 휠) 없이 25분이면 만료 5분 전 알림(닫힐 때까지 남음 + [계속 쓰기]), 30분이면 만료 화면으로.
 * 서버 유휴 만료(apps/api session.service SESSION_IDLE_MIN 기본 30분)와 같은 길이다.
 * - 서버 연장(TP4004-01): 서버는 인증 요청의 마지막 사용 시각(lastSeen)으로 만료한다 — 브라우저 시계만 되돌리면 서버는 그대로 끝난다.
 *   그래서 입력이 있으면 PING_MS마다 한 번 인증 요청(touch — 나 조회)을 보내고, 알림 중 입력은 곧바로 보낸 뒤 **성공한 다음에만** 알림을 닫고 ‘세션을 이어 갑니다’.
 *   서버가 401이면(서버 쪽 유휴 만료 · 로그아웃) 같은 만료 화면으로. 실패(네트워크 · 5xx)면 알림을 남기고 다음 입력에서 다시 묻는다.
 *   - 실패한 확인은 아무 시각도 갱신하지 않는다: 알림 중 입력은 확인이 성공해야 활동 시각이 되고, 공유 확인 시각(TOUCH_KEY)은 성공한 요청만 쓴다.
 *   - **알림**은 서버가 확인했을 가장 이른 시각(보수적 추정 = min(브라우저 활동, 마지막 성공 확인을 보낸 시각 − SEEN_LAG_MS) — 서버는 60초 안의
 *     요청이면 lastSeen을 다시 쓰지 않는다, guards.ts · session.service resolve)에서 25분에 띄운다. 보통은 입력 뒤 CONFIRM_MS에 조용히 한 번 확인해
 *     추정이 입력 시각과 같아진다(입력 기준 25분 알림). 확인이 실패해 추정이 이르면 알림도 이르게 뜨고, 문구의 ‘25분’은 실제 입력 없는 분이 된다(D-127).
 *   - **자동 확인은 마지막 입력마다 한 번**(수정 4 — R31): 입력 없이 보내는 조용한 확인은 같은 마지막 입력에 대해 최대 1회, 그 입력 + CONFIRM_MS 무렵에만
 *     (늦게 돈 타이머가 입력 + CONFIRM_UNTIL_MS를 넘겼으면 보내지 않는다). 실패해도 같은 입력으로 다시 보내지 않는다(알림이 일찍 뜨는 D-127 경로).
 *     그래서 입력 없이 늘어나는 서버 활동은 입력 1회당 요청 하나다. 같은 세션의 여러 탭 사이에서도 한 번이다(수정 5 — 공유 기록 AUTO_KEY =
 *     ‘세션 표지:마지막 공유 입력 시각’을 Web Locks 안에서 확인 · 기록한 탭만 보낸다).
 *   - **만료 시각은 하나**(수정 4 — R32): 마지막 입력 + 30분. 타이머가 늦게 돌아 알림을 늦게 띄웠어도 그 시각에 끝내고, 알림의 남은 시간도 그 시각에서 센다.
 *     보수적 추정 30분이 지나도 그 전에 [계속 쓰기] · 입력이 오면 확인부터 보내고 성공이면 이어 간다(R21). 서버가 401로 답하면 바로 만료 화면(서버가 끝냈다).
 *   - **진행 중 확인은 기다린다**(수정 4 — 01): 만료 시각에 [계속 쓰기] · 입력으로 보낸 확인의 답이 아직 없으면 최대 WAIT_MS 기다린다.
 *     성공이면 이어 가고, 실패 · 401 · WAIT_MS 초과면 만료. 마감은 확인을 보내는 순간 정한 절대 시각(만료 시각 + WAIT_MS)이고, 그 시각의 재기를
 *     요청과 함께 건다. 마감을 넘겨 처리된 답은 성공이어도 만료다(수정 5 — R41).
 *   - 공유 확인 시각은 요청을 보낸 세션 표지 = 지금 표지이고 더 최신일 때만 쓴다(TP4004-R2 — 늦게 온 성공 응답이 덮지 않게).
 * - 탭 사이 공유(TP4004-02): 같은 브라우저의 탭들은 서버 세션 하나를 함께 쓴다. 마지막 활동 시각을 공유 저장소(localStorage)에 쓰고,
 *   잴 때마다 공유된 최신 값으로 다시 본다 — 다른 탭에서 작업 중이면 이 탭이 알리거나 끝내지 않는다(25분 알림도 공유 시각 기준).
 * - 절전 복귀(TP4004-04): 30분 넘게 멈췄다 돌아온 첫 입력은 시각을 덮기 전에 만료부터 본다.
 * - 세션 표지(TP4004-R1 · R2): 로그인할 때 새 표지를 쓰고 공유 시각을 비운다 · 로그아웃하면 지운다. 스스로 로그아웃하기 전에 표지가 바뀌었으면(다른 탭이 다시 로그인) 로그아웃하지 않는다.
 */
import { sessionKeepText, sessionWarnText } from '@neodb/domain';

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
/**
 * 확인되지 않은 활동(마지막 성공 확인 − SEEN_LAG_MS보다 뒤의 입력)이 있으면 그 입력에서 이만큼 지난 뒤 한 번 조용히 확인한다.
 * 60초가 지난 확인은 서버가 그 입력보다 뒤의 lastSeen을 갖게 하고, 재기 한 번만큼 더 기다려 알림이 재기 간격만큼 늦게 떠도
 * 서버 만료가 화면이 보인 5분보다 먼저 오지 않는다.
 */
export const CONFIRM_MS = SEEN_LAG_MS + TICK_MS;
/** 조용한 확인의 마감 — 마지막 입력에서 이만큼 지난 뒤에 돈(늦은) 타이머는 보내지 않는다(R31 — 입력 없이 서버 활동을 늘리지 않게) */
export const CONFIRM_UNTIL_MS = 5 * 60e3;
/** 만료 시각에 아직 답이 없는 [계속 쓰기] · 입력 확인을 기다리는 최대 시간(01) */
export const WAIT_MS = 10e3;
/** 알림 전 확인이 실패한 뒤 다시 보내는 최소 간격(키 입력마다 보내지 않게) — 알림 중에는 기다리지 않는다 */
export const RETRY_MS = 10e3;
/** 공유 시각을 다시 쓰는 최소 간격(키 입력마다 다른 탭을 깨우지 않게) */
const SHARE_MS = 1000;
export const SHARED_KEY = 'neodb.idle.last';
/** 마지막으로 서버 세션 활동을 갱신한(성공한) 확인 요청을 보낸 시각(공유) */
export const TOUCH_KEY = 'neodb.idle.touch';
/**
 * 이 탭에서 답을 기다리는 확인 요청(셸 감시 · 모델 화면 활동 요청 F-393 공용, F-1346).
 * 공유 확인 시각(TOUCH_KEY)은 성공한 뒤에만 쓰므로, 같은 입력에 두 쪽이 동시에 보내는 것은 이것으로 막는다.
 * 보낸 지 RETRY_MS가 넘은 요청 · 지금보다 뒤의 보낸 시각은 막지 않는다(답 없는 요청 하나가 영영 막지 않게).
 * 겹쳐 보내지 않은 쪽은 그 요청의 성공 여부(touchOutcome)로 자기 주기를 채웠는지 정한다(TPG4F1-01 — 실패하면 곧 자기 요청을 보낸다).
 */
/** 확인 결과 — denied = 401(셸이 만료 처리를 맡는다 — 다른 쪽이 다시 보내지 않는다, TPG4F1-R11) */
export type TouchOutcome = 'ok' | 'fail' | 'denied';
const flying = new Set<{ at: number; ok: Promise<TouchOutcome> }>();
/** 기본 성공 · 거절 판단 — api-client 결과({ ok: true } · { status: 401 }) */
const resultOk = (r: unknown): boolean => typeof r === 'object' && r !== null && (r as { ok?: unknown }).ok === true;
const resultDenied = (r: unknown): boolean => typeof r === 'object' && r !== null && (r as { status?: unknown }).status === 401;
export function trackTouch<T>(sentAt: number, p: Promise<T>, isOk: (r: T) => boolean = resultOk, isDenied: (r: T) => boolean = resultDenied): Promise<T> {
  const e = { at: sentAt, ok: p.then((r): TouchOutcome => (isOk(r) ? 'ok' : isDenied(r) ? 'denied' : 'fail'), (): TouchOutcome => 'fail') };
  flying.add(e);
  const done = () => void flying.delete(e);
  p.then(done, done);
  return p;
}
const live = (now: number) => [...flying].filter((e) => e.at <= now && now - e.at < RETRY_MS);
export function touchInFlight(now: number): boolean {
  return live(now).length > 0;
}
/** 지금 진행 중인 확인들의 결과 — 하나라도 성공하면 ok, 아니면 하나라도 401이면 denied, 그 밖은 fail. 진행 중인 확인이 없으면 null */
export function touchOutcome(now: number): Promise<TouchOutcome> | null {
  const es = live(now);
  return es.length ? Promise.all(es.map((e) => e.ok)).then((rs) => (rs.includes('ok') ? 'ok' : rs.includes('denied') ? 'denied' : 'fail')) : null;
}
/** 로그인마다 새로 쓰는 세션 표지(공유) */
export const SESSION_KEY = 'neodb.idle.session';
/** 자동 확인을 이미 보낸 ‘세션 표지:마지막 공유 입력 시각’(공유 — 탭 사이에서도 입력마다 한 번, 수정 5 R31). Web Locks 이름으로도 쓴다 */
export const AUTO_KEY = 'neodb.idle.autoConfirm';

/**
 * 세션 남은 시간 값(T-P4-304 — 계약 SessionTiming: /auth/me의 session.idleMin · warnMin, 302가 싣는다).
 * 입력 없이 warnMs면 알림, idleMs면 만료 화면. 값이 없거나 틀리면(범위 5 ~ 480분 · 1 ~ 30분 · 알림이 만료보다 앞) 기본값 30분 · 5분 전.
 */
export interface IdleTiming { idleMs: number; warnMs: number }
export const DEFAULT_TIMING: IdleTiming = Object.freeze({ idleMs: IDLE_MS, warnMs: WARN_MS });
const intIn = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
export function timingOf(s: unknown): IdleTiming {
  if (!s || typeof s !== 'object') return DEFAULT_TIMING;
  const { idleMin, warnMin } = s as Record<string, unknown>;
  if (!intIn(idleMin, 5, 480) || !intIn(warnMin, 1, 30) || warnMin >= idleMin) return DEFAULT_TIMING;
  return { idleMs: idleMin * 60e3, warnMs: (idleMin - warnMin) * 60e3 };
}
/** ‘세션을 이어 갑니다 — 다시 n분 …’(n = 알림까지 입력 없는 분) */
export const keepText = (t: IdleTiming = DEFAULT_TIMING): string => sessionKeepText(Math.round(t.warnMs / 60e3));
export const KEEP_TEXT = keepText();
export const KEEP_LABEL = '계속 쓰기';
/**
 * 알림 문구(목업) — inputIdle = 마지막 입력에서 지난 시간.
 * 남은 시간은 만료 시각(마지막 입력 + 30분)까지 분(올림, 최소 1분 — 목업 app.js Math.max(1, …) 그대로. 타이머가 늦어 1분 안에 떠도 ‘1분 뒤’ — 수정 5 R42).
 * 입력 기준 25분 전에 떴으면(보수적 추정 — D-127) ‘25분’ 대신 실제 입력 없는 분(내림, 최소 1분).
 */
export const warnText = (inputIdle: number, t: IdleTiming = DEFAULT_TIMING): string =>
  sessionWarnText((t.idleMs - inputIdle) / 60e3, inputIdle >= t.warnMs ? Math.round(t.warnMs / 60e3) : Math.max(1, Math.floor(inputIdle / 60e3)));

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
    s.removeItem(AUTO_KEY);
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
/**
 * 자동 확인 차지(R31) — 공유 기록이 이미 key면 false(다른 탭이 보냈다), 아니면 key를 쓰고 true.
 * 탭 사이 경합은 부르는 쪽이 Web Locks(AUTO_KEY) 안에서 부른다. 저장소를 못 읽거나 못 쓰면 이 탭만으로 잰다(true).
 */
export function claimOnce(s: Store, key: string): boolean {
  try {
    if (s.getItem(AUTO_KEY) === key) return false;
    s.setItem(AUTO_KEY, key);
  } catch {
    /* 이 탭만으로 */
  }
  return true;
}
/** 로그아웃 — 표지와 공유 시각을 지운다 */
/**
 * 잠금(AUTO_KEY) 안에서 자동 확인을 차지한다(R31) — 차지(공유 기록 쓰기) 전에 still(그 입력이 아직 마지막이고 5분 상한 안인가)을
 * 다시 본다(F-1330 · R51: 잠금 대기가 길어지면 진입 때의 검사는 낡는다). 지금도 보낼 수 있고 이 탭이 차지했으면 send.
 */
export function claimAuto(s: Store, key: string, send: () => void, still: () => boolean): void {
  if (still() && claimOnce(s, key)) send();
}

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
  /** 지금 세션 표지(공유) — 확인을 보낼 때와 답이 왔을 때 같아야 공유 확인 시각을 쓴다(R2). 없으면 늘 같다고 본다 */
  session?: () => string;
  /** ms 뒤에 한 번 다시 재 달라(알림 중 입력의 확인을 보낼 때 그 대기 마감에 — 재기 간격과 상관없이 마감에 끝내게, R41). 없으면 다음 재기에서 */
  wake?: (ms: number) => void;
  /**
   * 탭 사이에서 key(세션 표지:마지막 공유 입력 시각)마다 한 번만 send를 부른다(R31 — 다른 탭이 이미 보냈으면 부르지 않는다).
   * 없으면 이 탭에서 바로 보낸다.
   */
  confirmOnce?: (key: string, send: () => void, still: () => boolean) => void;
  /** 세션 남은 시간 값(T-P4-304 — 서버 SessionTiming). 없으면 기본값(30분 · 25분 알림) */
  timing?: () => IdleTiming;
  /** 이 탭의 다른 확인(모델 화면 활동 요청 등)이 답을 기다리는 중 — 알림 전 입력 확인은 보내지 않는다(F-1346 — 같은 입력에 겹쳐 보내지 않게). 없으면 늘 아니라고 본다 */
  busy?: () => boolean;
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
  // 자동 확인을 이미 보낸 마지막 입력 시각(R31 — 같은 입력에 한 번)
  let confirmedFor = -Infinity;
  let pinging = false;
  let pingAt = -Infinity;
  // 화면을 연 요청(나 조회)이 이미 서버 활동을 갱신했다(성공한 확인으로 센다)
  let okAt = h.now();
  let failAt = -Infinity;
  // 확인 중에 들어온 알림 중 입력(성공하면 활동 시각이 된다)
  let heldInput = 0;
  // 지금보다 뒤의 공유 값(다른 탭의 시계가 앞섬 · 시계를 되돌림)은 믿지 않는다 — 영영 만료되지 않게 되므로
  const fresh = (v: number) => (v <= h.now() ? v : 0);
  /** 마지막 입력(이 탭 · 공유) — 스스로 끝내기는 이 시각 기준 */
  const latest = () => {
    const s = fresh(h.readShared());
    if (s > last) last = s;
    return last;
  };
  const touchedAt = () => Math.max(okAt, fresh(h.readTouched?.() ?? 0));
  /** 보수적 추정 — 브라우저 활동과 서버가 확인했을 가장 이른 시각 중 이른 쪽. **알림에만** 쓴다(R21) */
  const base = () => Math.min(latest(), touchedAt() - SEEN_LAG_MS);
  /** 만료 시각은 하나(R32) — 마지막 입력 + 30분. 알림을 언제 띄웠는지와 상관없다(늦은 타이머 · 절전 복귀도 이 시각을 넘기면 바로) */
  const tm = () => h.timing?.() ?? DEFAULT_TIMING;
  const overdue = (now: number) => now - latest() >= tm().idleMs;
  // 알림 중 입력의 확인을 기다리는 마감 — 그 확인을 보내는 순간 정한 절대 시각(만료 시각 + WAIT_MS, R41)
  let waitUntil = -Infinity;
  /** 만료 시각에 [계속 쓰기] · 입력의 확인 답을 기다리는 중(01) — 마감(waitUntil)까지 */
  const waiting = (now: number) => pinging && heldInput > 0 && now < waitUntil;
  /** 만료 시각이 지났다 — 기다리는 확인이 있으면 그 답(또는 마감)까지 미루고, 없으면 끝낸다 */
  const lapse = (now: number) => {
    if (!waiting(now)) return end('idle');
    h.wake?.(waitUntil - now);
  };
  const share = (t: number) => {
    if (t - written < SHARE_MS) return;
    written = t;
    h.writeShared(t);
  };
  const end = (reason: ExpireReason) => {
    done = true;
    h.expire(reason);
  };
  // 확인 요청 차례 — 답이 RETRY_MS 넘게 오지 않은 요청은 새 요청이 대신한다(그 늦은 답은 확인 시각만 남긴다)
  let seq = 0;
  const ping = () => {
    if (pinging && h.now() - pingAt < RETRY_MS) return;
    pinging = true;
    const id = ++seq;
    const sentAt = h.now();
    pingAt = sentAt;
    if (heldInput) {
      // 알림 중 입력의 확인 — 대기 마감을 지금 절대 시각으로 정하고, 그 시각의 재기를 요청과 함께 건다(재기가 늦어도 마감에 끝내게 — R41)
      waitUntil = latest() + tm().idleMs + WAIT_MS;
      h.wake?.(waitUntil - sentAt);
    }
    const mark = h.session?.();
    void h.touch().then(
      (r) => settle(r, sentAt, mark, id),
      () => settle('fail', sentAt, mark, id),
    );
  };
  const settle = (r: TouchResult, sentAt: number, mark: string | undefined, id: number) => {
    const current = id === seq;
    if (current) pinging = false;
    if (done) return;
    if (r === 'expired') return end('server');
    if (r === 'ok') {
      okAt = Math.max(okAt, sentAt);
      // 공유 확인 시각 — 요청을 보낸 세션 그대로이고 더 최신일 때만(늦게 온 응답 · 다른 탭의 재로그인이 덮지 않게 — R2)
      if (h.session?.() === mark && sentAt > fresh(h.readTouched?.() ?? 0)) h.writeTouched?.(sentAt);
    }
    // 대신된 지난 요청 — 알림 중 입력은 지금 요청의 답으로 판단한다
    if (!current) return;
    const held = heldInput;
    heldInput = 0;
    // 대기 마감을 넘긴 답 — 타이머보다 먼저 처리돼도 성공이어도 만료(입력을 활동 시각으로 반영하기 전에 — R41)
    const now = h.now();
    // 요청별 수락은 보낼 때 정한 마감만 본다(F-1329 · R41) — 다른 탭 활동(공유 입력 시각)은 세션 유지(overdue) 판단에만 쓴다
    const late = held > 0 && now >= waitUntil;
    if (late && overdue(now)) return end('idle');
    if (r === 'fail') {
      failAt = h.now(); // 아무 시각도 갱신하지 않는다 — 알림은 남고, 다음 입력에서 다시
    } else if (!late) {
      if (held > last) {
        last = held;
        share(held);
      }
      // 알림 중 입력의 확인이 성공 — 이어 간다고 안내(입력 없는 확인이 늦게 와 알림이 필요 없어진 때는 아래 재기에서 조용히 닫는다)
      if (held && warned && h.now() - base() < tm().warnMs) {
        warned = false;
        h.dropWarn();
        h.kept();
      }
    }
    // 확인 중 미룬 알림 · 확인 실패 뒤의 알림을 바로 다시 잰다
    measure();
  };
  const measure = () => {
    if (done) return;
    const now = h.now();
    if (overdue(now)) return lapse(now);
    const input = latest();
    const inputIdle = now - input;
    // 확인되지 않은 활동 — 입력 뒤 CONFIRM_MS 무렵 한 번만 조용히 확인한다(R31 — 실패해도 같은 입력으로 다시 보내지 않음 ·
    // 늦게 돈 타이머가 CONFIRM_UNTIL_MS를 넘겼으면 보내지 않음 · 알림 중에는 입력이 있을 때만 보낸다)
    // 탭 사이에서도 한 번(R31 — 세션 표지:마지막 공유 입력 시각을 공유 기록으로 차지한 탭만 보낸다)
    if (!warned && !pinging && confirmedFor !== input && inputIdle >= CONFIRM_MS && inputIdle < CONFIRM_UNTIL_MS && input > touchedAt() - SEEN_LAG_MS) {
      confirmedFor = input;
      // 잠금을 기다린 뒤에도 다시 본다(F-1330 · R51) — 그사이 새 입력이 들어왔거나 5분 상한을 넘겼으면 공유 기록 · 요청 없이 그만둔다
      const still = () => !done && !pinging && !warned && latest() === input && h.now() - input < CONFIRM_UNTIL_MS;
      const send = () => {
        if (still()) ping();
      };
      if (h.confirmOnce) h.confirmOnce(`${h.session?.() ?? ''}:${input}`, send, still);
      else send();
    }
    const idle = now - base();
    if (idle >= tm().warnMs) {
      // 확인 중이면 이른 알림을 미룬다 — 답이 오면 다시 잰다(답이 RETRY_MS 넘게 오지 않으면 띄운다)
      // 이 탭의 다른 확인(모델 화면 활동 요청 — busy)이 답을 기다리는 중이어도 같은 확인 대기로 본다(TPG4F1-02 — 그 확인 때문에 셸 입력 확인을 건너뛰었다)
      if (!warned && !(pinging && now - pingAt < RETRY_MS) && !h.busy?.()) {
        warned = true;
        h.warn(warnText(inputIdle, tm()));
      }
    } else if (warned && !pinging) {
      // 다른 탭에서 이어 갔다 — 이 탭의 알림만 조용히 닫는다(이어 간다는 안내는 그 탭에서)
      warned = false;
      h.dropWarn();
    }
  };
  share(last);
  return {
    input() {
      if (done) return;
      const t = h.now();
      // 입력 기준 30분이 지났다(절전 복귀 첫 입력 포함 — TP4004-04) — 시각을 덮기 전에 끝낸다(기다리는 확인이 있으면 그 답을 — 01)
      if (overdue(t)) return lapse(t);
      if (warned) {
        // 알림 중 — 서버가 이어 간다고 답해야 활동이 된다(추정 만료 시각이 지났어도 확인부터 — R21)
        heldInput = t;
        return ping();
      }
      last = t;
      share(t);
      if (t - touchedAt() >= PING_MS && t - failAt >= RETRY_MS && !h.busy?.()) ping();
    },
    tick() {
      measure();
    },
  };
}
