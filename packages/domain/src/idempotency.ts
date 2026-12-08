/**
 * 멱등 키 공용 규칙(F-484) — api.idempotency_keys.key(0006 · 계약 #/components/parameters/IdempotencyKey maxLength) ·
 * model.model_versions.freeze_key(0009 — collab 고정 키)가 같은 1 ~ 128자. API 헤더 검사(@neodb/db isValidIdempotencyKey) ·
 * collab 내부 RPC 파서(collab-rpc.ts)가 이 함수 하나를 쓴다.
 */
export const IDEMPOTENCY_KEY_MAX = 128;

/** PostgreSQL integer(int4) 상한 — 버전(ver) 같은 integer 칸을 받는 파서의 범위 */
export const INT4_MAX = 2_147_483_647;

/** 보이는 ASCII(0x21 ~ 0x7E)와 빈칸 — 헤더 값으로 오갈 수 있는 글자 */
const KEY_RE = /^[\x20-\x7e]+$/;

/** 키 꼴 — 1 ~ 128자 · 보이는 ASCII와 빈칸 · 빈칸만은 아님 */
export function isIdempotencyKey(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= IDEMPOTENCY_KEY_MAX && KEY_RE.test(v) && v.trim() !== '';
}
