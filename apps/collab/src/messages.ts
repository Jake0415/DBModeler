// Hocuspocus 4.9.0 메시지 판별 — 원시 메시지 [주소 varString][종류 varUint]([Sync 하위형 varUint] …).
// 종류: 0 Sync · 4 SyncReply(서버의 SyncStep1에 대한 응답 — Hocuspocus는 Sync와 같은 경로로 문서에 적용한다). 그 밖(인식 정보 · stateless 등)은 문서를 바꾸지 않는다.
export const MSG_SYNC = 0;
export const MSG_SYNC_REPLY = 4;
export const SYNC_STEP1 = 0;
export const SYNC_STEP2 = 1;
export const SYNC_UPDATE = 2;

/** 문서를 바꿀 수 있는 쓰기 메시지인가 — Sync · SyncReply의 SyncStep2 · Update(수정 2 TP2403-R1-01: SyncReply 경로 포함) */
export function isWriteMessage(raw: Uint8Array): boolean {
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
  if (len < 0 || i + len > raw.length) return false;
  i += len;
  const type = uint();
  if (type !== MSG_SYNC && type !== MSG_SYNC_REPLY) return false;
  const sub = uint();
  return sub === SYNC_STEP2 || sub === SYNC_UPDATE;
}
