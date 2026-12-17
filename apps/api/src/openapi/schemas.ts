import { ACTOR_HEADER, ACTOR_ID_MAX, ACTOR_MISMATCH_CODE, ACTOR_MISMATCH_REASONS, APPR_STEPS, DICT_KINDS, ENCRYPT_KINDS, ERROR_CODES, PRIVACY_KINDS, ROLES } from '@neodb/domain';
import { AUDIT_LIST_KINDS } from '../audit/kinds.js';
import { APPROVALS_SCHEMAS } from '../approvals/approvals-contract.js';
import { CANDIDATES_SCHEMAS } from '../candidates/candidates-contract.js';
import { CATALOG_SCHEMAS } from '../catalog/catalog-contract.js';
import { SYSTEM_LIFE_SCHEMAS } from '../catalog/system-life-contract.js';
import { AREA_LIFE_SCHEMAS } from '../area-life/area-life-contract.js';
import { DICT_SCHEMAS } from '../dict/dict-schemas.js';
import { DICT_CHANGES_SCHEMAS } from '../dict/dict-changes-contract.js';
import { DICT_CHECK_CONTEXT_SCHEMAS } from '../dict/dict-check-context-contract.js';
import { DICT_PUBLISH_SCHEMAS } from '../dict/dict-publish-contract.js';
import { DICT_CHANGE_SEQ_PROP, DICT_COMPARE_SCHEMAS, EXPORT_APPENDIX_PROP, EXPORT_CREATE_APPENDIX_PROP } from '../dict/dict-compare-contract.js';
import { MODEL_IMPORTS_SCHEMAS } from '../model-imports/model-imports-contract.js';
import { MODEL_CROSS_AREA_SCHEMAS } from '../model-cross-area/cross-area-contract.js';
import { ENTITY_LIBRARY_SCHEMAS } from '../entity-library/entity-library-contract.js';
import { DICT_BATCH_SCHEMAS } from '../dict-batch/dict-batch-contract.js';
import { COMMON_EDITIONS_SCHEMAS } from '../common-editions/common-editions-contract.js';
import { OUTPUTS_SCHEMAS } from '../outputs/outputs-contract.js';
import { MODEL_VERSIONS_SCHEMAS } from '../model-versions/model-versions-contract.js';
import { MODEL_P3_SCHEMAS } from '../model-versions/model-p3-contract.js';
import { SEARCH_SCHEMAS } from '../search/search-contract.js';
import { MODEL_WORK_SCHEMAS } from '../model-versions/model-work-contract.js';
import { STD_ALIGN_SCHEMAS } from '../std-align/std-align-contract.js';
import { MODEL_CHECKPOINTS_SCHEMAS } from '../model-checkpoints/model-checkpoints-contract.js';
import { CLIENT_AUDIT_SCHEMAS } from '../audit/client-audit-contract.js';
import { NOTIFY_SCHEMAS } from '../notify/notify-contract.js';
import { TYPES_SCHEMAS } from '../types/types-contract.js';
import { RULES_SCHEMAS } from '../rules-policy/rules-contract.js';
import { DOMAIN_GROUPS_SCHEMAS } from '../dict/domain-groups-contract.js';
import { CODES_SCHEMAS } from '../dict/codes-contract.js';
import { TERM_WIZARD_SCHEMAS } from '../term-wizard/term-wizard-contract.js';
import { ORG_SCHEMAS } from '../org/org-contract.js';
import { IAM_ME_SCHEMAS } from '../iam/iam-me-contract.js';
import { AUTH_SSO_SCHEMAS } from '../auth/auth-sso-contract.js';
import { MAIL_SCHEMAS } from '../org/mail-contract.js';
import { DBCAT_SCHEMAS } from '../dbcat/dbcat-contract.js';
import { IAM_USERS_SCHEMAS } from '../iam/iam-users-contract.js';
import { HOME_SCHEMAS } from '../home/home-contract.js';

/** iam-users 조각 x-adds-to 칸 — 조각 정의 그대로(T-P5-002) */
const U_ADD = IAM_USERS_SCHEMAS;

/**
 * OpenAPI components/schemas — 요청 · 응답 본문 모양(05 §1: PascalCase 이름 · camelCase 속성 · 없을 수 있는 값은 null 형식).
 * 핸들러는 `@ApiBody({ schema: ref('…') })` · `@ApiOkResponse({ schema: ref('…') })`로 이 이름을 가리킨다.
 */
