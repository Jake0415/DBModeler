/**
 * 시스템 정리 · 삭제 보관 · 코드 예약 · 시스템 컬럼 계약(T-P4-105b · F-1428) — 목업 settings.html 97 ~ 125 · 178 ~ 190 · 277 ~ 400줄 · app.js 368 ~ 460줄(W-6 · F-032 · WC-11).
 * catalog 조각의 System 모양은 바꾸지 않는다(조각 ↔ 문서 대조 시험 — test/catalog/catalog-contract.test.ts) — 설정 화면용 상태 칸은 SystemAdmin으로 System을 감싼다.
 * 권한: 목록 · 정리 · 예약 풀기 · 컬럼 저장 = settings(Admin), 컬럼 읽기 · 만료 정리 = model.view(누가 열든 — 목업 app.js 358줄 WR-08).
 */
export const SYSTEM_LIFE_SCHEMAS = {
  SystemState: {
    type: 'string',
    enum: ['active', 'off', 'deleted'],
    description: 'active 사용 중 · off 사용 중지(상단 시스템 목록에서 빠짐) · deleted 삭제(30일 보관 — 되살리기 · 영구 삭제)',
  },
  SystemAreaSummary: {
    type: 'object',
    required: ['live', 'total'],
    properties: {
      live: { type: 'array', items: { type: 'string' }, description: '사용 중인 업무 영역 이름(사용 중지 · 삭제 아닌 것 — 이름 순). 하나라도 있으면 정리할 수 없다' },
      total: { type: 'integer', minimum: 0, description: '업무 영역 수(사용 중지 · 삭제 보관 포함). 0이면 삭제(30일 보관), 아니면 사용 중지' },
    },
  },
  SystemAdmin: {
    type: 'object',
    required: ['system', 'state', 'deletedAt', 'deletedByName', 'purgeAt', 'areas'],
    properties: {
      system: { $ref: '#/components/schemas/System' },
      state: { $ref: '#/components/schemas/SystemState' },
      deletedAt: { type: ['string', 'null'], format: 'date-time', description: '삭제(30일 보관)한 시각 — deleted일 때만' },
      deletedByName: { type: ['string', 'null'], description: '삭제한 사람 이름 — deleted일 때만(계정이 지워졌으면 id)' },
      purgeAt: { type: ['string', 'null'], format: 'date', description: '자동 영구 삭제 예정일(KST 날짜) — deleted일 때만. 이 날이 지나면 되살릴 수 없다' },
      areas: { $ref: '#/components/schemas/SystemAreaSummary' },
    },
  },
  SystemAdminList: {
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array', items: { $ref: '#/components/schemas/SystemAdmin' }, description: '모든 시스템(사용 중지 · 삭제됨 포함) — 이름(한국어 순) → 코드' } },
  },
  SystemPurgeRequest: {
    type: 'object',
    required: ['confirm'],
    properties: { confirm: { type: 'boolean', enum: [true], description: '‘되돌릴 수 없다는 것을 확인했습니다’ 체크(두 번째 확인) — true가 아니면 400 field confirm' } },
  },
  SystemPurged: {
    type: 'object',
    required: ['code', 'name', 'refs'],
    properties: {
      code: { type: 'string' },
      name: { type: 'string' },
      refs: {
        type: 'object',
        required: ['users', 'projects'],
        properties: { users: { type: 'integer', minimum: 0, description: '정리한 담당 배정(계정 수)' }, projects: { type: 'integer', minimum: 0, description: '정리한 사업 대상 시스템(사업 수)' } },
      },
    },
  },
  SystemPurgeExpired: {
    type: 'object',
    required: ['purged'],
    properties: { purged: { type: 'array', items: { $ref: '#/components/schemas/SystemPurged' }, description: '이번에 자동 영구 삭제한 시스템(없으면 빈 목록) — 설정 권한 · 조회 범위 안인 호출자에게만 싣는다' } },
  },
  ReservedSystemCode: {
    type: 'object',
    required: ['code', 'name', 'purgedAt'],
    properties: { code: { type: 'string' }, name: { type: 'string', description: '영구 삭제한 시스템 이름' }, purgedAt: { type: 'string', format: 'date-time' } },
  },
  ReservedSystemCodeList: {
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array', items: { $ref: '#/components/schemas/ReservedSystemCode' }, description: '코드 순. 비면 화면은 줄을 숨긴다(BH-settings-150)' } },
  },
  SystemColumn: {
    type: 'object',
    required: ['term', 'name', 'type', 'req'],
    properties: { term: { type: 'string', description: '표준 용어' }, name: { type: 'string', description: '컬럼명' }, type: { type: 'string' }, req: { type: 'boolean', description: '필수' } },
  },
  SystemColumns: {
    type: 'object',
    required: ['cols', 'hideInLogical', 'codeTableRegOnly', 'rev'],
    properties: {
      cols: { type: 'array', items: { $ref: '#/components/schemas/SystemColumn' } },
      hideInLogical: { type: 'boolean', description: '논리 모델에는 표시하지 않음' },
      codeTableRegOnly: { type: 'boolean', description: '코드성 테이블(_R)은 등록 컬럼만' },
      rev: { type: 'integer', minimum: 1 },
    },
  },
  SystemColumnsUpdate: {
    type: 'object',
    minProperties: 1,
    additionalProperties: false,
    properties: { hideInLogical: { type: 'boolean' }, codeTableRegOnly: { type: 'boolean' } },
  },
} as const;

