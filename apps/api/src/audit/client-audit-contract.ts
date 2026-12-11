/**
 * client-audit 계약(T-P3-005) — 계약 조각 packages/api-client/contract/fragments/client-audit.openapi.json(T-P3-004)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/audit/client-audit-contract.test.ts가 대조한다.
 */
export const CLIENT_AUDIT_SCHEMAS = {
  "ClientAuditEvent": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/ClientAuditDiscardLeave"
      },
      {
        "$ref": "#/components/schemas/ClientAuditErdExport"
      },
      {
        "$ref": "#/components/schemas/ClientAuditTemplateDownload"
      }
    ],
    "description": "클라이언트 사건 — event가 사건 이름(@neodb/domain CLIENT_AUDIT_EVENTS 키). 감사 글은 서버가 만든다(clientAuditRow)"
  },
  "ClientAuditDiscardLeave": {
    "type": "object",
    "required": [
      "event",
      "areaId",
      "ver",
      "unsaved"
    ],
    "additionalProperties": false,
    "description": "[버리고 이동](model.discard_leave) — 대상(업무 영역 · 버전) + 건수 · 보관 못 한 이유. 감사 글은 서버가 만든다(clientAuditRow)",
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
  },
  "ClientAuditErdExport": {
    "type": "object",
    "required": [
      "event",
      "areaId",
      "ver",
      "scope",
      "format",
      "mode"
    ],
    "additionalProperties": false,
    "description": "화면에서 바로 만든 ERD 그림 내보내기(model.erd_export) — 대상(업무 영역 · 버전) + 범위 · 형식 · 보기. 파일 이름은 서버가 만든다(erdImageFileName)",
    "properties": {
      "event": {
        "type": "string",
        "enum": [
          "model.erd_export"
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
        "description": "보고 있던 모델 버전"
      },
      "scope": {
        "type": "string",
        "enum": [
          "view",
          "area"
        ],
        "description": "@neodb/domain ERD_IMAGE_SCOPES — 보이는 영역 · 전체"
      },
      "format": {
        "type": "string",
        "enum": [
          "png",
          "svg",
          "pdf"
        ],
        "description": "@neodb/domain ERD_IMAGE_FORMATS"
      },
      "mode": {
        "type": "string",
        "enum": [
          "logical",
          "physical",
          "all"
        ],
        "description": "@neodb/domain ERD_IMAGE_MODES — 논리 · 물리 · 논리·물리 통합 보기"
      }
    }
  },
  "ClientAuditTemplateDownload": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "event",
      "system"
    ],
    "properties": {
      "event": {
        "type": "string",
        "enum": [
          "import.template_download"
        ],
        "description": "@neodb/domain CLIENT_AUDIT_EVENTS 키"
      },
      "system": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$",
        "description": "시스템 코드"
      }
    },
    "description": "가져오기 양식 내려받기(import.template_download) — 대상 시스템. 감사 글 · 파일 이름은 서버가 만든다(clientAuditRow)"
  }
} as const;

export const CLIENT_AUDIT_OPS = {
  "auditClientEvent": {
    "summary": "클라이언트 사건 감사 한 줄 남기기 — 허용 사건만(F-642)",
    "description": "허용 사건(@neodb/domain CLIENT_AUDIT_EVENTS)만 받는다 — ① model.discard_leave(모델 화면 [버리고 이동] — 목업 model.html 2267줄 pushAudit, BH-model-504 · S-19 단언) ② model.erd_export(모델 화면 [내보내기 ▾]가 화면에서 바로 만든 ERD 그림 — 목업 2701줄, BH-model-050 · D-105 — 공식 산출물은 산출물 API가 따로 남긴다). 권한: 가드는 사건 권한(model.discard_leave = model.edit · model.erd_export = out.export) 가운데 하나라도 있으면 통과시키고, 서비스가 그 사건의 권한을 지금 계정으로(없으면 403 FORBIDDEN — 그사이 회수됐으면 FORBIDDEN_STALE_PERMISSION), 그 업무 영역 범위로 다시 본다 — 영역이 없거나 볼 수 없으면 404 NOT_FOUND, 볼 수는 있지만 범위 밖(편집 범위 밖 · 담당 시스템 밖 모델러의 내보내기)이면 403 FORBIDDEN_SCOPE. 감사 행(work · ok)의 act · target · why는 서버가 @neodb/domain clientAuditRow로 만든다 — 시스템 · 모델 이름 · 버전은 areaId · ver로 DB에서 읽고, 화면이 준 글은 keepWhy(200자까지 · 앞뒤 공백 정리)만 why에 들어간다(감사 위조 방지 — ERD 파일 이름도 서버가 erdImageFileName으로 만든다). sysCode = 그 영역 시스템. 횟수 제한 @neodb/domain CLIENT_AUDIT_RATE(같은 사람 · 같은 사건 60초에 30건) — 넘으면 409 CONFLICT_STATE(detail.reason rate · 기록하지 않음). 화면: 버리고 이동은 실패해도 떠나고(keepalive 요청), ERD 그림은 204를 받은 뒤에만 파일을 저장한다. ③ import.template_download(가져오기 화면의 양식 내려받기 — F-1135): 대상은 업무 영역이 아니라 시스템(system)이고 areaId · ver가 없다. 권한 model.view를 그 시스템으로 본다 — 없거나 볼 수 없는 시스템이면 404 NOT_FOUND. 조회 전용 계정도 남긴다(목업 import-excel.html 131줄). 파일 이름은 서버가 importTemplateFileName으로 만든다."
  }
} as const;
