/**
 * 오류 코드 목록 · 오류 응답 모양 — 설계 docs/arch/01-backend-architecture-v1.md 82줄(domain = 오류 코드 · 문구 키) · §6(189줄):
 * 오류는 `{ code, message, field?, detail? }`, code = 이 목록, message = 디자인 가이드 §11.2 형식(문구는 messages.ts).
 * 근거(basis)는 코드마다 문서 · 줄로 남긴다. 추측으로 늘리지 않는다 — 새 코드는 근거와 함께 계약 담당이 더한다.
 */
import { formatMessage, type MessageKey, type MessageParams } from './messages.js';
import { SYSTEM_CODE_RE } from './catalog.js';

/** 영역 — 인증 · 세션 · 권한 · 입력 검증 · 찾을 수 없음 · 충돌 · 잠금(고정 중) · 서버 */
export const ERROR_AREAS = ['auth', 'session', 'permission', 'validation', 'not_found', 'conflict', 'lock', 'server'] as const;
export type ErrorArea = (typeof ERROR_AREAS)[number];

export interface ErrorDef {
  code: string;
  area: ErrorArea;
  /** 기본 HTTP 상태 */
  status: number;
  key: MessageKey;
  /** 근거 문서 · 줄 */
  basis: string;
}

const ARCH = 'arch/01-backend-architecture-v1';
const DBCAT_C1 = 'ux/review/customer-feedback-1201/03-c1-contract.md';
const DBCAT_C3 = 'ux/review/customer-feedback-1201/12-c3-contract.md';

