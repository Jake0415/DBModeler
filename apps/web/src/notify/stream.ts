/**
 * SSE 연결 하나(T-P3-703) — GET /api/v1/events. 계약 = 조각 notify.openapi.json x-sse, 상수 = @neodb/domain SSE_*.
 * - 끊김(CONNECTING)은 브라우저가 스스로 다시 붙는다. 200이 아닌 응답이면 EventSource는 CLOSED로 멈추므로 간격을 늘려(3초 → 60초) 스스로 다시 연다.
 * - bye reconnect false → 닫는다. TOO_MANY는 그대로 끝, 세션 이유는 잠시 뒤 check()로 세션을 보고 정한다(같은 사람의 새 세션이면 다시 연다 — 비밀번호 변경).
 */
import { SSE_BYE, SSE_EVENTS, SSE_LIMITS, type SseByeCode, type SseEvent } from '@neodb/domain';

export interface EventsHandlers {
  /** bye 말고 온 이벤트 — false면 이 연결을 끝낸다(다른 사람의 연결) */
  event: (name: Exclude<SseEvent, 'bye'>, data: unknown) => boolean;
  /** 세션이 끝났다는 bye — check()로 확인하기 전 */
  ended?: () => void;
  /** 다시 열어도 되는가 — 세션 확인 */
  check: (why: 'bye' | 'closed') => Promise<'retry' | 'stop'>;
  /** 한 사람의 연결이 너무 많아 이 탭이 밀려났다 */
  tooMany: () => void;
}

const RETRY_MAX_MS = 60_000;
/** bye 뒤 세션 확인까지 — 같은 브라우저의 새 로그인 응답(쿠키)이 먼저 도착하게 */
const BYE_CHECK_MS = 1000;
export const retryDelay = (attempt: number): number => Math.min(RETRY_MAX_MS, SSE_LIMITS.retryMs * 2 ** attempt);

function parse(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 연결을 연다 — 끊는 함수를 돌려준다. EventSource가 없는 환경이면 아무것도 하지 않는다 */
export function connectEvents(h: EventsHandlers): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  let es: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let done = false;

  const end = () => {
    done = true;
    clearTimeout(timer);
    es?.close();
  };
  const later = (ms: number, why: 'bye' | 'closed') => {
    es?.close();
    clearTimeout(timer);
    timer = setTimeout(() => {
      void h.check(why).then((v) => {
        if (done) return;
        if (v === 'retry') open();
        else end();
      });
    }, ms);
  };
  const onBye = (code: unknown) => {
    const rule = Object.hasOwn(SSE_BYE, String(code)) ? SSE_BYE[code as SseByeCode] : null;
    if (!rule || rule.reconnect) return; // 서버가 닫으면 브라우저가 다시 붙는다
    if (code === 'TOO_MANY') {
      end();
      h.tooMany();
    } else {
      h.ended?.();
      later(BYE_CHECK_MS, 'bye');
    }
  };
  function open() {
    const s = new EventSource('/api/v1/events');
    es = s;
    for (const name of SSE_EVENTS)
      s.addEventListener(name, (e) => {
        const data = parse((e as MessageEvent<string>).data);
        if (done || es !== s || !data) return;
        if (name === 'bye') return onBye(data.code);
        if (name === 'ready') attempt = 0;
        if (!h.event(name, data)) end();
      });
    s.onerror = () => {
      if (!done && es === s && s.readyState === 2) later(retryDelay(attempt++), 'closed');
    };
  }
  open();
  return end;
}