const code = { name: 'code', in: 'path', required: true, description: '시스템 코드', schema: { type: 'string', pattern: '^[A-Z][A-Z0-9]{1,9}$' } } as const;
const ifMatch = { name: 'If-Match', in: 'header', required: true, description: '읽을 때 받은 rev(SystemAdmin.system.rev · SystemColumns.rev) — 다르면 409 CONFLICT_STALE_REVISION', schema: { type: 'string' } } as const;

export const SYSTEM_LIFE_OPS = {
  list: { summary: '설정 › 시스템 목록 — 사용 중지 · 삭제(30일 보관) 포함, 상태 · 영역 요약(BH-settings-045 · 066)', params: {} },
  stop: { summary: '시스템 사용 중지(BH-settings-072) — 사용 중인 업무 영역이 없을 때(사용 중지 · 삭제한 영역만 남았거나 영역 없음)', description: '사용 중인 영역이 남았으면 409 CONFLICT_STATE reason areas_live(detail.areas 이름). 이미 사용 중지 · 삭제됨이면 409 reason state. 감사 ‘시스템 사용 중지’.', params: { code, 'If-Match': ifMatch } },
  resume: { summary: '시스템 다시 사용(BH-settings-074)', description: '사용 중지(삭제 아님)일 때만 — 아니면 409 CONFLICT_STATE reason state. 감사 ‘시스템 다시 사용’.', params: { code, 'If-Match': ifMatch } },
  remove: { summary: '시스템 삭제(30일 보관)(BH-settings-144) — 업무 영역이 하나도 없을 때', description: '상단 시스템 목록에서 빠지고 30일 보관 · 예정일에 자동 영구 삭제. 그사이 영역이 생겼으면 409 CONFLICT_STATE reason has_areas(‘그사이 업무 영역이 생겨 삭제할 수 없습니다…’). 감사 ‘시스템 삭제(30일 보관)’.', params: { code, 'If-Match': ifMatch } },
  restore: { summary: '삭제(30일 보관)한 시스템 되살리기(BH-settings-145)', description: '실행 직전 계정 재확인 · 삭제 상태 · 보관 기간(지났으면 409 CONFLICT_STATE reason expired) · 같은 이름의 사용 중 시스템(409 CONFLICT_DUPLICATE field name). 감사 ‘시스템 되살리기’(삭제(30일 보관)에서 되살림).', params: { code, 'If-Match': ifMatch } },
  purge: { summary: '삭제한 시스템 영구 삭제(BH-settings-146) — 한 트랜잭션: 코드 예약 · 담당 배정 · 사업 대상 시스템 정리 · 시스템 행 삭제 · 감사', description: '삭제(30일 보관) 상태가 아니면 409 CONFLICT_STATE reason state. 업무 영역 · 가져오기 기록이 남아 있으면 409 reason in_use(아무것도 바꾸지 않음). 감사를 남기지 못하면 500 SERVER_AUDIT_FAILED(모두 되돌림).', params: { code, 'If-Match': ifMatch } },
  purgeExpired: { summary: '보관 기간(30일)이 끝난 삭제 시스템 자동 영구 삭제(BH-settings-147) — 페이지를 열 때 · 주기 작업', description: '역할과 무관(model.view). 응답의 지운 시스템 세부(이름 · 코드 · 정리 건수)는 설정(settings) 권한이 있고 조회 범위 안인 호출자에게만 — 그 밖은 빈 목록(D-123 ⑤ 존재 숨김 · TP4105b-01). 영역 · 기록이 남은 시스템은 건드리지 않는다. 감사 한 사람 = 시스템(actor 없음) · ‘시스템 자동 영구 삭제’ · 코드 예약.', params: {} },
  listReservedCodes: { summary: '영구 삭제한 시스템 코드(예약) 목록(BH-settings-150)', params: {} },
  releaseCode: { summary: '시스템 코드 예약 풀기(BH-settings-151 · 152)', description: '실행 직전 권한 재확인. 예약이 없으면 404. 그 코드를 가리키는 담당 배정(사용자 담당 시스템) · 사업 대상 시스템이 남았거나 같은 코드의 시스템이 있으면 409 CONFLICT_STATE reason refs · exists(예약 · 감사 변화 없음). 감사 ‘시스템 코드 예약 해제’.', params: { code } },
  getColumns: { summary: '시스템 컬럼(모든 시스템 공통) — 공통 컬럼 표 · 두 체크(BH-settings-050)', params: {} },
  updateColumns: { summary: '시스템 컬럼 두 체크 저장(BH-settings-050)', description: '감사 ‘설정 변경 — 시스템 컬럼’. 바뀐 것이 없으면 저장 · 감사 없이 지금 값.', params: { 'If-Match': ifMatch } },
} as const;