export const ERROR_DEFS = [
  // 인증 — 401 (지금 apps/api는 소문자 코드 'unauthenticated' 하나 — BE가 이 목록으로 옮긴다)
  { code: 'AUTH_REQUIRED', area: 'auth', status: 401, key: 'error.auth.required', basis: 'apps/api common/errors.ts unauth · guards.ts 48줄' },
  { code: 'AUTH_INVALID_CREDENTIALS', area: 'auth', status: 401, key: 'error.auth.invalidCredentials', basis: 'mockups/login.html 74줄 · ux/14 80줄(계정 상태를 드러내지 않음)' },
  { code: 'AUTH_ACCOUNT_LOCKED', area: 'auth', status: 401, key: 'error.auth.accountLocked', basis: 'mockups/login.html 90줄 · ux/14 20줄(5회 실패 10분 잠김)' },
  { code: 'AUTH_ACCOUNT_STOPPED', area: 'auth', status: 401, key: 'error.auth.accountStopped', basis: 'mockups/login.html 88줄 · ux/14 60줄' },
  { code: 'AUTH_ACCOUNT_EXPIRED', area: 'auth', status: 401, key: 'error.auth.accountExpired', basis: 'mockups/login.html 89줄 · ux/29 R-09(사용 기한)' },
  // SSO만 모드의 ID · 비밀번호 로그인(비상 로그인 자격 없음 포함) — 비밀번호를 먼저 확인한 뒤에만(ux/14 80줄). 403: 본인은 확인됐고 이 경로가 막힘(T-P4-301)
  { code: 'AUTH_SSO_ONLY', area: 'auth', status: 403, key: 'error.auth.ssoOnly', basis: 'mockups/login.html 91줄 · ux/14 11 · 83줄(SSO만 — Admin만 비상 로그인)' },
  { code: 'AUTH_TEMP_PASSWORD_EXPIRED', area: 'auth', status: 401, key: 'error.auth.tempPasswordExpired', basis: `mockups/login.html 92줄 · ${ARCH} §13.6(임시 비밀번호 24시간)` },
  { code: 'AUTH_PASSWORD_MISMATCH', area: 'auth', status: 400, key: 'error.auth.passwordMismatch', basis: "apps/api auth.controller.ts 79줄 'wrong_password'" },
  { code: 'AUTH_PASSWORD_WEAK', area: 'auth', status: 400, key: 'error.auth.passwordWeak', basis: "apps/api auth.controller.ts 82줄 'weak_password'" },
  { code: 'AUTH_PASSWORD_SAME', area: 'auth', status: 400, key: 'error.auth.passwordSame', basis: "apps/api auth.controller.ts 83줄 'same_password'" },
  // 세션
  { code: 'SESSION_EXPIRED', area: 'session', status: 401, key: 'error.session.expired', basis: `${ARCH} §13.6(유휴 · 절대 만료) · mockups 세션 만료 안내(login.html 59줄)` },
  { code: 'SESSION_REVOKED', area: 'session', status: 401, key: 'error.session.revoked', basis: `${ARCH} §13.6(회수 · 중지 · 기한 만료 · 초기화 전파) · mypage 세션 로그아웃` },
  { code: 'SESSION_PASSWORD_CHANGE_REQUIRED', area: 'session', status: 403, key: 'error.session.passwordChangeRequired', basis: `${ARCH} §13.6(변경 전용 세션) · apps/api guards.ts 49줄` },
  // 비밀번호 기한 지남 — 변경 전용 세션에서 다른 요청(T-P4-301 · BH-login-029)
  { code: 'SESSION_PASSWORD_EXPIRED', area: 'session', status: 403, key: 'error.session.passwordExpired', basis: `mockups/login.html 95 · 96줄 · ux/14 19 · 61줄(90일) · ${ARCH} §7 208줄` },
  { code: 'SESSION_ORIGIN_MISMATCH', area: 'session', status: 403, key: 'error.session.originMismatch', basis: `${ARCH} §13.6(CSRF · Origin 검사) · apps/api guards.ts 43줄` },
  // 행위자 확인(actor.ts) — 쓰기 요청 헤더 계정 ≠ 세션 계정(또는 헤더 없음). 409: 인증은 됐고(401이면 화면이 새 계정 세션을 버리고 로그인으로 감)
  // 권한 문제도 아니다(403이면 권한 거부로 오인) — 화면 상태(계정)가 서버 상태와 어긋난 충돌이라 화면이 다시 읽는다
  { code: 'SESSION_ACTOR_MISMATCH', area: 'session', status: 409, key: 'error.session.actorMismatch', basis: `D-077 · F-721(다른 탭 계정 바뀜 뒤 쓰기) · ${ARCH} §13.6` },
  // 권한 — 403
  { code: 'FORBIDDEN', area: 'permission', status: 403, key: 'error.permission.forbidden', basis: `${ARCH} 190줄 · 디자인 가이드 §11.2 권한 거부 · apps/api guards.ts 54줄` },
  { code: 'FORBIDDEN_SCOPE', area: 'permission', status: 403, key: 'error.permission.scope', basis: `${ARCH} 190줄(범위 밖 대상은 404가 아닌 403)` },
  { code: 'FORBIDDEN_STALE_PERMISSION', area: 'permission', status: 403, key: 'error.permission.changed', basis: 'mockups/assets/app.js 288줄(‘권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요’) · ux/29 R-13' },
  { code: 'FORBIDDEN_SELF_ROLE_CHANGE', area: 'permission', status: 403, key: 'error.permission.selfRoleChange', basis: 'mockups/assets/app.js 2776줄 사용자 관리(‘자기 역할은 스스로 바꿀 수 없습니다’)' },
  // 입력 검증 — 400
  { code: 'VALIDATION_REQUIRED_INPUT', area: 'validation', status: 400, key: 'error.validation.requiredInput', basis: '디자인 가이드 §11.2 필수 값 안내 · mockups/login.html(ID를 입력하세요)' },
  { code: 'VALIDATION_REQUIRED_SELECT', area: 'validation', status: 400, key: 'error.validation.requiredSelect', basis: '디자인 가이드 §11.2 필수 값 안내(목록 · 날짜는 고르세요)' },
  { code: 'VALIDATION_FORMAT', area: 'validation', status: 400, key: 'error.validation.format', basis: 'ux/14 31줄(형식이 틀리면 막는다) · apps/api common/errors.ts bad()' },
  { code: 'VALIDATION_FILE_TYPE', area: 'validation', status: 400, key: 'error.validation.fileType', basis: 'mockups/import-excel.html 776줄(.xlsx만) · ux/26 §2 ③' },
  // 크기 초과는 413(Payload Too Large) — 업로드 단계에서 막는다(목업 777줄 10MB · 설계 §5.4 · §13.7)
  { code: 'VALIDATION_FILE_TOO_LARGE', area: 'validation', status: 413, key: 'error.validation.fileTooLarge', basis: 'mockups/import-excel.html 777줄(10MB) · ux/26 §2 ③' },
  { code: 'VALIDATION_MALFORMED', area: 'validation', status: 400, key: 'error.validation.malformed', basis: `${ARCH} §6 REST JSON(요청 본문 형식)` },
  // 찾을 수 없음 — 404
  { code: 'NOT_FOUND', area: 'not_found', status: 404, key: 'error.notFound', basis: 'mockups/error.html 37줄(404)' },
  // 충돌 — 409
  { code: 'CONFLICT_STALE_REVISION', area: 'conflict', status: 409, key: 'error.conflict.staleRevision', basis: `${ARCH} §6 188줄(낙관적 잠금 If-Match: rev)` },
  { code: 'CONFLICT_DUPLICATE', area: 'conflict', status: 409, key: 'error.conflict.duplicate', basis: 'ux/14 사용자 등록(ID 중복) · mockups app.js 중복 검사' },
  { code: 'CONFLICT_STATE', area: 'conflict', status: 409, key: 'error.conflict.state', basis: `${ARCH} §6 189줄(오류 응답 · message = §11.2 실패 형식) · §13.4 결재 전이표(실패 결과 · 승인 · 회수 경쟁은 문서 리비전 비교)` },
  // 가져오기 — 적용 직전 다시 판정(26 §8-1 · R2-07 · ${ARCH} §5.4 · §13.7). detail = 바뀐 목록
  { code: 'IMPORT_PLAN_CHANGED', area: 'conflict', status: 409, key: 'error.import.planChanged', basis: `ux/26 §8-1(실행 직전 최신본과 다시 비교 — 바뀐 목록을 보이고 멈춤) · ${ARCH} §5.4` },
  { code: 'IMPORT_BLOCKED', area: 'conflict', status: 409, key: 'error.import.blocked', basis: 'ux/26 §8-3(파일 자체 오류 · 시스템 테이블명 유일은 계속 전체를 막음) · mockups/import-excel.html 629줄' },
  // 산출물 — 출력 전 점검(게이트 B)에 차단이 있어 내려받기 거부(T-P2-701). detail = { block: 차단 수 }
  { code: 'CONFLICT_GATE_BLOCKED', area: 'conflict', status: 409, key: 'error.output.gateBlocked', basis: `${ARCH} §5.5(점검 차단이면 내려받기 막음) · mockups/ddl.html 323줄(‘차단 항목을 고쳐야 내려받을 수 있습니다’) · 20-priority Q-3` },
  // 모델 확정 신청(T-P2-601 · D-040) — 같은 버전을 다른 신청(다른 Idempotency-Key)이 고정 중. 결재 중(review)은 CONFLICT_STATE, 작업본 바뀜은 CONFLICT_STALE_REVISION 재사용
  { code: 'CONFLICT_FROZEN', area: 'lock', status: 409, key: 'error.model.frozen', basis: `${ARCH} §13.1(확정 신청 = 고정 → 검증 → 커밋, 중복 제출은 고정 순번 + 멱등 키로 한 번만) · D-040 ①` },
  // 모델 검증 막음 — 확정 신청 재검사(막음 0건이어야 신청 · 02-flows §5.7 PN-38 활성 조건). 형식은 맞지만 업무 규칙에 걸림 → 422. detail = { block, warn, items }
  { code: 'VALIDATION_MODEL_CHECK', area: 'validation', status: 422, key: 'error.model.checkBlocked', basis: `${ARCH} §5.3(미준수 재검사) · §13.1 ② 재검사 · mockups/assets/app.js 1826줄(M-6 모델 검증 — 막음 0건 = 확정 신청 가능)` },
  // 표준 맞추기 적용(T-P2-501) — 미리보기 뒤 사전 · 타입 · 정책 세대나 판정 규칙 판이 바뀜 → 다시 미리보기. detail = AlignBasisChangedDetail { changed, basis }
  { code: 'ALIGN_BASIS_CHANGED', area: 'conflict', status: 409, key: 'error.align.basisChanged', basis: `${ARCH} §13.3(판정 세대 · 결정은 원본에서 다시 계산) · spec/da-feature-spec/30-metadata-design.md MD-52(확인 후 사전 · 모델이 다시 바뀌면 막음) · 05-api-contract §1(경합 = 409)` },
  // 작업본 시점으로 되돌리기(T-P2-406k · D-053) — 비교 뒤 그사이 저장본이 바뀜(collab plan_changed) 또는 서버가 다시 맞춘 종속 규칙 결과가 보낸 keys와 다름 → 다시 비교. detail = RestorePlanChangedDetail { review, seq }
  { code: 'RESTORE_PLAN_CHANGED', area: 'conflict', status: 409, key: 'error.restore.planChanged', basis: `${ARCH} §13.1 316줄(동료 편집 보호 — baseSeq 뒤 남이 바꾼 항목) · BH-model-521(그사이 저장본이 바뀌면 다시 비교해 보여 주고 멈춤) · 05-api-contract §1(경합 = 409)` },
  // 사전 엑셀 일괄 신청(T-P3-101) — 검증 토큰(파일 + 기준본 + 사전 세대 + 검수 기준 판 + 보정 판)이 신청 때 다름 → 다시 검증. detail = { what: 'policy' | 'dict' | 'fix', rows?: 달라진 행 순번 }
  { code: 'DICT_BATCH_CHANGED', area: 'conflict', status: 409, key: 'error.dictBatch.changed', basis: `ux/07 §4(검증 토큰 · 정책 버전) · E2(낡은 제출 차단 — 달라진 행만 다시 확인) · ${ARCH} §13.7 · mockups/excel-import.html 1012줄` },
  // DB 카탈로그(T-P5-202 · 03-c1-contract · 05-c2-contract) — 파일 상한은 100MB(CAT-5 · R-08, 읽기 전에 크기로), 종류는 CSV · xlsx(CAT-1 · D-159 ⑥)
  { code: 'DBCAT_FILE_TOO_LARGE', area: 'validation', status: 413, key: 'error.dbcat.fileTooLarge', basis: `${DBCAT_C1} §3(상한 100MB · 읽기 전에) · mockups/assets/dbcat.js 312줄` },
  { code: 'DBCAT_FILE_TYPE', area: 'validation', status: 400, key: 'error.dbcat.fileType', basis: `${DBCAT_C1} §3 · §8 CAT-1(CSV + 엑셀, zip은 P6)` },
  // 판 저장 — 미리보기에 막는 문제가 남음(형식은 맞지만 업무 규칙에 걸림 → 422). detail = { blocks: string[] }
  { code: 'DBCAT_BLOCKED', area: 'validation', status: 422, key: 'error.dbcat.blocked', basis: `${DBCAT_C1} §4(막음) · mockups/assets/dbcat.js 384줄` },
  // 판 저장 — 미리보기를 만든 원천 id · 스키마 지문이 지금 원천과 다름(R-04). detail = { preview, current }(지문 다름) · 다른 원천의 미리보기면 { fingerprint: 지금 지문 }(F-1713)
  { code: 'DBCAT_PREVIEW_CHANGED', area: 'conflict', status: 409, key: 'error.dbcat.previewChanged', basis: `${DBCAT_C1} §5 dbcatSave(R-04) · mockups/assets/dbcat.js 386줄` },
  // 판 저장 — 엑셀 미리보기를 worker가 아직 읽는 중(비동기)이거나 읽기에 실패함. detail = { status }
  { code: 'DBCAT_PREVIEW_NOT_READY', area: 'conflict', status: 409, key: 'error.dbcat.previewNotReady', basis: 'T-P5-202 조정자 답(2026-12-15 — 엑셀은 worker가 읽고 미리보기는 비동기)' },
  // 수집 · 원천 변경 — 시스템 사용 중지 · 삭제 · 대체 시스템(SYS_REDIRECT) · 원천 수집 중지(R-14). detail = { reason: DbcatWriteLockReason, why } — domain dbcatWriteGate
  { code: 'DBCAT_WRITE_LOCKED', area: 'conflict', status: 409, key: 'error.dbcat.writeLocked', basis: `${DBCAT_C1} §1 (1회차) 시스템 상태 R-14 · mockups/assets/dbcat.js 55 · 387 · 388줄` },
  // 영구 삭제한 시스템 코드 예약 풀기 — 그 코드의 원천 · 판이 보관 중(CAT-9). DB 트리거 dbcat.code_held가 막고 BE가 이 코드로 바꾼다
  { code: 'DBCAT_CODE_HELD', area: 'conflict', status: 409, key: 'error.dbcat.codeHeld', basis: `${DBCAT_C1} §2 (1회차) CAT-9 · F-036` },
  // DB 카탈로그 C3(T-P5-208 · 12-c3-contract §5) — DDL 판 저장에 막는 문제가 남음. detail = { blocks: ['<파일> <줄>행: 이유'] }(rules dbcatDdlParse)
  { code: 'DBCAT_DDL_INVALID', area: 'validation', status: 422, key: 'error.dbcat.ddlInvalid', basis: `${DBCAT_C3} §2-4 · §5 · BH-db-catalog-059` },
  // CSV · 엑셀과 DDL을 함께 올림 — 읽지 않음(한 판은 한 방식, domain dbcatUploadKind)
  { code: 'DBCAT_MIXED_FORMAT', area: 'validation', status: 422, key: 'error.dbcat.mixedFormat', basis: `${DBCAT_C3} §2-1 · §5 · mockups/db-catalog.html 360줄` },
  // 가져오기 권한 없음 — dbcat.import 역할 없음 · 담당 밖 시스템 · 대상 영역 model.edit 없음(미리보기 · 실행 모두 다시 봄, D-164)
  { code: 'DBCAT_IMPORT_FORBIDDEN', area: 'permission', status: 403, key: 'error.dbcat.importForbidden', basis: `${DBCAT_C3} §1 · §5 · D-164 · mockups/assets/dbcat.js 827줄` },
  // 최신 판이 아님(C3-2) — detail = { latest: 판 id }
  { code: 'DBCAT_SNAPSHOT_NOT_LATEST', area: 'conflict', status: 409, key: 'error.dbcat.snapshotNotLatest', basis: `${DBCAT_C3} §3-1 · §5 C3-2 · mockups/assets/dbcat.js 830줄` },
  // 계획 서명 · 영역 버전 · 저장본 rev가 미리보기 때와 다름 — 쓰지 않고 다시 계산
  { code: 'DBCAT_IMPORT_STALE', area: 'conflict', status: 409, key: 'error.dbcat.importStale', basis: `${DBCAT_C3} §3-4 · §5 · mockups/assets/dbcat.js 858줄` },
  // 가져올 테이블 0(고른 것 없음 · 모두 건너뜀 · 뺌)
  { code: 'DBCAT_IMPORT_EMPTY', area: 'validation', status: 422, key: 'error.dbcat.importEmpty', basis: `${DBCAT_C3} §5 · mockups/db-catalog.html 235줄` },
  // 대상 업무 영역이 판 원천의 시스템 소속(사용 중)이 아님 — 시스템은 요청이 아니라 판에서 정한다
  { code: 'DBCAT_AREA_MISMATCH', area: 'validation', status: 422, key: 'error.dbcat.areaMismatch', basis: `${DBCAT_C3} §3-4 · §5 · mockups/assets/dbcat.js 832줄` },
  // 보관 조회 권한(dbcat.archive) 없음 — 원천 조회보다 먼저(있는 원천인지 알리지 않음, C3-1)
  { code: 'DBCAT_ARCHIVE_FORBIDDEN', area: 'permission', status: 403, key: 'error.dbcat.archiveForbidden', basis: `${DBCAT_C3} §1 · §5 C3-1 · D-164 · mockups/db-catalog.html 92줄` },
  // 공통 엔터티 라이브러리 등록 해제 — 다른 업무 영역이 참조 중(T-P5-402 · RP-R03 · 33 §2 ‘해제 시 사용처 있으면 거부(409 성격)’). detail = { count, areas: [영역 id] }(rules libraryUnregisterBlock)
  { code: 'LIBRARY_IN_USE', area: 'conflict', status: 409, key: 'error.library.inUse', basis: 'ux/33-w2-mockup.md §2 · §3-2 · mockups/model.html 1262줄 · BH-model-549' },
  // 서브타입 정의 저장 거부 — 정의 검사(자기 자신 · 없는 · 참조 · 다른 슈퍼타입 · 구분 속성) 또는 저장된 전략의 전제(split 서브 1개 이상 · one 구분 속성 · each 슈퍼 PK)를 어김(T-P5-402 TP5402-03 · 33 §4).
  // detail = { entityId: 슈퍼타입 id, reason: SubtypeIssue code }(rules subtypeSaveBlock)
  { code: 'MODEL_SUBTYPE_INVALID', area: 'validation', status: 422, key: 'error.model.subtypeInvalid', basis: 'ux/33-w2-mockup.md §4 · §3 sub.phys · mockups/assets/w2.js(w2SubSplit) · TP5402-03' },
  // 감사 로그 내보내기 — 맞은 행이 한 번 상한(AUDIT_EXPORT_MAX 1만)을 넘고 나눠 받기(part)를 고르지 않음. detail = AuditExportTooManyDetail { total, max, parts } (F-1421 · T-P6-102 계약 자리 — 201이 낸다)
  { code: 'AUDIT_EXPORT_TOO_MANY', area: 'validation', status: 422, key: 'error.audit.exportTooMany', basis: 'followups F-1421(202 재리뷰 1 R03 — 1만 행 상한 안내 · 나눠 받기) · mockups/audit.html 103줄(L-12 내보내기)' },
  // 잠금(고정 중) — 409: 설계 §6 오류 상태에 423이 없다 → 충돌 계열 HTTP, 코드 LOCK_HELD로 구분(조정자 방향 TP103-04)
  { code: 'LOCK_HELD', area: 'lock', status: 409, key: 'error.lock.held', basis: `mockups/assets/app.js 3278줄(‘결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요’) · ${ARCH} §6` },
  // 서버
  { code: 'SERVER_INTERNAL', area: 'server', status: 500, key: 'error.server.internal', basis: 'mockups/error.html 40줄(500)' },
  { code: 'SERVER_UNAVAILABLE', area: 'server', status: 503, key: 'error.server.unavailable', basis: "apps/api health.controller.ts 17줄 'db_down'" },
  { code: 'SERVER_AUDIT_FAILED', area: 'server', status: 500, key: 'error.server.auditFailed', basis: `${ARCH} §13.6 감사 통제 · mockups/assets/app.js 450줄(‘감사 로그를 남기지 못했습니다 — 지우지 않았습니다(원래대로 되돌렸습니다)’)` },
] as const satisfies readonly ErrorDef[];

