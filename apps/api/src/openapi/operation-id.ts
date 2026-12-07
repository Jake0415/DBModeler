const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * operationId = {모듈}{동사}{대상}(05 §1) — 모듈은 컨트롤러 이름(AuthController → auth), 동사 · 대상은 핸들러 이름(getMe → GetMe).
 * 문서 내보내기(document.ts)와 실행 중 요청(멱등 키 범위 — common/idempotency.interceptor.ts)이 같은 함수로 만든다.
 * 따로 둔 이유: document.ts는 AppModule을 불러오므로 앱 안 제공자가 불러오면 순환 참조가 된다.
 */
export const operationIdOf = (controllerKey: string, methodKey: string) => `${lowerFirst(controllerKey.replace(/Controller$/, ''))}${upperFirst(methodKey)}`;
