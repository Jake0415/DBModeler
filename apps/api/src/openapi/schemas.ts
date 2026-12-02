import { ERROR_CODES, ROLES } from '@neodb/domain';

/**
 * OpenAPI components/schemas — 요청 · 응답 본문 모양(05 §1: PascalCase 이름 · camelCase 속성 · 없을 수 있는 값은 null 형식).
 * 핸들러는 `@ApiBody({ schema: ref('…') })` · `@ApiOkResponse({ schema: ref('…') })`로 이 이름을 가리킨다.
 */
const str = { type: 'string' } as const;
const bool = { type: 'boolean' } as const;
const strOrNull = { type: ['string', 'null'] } as const;

export const SCHEMAS = {
  ApiError: {
    type: 'object',
    required: ['code', 'message'],
    properties: {
      code: { type: 'string', enum: [...ERROR_CODES], description: 'packages/domain ERROR_CODES 중 하나' },
      message: { type: 'string', description: '디자인 가이드 §11.2 형식 문구' },
      field: { type: 'string', description: '입력 검증의 칸 이름' },
      detail: { description: '화면이 쓰는 추가 값(개인정보 · 내부 경로 금지)' },
    },
  },
  Ok: { type: 'object', required: ['ok'], properties: { ok: { const: true } } },
  LoginRequest: { type: 'object', required: ['id', 'password'], properties: { id: str, password: str } },
  LoginResult: {
    type: 'object',
    required: ['ok', 'pwChangeRequired'],
    properties: { ok: { const: true }, pwChangeRequired: { ...bool, description: '임시 비밀번호 — 바꾸기 전에는 비밀번호 변경만 된다' } },
  },
  ChangePasswordRequest: { type: 'object', required: ['current', 'next'], properties: { current: str, next: str } },
  Me: {
    type: 'object',
    required: ['id', 'name', 'roles', 'roleNames', 'systems', 'kind', 'until', 'pwChangeRequired', 'can'],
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
    },
  },
  AuditEvent: {
    type: 'object',
    required: ['id', 'at', 'actorId', 'actorName', 'forId', 'act', 'target', 'why', 'sysCode', 'kind', 'result', 'ip', 'before', 'after'],
    properties: {
      id: { type: 'integer' },
      at: { type: 'string', format: 'date-time' },
      actorId: strOrNull,
      actorName: strOrNull,
      forId: strOrNull,
      act: str,
      target: str,
      why: str,
      sysCode: strOrNull,
      kind: { type: 'string', enum: ['admin', 'work'] },
      result: { type: 'string', enum: ['ok', 'denied', 'failed'] },
      ip: strOrNull,
      before: { type: ['object', 'null'] },
      after: { type: ['object', 'null'] },
    },
  },
} as const;

export type SchemaName = keyof typeof SCHEMAS;

/** 문서 안 참조(`#/components/schemas/…`) — 05 §1 참조 행 */
export const ref = (name: SchemaName) => ({ $ref: `#/components/schemas/${name}` });
