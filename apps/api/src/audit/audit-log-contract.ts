/**
 * 감사 로그 목록 · 내보내기 계약(T-P6-102 · F-1412) — 계약 조각 packages/api-client/contract/fragments/audit-log.openapi.json의
 * components.schemas(AuditListItem · AuditEventPage · AuditExportTooManyDetail — ApiError 제외. F-1421 part 매개변수 · 422는 T-P6-201이 붙였다) · operation summary · description을 그대로 옮겼다
 * (손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/audit/audit-log-contract.test.ts가 대조한다.
 * AuditEventPage의 scope 칸(iam-me 조각 AuditViewScope — x-adds-to)은 schemas.ts가 더한다. 매개변수는 컨트롤러 @ApiQuery(같음은 대조 시험).
 */
const SECURITY_SIDE = {
  description: '보안 직접 지정 값 — null이면 도메인 상속',
  properties: {
    basis: { description: '법정 근거', type: ['string', 'null'] },
    enc: { description: '암호화(two 양방향 · one 일방향) — null이면 도메인 값', enum: ['two', 'one', null], type: ['string', 'null'] },
    kind: { description: '개인정보 구분 — null이면 도메인 값', enum: ['general', 'unique', 'sensitive', null], type: ['string', 'null'] },
    why: { description: '사유', type: 'string' },
  },
  required: ['kind', 'enc', 'basis', 'why'],
  type: ['object', 'null'],
} as const;

