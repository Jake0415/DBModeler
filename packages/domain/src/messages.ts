/**
 * 문구 키 → 한국어 기본 문구 · 문구 형식 검사 · 자리표시 채우기.
 * 형식 기준: 디자인 가이드 §11.2(문장 형식) · §11.1(기준어) · §11.3(표기). 목업에 같은 상황 문구가 있으면 그 문구를 따른다.
 * 모두 순수 함수 — DB · DOM 없음. 서버(오류 응답 message)와 화면이 같은 문구를 쓴다.
 */

/**
 * 문구 종류 — 종류마다 형식 규칙이 다르다(§11.2).
 * - failure: `{동작}하지 않았습니다. {원인}. {다음 행동}` — 정확히 세 문장. 첫 문장은 동작 하나로 ‘…지 않았습니다’로 끝나고
 *   (목업 500 화면 근거의 ‘…지 못했습니다’는 FAILURE_COULD_NOT에 이름 붙인 키만), 원인은 지시가 아니며, 끝 문장은 ‘…세요’
 * - denied: 권한 거부 `{역할}만 {동작}할 수 있습니다`
 * - required: 필수 값 안내 — 글자 칸 ‘입력하세요’, 목록 · 날짜 ‘고르세요’
 * - notice: 목업에 같은 상황 문구가 있어 그 글자 그대로 쓰는 것(로그인 · 토스트 · 막힘 사유) — 합니다체 · 공손한 지시만
 *   (조정자 판정 TP103-01: 목업 = 사양. §11.2 형식으로 바꿔 쓰지 않는다. 근거는 mockup 칸)
 */
export type MessageKind = 'failure' | 'denied' | 'required' | 'notice';

/** 목업 근거 — file은 docs/ux/mockups/ 아래 경로, line은 1부터. quote가 없으면 문구 전체가 그 줄과 글자 단위로 같고(자리표시 = 목업의 값 자리), 있으면 그 부분만 같다 */
export interface MockupRef {
  file: string;
  line: number;
  quote?: string;
}

export interface MessageDef {
  kind: MessageKind;
  text: string;
  mockup?: MockupRef;
}

/**
 * 오류 문구. 자리표시 `{이름}` 뒤의 `을(를)` · `이(가)` · `은(는)` · `와(과)` · `으로(로)`는 채울 때 값의 끝소리에 맞춘다.
 * 자리표시 뜻: action = 동작(목적어 포함 가능, ‘하지’ · ‘할’ 앞에 붙는다 — 예 ‘감사 로그를 조회’), roles = 역할 이름 나열(ROLE_NAME, ‘ · ’로),
 * label = 입력 칸 이름, minutes = 남은 분, until = 사용 기한(YYYY-MM-DD), problems = 지키지 않은 비밀번호 규칙 나열(목업 pwProblems, ‘ · ’로),
 * verb = ‘…지 않았습니다’ 바로 앞 동사 줄기(목업 ‘지우지’의 ‘지우’ — 예 ‘역할을 바꾸’ · ‘저장하’).
 */
