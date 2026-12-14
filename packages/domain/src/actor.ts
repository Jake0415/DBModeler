/**
 * 쓰기 요청 행위자 확인(F-721 · D-077 R4-01 · T-P3-001) — 계약.
 *
 * 문제: 같은 브라우저의 다른 탭에서 다른 계정으로 로그인해 쿠키가 바뀐 뒤, 원래 탭이 `/auth/me`로 알아채기 전에 보낸
 * 쓰기 요청이 새 계정으로 처리된다(앞 계정이 쓴 내용이 새 계정 이름 · 권한으로 기록됨). 화면만으로는 닫을 수 없다.
 *
 * 규칙:
 * - 화면(공용 클라이언트 `@neodb/api-client`)은 쓰기 요청(ACTOR_METHODS)에 **화면이 알고 있는 계정 id**를 ACTOR_HEADER로 붙인다.
 *   제외 operation(ACTOR_EXEMPT_OPERATIONS)에는 붙이지 않는다.
 * - 서버(전역 가드 — T-P3-002)는 인증 직후 · 권한 판정 전에 헤더 계정 ≠ 세션 계정이면 **쓰기 전에** 409 SESSION_ACTOR_MISMATCH로 거절한다.
 *   **복수 헤더(같은 헤더 여러 번 — 배열 · 쉼표로 합친 값)도 같은 코드(reason missing)로 거절한다**(F-840 — 값이 같아도)
 *   (감사 · 업무 변경 없음). **쿠키 세션 쓰기 요청에 헤더가 없어도 같은 코드로 거절한다**(ACTOR_HEADER_REQUIRED — D-077 추천).
 * - 이 확인은 **설정으로 끄지 않는다**(D-077 — 끄면 보안이 낮아진다). 끄는 환경변수 · 설정 칸을 만들지 않는다.
 * - 화면은 거절을 받으면 `/auth/me`를 다시 확인해 계정 바뀜 처리(D-056)로 넘기고 멱등 키 · 간직본은 버린다(T-P3-003).
 */

/** 행위자 헤더 이름(HTTP 헤더는 대소문자 구분 없음 — 비교는 소문자로). 계약 조각 `#/components/parameters/ActorId`의 name */
export const ACTOR_HEADER = 'X-NeoDB-Actor';

/** 헤더를 붙이는(서버가 확인하는) 메서드 — 상태를 바꾸는 메서드 전부. GET · HEAD · OPTIONS는 대상 아님 */
export const ACTOR_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type ActorMethod = (typeof ACTOR_METHODS)[number];

/** 쿠키 세션 쓰기 요청에 헤더가 없으면 거절한다(D-077 추천). 상수로만 둔다 — 설정으로 바꾸지 않는다 */
export const ACTOR_HEADER_REQUIRED = true as const;

/** 거절 오류 코드 — errors.ts ERROR_DEFS의 SESSION_ACTOR_MISMATCH(409) */
export const ACTOR_MISMATCH_CODE = 'SESSION_ACTOR_MISMATCH' as const;

/** 거절 detail.reason — missing = 헤더 없음(또는 꼴이 틀림), mismatch = 헤더 계정 ≠ 세션 계정 */
export const ACTOR_MISMATCH_REASONS = ['missing', 'mismatch'] as const;
export type ActorMismatchReason = (typeof ACTOR_MISMATCH_REASONS)[number];
/** 거절 응답 detail — 계정 id는 싣지 않는다(새 계정 id를 앞 탭에 알려 줄 이유가 없다) */
export interface ActorMismatchDetail {
  reason: ActorMismatchReason;
}

/** 헤더 값 상한 — 계정 id(문자열) 길이 */
export const ACTOR_ID_MAX = 128;
/** 보이는 ASCII에서 쉼표(0x2c)를 뺀 글자 — 쉼표는 HTTP가 같은 헤더 여러 개를 하나로 합칠 때 쓰는 구분자라 계정 id에 두지 않는다(F-840) */
const ACTOR_RE = /^[\x21-\x2b\x2d-\x7e]+$/;

/**
 * 헤더 값 꼴 — 1 ~ 128자 · 보이는 ASCII(빈칸 · 쉼표 없음). 꼴이 틀리면 공용 클라이언트는 붙이지 않고 서버는 ‘missing’으로 본다.
 * 복수 헤더(F-840): 같은 헤더가 여러 번 오면 Node는 배열로 주거나(일부 헤더) ‘a, b’처럼 쉼표로 합친다 — 둘 다 꼴이 틀린 값(missing)으로 거절한다.
 * 값이 모두 같아도 거절한다(어느 쪽이 화면 값인지 알 수 없다 — 중간 장비가 덧붙였을 수 있다).
 */
export function isActorId(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= ACTOR_ID_MAX && ACTOR_RE.test(v);
}