const str = { type: 'string' } as const;
const bool = { type: 'boolean' } as const;
const strOrNull = { type: ['string', 'null'] } as const;
/** 속성 보안 직접 지정 값(@neodb/domain AttrSecurity) — 감사 행 전후 값(T-P5-407 수정 1) */
const AUDIT_ATTR_SECURITY = {
  type: ['object', 'null'], required: ['kind', 'enc', 'basis', 'why'],
  properties: {
    kind: { type: ['string', 'null'], enum: [...PRIVACY_KINDS.filter((k) => k !== 'none'), null], description: '개인정보 구분 — null이면 도메인 값' },
    enc: { type: ['string', 'null'], enum: [...ENCRYPT_KINDS.filter((k) => k !== 'none'), null], description: '암호화(two 양방향 · one 일방향) — null이면 도메인 값' },
    basis: { type: ['string', 'null'], description: '법정 근거' },
    why: { type: 'string', description: '사유' },
  },
  description: '보안 직접 지정 값 — null이면 도메인 상속',
};
/** 사용자 등록 · 수정의 계정 사업(TP4102-01 · D-135 ① — 목업 settings.html 620 · 682줄) */
const PROJECT_ID_IN = {
  type: ['string', 'null'], pattern: '^PJ-\\d{2,}$',
  description: '계정 사업 — 끝나지 않은 사업만(없음 400 field projectId · 끝남 409 CONFLICT_STATE project_ended — 수정에서 지금 사업을 그대로 보내면 통과) · null = 연결 풂. 사업 기간 연장 · 종료가 이 칸으로 계정을 찾는다',
} as const;

/**
 * 행위자 헤더 parameter(F-721 · T-P3-002) — 계약 조각 `#/components/parameters/ActorId`와 같은 정의(이름 · 위치 · 필수 · 꼴은 @neodb/domain 상수).
 * 문서 내보내기가 행위자 확인 대상 쓰기 operation마다 `$ref`로 붙인다(document.ts).
 */
export const ACTOR_ID_PARAM = {
  name: ACTOR_HEADER,
  in: 'header',
  required: true,
  description: '행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다',
  schema: { type: 'string', minLength: 1, maxLength: ACTOR_ID_MAX, pattern: '^[!-~]+$' },
} as const;

