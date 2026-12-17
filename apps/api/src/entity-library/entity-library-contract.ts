/**
 * 공통 엔터티 라이브러리 계약(T-P5-404) — 계약 조각 packages/api-client/contract/fragments/model-w2.openapi.json(T-P5-402)의
 * LibraryUse · LibraryEntry · EntityLibrary · LibraryRegisterResult와 operation 3개(modelListEntityLibrary · modelRegisterLibraryEntity · modelUnregisterLibraryEntity).
 * 스키마는 조각 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 같은지는 test/entity-library/entity-library-contract.test.ts가 본다.
 * description은 조각 설명을 줄였다(판별 기준 · 권한 · 오류 · 멱등만) — 대조 시험은 설명을 보지 않는다.
 */
export const ENTITY_LIBRARY_SCHEMAS = {
  LibraryUse: {
    type: 'object', additionalProperties: false, required: ['areaId', 'areaName', 'ver', 'stale'],
    properties: {
      areaId: { type: 'string', format: 'uuid' },
      areaName: { type: 'string' },
      ver: { type: 'integer', minimum: 0, description: '참조한 원본 판(공통 묶음 0)' },
      stale: { type: 'boolean', description: '‘갱신 필요’ — 원본 최신 확정본보다 옛 판' },
      common: { type: 'boolean', const: true },
    },
  },
  LibraryEntry: {
    type: 'object', additionalProperties: false, required: ['areaId', 'areaName', 'entityId', 'name', 'phys', 'base', 'reg', 'uses', 'stale'],
    description: '@neodb/domain LibraryEntry',
    properties: {
      areaId: { type: 'string', description: '원본 영역 id — 공통 묶음이면 COMMON_GROUP_AREA(_common). 서버는 공통 묶음 행을 싣지 않는다(D-173 — 호환을 위해 남긴 값)' },
      areaName: { type: 'string' },
      entityId: { type: 'string', minLength: 1 },
      name: { type: 'string' },
      phys: { type: 'string' },
      base: { type: 'integer', minimum: 0, description: '원본 최신 확정본 ver(없거나 공통 묶음 0)' },
      reg: { type: 'boolean', description: '원본 최신 확정본에 지금 등록 — 새로 가져올 수 있는 조건' },
      pending: { type: 'boolean', const: true, description: '작업본에서만 등록(‘확정 대기’)' },
      unreg: { type: 'boolean', const: true, description: '작업본에서 해제(‘해제 대기’ — 확정까지 reg 유지)' },
      common: { type: 'boolean', const: true },
      uses: { type: 'array', items: { $ref: '#/components/schemas/LibraryUse' } },
      stale: { type: 'integer', minimum: 0, description: '‘알림 <n>곳’' },
    },
  },
  EntityLibrary: {
    type: 'object', additionalProperties: false, required: ['systemCode', 'rule', 'refCopy', 'items'],
    properties: {
      systemCode: { type: 'string' },
      rule: { type: 'string', enum: ['source-latest-confirmed-lib-flag'] },
      refCopy: { type: 'string', enum: ['full'] },
      items: { type: 'array', items: { $ref: '#/components/schemas/LibraryEntry' } },
    },
  },
  LibraryRegisterResult: {
    type: 'object', additionalProperties: false, required: ['areaId', 'entityId', 'lib', 'state'],
    properties: {
      areaId: { type: 'string', format: 'uuid' },
      entityId: { type: 'string' },
      lib: { type: 'boolean' },
      state: { type: 'string', enum: ['registered', 'pending', 'unreg_pending', 'unregistered'], description: 'registered 확정본에도 등록 · pending 확정 대기 · unreg_pending 해제 대기 · unregistered 해제' },
    },
  },
} as const;