/** 제외 operation — 행위자 확인을 하지 않는 쓰기 요청 */
export interface ActorExemptOperation {
  readonly operationId: string;
  readonly method: ActorMethod;
  /** 문서의 경로 키 */
  readonly path: string;
  readonly reason: string;
}

/**
 * 제외 목록 — contract/open-operations.json의 @public · @session을 하나씩 판정한 결과(T-P3-001):
 * | operation | 판정 | 이유 |
 * | authLogin (POST, @public) | 제외 | 요청 전에는 계정이 없다(세션을 만드는 요청). 다른 계정으로 바꿔 로그인하는 것도 이 요청이다 |
 * | authLogout (POST, @session) | 제외 | 세션을 끝내는 요청 — 계정이 바뀌어 있어도 로그아웃은 막지 않는다(막으면 세션이 남는다 · 화면은 어차피 로그인으로 간다) |
 * | authChangePassword (POST, @session) | **대상** | 계정을 바꾸지 않고 그 계정의 비밀번호를 바꾼다 — 다른 탭에서 계정이 바뀌었으면 새 계정 비밀번호를 바꾸게 되므로 확인한다. 변경 전용 세션도 화면은 `/auth/me` id를 안다 |
 * | authGetMe (GET, @session) | 해당 없음 | 읽기(GET) — 대상 메서드가 아니다. 화면이 계정 바뀜을 알아채는 요청 |
 * | authBreakGlass (POST, @public — T-P4-301) | 제외 | 비상 로그인 — 로그인과 같다(요청 전에는 계정이 없다) |
 * | authSsoSamlAcs (POST, @public — T-P4-301) | 제외 | SAML 돌아오기 — IdP 사이트에서 오는 폼 POST라 화면 헤더가 있을 수 없다(RelayState · 흐름 쿠키 · 서명 · 재생 막기로 확인) |
 * 두 줄은 auth-sso 조각(T-P4-301)의 operation이다 — 302가 앱 문서에 실으면서 contract/open-operations.json에 옮겼다(D-143, 조각 검사용 사본은 api-client test/fixtures/auth-sso.open-operations.json).
 * 권한 id가 붙은 쓰기 operation은 모두 대상이다.
 */
export const ACTOR_EXEMPT_OPERATIONS: readonly ActorExemptOperation[] = [
  { operationId: 'authLogin', method: 'POST', path: '/api/v1/auth/login', reason: '로그인 — 요청 전에는 계정이 없다(세션을 만들고, 다른 계정으로 바꿔 로그인하는 요청)' },
  { operationId: 'authLogout', method: 'POST', path: '/api/v1/auth/logout', reason: '로그아웃 — 세션을 끝내는 요청, 계정이 바뀌어 있어도 막지 않는다(막으면 세션이 남는다)' },
  { operationId: 'authBreakGlass', method: 'POST', path: '/api/v1/auth/break-glass', reason: '관리자 비상 로그인(T-P4-301) — 로그인과 같다(요청 전에는 계정이 없다)' },
  { operationId: 'authSsoSamlAcs', method: 'POST', path: '/api/v1/auth/sso/saml/acs', reason: 'SAML 돌아오기(T-P4-301) — IdP 사이트에서 오는 폼 POST라 화면의 행위자 헤더가 있을 수 없다(흐름 쿠키 · 서명 · 재생 막기로 확인)' },
];

/** 대상 메서드인가(대소문자 무시) */
export function isActorMethod(method: string): boolean {
  return (ACTOR_METHODS as readonly string[]).includes(method.toUpperCase());
}

/** 제외 operation인가 — 메서드 · 경로(문서의 경로 키)로 */
export function isActorExempt(method: string, path: string): boolean {
  const m = method.toUpperCase();
  return ACTOR_EXEMPT_OPERATIONS.some((e) => e.method === m && e.path === path);
}

/** 이 요청에 행위자 헤더가 필요한가 — 대상 메서드이고 제외 operation이 아님 */
export function needsActorHeader(method: string, path: string): boolean {
  return isActorMethod(method) && !isActorExempt(method, path);
}

/**
 * 서버 판정(T-P3-002 가드가 쓰는 순수 함수) — 쿠키 세션 쓰기 요청에서 헤더 값과 세션 계정을 견준다.
 * 통과면 null, 거절이면 detail.reason. 대상 판정(needsActorHeader)은 부르는 쪽이 먼저 한다.
 * headerValue는 요청 헤더 값 그대로(Node IncomingHttpHeaders — string | string[] | undefined). 배열 · 쉼표 결합형(복수 헤더)은 missing(F-840).
 */
export function judgeActor(headerValue: string | readonly string[] | null | undefined, sessionUserId: string): ActorMismatchReason | null {
  // 헤더 없음 · 복수 헤더 = 거절(ACTOR_HEADER_REQUIRED) — 끄는 분기를 두지 않는다
  if (typeof headerValue !== 'string') return 'missing';
  if (!isActorId(headerValue)) return 'missing';
  return headerValue === sessionUserId ? null : 'mismatch';
}
