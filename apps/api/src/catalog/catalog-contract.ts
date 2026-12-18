/**
 * catalog 계약(T-P2-404) — 계약 조각 packages/api-client/contract/fragments/catalog.openapi.json의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수를 그대로 옮겼다. 조각과 같은지는 test/catalog/catalog-contract.test.ts가 대조한다.
 */
export const CATALOG_SCHEMAS = {
  "Dbms": {
    "type": "string",
    "enum": [
      "Oracle",
      "Tibero",
      "PostgreSQL",
      "MySQL"
    ],
    "description": "등록 뒤 변경 불가(‘MySQL / MariaDB’는 MySQL)"
  },
  "NamingTemplate": {
    "type": "object",
    "required": [
      "table",
      "pk",
      "fk",
      "index"
    ],
    "properties": {
      "table": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "pk": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "fk": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "index": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      }
    },
    "additionalProperties": false,
    "description": "자리표시 %(EntityStdName) %(ClassSuffix) %(AreaAbbr) %(TableName) %(ChildTable) %(ParentTable) %(Seq)"
  },
  "NamingTemplateRef": {
    "type": "object",
    "required": [
      "id",
      "ver"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      }
    },
    "description": "산출물에 남길 템플릿 판(§13.7)"
  },
  "System": {
    "type": "object",
    "required": [
      "code",
      "name",
      "description",
      "dbms",
      "dbmsVersion",
      "schema",
      "naming",
      "namingRef",
      "finalModel",
      "rev",
      "editorCount"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "dbms": {
        "$ref": "#/components/schemas/Dbms"
      },
      "dbmsVersion": {
        "type": "string"
      },
      "schema": {
        "type": "string",
        "description": "기본 스키마"
      },
      "naming": {
        "$ref": "#/components/schemas/NamingTemplate"
      },
      "namingRef": {
        "$ref": "#/components/schemas/NamingTemplateRef"
      },
      "finalModel": {
        "type": "boolean",
        "description": "모델 확정 최종 승인(기관 담당자) 사용 — 시스템 단위(MD-40 · §13.4)"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "editorCount": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "SystemPage": {
    "type": "object",
    "required": [
      "items",
      "nextCursor"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/System"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "SystemCreate": {
    "type": "object",
    "required": [
      "code",
      "name",
      "dbms",
      "schema"
    ],
    "properties": {
      "code": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "description": {
        "type": "string",
        "maxLength": 1000
      },
      "dbms": {
        "$ref": "#/components/schemas/Dbms"
      },
      "dbmsVersion": {
        "type": "string",
        "maxLength": 50
      },
      "schema": {
        "type": "string",
        "minLength": 1,
        "maxLength": 63
      },
      "finalModel": {
        "type": "boolean",
        "default": true
      }
    },
    "additionalProperties": false
  },
  "SystemUpdate": {
    "type": "object",
    "required": [],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "description": {
        "type": "string",
        "maxLength": 1000
      },
      "dbmsVersion": {
        "type": "string",
        "maxLength": 50
      },
      "schema": {
        "type": "string",
        "minLength": 1,
        "maxLength": 63
      },
      "finalModel": {
        "type": "boolean",
        "description": "모델 확정 최종 승인 — 끄기(true → false)는 관리 변경 확인 요청으로 간다(T-P4-101 · F-322, why 필수)"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000,
        "description": "관리 변경 확인 요청 사유 — finalModel을 끌 때만 필수(T-P4-101). 다른 칸만 바꾸면 무시하지 않고 감사 사유로 남긴다"
      },
      "naming": {
        "$ref": "#/components/schemas/NamingTemplate"
      }
    },
    "additionalProperties": false,
    "minProperties": 1,
    "description": "dbms 칸은 없다 — 보내면 400 VALIDATION_FORMAT(field dbms)"
  },
  "ModelVersion": {
    "type": "object",
    "required": [
      "ver",
      "state",
      "baseVer",
      "rev",
      "work"
    ],
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "state": {
        "type": "string",
        "enum": [
          "edit",
          "review",
          "confirmed"
        ]
      },
      "baseVer": {
        "type": [
          "integer",
          "null"
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "work": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/WorkState"
          },
          {
            "type": "null"
          }
        ],
        "description": "작성 상태 기록 — 없으면 null(기록 없음)"
      }
    }
  },
  "Area": {
    "type": "object",
    "required": [
      "id",
      "systemCode",
      "name",
      "description",
      "owner",
      "off",
      "rev",
      "version",
      "tables",
      "ownerName",
      "reviewStep",
      "submittedAt"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "systemCode": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "owner": {
        "type": [
          "string",
          "null"
        ],
        "description": "담당 사용자 id"
      },
      "off": {
        "type": "boolean"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "version": {
        "$ref": "#/components/schemas/ModelVersion"
      },
      "tables": {
        "type": "integer",
        "minimum": 0,
        "description": "호출자가 열람할 수 있는 모델 기준의 살아 있는 엔터티 수 — 참조(ref) · 지운 것 제외(목업 system.html 115 sizeOf → app.js 1686 areaView). 작업 버전 · 확정본은 그 버전, 결재 중은 제출 사본을 볼 수 있는 사용자(신청자 · 결재선 — @neodb/rules canUserSeeDoc)에게만 제출 사본 기준이고 그 밖의 사용자에게는 마지막 확정본 기준(확정본이 없으면 0) — 설계 §13.2: 목록 · 집계에도 같은 열람 필터. 0이면 빈 영역(기록 없음 + 0 = 작업 전)"
      },
      "bad": {
        "type": "integer",
        "minimum": 0,
        "description": "선택 칸(T-P3-052 · BH-model-108) — 미준수 수. areasList를 bad=true로 물었을 때만 싣는다. tables와 같은 기준의 모델을 준수율 조회(outputsGetCompliance)와 같은 계산으로 센 값이고, 호출자가 볼 수 있는 모델이 없으면 칸 없음"
      },
      "ownerName": {
        "type": [
          "string",
          "null"
        ],
        "description": "담당(owner) 이름 — 담당이 없거나 계정을 찾을 수 없으면 null(화면 ‘—’). 목업 areaOwnerName"
      },
      "reviewStep": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/WorkReviewStep"
          },
          {
            "type": "null"
          }
        ],
        "description": "결재 중(version.state review)일 때 결재 문서의 지금 단계, 아니면 null"
      },
      "submittedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time",
        "description": "결재 중 · 확정 버전의 신청 시각(결재 문서 — 목업 L.doc.date · 자동 완료일 docDay), 작업 버전이면 null"
      },
      "noEditor": {
        "type": "boolean",
        "description": "선택 칸(T-P2-G6F18 · F-728 · BH-system-014) — areasCreate 201 응답에만 싣는다(다른 응답은 칸 없음). true = 만든 시점에 이 시스템을 편집할 수 있는 활성 계정(stopped 아님 · 기한 안 · rules canUser(model.edit, { system }))이 하나도 없다 — 목업 system.html 141줄 ma-go: 영역은 만들고 토스트 ‘<시스템>을 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다’. 받는 사람은 areasCreate를 부를 수 있는 호출자 — 권한 id area.create(@neodb/rules PERMS, 범위 sys — 그 시스템 범위 안. 어떤 역할이 가졌는지는 PERMS가 정한다)를 가진 계정뿐이라 수 · 이름을 드러내지 않고 있음/없음 한 비트만 준다(지금 편집할 수 있는 계정 수는 시스템 응답 editorCount — T-P3-011)"
      },
      "reviewDocId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "description": "선택 칸(T-P2-G6F18 · BH-system-076) — 이 영역의 진행 중 확정 신청 문서 id(결재 신청번호 — ApprovalSummary.id와 같은 모양, 결재 화면 링크 approvals.html?doc=). 목업 system.html 146줄: 상태 배지 ‘검토 중(단계)’ 아래 문서 번호(L.state === review일 때 L.doc.id). version.state가 review일 때만, 그리고 호출자가 그 결재 문서를 볼 수 있을 때만(@neodb/rules canUserSeeDoc — 결재 중 = 신청자 · 결재선) 싣는다. 못 보거나 결재 중이 아니면 칸 없음(null 아님) — 숨겨진 결재의 번호를 드러내지 않는다(reviewStep · submittedAt은 지금처럼 그대로)"
      },
      "lifeState": {
        "type": "string",
        "enum": [
          "live",
          "off",
          "deleted"
        ],
        "description": "선택 칸(T-P6-405 · D-190 · F-1836 · BH-model-527) — areasGet 응답에만 싣는다. 영역 수명 상태(area-life AreaLifeState와 같은 값 — @neodb/domain AREA_LIFE_STATES): live 사용 · off 사용 중지(보관함) · deleted 삭제(30일 보관). deleted면 화면은 조회 전용으로 연다(목업 model.html 262 areaOpenNotice)"
      },
      "purgeDate": {
        "type": [
          "string",
          "null"
        ],
        "format": "date",
        "description": "선택 칸(T-P6-405 · D-190) — areasGet 응답에만, lifeState가 deleted일 때 영구 삭제 예정일(YYYY-MM-DD, KST — 삭제일 + 30일, area-life holdPurgeDate와 같은 값). deleted가 아니면 null"
      }
    }
  },
  "AreaPage": {
    "type": "object",
    "required": [
      "items",
      "nextCursor"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Area"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "AreaCreate": {
    "type": "object",
    "required": [
      "name"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "description": {
        "type": "string",
        "maxLength": 1000
      },
      "owner": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "additionalProperties": false
  },
  "AreaUpdate": {
    "type": "object",
    "required": [],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "description": {
        "type": "string",
        "maxLength": 1000
      },
      "owner": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "additionalProperties": false,
    "minProperties": 1
  },
  "LogicalType": {
    "type": "object",
    "required": [
      "ab",
      "name",
      "arg",
      "kind",
      "dbms",
      "scope",
      "status"
    ],
    "properties": {
      "ab": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "arg": {
        "type": "string",
        "enum": [
          "n",
          "p,s",
          "f",
          ""
        ]
      },
      "kind": {
        "type": "string",
        "enum": [
          "std",
          "add",
          "dbms"
        ]
      },
      "dbms": {
        "type": [
          "string",
          "null"
        ]
      },
      "scope": {
        "type": "string",
        "description": "'공통' 또는 시스템 코드"
      },
      "status": {
        "type": "string",
        "enum": [
          "사용",
          "중지"
        ]
      }
    }
  },
  "TypeRule": {
    "type": "object",
    "required": [
      "lo",
      "hi",
      "t"
    ],
    "properties": {
      "lo": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "hi": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "t": {
        "type": "string",
        "minLength": 1,
        "maxLength": 60
      }
    },
    "additionalProperties": false
  },
  "TypeRules": {
    "type": "object",
    "additionalProperties": {
      "type": "array",
      "items": {
        "$ref": "#/components/schemas/TypeRule"
      }
    },
    "description": "논리 타입 축약명 → 규칙 목록"
  },
  "SystemTypeMap": {
    "type": "object",
    "required": [
      "systemCode",
      "dbms",
      "types",
      "rules",
      "rev"
    ],
    "properties": {
      "systemCode": {
        "type": "string"
      },
      "dbms": {
        "$ref": "#/components/schemas/Dbms"
      },
      "types": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/LogicalType"
        }
      },
      "rules": {
        "$ref": "#/components/schemas/TypeRules"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "TypeMapUpdate": {
    "type": "object",
    "required": [
      "rules",
      "reason"
    ],
    "properties": {
      "rules": {
        "$ref": "#/components/schemas/TypeRules"
      },
      "reason": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500
      }
    },
    "additionalProperties": false
  },
  "NamingSample": {
    "type": "object",
    "required": [
      "entityStdName"
    ],
    "properties": {
      "entityStdName": {
        "type": "string",
        "minLength": 1
      },
      "classSuffix": {
        "type": "string"
      },
      "areaAbbr": {
        "type": "string"
      },
      "parents": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 20
      },
      "indexCount": {
        "type": "integer",
        "minimum": 0,
        "maximum": 10
      }
    },
    "additionalProperties": false
  },
  "NamingPreviewRequest": {
    "type": "object",
    "required": [
      "template"
    ],
    "properties": {
      "template": {
        "$ref": "#/components/schemas/NamingTemplate"
      },
      "samples": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NamingSample"
        },
        "maxItems": 50,
        "description": "비우면 서버가 이 시스템 작업본에서 표본을 고른다"
      }
    },
    "additionalProperties": false
  },
  "NamingPreviewRow": {
    "type": "object",
    "required": [
      "sample",
      "kind",
      "before",
      "after",
      "changed",
      "warn"
    ],
    "properties": {
      "sample": {
        "type": "integer",
        "minimum": 0
      },
      "kind": {
        "type": "string",
        "enum": [
          "table",
          "pk",
          "fk",
          "index"
        ]
      },
      "before": {
        "type": "string"
      },
      "after": {
        "type": "string"
      },
      "changed": {
        "type": "boolean"
      },
      "warn": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "NamingPreview": {
    "type": "object",
    "required": [
      "dbms",
      "before",
      "after",
      "rows"
    ],
    "properties": {
      "dbms": {
        "$ref": "#/components/schemas/Dbms"
      },
      "before": {
        "$ref": "#/components/schemas/NamingTemplate"
      },
      "after": {
        "$ref": "#/components/schemas/NamingTemplate"
      },
      "rows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/NamingPreviewRow"
        }
      }
    }
  },
  "ModelerCandidate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "org"
    ],
    "description": "담당 모델러 후보 한 명(@neodb/domain ModelerCandidate) — 최소 칸만",
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "org": {
        "type": "string",
        "description": "소속 — 없으면 빈 문자열(목업 `u.org || ''`)"
      }
    }
  },
  "ModelerCandidateList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "truncated"
    ],
    "description": "areasListModelerCandidates 응답(@neodb/domain ModelerCandidateList)",
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ModelerCandidate"
        },
        "maxItems": 500
      },
      "truncated": {
        "type": "boolean",
        "description": "후보가 500명(MODELER_CANDIDATES_MAX)보다 많아 앞 500명만 실었다"
      }
    }
  },
  "ScopeDeniedDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "systemCode"
    ],
    "description": "범위 거부(403 FORBIDDEN_SCOPE)의 detail(F-1260 · D-123 ⑤ · @neodb/domain scopeDeniedDetail) — 요청 경로 · 질의에 사용자가 넣은 시스템 코드를 그대로 되돌릴 때만 싣는다(꼴이 SYSTEM_CODE_RE에 맞을 때). 입력 하나로만 정해지므로 조회 범위 밖 시스템과 없는 시스템에 존재 여부와 상관없이 같은 모양이다 — 이름 · 존재 여부 · 담당자 같은 새 정보는 싣지 않는다. 업무 영역(areaId)으로 거부할 때는 시스템 코드를 싣지 않는다(영역 → 시스템 연결이 새 정보). 화면(403 · 조회 범위 밖)은 이 값으로 범위 문구 · [담당 시스템 추가 요청](mypage.html?req=sys&sys=)을 채운다(BH-error-021 · 022). 되돌리기: 이 칸을 빼면 이전 응답(코드 없음).",
    "properties": {
      "systemCode": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$",
        "description": "요청에 넣은 시스템 코드 그대로"
      }
    }
  }
} as const;

