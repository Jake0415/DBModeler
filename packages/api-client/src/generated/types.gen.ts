// 생성물 — 손으로 고치지 않는다. 다시 만들기: npm run api:generate -- <OpenAPI 문서 파일>
// 규칙: docs/arch/05-api-contract.md · 생성: @hey-api/openapi-ts(타입) + packages/api-client/src/codegen.ts(operations 표)

export type ClientOptions = {
    baseUrl: `${string}://${string}` | (string & {});
};

export type ApiError = {
    /**
     * packages/domain ERROR_CODES 중 하나
     */
    code: string;
    /**
     * 디자인 가이드 §11.2 형식 문구
     */
    message: string;
    field?: string;
    detail?: unknown;
};

export type LoginRequest = {
    loginId: string;
    password: string;
};

export type Me = {
    id: string;
    name: string;
    roles: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>;
    pwTemp: boolean;
};

export type Term = {
    id: string;
    name: string;
    abbr: string;
    /**
     * 낙관적 잠금 리비전 — 바꿀 때 If-Match로 보낸다
     */
    rev: number;
};

export type TermPage = {
    items: Array<Term>;
    /**
     * 다음 페이지 커서. 마지막 페이지면 null
     */
    nextCursor: string | null;
};

/**
 * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
 */
export type Cursor = string;

export type Limit = number;

/**
 * 읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION
 */
export type IfMatch = string;

/**
 * 같은 제출 재시도를 한 번만 처리하는 키(화면이 제출마다 새로 만든다)
 */
export type IdempotencyKey = string;

export type AuthLoginData = {
    body: LoginRequest;
    path?: never;
    query?: never;
    url: '/api/v1/auth/login';
};

export type AuthLoginErrors = {
    /**
     * 오류 — { code, message, field?, detail? }
     */
    400: ApiError;
    /**
     * 로그인하지 못함
     */
    401: ApiError;
};

export type AuthLoginError = AuthLoginErrors[keyof AuthLoginErrors];

export type AuthLoginResponses = {
    /**
     * 로그인함 — 세션 쿠키를 함께 보낸다
     */
    200: Me;
};

export type AuthLoginResponse = AuthLoginResponses[keyof AuthLoginResponses];

export type DictionaryListTermsData = {
    body?: never;
    path?: never;
    query?: {
        /**
         * 앞 페이지 응답의 nextCursor. 첫 페이지는 비운다
         */
        cursor?: string;
        limit?: number;
        /**
         * 앞부분 일치 검색어(2글자 이상)
         */
        q?: string;
    };
    url: '/api/v1/dictionary/terms';
};

export type DictionaryListTermsErrors = {
    /**
     * 오류 — { code, message, field?, detail? }
     */
    400: ApiError;
    /**
     * 오류 — { code, message, field?, detail? }
     */
    401: ApiError;
    /**
     * 권한 없음
     */
    403: ApiError;
};

export type DictionaryListTermsError = DictionaryListTermsErrors[keyof DictionaryListTermsErrors];

export type DictionaryListTermsResponses = {
    /**
     * 용어 한 페이지
     */
    200: TermPage;
};

export type DictionaryListTermsResponse = DictionaryListTermsResponses[keyof DictionaryListTermsResponses];