export const MESSAGES = {
  // 인증 — 로그인 문구는 목업 login.html이 기준(14 §8 로그인 · 80줄: 계정 상태를 드러내지 않는 같은 문구)
  'error.auth.required': { kind: 'failure', text: '요청을 처리하지 않았습니다. 로그인이 필요합니다. 로그인한 뒤 다시 시도하세요' },
  'error.auth.invalidCredentials': {
    kind: 'notice',
    text: 'ID 또는 비밀번호가 맞지 않습니다. 계속 틀리면 계정이 잠길 수 있습니다',
    mockup: { file: 'login.html', line: 74 },
  },
  'error.auth.accountLocked': {
    kind: 'notice',
    text: '비밀번호를 여러 번 틀려 계정이 잠겼습니다. {minutes}분 뒤 다시 시도하거나 관리자에게 잠금 해제를 요청하세요',
    mockup: { file: 'login.html', line: 90 },
  },
  'error.auth.ssoOnly': { kind: 'notice', text: '지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다', mockup: { file: 'login.html', line: 91, quote: '지금은 SSO 로그인만 허용됩니다. 비상 로그인은 관리자만 할 수 있습니다' } },
  'error.auth.accountStopped': { kind: 'notice', text: '사용이 중지된 계정입니다. 관리자에게 문의하세요', mockup: { file: 'login.html', line: 88 } },
  'error.auth.accountExpired': {
    kind: 'notice',
    text: '사용 기한({until})이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요',
    mockup: { file: 'login.html', line: 89 },
  },
  'error.auth.tempPasswordExpired': {
    kind: 'notice',
    text: '임시 비밀번호의 사용 기한(24시간)이 지났습니다. 관리자에게 다시 발급을 요청하세요',
    mockup: { file: 'login.html', line: 92 },
  },
  // 비밀번호 바꾸기 — 목업은 입력 칸 아래 짧은 원인만 보여 준다(mypage.html 139 · 141 · 142줄). 서버 응답은 §11.2 세 문장, 원인 문장에 목업 글자를 그대로 넣는다
  'error.auth.passwordMismatch': {
    kind: 'failure',
    text: '비밀번호를 바꾸지 않았습니다. 지금 비밀번호가 맞지 않습니다. 다시 입력하세요',
    mockup: { file: 'mypage.html', line: 139, quote: '지금 비밀번호가 맞지 않습니다' },
  },
  'error.auth.passwordWeak': {
    kind: 'failure',
    text: '비밀번호를 바꾸지 않았습니다. 새 비밀번호가 규칙에 맞지 않습니다(비밀번호 규칙: {problems}). 규칙에 맞는 새 비밀번호를 입력하세요',
    mockup: { file: 'mypage.html', line: 141, quote: '비밀번호 규칙: ' },
  },
  'error.auth.passwordSame': {
    kind: 'failure',
    text: '비밀번호를 바꾸지 않았습니다. 지금 비밀번호와 같습니다. 지금과 다른 비밀번호를 입력하세요',
    mockup: { file: 'mypage.html', line: 142, quote: '지금 비밀번호와 같습니다' },
  },
  // 세션
  'error.session.expired': { kind: 'failure', text: '요청을 처리하지 않았습니다. 세션이 만료됐습니다. 다시 로그인하세요' },
  'error.session.revoked': { kind: 'failure', text: '요청을 처리하지 않았습니다. 이 기기의 세션이 로그아웃됐습니다. 다시 로그인하세요' },
  'error.session.passwordChangeRequired': {
    kind: 'failure',
    text: '요청을 처리하지 않았습니다. 임시 비밀번호로 로그인했습니다. 새 비밀번호를 먼저 정하세요',
  },
  'error.session.passwordExpired': {
    kind: 'failure',
    text: '요청을 처리하지 않았습니다. 비밀번호를 바꾼 지 {days}일이 지났습니다. 새 비밀번호를 먼저 정하세요',
  },
  'error.session.originMismatch': { kind: 'failure', text: '요청을 처리하지 않았습니다. 다른 출처에서 온 요청입니다. NeoDB 화면에서 다시 시도하세요' },
  // 행위자 확인(F-721 · actor.ts) — 화면은 이 응답을 받으면 /auth/me를 다시 확인해 계정 바뀜 처리(D-056)로 넘긴다
  'error.session.actorMismatch': {
    kind: 'failure',
    text: '요청을 처리하지 않았습니다. 이 화면을 연 뒤 로그인한 계정이 바뀌었습니다. 화면을 새로 고친 뒤 다시 하세요',
  },
  // 권한
  'error.permission.forbidden': { kind: 'denied', text: '{roles}만 {action}할 수 있습니다' },
  'error.permission.scope': {
    kind: 'failure',
    text: '{action}하지 않았습니다. 담당 범위 밖의 대상입니다. 담당 시스템을 확인하거나 관리자에게 권한을 요청하세요',
  },
  'error.permission.changed': {
    kind: 'notice',
    text: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요',
    mockup: { file: 'assets/app.js', line: 291 },
  },
  'error.permission.selfRoleChange': { kind: 'notice', text: '자기 역할은 스스로 바꿀 수 없습니다', mockup: { file: 'assets/app.js', line: 2831 } },
  // 입력 검증
  'error.validation.requiredInput': { kind: 'required', text: '{label}을(를) 입력하세요' },
  'error.validation.requiredSelect': { kind: 'required', text: '{label}을(를) 고르세요' },
  'error.validation.format': { kind: 'failure', text: '저장하지 않았습니다. {label} 형식이 맞지 않습니다. 고친 뒤 다시 저장하세요' },
  // 파일 올리기 — 목업 import-excel.html 776 · 777줄 그대로(file = 올린 파일 이름)
  'error.validation.fileType': {
    kind: 'notice',
    text: '‘{file}’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요',
    mockup: { file: 'import-excel.html', line: 780, quote: '.xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요' },
  },
  'error.validation.fileTooLarge': {
    kind: 'notice',
    text: '‘{file}’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요',
    mockup: { file: 'import-excel.html', line: 781, quote: '10MB를 넘습니다. 불필요한 시트를 지워 주세요' },
  },
  'error.validation.malformed': { kind: 'failure', text: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' },
  // 찾을 수 없음 — 목업 error.html 404
  'error.notFound': {
    kind: 'failure',
    text: '요청을 처리하지 않았습니다. 찾는 대상이 없습니다 — 삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 목록을 새로고침하거나 홈에서 다시 시작하세요',
  },
  // 충돌
  'error.conflict.staleRevision': { kind: 'failure', text: '저장하지 않았습니다. 그사이 다른 사람이 먼저 바꿨습니다. 최신 상태를 다시 불러온 뒤 고치세요' },
  'error.conflict.duplicate': { kind: 'failure', text: '등록하지 않았습니다. 같은 {label}이(가) 이미 있습니다. 다른 값을 입력하세요' },
  // 상태 충돌 — 서버가 거절한 경우(설계 §6 오류 형식 · §13.4 전이표 · 승인 · 회수 경쟁). 목업 app.js 3829줄 ‘다른 탭에서 상태가 바뀌었습니다 — …’는
  // 브라우저 storage 이벤트(다른 탭 알림)라 상황이 다르다 — 원인 · 다음 행동 표현만 살리고 ‘다른 탭에서’는 쓰지 않는다(재리뷰 1 TP103-01)
  'error.conflict.state': { kind: 'failure', text: '{action}하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요' },
  // 가져오기 — 적용 직전 다시 판정(26 §8-1 · §8-3)
  'error.import.planChanged': { kind: 'failure', text: '가져오지 않았습니다. 그사이 대상 영역이 바뀌어 가져오기 계획이 달라졌습니다. 바뀐 목록을 확인한 뒤 다시 가져오세요' },
  'error.import.blocked': { kind: 'failure', text: '가져오지 않았습니다. 파일 전체를 막는 오류가 남아 있습니다. 문제 탭에서 막는 오류를 확인하세요' },
  // 산출물 — 출력 전 점검 차단(T-P2-701, 목업 ddl.html ‘차단 항목을 고쳐야 내려받을 수 있습니다’)
  // DB 카탈로그(T-P5-202) — 문구는 목업 assets/dbcat.js 글을 §11.2 형식으로
  'error.dbcat.fileTooLarge': { kind: 'failure', text: '읽지 않았습니다. 파일 합계가 상한(100MB)을 넘습니다. 스키마를 나눠 추출하거나 파일을 줄인 뒤 다시 올리세요' },
  'error.dbcat.fileType': { kind: 'failure', text: '읽지 않았습니다. ‘{file}’은(는) CSV · 엑셀(.xlsx) 파일이 아닙니다. 추출 SQL 결과를 CSV나 엑셀로 저장해 올리세요' },
  'error.dbcat.blocked': { kind: 'failure', text: '판을 저장하지 않았습니다. 막는 문제 {count}건이 남아 있습니다. 막는 문제를 먼저 해결하세요' },
  'error.dbcat.previewChanged': { kind: 'failure', text: '판을 저장하지 않았습니다. 미리보기를 만든 뒤 원천이나 대상 스키마가 바뀌었습니다. 파일을 다시 올려 미리보기를 새로 만드세요' },
  'error.dbcat.previewNotReady': { kind: 'failure', text: '판을 저장하지 않았습니다. 파일을 아직 읽고 있거나 읽지 못했습니다. 미리보기가 끝난 뒤 다시 저장하세요' },
  'error.dbcat.writeLocked': { kind: 'failure', text: '{action}하지 않았습니다. 지금 이 시스템 · 원천은 수집 · 원천 변경을 할 수 없습니다. 안내된 이유를 확인하세요' },
  'error.dbcat.codeHeld': { kind: 'failure', text: '예약을 풀지 않았습니다. 이 코드의 DB 카탈로그 원천 · 판이 보관되어 있어 옛 판이 같은 코드의 새 시스템에 붙을 수 있습니다. 새 시스템은 다른 코드로 등록하세요' },
  // DB 카탈로그 C3(T-P5-208) — 목업에 같은 상황 문구가 있는 것은 글자 그대로(notice)
  'error.dbcat.ddlInvalid': { kind: 'failure', text: '판을 저장하지 않았습니다. DDL 파일에 막는 문제 {count}건이 남아 있습니다. 파일 · 줄 번호를 보고 고친 뒤 다시 올리세요' },
  'error.dbcat.mixedFormat': { kind: 'notice', text: 'CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요', mockup: { file: 'db-catalog.html', line: 360 } },
  'error.dbcat.importForbidden': { kind: 'notice', text: '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다', mockup: { file: 'assets/dbcat.js', line: 827 } },
  'error.dbcat.snapshotNotLatest': { kind: 'notice', text: '최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요', mockup: { file: 'assets/dbcat.js', line: 830 } },
  'error.dbcat.importStale': { kind: 'notice', text: '그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요', mockup: { file: 'assets/dbcat.js', line: 858 } },
  'error.dbcat.importEmpty': { kind: 'notice', text: '가져올 테이블을 고르세요', mockup: { file: 'db-catalog.html', line: 235 } },
  'error.dbcat.areaMismatch': { kind: 'notice', text: '대상 업무 영역이 판의 시스템에 없습니다 — 같은 시스템의 업무 영역을 고르세요', mockup: { file: 'assets/dbcat.js', line: 832 } },
  'error.dbcat.archiveForbidden': { kind: 'notice', text: '삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다', mockup: { file: 'db-catalog.html', line: 92 } },
  'error.audit.exportTooMany': { kind: 'failure', text: '내려받지 않았습니다. 맞은 기록 {total}건이 한 번에 받을 수 있는 {max}건을 넘습니다. 기간 · 종류 · 검색으로 좁히거나 {parts}번에 나눠 받으세요' },
  'error.output.gateBlocked': { kind: 'failure', text: '내려받지 않았습니다. 출력 전 점검에 차단 항목 {count}건이 있습니다. 차단 항목을 고친 뒤 다시 내려받으세요' },
  // 모델 확정 신청(T-P2-601)
  'error.model.frozen': { kind: 'failure', text: '확정 신청하지 않았습니다. 이 버전의 다른 확정 신청이 처리 중입니다. 잠시 뒤 결재함에서 확인하세요' },
  'error.model.checkBlocked': { kind: 'failure', text: '확정 신청하지 않았습니다. 모델 검증에 막는 항목 {count}건이 있습니다. 막는 항목을 고친 뒤 다시 신청하세요' },
  // 표준 맞추기 적용(T-P2-501) — 미리보기 뒤 판정 기준이 바뀜
  'error.restore.planChanged': { kind: 'failure', text: '되돌리지 않았습니다. 그사이 저장본이 바뀌었습니다. 다시 비교한 뒤 되돌리세요' },
  'error.align.basisChanged': { kind: 'failure', text: '적용하지 않았습니다. 미리보기 뒤에 사전 · 타입 · 검수 기준이 바뀌었습니다. 다시 미리보기한 뒤 적용하세요' },
  // 사전 엑셀 일괄 신청(T-P3-101) — 검증 뒤 기준이 바뀜(목업 excel-import.html 997 · 1012줄)
  'error.dictBatch.changed': { kind: 'failure', text: '신청하지 않았습니다. 검증한 뒤 기준이 바뀌었습니다. [다시 검증]한 뒤 신청하세요' },
  // 공통 엔터티 라이브러리(T-P5-402) — domain libraryInUseText와 같은 글
  'error.library.inUse': { kind: 'notice', text: '다른 업무 영역 {count}곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요', mockup: { file: 'model.html', line: 1262 } },
  'error.model.subtypeInvalid': { kind: 'failure', text: '서브타입 정의를 저장하지 않았습니다. 서브타입 정의가 고른 물리 변환 전략의 조건에 맞지 않습니다({reason}). 서브타입 · 구분 속성 · 슈퍼타입 PK를 확인하거나 다른 전략을 고르세요' },
  // 잠금(고정 중)
  'error.lock.held': {
    kind: 'notice',
    text: '결재 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 편집하세요',
    mockup: { file: 'assets/app.js', line: 3337 },
  },
  // 서버 — 목업 error.html 500
  'error.server.internal': { kind: 'failure', text: '요청을 처리하지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' },
  'error.server.unavailable': { kind: 'failure', text: '요청을 처리하지 못했습니다. DB에 연결하지 못했습니다. 잠시 후 다시 시도하세요' },
  // 감사 로그 실패 되돌림 — 목업 문장 구조 그대로, 되돌린 동작만 자리표시(verb)로
  'error.server.auditFailed': {
    kind: 'notice',
    text: '감사 로그를 남기지 못했습니다 — {verb}지 않았습니다(원래대로 되돌렸습니다)',
    mockup: { file: 'assets/app.js', line: 453 },
  },
} as const satisfies Record<string, MessageDef>;

export type MessageKey = keyof typeof MESSAGES;

/**
 * 실패 문구 첫 문장 ‘…지 못했습니다’ 예외 — 이름 붙인 키만. 값 = 근거.
 * 목업 error.html 500 화면 제목이 ‘요청을 처리하지 못했습니다’다(우리가 처리를 거부한 것이 아니라 처리할 수 없었던 경우).
 */
export const FAILURE_COULD_NOT: Readonly<Partial<Record<MessageKey, string>>> = {
  'error.server.internal': 'mockups/error.html 40줄 500 화면 ‘요청을 처리하지 못했습니다’',
  'error.server.unavailable': 'mockups/error.html 40줄 500 화면 ‘요청을 처리하지 못했습니다’(DB 연결 실패 = 같은 화면)',
};

/** §11.1 ‘쓰지 않는 말’ 중 오류 · 알림 문구에 나올 만한 것 */
export const AVOID_TERMS: readonly string[] = ['품의', '철회', '읽기 전용', '열람 전용', '다운로드', '파싱', '변경 기록', '현업 담당자'];

const sentencesOf = (text: string): string[] => text.split(/\.\s+/).map((s) => s.trim());
/** 문장 끝의 괄호 덧말 ‘(…)’을 떼고 어미를 본다 — 목업 ‘지우지 않았습니다(원래대로 되돌렸습니다)’ */
const endingOf = (s: string): string => s.replace(/\([^()]*\)$/, '');

/**
 * 문구가 종류별 형식(§11.2)과 기준어(§11.1)를 지키는지 본다. 어긴 점 목록을 돌려준다(빈 배열 = 통과).
 * 자리표시가 든 원문(템플릿)에도 그대로 쓴다.
 */
export function checkMessageForm(text: string, kind: MessageKind, opts: { couldNot?: boolean } = {}): string[] {
  const t = text.trim();
  if (!t) return ['빈 문구입니다'];
  const out: string[] = [];
  if (/[.。]$/.test(t)) out.push('끝에 마침표를 찍지 않습니다(토스트 · 오류 문구)');
  if (/ {2,}/.test(t)) out.push('빈칸이 겹쳤습니다');
  for (const w of AVOID_TERMS) if (t.includes(w)) out.push(`쓰지 않는 말: ${w}(§11.1)`);
  if (/야 (합|됩)니다/.test(t)) out.push('‘~해야 합니다’형은 쓰지 않습니다(§11.2)');
  const ss = sentencesOf(t);
  for (const s of ss) {
    const e = endingOf(s);
    if (/요$/.test(e) && !/세요$/.test(e)) out.push(`해요체입니다: ${s}`);
    else if (!/(니다|세요)$/.test(e)) out.push(`합니다체 · ‘~하세요’로 끝나지 않습니다: ${s}`);
  }
  const first = ss[0] ?? '';
  const last = ss[ss.length - 1] ?? '';
  switch (kind) {
    case 'failure': {
      if (ss.length !== 3) out.push(`실패 문구는 {동작}하지 않았습니다. {원인}. {다음 행동} — 세 문장이어야 합니다(지금 ${ss.length}문장)`);
      const end = opts.couldNot ? /지 (않았|못했)습니다$/ : /지 않았습니다$/;
      if (!end.test(first)) {
        out.push(
          /지 못했습니다$/.test(first)
            ? '첫 문장 ‘…지 못했습니다’는 이름 붙인 예외(FAILURE_COULD_NOT — 목업 500 화면)만 씁니다'
            : '첫 문장이 ‘…지 않았습니다’로 끝나지 않습니다',
        );
      }
      // 첫 문장 = 동작 하나: 실패 구절은 끝에 한 번만, 다른 절을 ‘—’로 이어 붙이지 않는다
      if ((first.match(/(않았|못했)습니다/g) ?? []).length > 1 || /\s—\s/.test(first)) out.push('첫 문장은 동작 하나만 — 실패 구절이 중간에 또 있거나 절이 이어 붙었습니다');
      if (ss.length === 3 && /세요$/.test(ss[1]!)) out.push('가운데 문장은 원인입니다 — 지시(‘…하세요’)가 아닙니다');
      if (ss.length >= 2 && !/세요$/.test(last)) out.push('마지막 문장에 다음 행동(‘…하세요’)이 없습니다');
      break;
    }
    case 'denied':
      if (ss.length !== 1 || !/^.+만 .+할 수 있습니다$/.test(t)) out.push('권한 거부는 ‘{역할}만 {동작}할 수 있습니다’ 형식입니다');
      break;
    case 'required':
      if (ss.length !== 1 || !/(입력하세요|고르세요)$/.test(t)) out.push('필수 값 안내는 ‘입력하세요’ · ‘고르세요’로 끝납니다');
      break;
    case 'notice':
      break;
  }
  return out;
}

/** 등록된 문구 키를 자기 종류 · 이름 붙인 예외로 검사한다 */
export function checkMessage(key: MessageKey): string[] {
  const def: MessageDef = MESSAGES[key];
  return checkMessageForm(def.text, def.kind, { couldNot: key in FAILURE_COULD_NOT });
}

/** 원문의 자리표시 이름 — 나온 순서, 중복 없이 */
export function placeholdersOf(text: string): string[] {
  const names: string[] = [];
  for (const m of text.matchAll(/\{(\w+)\}/g)) if (!names.includes(m[1]!)) names.push(m[1]!);
  return names;
}

/** 자리표시 값이 빠졌을 때 */
export class MessageParamError extends Error {
  constructor(
    readonly key: string,
    readonly missing: string[],
  ) {
    super(`문구 ${key}의 자리표시 값이 빠졌습니다: ${missing.join(' · ')}`);
    this.name = 'MessageParamError';
  }
}

export type MessageParams = Readonly<Record<string, string | number>>;

/** 끝소리: true = 받침 있음, 'ㄹ' = ㄹ받침, false = 없음, null = 모름 */
function finalSound(value: string): boolean | 'ㄹ' | null {
  const ch = value.trim().slice(-1);
  if (!ch) return null;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    return jong === 0 ? false : jong === 8 ? 'ㄹ' : true;
  }
  // 숫자 · 영문 글자는 읽는 소리로: 0 영 · 1 일 · 3 삼 · 6 육 · 7 칠 · 8 팔 / L 엘 · M 엠 · N 엔 · R 알
  if (/[0-9]/.test(ch)) return '178'.includes(ch) ? 'ㄹ' : '036'.includes(ch) ? true : false;
  if (/[A-Za-z]/.test(ch)) return /[lLrR]/.test(ch) ? 'ㄹ' : /[mMnN]/.test(ch) ? true : false;
  return null;
}