export const CATALOG_OPS = {
  "catalogListSystems": {
    "summary": "시스템 목록 — 조회 범위 밖 시스템은 빠진다(§13.2)",
    "description": "조회 범위(model.view · 15-rbac · 29-rbac-r2 R-11 · 설계 §13.2): 조회 범위 밖 시스템은 목록에서 빠진다 — 403이 아니다(rules.visibleSystems). 403 FORBIDDEN은 목록 요청 자체가 막힐 때(역할 없음 · 중지 · 기한 — rules.denyCodeOf 대상 없이)만.",
    "params": {
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "description": "앞 페이지 응답의 nextCursor(그 페이지 마지막 항목의 키 — 목록 정렬 순서에서 그 다음부터). 첫 페이지는 비운다",
        "schema": {
          "type": "string"
        }
      },
      "limit": {
        "name": "limit",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 200,
          "default": 50
        }
      }
    }
  },
  "catalogCreateSystem": {
    "summary": "시스템 등록 — dbms 필수 · 등록 뒤 변경 불가, 기본 타입 매핑 · 기본 명명 템플릿으로 시작",
    "description": "이름 · 코드 충돌(settings.html 328 · 355줄): 같은 코드(삭제 보관 중 포함) · 활성 시스템(삭제 보관 중 아님)과 같은 이름 · 다른 시스템의 코드와 같은 이름 · 다른 시스템의 이름과 같은 코드는 409 CONFLICT_DUPLICATE(field code · name). DB 제약 systems_pkey · systems_live_name_uq · systems_name_code_uq(23505)를 409로 바꾼다.",
    "params": {
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "description": "같은 제출 재시도를 한 번만 처리하는 키",
        "schema": {
          "type": "string",
          "maxLength": 128
        }
      }
    }
  },
  "catalogGetSystem": {
    "summary": "시스템 상세(개요 — 명명 템플릿 · 모델 확정 최종 승인). 조회 범위 밖 코드는 존재와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음), 범위 안(기관 전체 범위 또는 담당 코드)인데 없는 코드는 404",
    "description": "직접 조회 범위 판정(model.view · 15-rbac · 29-rbac-r2 R-11 · 설계 §13.2 · 05 §1, rules.lookupDenyCode): 대상(시스템)이 없어도 먼저 권한을 본다 — 판정 순서 ① 역할 없음 · 중지 · 기한은 403 FORBIDDEN → ② 대상 코드가 계정 조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음) → ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND(범위 안 대상의 존재는 이미 볼 수 있는 정보).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      }
    }
  },
  "catalogUpdateSystem": {
    "summary": "시스템 정보 · 명명 템플릿 · 모델 확정 최종 승인 수정 — 본문에 dbms가 있으면 400 VALIDATION_FORMAT(field dbms, 바꿀 수 없음). 명명 템플릿을 바꾸면 새 판",
    "description": "이름 충돌(settings.html 355줄): 다른 활성 시스템(삭제 보관 중 아님)과 같은 이름 · 다른 시스템의 코드와 같은 이름은 409 CONFLICT_DUPLICATE(field name). DB 제약 systems_live_name_uq · systems_name_code_uq(23505)를 409로 바꾼다. rev 어긋남은 409 CONFLICT_STALE_REVISION. **모델 확정 최종 승인 끄기(finalModel true → false)는 결재 통제가 느슨해지는 변경(R-01 · F-322 · T-P4-101)** — 서버는 @neodb/rules policyLoosening으로 그 칸만 떼어 관리 변경 확인 요청(org.openapi.json AdminRequest, kind policy_loosen, before { finalModel: { 코드: true } } · after { finalModel: { 코드: false } }, 사유 = 본문 why)을 만들고 나머지 칸은 바로 저장한다(켜기는 바로). 응답 200의 adminRequest(org.openapi.json PendingAdminRequest — x-adds-to)에 만든 요청 번호를 싣는다. 확인할 다른 기관 담당자가 없으면(rules adminConfirmersOf 빈 목록) 아무것도 바꾸지 않고 409 CONFLICT_STATE(detail.reason no_confirmer), 같은 시스템의 같은 칸 대기 요청이 이미 있으면 409 CONFLICT_STATE(detail.reason pending_exists). 사유가 없으면 400 VALIDATION_REQUIRED_INPUT(field why).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION",
        "schema": {
          "type": "string"
        }
      }
    }
  },
  "areasList": {
    "summary": "업무 영역 목록(시스템 홈) — 삭제 보관 중은 빠진다",
    "description": "직접 조회 범위 판정(model.view · 15-rbac · 29-rbac-r2 R-11 · 설계 §13.2 · 05 §1, rules.lookupDenyCode): 대상(시스템)이 없어도 먼저 권한을 본다 — 판정 순서 ① 역할 없음 · 중지 · 기한은 403 FORBIDDEN → ② 대상 코드가 계정 조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음) → ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND(범위 안 대상의 존재는 이미 볼 수 있는 정보).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      },
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "description": "앞 페이지 응답의 nextCursor(그 페이지 마지막 항목의 키 — 목록 정렬 순서에서 그 다음부터). 첫 페이지는 비운다",
        "schema": {
          "type": "string"
        }
      },
      "limit": {
        "name": "limit",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 200,
          "default": 50
        }
      },
      "bad": {
        "name": "bad",
        "in": "query",
        "required": false,
        "description": "true면 영역마다 미준수 수(Area.bad)를 함께 센다 — 모델을 모두 읽어 판정하므로 [시스템 전체] 화면만 쓴다(T-P3-052)",
        "schema": {
          "type": "boolean"
        }
      }
    }
  },
  "areasCreate": {
    "summary": "업무 영역 만들기 — 같은 트랜잭션에서 모델 버전 ver 1 · edit(DB 트리거). 이름은 시스템 안 유일(살아 있는 영역끼리)",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "description": "같은 제출 재시도를 한 번만 처리하는 키",
        "schema": {
          "type": "string",
          "maxLength": 128
        }
      }
    }
  },
  "areasGet": {
    "summary": "업무 영역 상세 + 현재 모델 버전(확정 안 된 버전, 없으면 마지막 확정 버전)",
    "description": "직접 조회 범위 판정(model.view · 15-rbac · 29-rbac-r2 R-11 · 설계 §13.2 · 05 §1, rules.lookupDenyCode): 대상(업무 영역)이 없어도 먼저 권한을 본다 — 판정 순서 ① 역할 없음 · 중지 · 기한은 403 FORBIDDEN → ② 대상 코드가 계정 조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음) → ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND(범위 안 대상의 존재는 이미 볼 수 있는 정보). 없는 영역은 소속 시스템을 알 수 없어 담당 시스템 범위 계정에게는 범위 밖(403 FORBIDDEN_SCOPE)이다. 보관 중 영역(T-P6-405 · D-190 · F-1836): 사용 중지 · 삭제(30일 보관) 영역도 model.view 범위 안이면 200 + lifeState(off · deleted) · purgeDate(deleted일 때 영구 삭제 예정일) — 화면은 조회 전용으로 연다. 영구 삭제된 영역(행 없음)은 404 NOT_FOUND. 목록(areasList)은 보관 중 영역을 계속 뺀다.",
    "params": {
      "areaId": {
        "name": "areaId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      }
    }
  },
  "areasListModelerCandidates": {
    "summary": "업무 영역 담당 모델러 후보(F-737 — 영역 정보 바꾸기 #ae-owner)",
    "description": "목업 system.html 196 ~ 197줄(영역 ⋯ → 이름 · 설명 · 담당 바꾸기 모달의 ‘담당 모델러’ 고르기): 후보 = 그 영역 시스템을 **편집할 수 있는** 계정 — 서버가 판정한다. 후보 조건: 사용 중지(stopped) 아님 · 사용 기한(until)이 오늘 이전이 아님(@neodb/rules expired 거짓) · @neodb/rules canUser(model.edit, { system: 영역 시스템 코드 }) 참(권한 표 model.edit + 담당 범위 — 담당 시스템에 그 코드 또는 ‘전체’). 잠김(로그인 잠금)은 포함한다(참조자 후보와 같음). 정렬 = 이름순(같으면 id순), 앞 500명(@neodb/domain MODELER_CANDIDATES_MAX — 참조자 후보 CC_CANDIDATES_MAX와 같은 값, 검색어 없음: 목업이 고르기 목록 하나). 500명을 넘으면 앞 500명 + truncated true(화면은 ‘후보가 많아 일부만 보입니다’ 같은 안내 — 문구는 FE). 칸은 id · name · org(소속 — 목업 옵션 ‘이름 · 소속’, 없으면 빈 문자열)만 — 이메일 · 전화 · 상태 · 역할 · 담당 시스템 없음(최소 공개). 후보가 없으면 items 빈 배열(화면은 ‘(정하지 않음)’만 — 무담당 경고는 Area.noEditor와 같은 뜻). 지금 화면이 쓰는 참조자 후보(modelVersionsListCcCandidates · cc-candidates — model.submit, 범위만 거르고 model.edit · 기한을 보지 않음)는 그대로 두고, 담당 모델러 고르기는 이 operation으로 옮긴다. 권한: x-perm area.info(업무 영역 이름 · 설명 · 담당 바꾸기 — 이 목록을 쓰는 areasUpdateInfo와 같은 권한 id). 대상 판정은 areasGet과 같은 순서(@neodb/rules lookupDenyCode(area.info, { system: 영역 시스템 코드 }, 존재 여부) — 대상이 없어도 먼저 권한을 본다): ① 역할(area.info = modeler · admin) 없음 · 중지 · 기한은 403 FORBIDDEN → ② 영역 시스템이 계정 담당 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음 — 없는 영역은 소속 시스템을 알 수 없어 담당 시스템 범위 계정에게는 범위 밖이다) → ③ 범위 안(담당 시스템에 그 코드 또는 ‘전체’)인데 없으면 404 NOT_FOUND. 예외: area.info는 PERMS adminAll이라 Admin 역할은 담당 시스템과 상관없이 전체 범위 — Admin에게는 범위 밖 403 FORBIDDEN_SCOPE가 없고 없는 영역은 404 NOT_FOUND. 저장(areasUpdateInfo owner)은 서버가 같은 조건으로 다시 판정한다. 구현: 뒤 BE 작업.",
    "params": {
      "areaId": {
        "name": "areaId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      }
    }
  },
  "areasUpdateInfo": {
    "summary": "업무 영역 이름 · 설명 · 담당 바꾸기 — If-Match rev, 어긋나면 409 CONFLICT_STALE_REVISION",
    "params": {
      "areaId": {
        "name": "areaId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION",
        "schema": {
          "type": "string"
        }
      }
    }
  },
  "typesGetSystemMap": {
    "summary": "시스템 타입 매핑 — 이 시스템에 쓰는 논리 타입과 규칙(저장 안 된 칸은 DBMS 기본 규칙)",
    "description": "직접 조회 범위 판정(model.view · 15-rbac · 29-rbac-r2 R-11 · 설계 §13.2 · 05 §1, rules.lookupDenyCode): 대상(시스템)이 없어도 먼저 권한을 본다 — 판정 순서 ① 역할 없음 · 중지 · 기한은 403 FORBIDDEN → ② 대상 코드가 계정 조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음) → ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND(범위 안 대상의 존재는 이미 볼 수 있는 정보).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      }
    }
  },
  "typesUpdateSystemMap": {
    "summary": "시스템 타입 매핑 수정(DA · 담당 시스템 · 사유 · 감사) — 규칙 검사(rules.typeRulesError) 실패는 400 VALIDATION_FORMAT(field = 논리 타입 축약명)",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION",
        "schema": {
          "type": "string"
        }
      }
    }
  },
  "catalogPreviewNaming": {
    "summary": "명명 템플릿 미리보기 — 지금 템플릿(전)과 보낸 템플릿(후)의 이름 목록 · 길이 경고. 저장하지 않는다",
    "description": "직접 조회 범위 판정(model.view · 15-rbac · 29-rbac-r2 R-11 · 설계 §13.2 · 05 §1, rules.lookupDenyCode): 대상(시스템)이 없어도 먼저 권한을 본다 — 판정 순서 ① 역할 없음 · 중지 · 기한은 403 FORBIDDEN → ② 대상 코드가 계정 조회 범위 밖이면 존재 여부와 상관없이 403 FORBIDDEN_SCOPE(존재를 알리지 않음) → ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없으면 404 NOT_FOUND(범위 안 대상의 존재는 이미 볼 수 있는 정보).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "description": "시스템 코드(참조 키) — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(settings.html 328 · 329줄, 도메인 SYSTEM_CODE_RE · DB systems_code_ck와 같음)",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      }
    }
  }
} as const;
