// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

export type ClientOptions = {
    baseUrl: string;
};

export type ApiError = {
    /**
     * packages/domain ERROR_CODES 중 하나
     */
    code: 'AUTH_REQUIRED' | 'AUTH_INVALID_CREDENTIALS' | 'AUTH_ACCOUNT_LOCKED' | 'AUTH_ACCOUNT_STOPPED' | 'AUTH_ACCOUNT_EXPIRED' | 'AUTH_TEMP_PASSWORD_EXPIRED' | 'AUTH_PASSWORD_MISMATCH' | 'AUTH_PASSWORD_WEAK' | 'AUTH_PASSWORD_SAME' | 'SESSION_EXPIRED' | 'SESSION_REVOKED' | 'SESSION_PASSWORD_CHANGE_REQUIRED' | 'SESSION_ORIGIN_MISMATCH' | 'FORBIDDEN' | 'FORBIDDEN_SCOPE' | 'FORBIDDEN_STALE_PERMISSION' | 'FORBIDDEN_SELF_ROLE_CHANGE' | 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_REQUIRED_SELECT' | 'VALIDATION_FORMAT' | 'VALIDATION_MALFORMED' | 'NOT_FOUND' | 'CONFLICT_STALE_REVISION' | 'CONFLICT_DUPLICATE' | 'CONFLICT_STATE' | 'LOCK_HELD' | 'SERVER_INTERNAL' | 'SERVER_UNAVAILABLE' | 'SERVER_AUDIT_FAILED';
    /**
     * 화면이 쓰는 추가 값(개인정보 · 내부 경로 금지)
     */
    detail?: unknown;
    /**
     * 입력 검증의 칸 이름
     */
    field?: string;
    /**
     * 디자인 가이드 §11.2 형식 문구
     */
    message: string;
};

export type AuditEvent = {
    act: string;
    actorId: string | null;
    actorName: string | null;
    after: {
        [key: string]: unknown;
    } | null;
    at: string;
    before: {
        [key: string]: unknown;
    } | null;
    forId: string | null;
    id: string;
    ip: string | null;
    kind: 'admin' | 'work';
    result: 'ok' | 'denied' | 'failed';
    sysCode: string | null;
    target: string;
    why: string;
};

export type AuditEventPage = {
    counts: {
        /**
         * 기간 안 전체(보는 사람 범위 안)
         */
        inPeriod: number;
        /**
         * 기간 안에서 종류 · 검색까지 맞은 수
         */
        matched: number;
        /**
         * 기간보다 오래된 기록 수 — 전체 기간이면 0
         */
        older: number;
    };
    items: Array<AuditListItem>;
    /**
     * 다음 페이지 커서 — 마지막 페이지면 null
     */
    nextCursor: string | null;
};

export type AuditListItem = {
    /**
     * 내용(동작)
     */
    act: string;
    actor: {
        id: string | null;
        /**
         * 당시 이름
         */
        name: string | null;
    };
    /**
     * UTC · 마이크로초까지
     */
    at: string;
    /**
     * 관리 / 업무 구분
     */
    category: 'admin' | 'work';
    /**
     * 바뀐 칸 이름(전후 값은 목록에 넣지 않는다)
     */
    changed: Array<string>;
    /**
     * 대리였다면 원 담당자 ID
     */
    for: string | null;
    id: string;
    ip: string | null;
    /**
     * 종류(목업 칩) — 대응 없는 동작은 null(전체에서만)
     */
    kind: 'self' | 'purge' | 'appr' | 'role' | 'set' | 'dict' | 'model' | null;
    result: 'ok' | 'denied' | 'failed';
    sysCode: string | null;
    target: string;
    /**
     * 사유
     */
    why: string;
};

export type ChangePasswordRequest = {
    current: string;
    next: string;
};

export type LoginRequest = {
    id: string;
    password: string;
};

export type LoginResult = {
    ok: true;
    /**
     * 임시 비밀번호 — 바꾸기 전에는 비밀번호 변경만 된다
     */
    pwChangeRequired: boolean;
};

export type Me = {
    /**
     * 할 수 있는 권한 id(packages/rules PERMS)
     */
    can: Array<string>;
    id: string;
    kind: 'in' | 'out' | 'aud' | null;
    name: string;
    pwChangeRequired: boolean;
    roleNames: Array<string>;
    roles: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
    /**
     * 시스템 코드 목록 또는 ["전체"]
     */
    systems: Array<string>;
    /**
     * 사용 기한(YYYY-MM-DD)
     */
    until: string | null;
};

export type Ok = {
    ok: true;
};

export type AuditListEventsData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/audit';
};

export type AuditListEventsErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · FORBIDDEN
     */
    403: ApiError;
};

