// 보내는 순간의 동기 문(T-P2-602c 수정 3 · TP2602c-R2-01 · §13.2).
// Hocuspocus 4.9.0은 beforeSync 훅이 끝난 뒤 열람 권한을 다시 보지 않고 readSyncStep1() → connection.send()로 응답한다(MessageReceiver).
// 훅에서 막으면 훅과 전송 사이의 await 틈에 review 전환이 끼어든다. 그래서 막는 근거를 연결의 마지막 출구(Connection.send)로 옮긴다:
// 문서 내용을 담은 메시지는 직렬화된 바이트를 소켓에 넘기기 직전, 같은 동기 구간에서 메모리 값(읽기 문 · 닫힘 사유 · 열람 확인 회차)만 보고 판정한다.
// 지금 판정할 수 없으면(열람 판정 중 · 이 회차 확인 없음) 그 연결의 메시지를 순서대로 붙들고, 판정이 끝난 뒤 다시 동기로 확인해 보내거나 버린다.
import type { Connection } from '@hocuspocus/server';

// 원시 메시지 = [주소 varString][종류 varUint]([Sync 하위형 varUint] …) — Hocuspocus 4.9.0 MessageType
export const MSG_SYNC = 0;
export const MSG_AWARENESS = 1;
export const MSG_SYNC_REPLY = 4;
export const MSG_BROADCAST_STATELESS = 6;
export const MSG_CLOSE = 7;
const SYNC_STEP1 = 0;

/** 원시 메시지의 종류 · Sync 하위형(Sync · SyncReply만, 그 밖은 -1). 못 읽으면 null */
export function outgoingKind(raw: Uint8Array): { type: number; sub: number } | null {
  let i = 0;
  const uint = (): number => {
    let n = 0, mult = 1;
    for (;;) {
      if (i >= raw.length) return -1;
      const b = raw[i++]!;
      n += (b & 0x7f) * mult;
      if (b < 0x80) return n;
      mult *= 128;
    }
  };
  const len = uint();
  if (len < 0 || i + len > raw.length) return null;
  i += len;
  const type = uint();
  if (type < 0) return null;
  if (type !== MSG_SYNC && type !== MSG_SYNC_REPLY) return { type, sub: -1 };
  const sub = uint();
  return sub < 0 ? null : { type, sub };
}

/**
 * 문서 내용을 담을 수 있는 메시지인가 — Sync · SyncReply의 SyncStep2 · Update, 인식 정보(awareness — 선택한 엔터티 등), 클라이언트가 퍼뜨리는 stateless.
 * SyncStep1(상태 벡터) · 서버 알림(stateless) · 저장 확인 · 닫기 · 인증은 내용이 아니다. 읽을 수 없으면 내용으로 본다(fail closed).
 */
export function carriesContent(raw: Uint8Array): boolean {
  const k = outgoingKind(raw);
  if (k === null) return true;
  if (k.type === MSG_SYNC || k.type === MSG_SYNC_REPLY) return k.sub !== SYNC_STEP1;
  return k.type === MSG_AWARENESS || k.type === MSG_BROADCAST_STATELESS;
}

const isClose = (raw: Uint8Array): boolean => outgoingKind(raw)?.type === MSG_CLOSE;

/** send = 지금 보냄 · hold = 판정이 끝날 때까지 붙듦 · drop = 버림(닫혔거나 문서에서 떨어진 연결) */
export type SendVerdict = 'send' | 'hold' | 'drop';

export interface SendGate<C extends Connection = Connection> {
  /** 지금 이 연결로 문서 내용을 보내도 되는가 — 동기 · 메모리 값만(DB 조회 금지) */
  verdict(c: C): SendVerdict;
  /** hold 뒤 — 판정이 끝나기를 기다린다. 돌아오면 같은 동기 구간에서 verdict를 다시 본다. 던지면 붙든 메시지를 버린다(연결은 settle이 닫는다) */
  settle(c: C): Promise<void>;
  /** 보내지 않고 버렸다 — 붙든 것을 한꺼번에 버리면 한 번(n = 버린 내용 메시지 수) */
  dropped(c: C, n: number): void;
  /** 붙든 메시지가 상한을 넘었다 — 버린 뒤 부른다(연결을 닫는다) */
  overflow(c: C): void;
  /** 연결마다 붙들 수 있는 메시지 수 */
  maxHeld: number;
}

/**
 * 연결의 send를 감싼다 — 문서에 연결이 등록되는 순간(Connection 생성자의 addConnection, 첫 send 전)에 부른다.
 * 붙든 메시지가 있으면 뒤 메시지(내용 아님 포함)도 순서대로 붙든다. 닫기 메시지는 붙든 것을 버리고 바로 보낸다.
 */
export function gateSends<C extends Connection>(c: C, gate: SendGate<C>): void {
  const raw = c.send.bind(c);
  let held: Uint8Array[] | null = null;
  const contentIn = (q: readonly Uint8Array[]): number => q.reduce((n, m) => n + (carriesContent(m) ? 1 : 0), 0);
  const discard = (): void => {
    const n = held ? contentIn(held) : 0;
    held = null;
    if (n > 0) gate.dropped(c, n);
  };

  c.send = (m: Uint8Array): void => {
    if (held !== null) {
      if (isClose(m)) { discard(); raw(m); return; }
      held.push(m);
      if (held.length > gate.maxHeld) { discard(); gate.overflow(c); }
      return;
    }
    if (!carriesContent(m)) { raw(m); return; }
    const v = gate.verdict(c);
    if (v === 'send') { raw(m); return; }
    if (v === 'drop') { gate.dropped(c, 1); return; }
    held = [m];
    void drain();
  };

  async function drain(): Promise<void> {
    for (;;) {
      const q = held;
      if (q === null) return;
      try {
        await gate.settle(c);
      } catch {
        if (held === q) discard();
        return;
      }
      if (held !== q) return; // 기다리는 동안 닫힘 · 상한으로 버려졌다
      // 여기부터 동기 — 확인과 보내기 사이에 await가 없다
      while (q.length > 0) {
        const m = q[0]!;
        if (carriesContent(m)) {
          const v = gate.verdict(c);
          if (v === 'hold') break; // 다시 판정 중 — 남은 것은 그대로 붙든다
          if (v === 'drop') { discard(); return; }
        }
        q.shift();
        raw(m);
        if (held !== q) return; // 보내다 연결이 닫혔다(닫기 메시지가 붙든 것을 버렸다)
      }
      if (q.length === 0) { held = null; return; }
    }
  }
}
