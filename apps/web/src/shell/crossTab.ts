/**
 * 다른 탭 변경 알림 — 목업 app.js 3816 ~ 3824줄(storage 이벤트 → 토스트 한 번). 제품은 자료가 서버에 있으니 같은 브라우저의 탭끼리 BroadcastChannel로 알린다:
 * - 계정: 셸이 그려질 때 지금 계정 정체(id + 역할 · 조회 범위 서명)를 알린다. 다른 탭에서 다른 정체가 그려지면 이 탭에 오류 토스트(BH-_shell-062).
 * - 상태: 공용 API 클라이언트의 쓰기(POST · PUT · PATCH · DELETE)가 성공하면 알린다 → 다른 탭에 안내 토스트(BH-_shell-063).
 *   인증 · 검사 · 미리보기 · 판정처럼 상태를 바꾸지 않는 쓰기는 알리지 않는다.
 * 처리 자체는 서버가 실행 때 다시 검사한다(계정이 바뀐 요청 = 409 SESSION_ACTOR_MISMATCH — ActorMismatchWatch). 이 알림은 일찍 알려 줄 뿐이다.
 */
/** actor.sig = 계정 정체 서명(sessionIdentity identityOf — 사용자 · 역할 · 담당 시스템 · 구분). 같은 id라도 서명이 다르면 바뀐 것(TP3705-04) */
export type CrossTabMsg = { kind: 'actor'; id: string; sig?: string } | { kind: 'state' };

const CHANNEL = 'neodb-cross-tab';
let channel: BroadcastChannel | null | undefined;
const listeners = new Set<(m: CrossTabMsg) => void>();

function ch(): BroadcastChannel | null {
  if (channel !== undefined) return channel;
  try {
    channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL) : null;
  } catch {
    channel = null;
  }
  if (channel) {
    channel.onmessage = (e: MessageEvent) => {
      const m = e.data as Partial<CrossTabMsg> | null;
      if (m && (m.kind === 'state' || (m.kind === 'actor' && typeof m.id === 'string'))) listeners.forEach((f) => f(m as CrossTabMsg));
    };
  }
  return channel;
}

export function postCrossTab(m: CrossTabMsg): void {
  try {
    ch()?.postMessage(m);
  } catch {
    /* 닫힌 채널 — 무시 */
  }
}

export function onCrossTab(f: (m: CrossTabMsg) => void): () => void {
  ch();
  listeners.add(f);
  return () => void listeners.delete(f);
}

const WRITE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** 상태를 바꾸지 않는 쓰기 — 인증 · 검사 · 미리보기(이름 붙은 것 포함: naming-preview) · 판정 · 찾기 · 내려받기(TP3705-03) */
const NOT_STATE = /\/api\/v1\/auth\/|\/([a-z0-9]+-)*(check|checks|preview|judge|judge-names|validate|search|dry-run|recheck|download)(\/|\?|$)/;

/** 성공한 상태 쓰기인가 */
export function isStateWrite(method: string, url: string, status: number): boolean {
  if (!WRITE.has(method.toUpperCase()) || status < 200 || status >= 300) return false;
  let path = url;
  try {
    path = new URL(url, 'http://x').pathname;
  } catch {
    /* 그대로 */
  }
  return path.startsWith('/api/v1/') && !NOT_STATE.test(path);
}

/** fetch 감싸기 — 성공한 상태 쓰기면 다른 탭에 알린다(응답은 그대로) */
export function watchStateFetch(fetchFn: typeof fetch): typeof fetch {
  return async (input, init) => {
    const res = await fetchFn(input, init);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (isStateWrite(method, url, res.status)) postCrossTab({ kind: 'state' });
    return res;
  };
}