const JOSA: Record<string, [withFinal: string, without: string]> = {
  '을(를)': ['을', '를'],
  '이(가)': ['이', '가'],
  '은(는)': ['은', '는'],
  '와(과)': ['과', '와'],
  '으로(로)': ['으로', '로'],
};

const fmtValue = (v: string | number): string => (typeof v === 'number' ? v.toLocaleString('en-US') : v);

/**
 * 문구 키의 자리표시를 채운다. 빠진 값이 있으면 MessageParamError. 남는 값은 무시한다.
 * 숫자는 천 단위 쉼표(§11.3), 값 안의 중괄호는 다시 바꾸지 않는다(한 번에 바꾼다).
 */
export function formatMessage(key: MessageKey, params: MessageParams = {}): string {
  const def = (MESSAGES as Record<string, MessageDef>)[key];
  if (!def) throw new Error(`모르는 문구 키입니다: ${key}`);
  const missing = placeholdersOf(def.text).filter((n) => params[n] === undefined || params[n] === null);
  if (missing.length) throw new MessageParamError(key, missing);
  return def.text.replace(/\{(\w+)\}(을\(를\)|이\(가\)|은\(는\)|와\(과\)|으로\(로\))?/g, (_all, name: string, josa?: string) => {
    const v = fmtValue(params[name]!);
    if (!josa) return v;
    const f = finalSound(v);
    if (f === null) return v + josa;
    const [withFinal, without] = JOSA[josa]!;
    if (josa === '으로(로)') return v + (f === true ? withFinal : without);
    return v + (f ? withFinal : without);
  });
}