export const SCHEMAS = {
  ApiError: {
    type: 'object',
    required: ['code', 'message'],
    properties: {
      code: { type: 'string', enum: [...ERROR_CODES], description: 'packages/domain ERROR_CODES 중 하나' },
      message: { type: 'string', description: '디자인 가이드 §11.2 형식 문구' },
      field: { type: 'string', description: '입력 검증의 칸 이름' },
      detail: { description: '화면이 쓰는 추가 값(개인정보 · 내부 경로 금지)' },
      requestId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: '요청 ID — 5xx에만(응답 헤더 X-Request-Id와 같은 값). 오류 화면의 ‘오류 ID’' },
    },
  },
  /** 409 행위자 확인 거절 — 계약 조각(model-work · model-versions · std-align · model-checkpoints)의 SessionActorMismatchError 그대로(409 전용 스키마의 oneOf 분기) */
  SessionActorMismatchError: {
    type: 'object',
    additionalProperties: false,
    required: ['code', 'message', 'detail'],
    description: '409 SESSION_ACTOR_MISMATCH(F-721 · T-P3-001) — 쓰기 요청의 행위자 헤더(X-NeoDB-Actor)가 없거나(missing) 세션 계정과 다르면(mismatch) 쓰기 전에 거절한다. @neodb/domain ACTOR_MISMATCH_REASONS',
    properties: {
      code: { type: 'string', const: ACTOR_MISMATCH_CODE },
      message: { type: 'string' },
      requestId: { type: 'string' },
      detail: { type: 'object', additionalProperties: false, required: ['reason'], properties: { reason: { type: 'string', enum: [...ACTOR_MISMATCH_REASONS] } } },
    },
  },
  Ok: { type: 'object', required: ['ok'], properties: { ok: { const: true } } },
  LoginRequest: { type: 'object', required: ['id', 'password'], properties: { id: str, password: str } },
  LoginResult: {
    type: 'object',
    // T-P4-302 — auth-sso 조각 LoginAuthFields(x-adds-to LoginResult): 새 비밀번호 단계 이유 · 기한 일수
    required: ['ok', 'pwChangeRequired', ...AUTH_SSO_SCHEMAS.LoginAuthFields.required],
    properties: { ok: { const: true }, pwChangeRequired: { ...bool, description: '임시 비밀번호 · 비밀번호 기한 지남 — 바꾸기 전에는 비밀번호 변경만 된다' }, ...AUTH_SSO_SCHEMAS.LoginAuthFields.properties },
  },
  ChangePasswordRequest: { type: 'object', required: ['current', 'next'], properties: { current: str, next: str } },
  Me: {
    type: 'object',
    // T-P4-302 — auth-sso 조각 MeAuthFields(x-adds-to Me): 계정 인증 · 세션 남은 시간 값 · 비밀번호 기한
    required: ['id', 'name', 'roles', 'roleNames', 'systems', 'kind', 'until', 'pwChangeRequired', 'can', ...AUTH_SSO_SCHEMAS.MeAuthFields.required],
    properties: {
      id: str,
      name: str,
      roles: { type: 'array', items: { type: 'string', enum: [...ROLES] } },
      roleNames: { type: 'array', items: str },
      systems: { type: 'array', items: str, description: '시스템 코드 목록 또는 ["전체"]' },
      kind: { type: ['string', 'null'], enum: ['in', 'out', 'aud', null] },
      until: { ...strOrNull, description: '사용 기한(YYYY-MM-DD)' },
      pwChangeRequired: bool,
      can: { type: 'array', items: str, description: '할 수 있는 권한 id(packages/rules PERMS)' },
      org: { ...str, description: '선택 칸(T-P3-045 · BH-_shell-039) — 내 소속(부서). 적지 않았으면 빈 글자' },
      mail: { ...str, description: '선택 칸(T-P3-045 · BH-_shell-039) — 내 메일' },
      ...AUTH_SSO_SCHEMAS.MeAuthFields.properties,
    },
  },
  AuditListItem: {
    type: 'object',
    required: ['id', 'at', 'actor', 'act', 'target', 'why', 'kind', 'category', 'result', 'for', 'sysCode', 'ip', 'changed', 'kinds', 'doc', 'docCompletes', 'purge'],
    properties: {
      id: { type: 'string' },
      at: { type: 'string', format: 'date-time', description: 'UTC · 마이크로초까지' },
      actor: { type: 'object', required: ['id', 'name'], properties: { id: strOrNull, name: { ...strOrNull, description: '당시 이름' } } },
      act: { ...str, description: '내용(동작)' },
      target: str,
      why: { ...str, description: '사유' },
      kind: { type: ['string', 'null'], enum: [...AUDIT_LIST_KINDS, null], description: '종류(목업 칩) — 대응 없는 동작은 null(전체에서만)' },
      category: { type: 'string', enum: ['admin', 'work'], description: '관리 / 업무 구분' },
      result: { type: 'string', enum: ['ok', 'denied', 'failed'] },
      for: { ...strOrNull, description: '대리였다면 원 담당자 ID' },
      sysCode: strOrNull,
      ip: strOrNull,
      changed: { type: 'array', items: str, description: '바뀐 칸 이름(전후 값은 목록에 넣지 않는다)' },
      // T-P4-APL(F-1449 · F-1450) — 종류 칩 전부 · 결재 문서 · 완료 꼬리 · 영구 삭제 꼬리(목업 audit.html 53 · 54 · 63줄)
      kinds: {
        type: 'array', items: { type: 'string', enum: [...AUDIT_LIST_KINDS] },
        description: '이 행이 드는 종류 칩 전부(첫 값 = kind, 대응 없으면 빈 배열) — 결재 이력은 결재 · 자기 승인 · 모델 확정(모델 문서 최종 단계 · 확정) · 사전 반영(사전 문서를 승인 완료로 끝낸 승인)에 함께 든다. 종류 질의(kind)도 같은 규칙',
      },
      doc: {
        type: ['object', 'null'], required: ['id', 'type', 'step'],
        properties: { id: { ...str, description: '신청번호(REQ-…) — 화면 approvals.html?doc= 링크' }, type: { type: 'string', enum: ['dict', 'model'] }, step: { type: 'string', enum: [...APPR_STEPS], description: '문서의 지금 단계' } },
        description: '결재 기록이면 그 문서(대상 끝 ‘(신청번호)’에 맞는 결재 문서) — 아니면 null. 감리는 범위 안(승인 완료 · 담당 시스템) 문서 기록만 받는다',
      },
      docCompletes: { ...bool, description: '문서를 승인 완료로 끝낸 결정이고 문서가 지금도 완료 — 화면 꼬리 ‘ · 확정본’(모델) · ‘ · 사전 반영’(사전) (BH-audit-005)' },
      purge: {
        type: ['object', 'null'], required: ['itemKind', 'itemKindName', 'docId'],
        properties: {
          itemKind: { type: ['string', 'null'], enum: [...DICT_KINDS, null], description: '지운 사전 항목 종류' },
          itemKindName: { ...strOrNull, description: '종류 이름(단어 · 도메인 · 용어 · 엔터티 용어 · 코드)' },
          docId: { ...strOrNull, description: '근거 신청번호 — 없거나 보는 사람 범위 밖(감리: 승인 완료 · 담당 시스템 아님)이면 null' },
        },
        description: '영구 삭제 행이면 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 자료(BH-audit-008), 아니면 null',
      },
      // T-P5-407 수정 1 TP5407-03 — 보안 속성 직접 지정 · 되돌림 행의 전후 값(BH-model-557)
      sec: {
        type: ['object', 'null'], required: ['before', 'after'],
        properties: { before: AUDIT_ATTR_SECURITY, after: AUDIT_ATTR_SECURITY },
        description: '보안 속성 직접 지정 · 도메인으로 되돌림 행이면 이전 → 새 보안 값(null = 도메인 상속), 그 밖의 행은 null — 다른 행의 전후 값은 싣지 않는다',
      },
    },
  },
  AuditEventPage: {
    type: 'object',
    required: ['items', 'nextCursor', 'counts'],
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/AuditListItem' } },
      nextCursor: { ...strOrNull, description: '다음 페이지 커서 — 마지막 페이지면 null' },
      counts: {
        type: 'object',
        required: ['inPeriod', 'matched', 'older'],
        properties: {
          inPeriod: { type: 'integer', description: '기간 안 전체(보는 사람 범위 안)' },
          matched: { type: 'integer', description: '기간 안에서 종류 · 검색까지 맞은 수' },
          older: { type: 'integer', description: '기간보다 오래된 기록 수 — 전체 기간이면 0' },
        },
      },
      // x-adds-to(iam-me 조각 AuditViewScope — T-P4-202 · F-003): 보는 사람의 감사 조회 범위(감리 보기 띠 · 내보내기 범위 표기)
      scope: { $ref: '#/components/schemas/AuditViewScope' },
    },
  },
  // ---- 설정 › 사용자(T-P1-05) — pw_hash · sess_rev는 어디에도 없다
  UserItem: {
    type: 'object',
    required: ['id', 'name', 'company', 'org', 'phone', 'mail', 'roles', 'systems', 'areas', 'auth', 'status', 'kind', 'until', 'viewScope', 'viewWhy', 'pwTemp', 'pwAt', 'fails', 'lockUntil', 'createdAt', 'lastLogin', ...U_ADD.UserStopInfo.required],
    properties: {
      id: { ...str, description: '로그인 ID(소문자) — 바꿀 수 없다' },
      name: str,
      company: { ...str, description: '회사명' },
      org: { ...str, description: '부서명' },
      phone: str,
      mail: { ...str, description: '이메일(소문자)' },
      roles: { type: 'array', items: { type: 'string', enum: [...ROLES] }, description: '역할 — 빈 배열 = 조회만' },
      systems: { type: 'array', items: str, description: '담당 시스템 코드 목록 또는 ["전체"]' },
      areas: { type: 'array', items: { ...str, format: 'uuid' }, description: '할당 업무 영역 id(업무 담당자만 — 업무 검토 결재 범위, FB-7). 업무 담당자가 아니면 빈 배열' },
      auth: { type: 'string', enum: ['local', 'sso'], description: '인증 방식' },
      status: { type: 'string', enum: ['active', 'stopped', 'locked'] },
      kind: { type: 'string', enum: ['in', 'out', 'aud'], description: '소속 — 내부 · 외주 · 감리' },
      until: { ...strOrNull, format: 'date', description: '사용 기한(YYYY-MM-DD) — 외주 · 감리는 필수' },
      viewScope: { type: ['string', 'null'], enum: ['org', 'sys', null], description: '조회 범위 예외(소속 기본값과 다를 때만) — null이면 소속 기본' },
      viewWhy: { ...strOrNull, description: '조회 범위 예외 사유' },
      pwTemp: { ...bool, description: '임시 비밀번호 — 첫 로그인 때 바꿔야 한다' },
      pwAt: { ...strOrNull, format: 'date-time', description: '비밀번호를 정한(발급한) 때' },
      fails: { type: 'integer', description: '연속 로그인 실패 수' },
      lockUntil: { ...strOrNull, format: 'date-time' },
      createdAt: { type: 'string', format: 'date-time' },
      lastLogin: { ...strOrNull, format: 'date-time', description: '마지막 접속(감사 로그인 기록의 가장 최근 시각) — 없으면 null' },
      projectId: { ...strOrNull, description: '계정 사업(PJ-nn — TP4102-01) — 없으면 null' },
      // T-P4-102 — org 조각 UserPendingRoles(x-adds-to UserItem): 확인 대기 중인 높은 역할(결재 판정에는 쓰지 않음)
      pendingRoles: { $ref: '#/components/schemas/UserPendingRoles' },
      // D-141(TP4104-04) — 확인 대기 여부만(요청 ID · 내용 · 신청자 없이). 요청 열람 범위와 상관없이 목록을 보는 Admin 누구에게나
      // T-P5-002 — iam-users 조각 UserStopInfo(x-adds-to UserItem, 필수): 중지 사유 · 때 · 한 사람(F-1507)
      ...U_ADD.UserStopInfo.properties,
      pendingWait: { ...bool, description: '확인 대기 여부 — 기한 안의 대기 역할 부여 · 담당 넓히기 요청이 있는가(D-141). 목록 ‘확인 대기’ 배지 · 칩, 결재 판정에는 쓰지 않음' },
    },
  },
  UserPage: {
    type: 'object',
    required: ['items', 'nextCursor'],
    properties: {
      items: { type: 'array', items: { $ref: '#/components/schemas/UserItem' } },
      nextCursor: { ...strOrNull, description: '다음 페이지 커서 — 마지막 페이지면 null' },
    },
  },
  CreateUserRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'company', 'org', 'name', 'phone', 'mail', 'systems'],
    properties: {
      id: { ...str, description: '영문 소문자로 시작 · 소문자 · 숫자 · . _ - · 4~20자(대문자는 소문자로 바꿔 저장) · 중복 · 삭제된 계정의 ID 불가' },
      company: str,
      org: str,
      name: str,
      phone: { ...str, description: '010-1234-5678 · 02-123-4567 형식' },
      mail: { ...str, description: '다른 사용자와 겹치지 않는 이메일(대소문자 무시)' },
      roles: { type: 'array', items: { type: 'string', enum: [...ROLES] }, description: '하나 이상 — 비우려면 viewOnly: true. 높은 역할(업무 담당자 · DA · 기관 담당자 · Admin · 감리)은 지금 409(Q-6), 기관 담당자가 0명일 때 첫 기관 담당자만 바로' },
      viewOnly: { ...bool, description: '[조회만] — 역할 없이 보기만' },
      systems: { type: 'array', items: str, minItems: 1, description: '담당 시스템 코드 또는 ["전체"]' },
      areas: { type: 'array', items: { ...str, format: 'uuid' }, maxItems: 50, description: '할당 업무 영역 id — 업무 담당자 역할에만(아니면 400 field areas) · 담당 시스템 안 영역만(400) · 없거나 삭제된 영역 400. 넓히면 기관 담당자 확인 필요(409 needs_owner_confirm, detail.areas — D-017 임시 동작, 일부만 저장하지 않음), 줄이기 · 비우기는 바로 적용되고 그 사람의 열린 세션이 끝난다. 업무 담당자 역할을 빼면 할당도 비운다' },
      kind: { type: 'string', enum: ['in', 'out', 'aud'], default: 'in' },
      until: { ...strOrNull, format: 'date', description: '사용 기한 — 외주 · 감리는 필수' },
      viewScope: { type: ['string', 'null'], enum: ['org', 'sys', null], description: '조회 범위 — 소속 기본값과 다르면 예외(사유 필수)' },
      viewWhy: strOrNull,
      projectId: PROJECT_ID_IN,
      // T-P5-002 — iam-users 조각 RiskyWhy(x-adds-to, 선택): 위험 조합 사유(F-1496)
      ...U_ADD.RiskyWhy.properties,
    },
  },
  UpdateUserRequest: {
    type: 'object',
    additionalProperties: false,
    description: '보낸 칸만 바꾼다. ID · 인증 방식은 받지 않는다(400). 자기 자신은 이름 · 회사 · 부서 · 연락처만(사업도 바꿀 수 없다 — 403)',
    properties: {
      company: str,
      org: str,
      name: str,
      phone: str,
      mail: str,
      roles: { type: 'array', items: { type: 'string', enum: [...ROLES] } },
      viewOnly: { ...bool, description: 'roles: []를 보낼 때 [조회만] 표시' },
      systems: { type: 'array', items: str, minItems: 1 },
      areas: { type: 'array', items: { ...str, format: 'uuid' }, maxItems: 50, description: '할당 업무 영역 id — 업무 담당자 역할에만(아니면 400 field areas) · 담당 시스템 안 영역만(400) · 없거나 삭제된 영역 400. 넓히면 기관 담당자 확인 필요(409 needs_owner_confirm, detail.areas — D-017 임시 동작, 일부만 저장하지 않음), 줄이기 · 비우기는 바로 적용되고 그 사람의 열린 세션이 끝난다. 업무 담당자 역할을 빼면 할당도 비운다' },
      kind: { type: 'string', enum: ['in', 'out', 'aud'] },
      until: { ...strOrNull, format: 'date' },
      viewScope: { type: ['string', 'null'], enum: ['org', 'sys', null] },
      viewWhy: strOrNull,
      projectId: PROJECT_ID_IN,
      // T-P5-002 — iam-users 조각 RiskyWhy(x-adds-to, 선택): 위험 조합 사유(F-1496)
      ...U_ADD.RiskyWhy.properties,
    },
  },
  UpdateUserResult: {
    type: 'object',
    required: ['changed', 'user', ...U_ADD.RoleRequestDone.required],
    properties: {
      changed: { ...bool, description: '바뀐 것이 없으면 false(쓰기 · 감사 없음)' },
      user: { $ref: '#/components/schemas/UserItem' },
      // T-P4-102 — org 조각 PendingAdminRequest(x-adds-to): 이번 저장에서 기관 담당자 확인 대기로 간 부분의 요청(없으면 null)
      adminRequest: { $ref: '#/components/schemas/PendingAdminRequest' },
      // T-P5-002 — iam-users 조각 RoleRequestDone(x-adds-to UpdateUserResult): 이 저장으로 닫은 역할 변경 요청(BH-settings-123)
      ...U_ADD.RoleRequestDone.properties,
    },
  },
  TempPasswordResult: {
    type: 'object',
    required: ['user', 'tempPassword'],
    properties: {
      user: { $ref: '#/components/schemas/UserItem' },
      tempPassword: { ...str, description: '12자 임시 비밀번호(24시간) — 이 응답에만 한 번. 다시 볼 수 없다' },
      adminRequest: { $ref: '#/components/schemas/PendingAdminRequest' },
    },
  },
  StopUserRequest: { type: 'object', required: ['why'], properties: { why: { ...str, maxLength: 200, description: '사유(퇴사 · 전출 · 휴직) — 필수 · 앞뒤 공백 정리 · 1 ~ 200자(넘으면 400 VALIDATION_FORMAT field why). iam.users.stop_why에 저장(F-1507)' } } },
  // ---- 표준 사전(T-P2-102) — 계약 조각 dict.openapi.json 그대로
  ...DICT_SCHEMAS,
  // ---- 사전 신청 미리 검사 · 변경 내역(T-P2-202b, D-036) — 계약 조각 dict-changes.openapi.json 그대로(DictKind는 dict 조각 것)
  ...DICT_CHANGES_SCHEMAS,
  ...DICT_CHECK_CONTEXT_SCHEMAS,
  // ---- 공표 차수 · 영구 삭제 · 연관 재진단(T-P3-202b) — 계약 조각 dict-publish.openapi.json 그대로(x-adds-to 칸은 가리킨 조각 사본에 옮김)
  ...DICT_PUBLISH_SCHEMAS,
  ...CATALOG_SCHEMAS,
  // ---- 시스템 정리 · 삭제 보관 · 코드 예약 · 시스템 컬럼(T-P4-105b · F-1428) — System은 그대로 두고 SystemAdmin이 감싼다
  ...SYSTEM_LIFE_SCHEMAS,
  // ---- 업무 영역 정리(T-P6-202) — 계약 조각 area-life.openapi.json 그대로(T-P6-101)
  ...AREA_LIFE_SCHEMAS,
  // T-P4-102 — org 조각 PendingAdminRequest(x-adds-to catalog System): 모델 확정 최종 승인 끄기가 확인 대기로 간 요청
  System: { ...CATALOG_SCHEMAS.System, properties: { ...CATALOG_SCHEMAS.System.properties, adminRequest: { $ref: '#/components/schemas/PendingAdminRequest' } } },
  // ---- 결재(T-P2-202) — 계약 조각 approvals.openapi.json 그대로(DictKind는 dict 조각 것)
  ...APPROVALS_SCHEMAS,
  // T-P4-102 — org 조각 PendingAdminRequest(x-adds-to approvals ApprovalPolicy): 느슨해지는 칸이 확인 대기로 간 요청
  // T-P4-202 — org 조각 OpsGoal · OpsGoalUpdate(x-adds-to ApprovalPolicy · ApprovalPolicyUpdate — F-1357 운영 목표): 응답은 늘 싣고, 저장 본문은 선택 칸
  ApprovalPolicy: { ...APPROVALS_SCHEMAS.ApprovalPolicy, properties: { ...APPROVALS_SCHEMAS.ApprovalPolicy.properties, adminRequest: { $ref: '#/components/schemas/PendingAdminRequest' }, ...ORG_SCHEMAS.OpsGoal.properties } },
  ApprovalPolicyUpdate: { ...APPROVALS_SCHEMAS.ApprovalPolicyUpdate, properties: { ...APPROVALS_SCHEMAS.ApprovalPolicyUpdate.properties, ...ORG_SCHEMAS.OpsGoalUpdate.properties } },
  // ---- 엑셀 정의서 가져오기(T-P2-302) — 계약 조각 model-imports.openapi.json 그대로
  ...MODEL_IMPORTS_SCHEMAS,
  // 영역 넘나들기(T-P5-102) — 계약 조각 model-work-cross-area 그대로
  ...MODEL_CROSS_AREA_SCHEMAS,
  ...ENTITY_LIBRARY_SCHEMAS,
  // ---- 사전 엑셀 일괄(T-P3-103) — 계약 조각 dict-batch.openapi.json 그대로(HeaderColumn은 model-imports 것 — 설명만 다른 같은 모양)
  ...DICT_BATCH_SCHEMAS,
  // T-P5-002 — iam-users 조각 DictBatchOverlap(x-adds-to 신청 409 DICT_BATCH_CHANGED detail, 선택 칸 — TP5002-06): 겹친 신청 행(F-1575 · BH-excel-import-124).
  // 기준 · 보정 세대가 바뀐 409(policy · fix)에는 없다
  DictBatchChangedDetail: {
    ...DICT_BATCH_SCHEMAS.DictBatchChangedDetail,
    properties: { ...DICT_BATCH_SCHEMAS.DictBatchChangedDetail.properties, ...U_ADD.DictBatchOverlap.properties },
  },
  /** 신청 409 DICT_BATCH_CHANGED — ApiError와 같은 꼴이되 detail = DictBatchChangedDetail(생성 타입으로 detail.overlap을 읽는다) */
  DictBatchChangedError: {
    type: 'object',
    additionalProperties: false,
    required: ['code', 'message', 'detail'],
    description: '409 DICT_BATCH_CHANGED — 검증 뒤 기준 · 사전 · 보정이 바뀌었거나 판정이 달라진 행이 있다(다시 확인할 행 rows · 겹친 신청 행 overlap)',
    properties: {
      code: { type: 'string', const: 'DICT_BATCH_CHANGED' },
      message: { type: 'string', description: '디자인 가이드 §11.2 형식 문구' },
      field: { type: 'string' },
      detail: { $ref: '#/components/schemas/DictBatchChangedDetail' },
    },
  },
  /** 엑셀 일괄 신청 409의 그 밖 코드 — ApiError와 같은 꼴(detail은 코드마다 — 예: 재검사 막힘 DictBatchRecheckBlocked) */
  DictBatchSubmitOtherConflict: {
    type: 'object',
    required: ['code', 'message'],
    description: '409 CONFLICT_STATE · CONFLICT_STALE_REVISION · CONFLICT_DUPLICATE — ApiError와 같은 꼴',
    properties: {
      code: { type: 'string', enum: ['CONFLICT_STATE', 'CONFLICT_STALE_REVISION', 'CONFLICT_DUPLICATE'] },
      message: { type: 'string', description: '디자인 가이드 §11.2 형식 문구' },
      field: { type: 'string' },
      detail: { description: '화면이 쓰는 추가 값' },
    },
  },
  /** 엑셀 일괄 신청(dictBatchesSubmit) 409 — 코드로 갈린다: DICT_BATCH_CHANGED · SESSION_ACTOR_MISMATCH · 그 밖 */
  DictBatchSubmitConflict: {
    oneOf: [{ $ref: '#/components/schemas/DictBatchChangedError' }, { $ref: '#/components/schemas/SessionActorMismatchError' }, { $ref: '#/components/schemas/DictBatchSubmitOtherConflict' }],
  },
  // ---- 산출물(T-P2-702) — 계약 조각 outputs.openapi.json 그대로
  ...OUTPUTS_SCHEMAS,
  // ---- 사전 시점 비교 · 산출물 부록(T-P5-301) — 계약 조각 model-w2.openapi.json(T-P5-402) 그대로 + x-adds-to 칸(DictChange.seq · ExportCreate.appendix · Export.appendix)
  ...DICT_COMPARE_SCHEMAS,
  DictChange: { ...DICT_CHANGES_SCHEMAS.DictChange, properties: { ...DICT_CHANGES_SCHEMAS.DictChange.properties, ...DICT_CHANGE_SEQ_PROP } },
  ExportCreate: { ...OUTPUTS_SCHEMAS.ExportCreate, properties: { ...OUTPUTS_SCHEMAS.ExportCreate.properties, ...EXPORT_CREATE_APPENDIX_PROP } },
  Export: { ...OUTPUTS_SCHEMAS.Export, properties: { ...OUTPUTS_SCHEMAS.Export.properties, ...EXPORT_APPENDIX_PROP } },
  // ---- 모델 버전 · 확정 신청(T-P2-602) — 계약 조각 model-versions.openapi.json 그대로
  ...MODEL_VERSIONS_SCHEMAS,
  // ---- 작성 상태(T-P2-G6F12b) — 계약 조각 model-work.openapi.json 그대로(읽기 칸 work · tables 등은 catalog · model-versions 사본에 옮김)
  ...MODEL_WORK_SCHEMAS,
  // ---- 표준 맞추기(T-P2-503b) — 계약 조각 std-align.openapi.json 그대로(IdempotencyKeyConflict는 model-versions 것)
  ...STD_ALIGN_SCHEMAS,
  // ---- 작업본 시점 목록 · 조회 · 되돌리기(T-P2-406kb) — 계약 조각 model-checkpoints.openapi.json 그대로(공유 IdempotencyKeyConflict · ModelVersionState는 model-versions 것)
  ...MODEL_CHECKPOINTS_SCHEMAS,
  // ---- 클라이언트 사건 감사(T-P3-005 · F-642) — 계약 조각 client-audit.openapi.json 그대로
  ...CLIENT_AUDIT_SCHEMAS,
  // ---- 알림 · SSE · 결재 집계(T-P3-702) — 계약 조각 notify.openapi.json 그대로
  ...NOTIFY_SCHEMAS,
  // ---- 완전히 지우기 · 물리 기준 · 사전 연결 · 사람 이름(T-P3-014a) — 계약 조각 model-p3.openapi.json 그대로(x-adds-to 칸은 가리킨 조각 사본에 옮김)
  ...MODEL_P3_SCHEMAS,
  // ---- 전체 검색(T-P3-014a) — 계약 조각 search.openapi.json 그대로
  ...SEARCH_SCHEMAS,
  // ---- 후보 큐(T-P3-202a) — 계약 조각 candidates.openapi.json 그대로(candLinks는 ApprovalCreate 사본에)
  ...CANDIDATES_SCHEMAS,
  // ---- 데이터 타입 · 타입 요청(T-P3-402) — 계약 조각 datatypes.openapi.json 그대로(Dbms · TypeRule은 catalog 것과 같다)
  ...TYPES_SCHEMAS,
  // ---- 검수 기준 · 도메인 그룹(T-P3-302) — 계약 조각 rules · domain-groups.openapi.json 그대로(Person은 candidates 것, x-adds-to 칸은 가리킨 조각 사본에 옮김)
  ...RULES_SCHEMAS,
  ...DOMAIN_GROUPS_SCHEMAS,
  // 컬럼 코드 그룹 후보 · 엑셀 왕복 확인(T-P3-902)
  ...CODES_SCHEMAS,
  // ---- 용어 자동분석(T-P3-602b) — 계약 조각 term-analysis.openapi.json 그대로
  ...TERM_WIZARD_SCHEMAS,
  // ---- 공통표준 새 판(T-P3-602a) — 계약 조각 common-editions.openapi.json 그대로(결재의 common 칸은 approvals 조각에)
  ...COMMON_EDITIONS_SCHEMAS,
  // ---- 기관 정보 · 사업 · 관리 변경 확인 요청(T-P4-102) — 계약 조각 org.openapi.json 그대로(x-adds-to 칸은 위 UserItem · 결과 · ApprovalPolicy · System에)
  ...ORG_SCHEMAS,
  // ---- 마이페이지 · 결재 위임 · 감사 범위 칸(T-P4-202) — 계약 조각 iam-me.openapi.json 그대로(AuditViewScope는 x-adds-to AuditEventPage — 위 scope 칸)
  ...IAM_ME_SCHEMAS,
  // ---- 인증 방식 · SSO · 비상 로그인 · 세션 남은 시간(T-P4-302) — 계약 조각 auth-sso.openapi.json 그대로(x-adds-to 칸은 위 Me · LoginResult에)
  ...AUTH_SSO_SCHEMAS,
  // ---- 메일 설정 · 시험 발송(T-P4-303 · D-143 ③) — 계약 조각 auth-sso.openapi.json의 /org/mail 3개 그대로
  ...MAIL_SCHEMAS,
  // ---- 계정 삭제 · 인증 방식 변경 · 담당 시스템 꼬리표 · 결재 공백(T-P5-002) — 계약 조각 iam-users.openapi.json 그대로(x-adds-to 칸은 위 UserItem · 등록 · 수정 · 결과에)
  ...IAM_USERS_SCHEMAS,
  // T-P5-002 — iam-users 조각 CandidateMine(x-adds-to candidates Candidate, 필수 — 목록 · 등록 응답 행): 본인 참여(F-1531)
  Candidate: {
    ...CANDIDATES_SCHEMAS.Candidate,
    required: [...CANDIDATES_SCHEMAS.Candidate.required, ...U_ADD.CandidateMine.required],
    properties: { ...CANDIDATES_SCHEMAS.Candidate.properties, ...U_ADD.CandidateMine.properties },
  },
  // ---- 홈 집계(T-P5-002) — 계약 조각 home.openapi.json 그대로
  ...HOME_SCHEMAS,
  // ---- DB 카탈로그(T-P5-203) — 계약 조각 dbcat.openapi.json 그대로(C2 칸 포함 — 라우트는 C1만, C2는 T-P5-204)
  ...DBCAT_SCHEMAS,
} as const;

export type SchemaName = keyof typeof SCHEMAS;

/** 문서 안 참조(`#/components/schemas/…`) — 05 §1 참조 행 */
export const ref = (name: SchemaName) => ({ $ref: `#/components/schemas/${name}` });