const areaId = { name: 'areaId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } } as const;
const entityId = { name: 'entityId', in: 'path', required: true, description: '원본 영역 작업본의 엔터티 안정 id(model-doc)', schema: { type: 'string', minLength: 1, maxLength: 128 } } as const;

export const ENTITY_LIBRARY_OPS = {
  modelListEntityLibrary: {
    summary: '공통 엔터티 라이브러리 — 원본 최신 확정본 등록 · 확정 대기 · 사용처 · 갱신 필요(RP-R03 · BH-model-550 ~ 552)',
    description:
      '권한: model.view + 시스템 열람 범위(범위 밖 403 FORBIDDEN_SCOPE — 존재를 알리지 않음). 판별 기준(@neodb/domain LIBRARY_RULE): 원본 업무 영역의 최신 확정본 스냅샷에서 lib = true · 참조 아님 · 지우지 않은 엔터티 = reg. ' +
      '영역 · 엔터티 이름의 ‘공통’ 글자는 보지 않는다. 행 = @neodb/rules entityLibrary — 이 시스템의 업무 영역(호출자 열람 범위 안, 지우지 않음)마다 최신 확정본 ver · 확정본 엔터티 · 작업본 엔터티. ' +
      '별도 공통 묶음 원천은 없다(D-173 · T-P5-407): 서버는 COMMON_GROUP_AREA(_common) 행을 싣지 않는다 — 여러 영역이 함께 쓰는 엔터티는 그 업무 영역(예: ‘공통’ 영역)에서 등록 · 확정해 라이브러리에 올린다(common · COMMON_GROUP_AREA 칸은 호환을 위해 남김). ' +
      'uses[].stale = 원본 최신 확정본 ver > 사용처가 참조한 ver(‘갱신 필요’). 참조 사본 범위 LIBRARY_REF_COPY = full.',
    params: { code: { name: 'code', in: 'path', required: true, description: '시스템 코드', schema: { type: 'string', pattern: '^[A-Z][A-Z0-9]{1,9}$' } } },
  },
  modelRegisterLibraryEntity: {
    summary: '[공통 엔터티로 등록] — 원본 영역 작업본의 엔터티에 lib 표시(BH-model-548 · 549)',
    description:
      '권한: model.edit(원본 영역 — 가드 + 서비스 재검사, D-169 ①) + 영역 편집 가능(보관 영역(off) 409 CONFLICT_STATE detail { reason: archived }, 확정본 · 결재 중 409 LOCK_HELD, 확정 신청 고정 409 CONFLICT_FROZEN, 담당 아님 403 FORBIDDEN_SCOPE). ' +
      '실행은 collab 묶음 RPC(종류 lib_flag — 작업본 엔터티 lib = true)이며 collab이 같은 트랜잭션에서 감사 ‘공통 엔터티 등록’을 쓴다(감사 실패 500 SERVER_AUDIT_FAILED · 전부 되돌림). ' +
      'collab을 쓸 수 없으면 503 SERVER_UNAVAILABLE. 참조 · 지운 엔터티는 400 VALIDATION_FORMAT detail { reason: ref | deleted }. 이미 lib이면 아무것도 쓰지 않고 지금 상태. state: 확정본에도 등록 registered, 아니면 pending.',
    params: { areaId, entityId },
  },
  modelUnregisterLibraryEntity: {
    summary: '공통 엔터티 등록 해제 — 다른 업무 영역이 참조 중이면 409 LIBRARY_IN_USE(BH-model-549)',
    description:
      '권한 · 편집 가능 판정(보관 영역 409 CONFLICT_STATE archived 포함)과 참조 · 지운 엔터티 400 VALIDATION_FORMAT detail { reason: ref | deleted }는 등록과 같다. 사용처(rules entityLibrary 행의 uses — 다른 영역 작업본의 참조)가 하나라도 있으면 쓰지 않고 409 LIBRARY_IN_USE detail { count, areas }(rules libraryUnregisterBlock). ' +
      '실행은 collab 묶음 RPC(lib_flag — lib 칸 지움) + 감사 ‘공통 엔터티 등록 해제’. 이미 해제면 아무것도 쓰지 않는다. state: 확정본에 등록돼 있으면 unreg_pending, 아니면 unregistered.',
    params: { areaId, entityId },
  },
} as const;