export type AuditListEventsError = AuditListEventsErrors[keyof AuditListEventsErrors];

export type AuditListEventsResponses = {
    /**
     * 감사 로그 최근 50건
     */
    200: Array<AuditEvent>;
};

export type AuditListEventsResponse = AuditListEventsResponses[keyof AuditListEventsResponses];

export type AuditLogListEventsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 한 번에 받을 수(기본 50 · 최대 200)
         */
        limit?: number;
        /**
         * 앞 응답의 nextCursor(첫 페이지는 비움)
         */
        cursor?: string;
        /**
         * 사용자 · 대상 · 내용 · 사유 부분 일치(단어 모두 · 100자까지)
         */
        q?: string;
        /**
         * 종류(목업 칩) — 비우면 전체. 영구 삭제(purge)는 영구 삭제 기록 표가 생기기 전까지 0건
         */
        kind?: 'self' | 'purge' | 'appr' | 'role' | 'set' | 'dict' | 'model';
        /**
         * 기간 — 최근 30일 · 최근 1년 · 전체(서버 시각 기준)
         */
        period?: '30' | '365' | 'all';
    };
    url: '/api/v1/audit/events';
};

export type AuditLogListEventsErrors = {
    /**
     * 오류 — VALIDATION_MALFORMED
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_PASSWORD_CHANGE_REQUIRED · FORBIDDEN
     */
    403: ApiError;
};

export type AuditLogListEventsError = AuditLogListEventsErrors[keyof AuditLogListEventsErrors];

export type AuditLogListEventsResponses = {
    /**
     * 감사 로그 한 페이지 — 최근 순(at · id 내림차순) · 기간 안 수 · 맞은 수 · 더 오래된 수
     */
    200: AuditEventPage;
};

export type AuditLogListEventsResponse = AuditLogListEventsResponses[keyof AuditLogListEventsResponses];

export type AuthLoginData = {
    body: LoginRequest;
    path?: never;
    query?: never;
    url: '/api/v1/auth/login';
};

export type AuthLoginErrors = {
    /**
     * 오류 — AUTH_INVALID_CREDENTIALS · AUTH_ACCOUNT_LOCKED · AUTH_ACCOUNT_STOPPED · AUTH_ACCOUNT_EXPIRED · AUTH_TEMP_PASSWORD_EXPIRED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
};

export type AuthLoginError = AuthLoginErrors[keyof AuthLoginErrors];

export type AuthLoginResponses = {
    /**
     * 로그인함 — 세션 쿠키를 함께 보낸다
     */
    200: LoginResult;
};

export type AuthLoginResponse = AuthLoginResponses[keyof AuthLoginResponses];

export type AuthLogoutData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/auth/logout';
};

export type AuthLogoutErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
};

export type AuthLogoutError = AuthLogoutErrors[keyof AuthLogoutErrors];

export type AuthLogoutResponses = {
    /**
     * 로그아웃함 — 세션 쿠키를 지운다
     */
    200: Ok;
};

export type AuthLogoutResponse = AuthLogoutResponses[keyof AuthLogoutResponses];

export type AuthGetMeData = {
    body?: never;
    path?: never;
    query?: never;
    url: '/api/v1/auth/me';
};

export type AuthGetMeErrors = {
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
};

export type AuthGetMeError = AuthGetMeErrors[keyof AuthGetMeErrors];

export type AuthGetMeResponses = {
    /**
     * 나 — 역할 · 담당 · 할 수 있는 일
     */
    200: Me;
};

export type AuthGetMeResponse = AuthGetMeResponses[keyof AuthGetMeResponses];

export type AuthChangePasswordData = {
    body: ChangePasswordRequest;
    path?: never;
    query?: never;
    url: '/api/v1/auth/password';
};

export type AuthChangePasswordErrors = {
    /**
     * 오류 — AUTH_PASSWORD_MISMATCH · AUTH_PASSWORD_WEAK · AUTH_PASSWORD_SAME
     */
    400: ApiError;
    /**
     * 오류 — AUTH_REQUIRED · SESSION_EXPIRED · SESSION_REVOKED
     */
    401: ApiError;
    /**
     * 오류 — SESSION_ORIGIN_MISMATCH
     */
    403: ApiError;
};

export type AuthChangePasswordError = AuthChangePasswordErrors[keyof AuthChangePasswordErrors];

export type AuthChangePasswordResponses = {
    /**
     * 비밀번호를 바꿈 — 다른 세션은 끝나고 새 세션 쿠키를 보낸다
     */
    200: Ok;
};

export type AuthChangePasswordResponse = AuthChangePasswordResponses[keyof AuthChangePasswordResponses];
