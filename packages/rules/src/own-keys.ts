/**
 * id 키 사전 도우미(TP2602s-R2-01) — 엔터티 · 속성 id는 클라이언트 문서에서 오므로 `__proto__` · `constructor` · `toString` 같은 값이 올 수 있다.
 * 일반 객체에 그대로 쓰면 상속 속성을 판정으로 읽거나(엔터티 간 섞임) `__proto__` 쓰기로 프로토타입이 바뀐다(서버 전체 오염).
 * 판정 맵은 프로토타입 없는 객체로 만들고, 읽을 때는 자기 키만 본다(밖에서 만든 일반 객체 판정 맵도 안전하게).
 */

/** 프로토타입 없는 빈 사전 — `__proto__`도 보통 키로 들어간다 */
export const ownDict = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;

/** 자기 키만 읽기 — 상속 속성은 없는 것(undefined)으로 */
export const ownGet = <T>(o: Readonly<Record<string, T>> | null | undefined, k: string): T | undefined =>
  o != null && Object.hasOwn(o, k) ? o[k] : undefined;