export type ErrorCode = (typeof ERROR_DEFS)[number]['code'];

export const ERROR_CODES: readonly ErrorCode[] = ERROR_DEFS.map((d) => d.code);

export const ERRORS: Readonly<Record<ErrorCode, ErrorDef>> = Object.fromEntries(ERROR_DEFS.map((d) => [d.code, d])) as Record<
  ErrorCode,
  ErrorDef
>;

export function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERRORS, code);
}

/** 코드 → 기본 HTTP 상태. 모르는 코드는 500 */
export function httpStatusOf(code: string): number {
  return isErrorCode(code) ? ERRORS[code].status : 500;
}

/** 오류 응답 본문 — 설계 §6 */
export interface ApiError {
  code: ErrorCode;
  message: string;
  /** 입력 검증일 때 문제 칸 이름 */
  field?: string;
  /** 추가 정보(화면이 쓰는 값) — 개인정보 · 내부 경로를 넣지 않는다 */
  detail?: unknown;
}

/** 코드와 자리표시 값으로 오류 응답을 만든다. 빠진 값은 MessageParamError */
export function apiError(code: ErrorCode, params?: MessageParams, extra: { field?: string; detail?: unknown } = {}): ApiError {
  const out: ApiError = { code, message: formatMessage(ERRORS[code].key, params) };
  if (extra.field !== undefined) out.field = extra.field;
  if (extra.detail !== undefined) out.detail = extra.detail;
  return out;
}

/**
 * 범위 거부(403 FORBIDDEN_SCOPE)의 detail(F-1260 · D-123 ⑤) — 존재 숨김을 지키는 모양.
 * 요청 경로 · 질의에 사용자가 넣은 시스템 코드를 그대로 되돌릴 때만 { systemCode }를 싣는다(꼴이 맞지 않으면 싣지 않음).
 * 입력 하나로만 정해지므로 조회 범위 밖 시스템과 없는 시스템의 응답이 같다 — 이름 · 존재 여부 · 담당자 같은 새 정보는 싣지 않는다.
 * 업무 영역(areaId)으로 거부할 때는 시스템 코드를 싣지 않는다(영역 → 시스템 연결이 새 정보). 되돌리기: 이 칸을 빼면 이전 응답(코드 없음).
 */
export interface ScopeDeniedDetail { systemCode: string }
export function scopeDeniedDetail(input: unknown): ScopeDeniedDetail | undefined {
  return typeof input === 'string' && SYSTEM_CODE_RE.test(input) ? { systemCode: input } : undefined;
}