export const AUDIT_LOG_SCHEMAS = {
  AuditListItem: {
    properties: {
      act: { description: '내용(동작)', type: 'string' },
      actor: { properties: { id: { type: ['string', 'null'] }, name: { description: '당시 이름', type: ['string', 'null'] } }, required: ['id', 'name'], type: 'object' },
      at: { description: 'UTC · 마이크로초까지', format: 'date-time', type: 'string' },
      category: { description: '관리 / 업무 구분', enum: ['admin', 'work'], type: 'string' },
      changed: { description: '바뀐 칸 이름(전후 값은 목록에 넣지 않는다)', items: { type: 'string' }, type: 'array' },
      doc: {
        description: '결재 기록이면 그 문서(대상 끝 ‘(신청번호)’에 맞는 결재 문서) — 아니면 null. 감리는 범위 안(승인 완료 · 담당 시스템) 문서 기록만 받는다',
        properties: {
          id: { description: '신청번호(REQ-…) — 화면 approvals.html?doc= 링크', type: 'string' },
          step: { description: '문서의 지금 단계', enum: ['da', 'biz', 'final', 'done', 'rejected', 'withdrawn'], type: 'string' },
          type: { enum: ['dict', 'model'], type: 'string' },
        },
        required: ['id', 'type', 'step'],
        type: ['object', 'null'],
      },
      docCompletes: { description: '문서를 승인 완료로 끝낸 결정이고 문서가 지금도 완료 — 화면 꼬리 ‘ · 확정본’(모델) · ‘ · 사전 반영’(사전) (BH-audit-005)', type: 'boolean' },
      for: { description: '대리였다면 원 담당자 ID', type: ['string', 'null'] },
      id: { type: 'string' },
      ip: { type: ['string', 'null'] },
      kind: { description: '종류(목업 칩) — 대응 없는 동작은 null(전체에서만)', enum: ['self', 'purge', 'appr', 'role', 'set', 'dict', 'model', null], type: ['string', 'null'] },
      kinds: {
        description: '이 행이 드는 종류 칩 전부(첫 값 = kind, 대응 없으면 빈 배열) — 결재 이력은 결재 · 자기 승인 · 모델 확정(모델 문서 최종 단계 · 확정) · 사전 반영(사전 문서를 승인 완료로 끝낸 승인)에 함께 든다. 종류 질의(kind)도 같은 규칙',
        items: { enum: ['self', 'purge', 'appr', 'role', 'set', 'dict', 'model'], type: 'string' },
        type: 'array',
      },
      purge: {
        description: '영구 삭제 행이면 ‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 자료(BH-audit-008), 아니면 null',
        properties: {
          docId: { description: '근거 신청번호 — 없거나 보는 사람 범위 밖(감리: 승인 완료 · 담당 시스템 아님)이면 null', type: ['string', 'null'] },
          itemKind: { description: '지운 사전 항목 종류', enum: ['word', 'domain', 'term', 'entity-term', 'code', null], type: ['string', 'null'] },
          itemKindName: { description: '종류 이름(단어 · 도메인 · 용어 · 엔터티 용어 · 코드)', type: ['string', 'null'] },
        },
        required: ['itemKind', 'itemKindName', 'docId'],
        type: ['object', 'null'],
      },
      result: { enum: ['ok', 'denied', 'failed'], type: 'string' },
      sec: {
        description: '보안 속성 직접 지정 · 도메인으로 되돌림 행이면 이전 → 새 보안 값(null = 도메인 상속), 그 밖의 행은 null — 다른 행의 전후 값은 싣지 않는다',
        properties: { after: SECURITY_SIDE, before: SECURITY_SIDE },
        required: ['before', 'after'],
        type: ['object', 'null'],
      },
      sysCode: { type: ['string', 'null'] },
      target: { type: 'string' },
      why: { description: '사유', type: 'string' },
    },
    required: ['id', 'at', 'actor', 'act', 'target', 'why', 'kind', 'category', 'result', 'for', 'sysCode', 'ip', 'changed', 'kinds', 'doc', 'docCompletes', 'purge', 'sec'],
    type: 'object',
  },
  // F-1421(T-P6-201) — 422 AUDIT_EXPORT_TOO_MANY의 detail. 조각 계약 자리 그대로(내보내기 operation에 붙였다)
  AuditExportTooManyDetail: {
    type: 'object',
    additionalProperties: false,
    required: ['total', 'max', 'parts'],
    description: 'F-1421 계약 자리 — 422 AUDIT_EXPORT_TOO_MANY의 detail(@neodb/domain AuditExportTooManyDetail): 맞은 행 수 · 한 번 상한(AUDIT_EXPORT_MAX) · 나눌 수(auditExportParts). 화면(T-P6-401)은 안내 문구 + [n번째 받기]',
    properties: { total: { type: 'integer', minimum: 0 }, max: { type: 'integer', minimum: 1 }, parts: { type: 'integer', minimum: 1 } },
  },
  AuditEventPage: {
    description: '감사 로그 한 쪽. scope(보는 사람의 감사 조회 범위)는 iam-me 조각 AuditViewScope가 x-adds-to로 더한다(T-P4-202 · F-003)',
    properties: {
      counts: {
        properties: {
          inPeriod: { description: '기간 안 전체(보는 사람 범위 안)', type: 'integer' },
          matched: { description: '기간 안에서 종류 · 검색까지 맞은 수', type: 'integer' },
          older: { description: '기간보다 오래된 기록 수 — 전체 기간이면 0', type: 'integer' },
        },
        required: ['inPeriod', 'matched', 'older'],
        type: 'object',
      },
      items: { items: { $ref: '#/components/schemas/AuditListItem' }, type: 'array' },
      nextCursor: { description: '다음 페이지 커서 — 마지막 페이지면 null', type: ['string', 'null'] },
    },
    required: ['items', 'nextCursor', 'counts'],
    type: 'object',
  },
} as const;

/** F-1421(T-P6-201) — 조각 components.parameters.AuditExportPart 그대로(내보내기 @ApiQuery) */
export const AUDIT_EXPORT_PART_PARAM = {
  name: 'part', in: 'query', required: false,
  description: 'F-1421 계약 자리(T-P6-201이 auditLogExportEvents에 붙인다) — 나눠 받기 몇 번째(1 ~ parts, 최근 순 — 1번째가 가장 최근 10000행, @neodb/domain auditExportPartRange). 없고 맞은 행이 10000을 넘으면 422 AUDIT_EXPORT_TOO_MANY, parts 밖이면 400 VALIDATION_FORMAT(field part). 조각마다 따로 감사(몇 번째 포함)',
  schema: { type: 'integer', minimum: 1 },
} as const;

