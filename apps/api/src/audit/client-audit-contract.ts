/**
 * client-audit 계약(T-P3-005) — 계약 조각 packages/api-client/contract/fragments/client-audit.openapi.json(T-P3-004)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/audit/client-audit-contract.test.ts가 대조한다.
 */
export const CLIENT_AUDIT_SCHEMAS = {
  "ClientAuditEvent": {
    "type": "object",
    "required": [
      "event",
      "areaId",
      "ver",
      "unsaved"
    ],
    "additionalProperties": false,
    "description": "클라이언트 사건 — 사건 이름 + 대상(업무 영역 · 버전) + 건수 · 보관 못 한 이유. 감사 글은 서버가 만든다(clientAuditRow)",
    "properties": {
      "event": {
        "type": "string",
        "enum": [
          "model.discard_leave"
        ],
        "description": "@neodb/domain CLIENT_AUDIT_EVENTS 키"
      },
      "areaId": {
        "type": "string",
        "format": "uuid",
        "description": "업무 영역"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "편집하던 모델 버전"
      },
      "unsaved": {
        "type": "integer",
        "minimum": 0,
        "maximum": 1000000,
        "description": "버린 편집 건수(0이면 1건으로 적는다 — 목업 Math.max(unsaved, 1))"
      },
      "keepWhy": {
        "type": "string",
        "maxLength": 200,
        "description": "서버 저장 · 브라우저 보관을 못 한 이유(빈 값 · 없음 = ‘서버 미저장’)"
      }
    }
  }
} as const;

export const CLIENT_AUDIT_OPS = {
  "auditClientEvent": {
    "summary": "클라이언트 사건 감사 한 줄 남기기 — 허용 사건만(F-642)",
    "description": "허용 사건(@neodb/domain CLIENT_AUDIT_EVENTS)만 받는다 — 지금은 model.discard_leave(모델 화면 [버리고 이동] — 목업 model.html 2267줄 pushAudit, BH-model-504 · S-19 단언). 권한: 사건의 perm(model.discard_leave = model.edit)을 가드 + 서비스가 그 업무 영역 범위로 다시 본다 — 영역이 없거나 볼 수 없으면 404 NOT_FOUND, 볼 수는 있지만 편집할 수 없으면 403 FORBIDDEN_SCOPE. 감사 행(work · ok)의 act · target · why는 서버가 @neodb/domain clientAuditRow로 만든다 — 시스템 코드 · 모델 이름 · 버전은 areaId · ver로 DB에서 읽고, 화면이 준 글은 keepWhy(200자까지 · 앞뒤 공백 정리)만 why에 들어간다(감사 위조 방지). sysCode = 그 영역 시스템. 횟수 제한 @neodb/domain CLIENT_AUDIT_RATE(같은 사람 · 같은 사건 60초에 30건) — 넘으면 409 CONFLICT_STATE(detail.reason rate · 기록하지 않음). 화면은 이동을 막지 않는다(실패해도 떠난다 — keepalive 요청)."
  }
} as const;
