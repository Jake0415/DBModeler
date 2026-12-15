/**
 * DDL 올리기 본문 한도 · 413 응답(T-P5-102 수정 1 — TP5102-04). 의존이 없는 작은 모듈: routes.ts(Fastify bodyLimit) · error.filter(413 코드) · ddl-upload.service가 같이 쓴다.
 */
import { DDL_LIMITS } from '@neodb/domain';

/** 붙여넣기(파일 이름 없음)의 서버 기본 이름 — 계약 ModelImportDdlUpload.fileName */
export const DDL_PASTE_NAME = 'DDL 붙여넣기.sql';

/**
 * DDL 올리기 경로의 JSON 본문 한도 — sql 상한(UTF-8 DDL_LIMITS.maxBytes)을 JSON으로 보낼 때의 최악(제어 문자 1바이트 → `\u00XX` 6바이트 = 6배) + 다른 칸 여유 1 MiB.
 * 디코딩한 sql이 상한 이하면 본문 한도에서 거절되지 않는다. 한도 안에서 sql이 상한을 넘으면 서비스가 UTF-8 바이트로 다시 재서 413 VALIDATION_FILE_TOO_LARGE
 */
export const DDL_BODY_LIMIT = DDL_LIMITS.maxBytes * 6 + 1024 * 1024;

/** DDL 올리기 경로(전역 접두어 포함, 질의 문자열 뺀 요청 경로) */
const DDL_PATH_RE = /^\/api\/v1\/systems\/[^/]+\/model-imports\/ddl\/?$/;
export const isDdlUploadPath = (path: string | undefined): boolean => !!path && DDL_PATH_RE.test(path);
