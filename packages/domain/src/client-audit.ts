/**
 * 클라이언트 사건 감사(T-P3-004 · F-642) — 서버에 쓰기 요청이 없는 화면 사건을 감사에 남긴다(POST /api/v1/audit/client-events).
 * 예: 모델 화면 [버리고 이동](BH-model-504 — 목업 model.html 2267줄 pushAudit). 서버 저장이 안 된 편집을 버리므로 서버에는 그 사실을 알 길이 없다.
 *
 * 규칙
 * 1. 허용 사건만(CLIENT_AUDIT_EVENTS) — 모르는 사건은 400. 사건마다 필요한 권한 id(perm)를 서버가 가드 + 범위(업무 영역 model.edit)로 다시 본다.
 * 2. 감사 행의 act · target · why는 서버가 만든다(clientAuditRow) — 화면이 보낸 글을 그대로 act · target으로 쓰지 않는다(감사 위조 방지).
 *    target의 시스템 · 모델 이름 · 버전은 서버가 areaId · ver로 DB에서 읽는다. 화면이 주는 것은 건수 · 보관 못 한 이유(keepWhy)뿐.
 * 3. 횟수 제한(CLIENT_AUDIT_RATE) — 같은 사람 · 같은 사건이 perSec초 안에 max건을 넘으면 409 CONFLICT_STATE(기록하지 않음).
 */

/** 허용 사건 → 필요한 권한 id · 감사 act(목업 글자 그대로) */
export const CLIENT_AUDIT_EVENTS = {
  'model.discard_leave': { perm: 'model.edit', act: '저장 안 된 편집 버리고 이동' },
} as const;
export type ClientAuditEventName = keyof typeof CLIENT_AUDIT_EVENTS;

/** 보관 못 한 이유(keepWhy) 최대 길이 */
export const CLIENT_AUDIT_EVENT_MAX = 200;
/** 같은 사람 · 같은 사건 횟수 제한 — perSec초 안에 max건 */
export const CLIENT_AUDIT_RATE = { max: 30, perSec: 60 } as const;

/** model.discard_leave 입력 — sys · model · ver는 서버가 DB에서 읽은 값 */
export interface ClientAuditDiscardLeave {
  sys: string;
  model: string;
  ver: number;
  /** 화면의 저장 안 된 편집 건수(0이면 1건으로 — 목업 Math.max(unsaved, 1)) */
  unsaved: number;
  /** 서버 저장 · 브라우저 보관을 못 한 이유(빈 값이면 ‘서버 미저장’) */
  keepWhy: string;
}

/** 감사 행 칸(AuditWriteInput의 act · target · why) — 목업 model.html 2267줄과 같은 글 */
export function clientAuditRow(ev: ClientAuditEventName, x: ClientAuditDiscardLeave): { act: string; target: string; why: string } {
  const keep = x.keepWhy.trim().slice(0, CLIENT_AUDIT_EVENT_MAX);
  return {
    act: CLIENT_AUDIT_EVENTS[ev].act,
    target: `${x.sys} · ${x.model} v${x.ver}`,
    why: `편집 ${Math.max(Math.trunc(x.unsaved) || 0, 1)}건 · ${keep || '서버 미저장'}`,
  };
}