/**
 * TP6201-01(앱이 더한 자리 — 계약 조각에 옮길 것: followups) — 나눠 받기 기준점. 첫 요청(part 없음 · 1)의 응답 머리 X-Audit-Export-Anchor(422 포함)를
 * 2번째 이후 조각에 그대로 싣는다: 모든 조각이 같은 집합(id 상한 · 기준 시각의 기간)을 나눈다. RR1-01 — 서버 서명이 붙어 그 필터 · 사람 · 범위에 묶인다.
 */
export const AUDIT_EXPORT_ANCHOR_PARAM = {
  name: 'anchor', in: 'query', required: false,
  description: '나눠 받기 기준점 `<id 상한>.<기준 시각 ms>.<서버 서명>` — 첫 요청 응답 머리 X-Audit-Export-Anchor(422 포함) 값 그대로, 같은 필터(기간 · 종류 · 검색 · 내용 · 대상)로만. part가 2 이상이면 필수, 꼴이 틀리거나 · 24시간보다 오래되거나 · 다른 필터 · 다른 사람에게서 받았거나 · 값이 바뀌었으면 400 VALIDATION_FORMAT(field anchor)',
  schema: { type: 'string', pattern: '^(0|[1-9][0-9]{0,18})\\.[1-9][0-9]{0,15}\\.[A-Za-z0-9_-]{43}$' },
} as const;

export const AUDIT_LOG_OPS = {
  auditLogListEvents: {
    summary: '감사 로그 목록 — 기간 · 종류 · 검색 · 정확 일치(act · target) · 커서 쪽, 최근 순',
    description:
      '권한: audit.view. 보는 사람 범위(rules auditScopeOf · auditScopeFilter — 감리는 기관 관리 기록 빼고 · 담당 밖 시스템 빼고 · 문서 기록은 승인 완료만)를 질의에 건다. ' +
      '최근 순(at · id 내림차순), counts = 기간 안 전체 · 맞은 수 · 더 오래된 수. 커서는 같은 기간 · 종류 · 검색어에서만(다르면 400 VALIDATION_MALFORMED). ' +
      '행 모양 AuditListItem(sec는 보안 속성 직접 지정 · 되돌림 행만 값, 그 밖은 null — F-1698).',
  },
  auditLogExportEvents: {
    summary: '감사 로그 내려받기(CSV) — 목록과 같은 필터 · 같은 범위, 커서 없이 맞은 행(최근 순 10000행까지)',
    description:
      '권한: audit.view(F-195 · T-P4-202 · D-150). 목록과 같은 쿼리(기간 · 종류 · 검색 · 정확 일치) · 같은 범위 판정, 커서 · limit은 받지 않는다. ' +
      '내보내기 자체를 감사 ‘내려받기 — 감사 로그’(필터 · 행 수)로 남긴 뒤에만 파일을 준다(못 남기면 500 SERVER_AUDIT_FAILED). ' +
      '파일: UTF-8 BOM CSV — 첫 줄 필터(기간 · 종류 · 검색 · 감리 범위), 둘째 줄 칸 이름. 한 번 상한 10000행(@neodb/domain AUDIT_EXPORT_MAX) — 지금은 최근 10000행에서 자른다. ' +
      'F-1421(계약 자리): 맞은 행이 상한을 넘고 part가 없으면 422 AUDIT_EXPORT_TOO_MANY detail AuditExportTooManyDetail { total, max, parts }, ' +
      'part = 1 ~ parts(components.parameters.AuditExportPart — 1번째가 가장 최근)로 나눠 받는다 — T-P6-201이 이 operation에 붙인다.',
  },
} as const;
