/**
 * model-imports 계약(T-P2-302 · 출처 ddl T-P5-102) — 계약 조각 packages/api-client/contract/fragments/model-imports.openapi.json(T-P2-301 · T-P5-101)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수를 그대로 옮겼다. 조각과 같은지는 test/model-imports/model-imports-contract.test.ts가 대조한다(catalog-contract와 같은 방식).
 */
export const MODEL_IMPORTS_SCHEMAS = {
  "ImportStatus": {
    "type": "string",
    "enum": [
      "reading",
      "ready",
      "failed",
      "applying",
      "applied",
      "discarded",
      "undone"
    ],
    "description": "domain INTAKE_STATUSES — reading → ready | failed → applying → applied → undone, 적용 전 버리기 = discarded"
  },
  "ImportTarget": {
    "type": "string",
    "enum": [
      "new_area",
      "existing_area"
    ],
    "description": "domain IMPORT_TARGETS — 기본 new_area"
  },
  "ImportIssueLevel": {
    "type": "string",
    "enum": [
      "err",
      "excluded",
      "skip",
      "warn"
    ],
    "description": "domain IMPORT_ISSUE_LEVELS — 오류(막음) · 오류 · 제외 · 건너뜀 · 경고"
  },
  "ImportBasis": {
    "type": "object",
    "required": [
      "namingTemplateId",
      "namingTemplateVer",
      "typeMapRev",
      "editionVer",
      "rulesVer",
      "dictRev"
    ],
    "additionalProperties": false,
    "properties": {
      "namingTemplateId": {
        "type": [
          "string",
          "null"
        ]
      },
      "namingTemplateVer": {
        "type": [
          "integer",
          "null"
        ]
      },
      "typeMapRev": {
        "type": [
          "integer",
          "null"
        ]
      },
      "editionVer": {
        "type": [
          "integer",
          "null"
        ]
      },
      "rulesVer": {
        "type": [
          "string",
          "null"
        ]
      },
      "dictRev": {
        "type": [
          "integer",
          "null"
        ]
      }
    },
    "description": "domain ImportBasis — 판정 근거(§13.7). namingTemplateId · namingTemplateVer = catalog.systems의 명명 템플릿(naming_templates (id, ver)), typeMapRev = types.type_maps.rev(시스템 매핑이 없으면 null). editionVer · rulesVer · dictRev는 P3 사전 세대 전까지 null. 적용 직전 재판정에서 domain basisChanges로 비교한다"
  },
  "ImportChoices": {
    "type": "object",
    "required": [
      "skipBlocked",
      "asReference",
      "revive"
    ],
    "additionalProperties": false,
    "properties": {
      "skipBlocked": {
        "type": "boolean"
      },
      "asReference": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "revive": {
        "type": "object",
        "additionalProperties": {
          "type": "string",
          "enum": [
            "revive",
            "new"
          ]
        }
      }
    },
    "description": "domain ImportChoices"
  },
  "ModelImportUpload": {
    "type": "object",
    "required": [
      "file"
    ],
    "additionalProperties": false,
    "properties": {
      "file": {
        "type": "string",
        "format": "binary",
        "description": ".xlsx 파일(10MiB 이하)"
      },
      "target": {
        "$ref": "#/components/schemas/ImportTarget"
      },
      "areaId": {
        "type": "string",
        "format": "uuid",
        "description": "target = existing_area일 때 필수"
      },
      "areaName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100,
        "description": "target = new_area(기본)일 때 필수 — 새 업무 영역 이름"
      }
    }
  },
  "ModelImport": {
    "type": "object",
    "required": [
      "id",
      "kind",
      "systemCode",
      "target",
      "areaId",
      "areaName",
      "status",
      "progress",
      "errorCode",
      "rev",
      "by",
      "byName",
      "createdAt",
      "updatedAt",
      "appliedAt",
      "changeBatchId",
      "fileName",
      "fileSha256",
      "fileBytes",
      "baseVer",
      "baseSeq",
      "basis",
      "choices"
    ],
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "kind": {
        "type": "string",
        "enum": [
          "model_def",
          "ddl",
          "dbcat"
        ],
        "description": "domain INTAKE_BATCH_KINDS — model_def = 엑셀 정의서(.xlsx 올리기), ddl = DDL(T-P5-101 — 붙여넣기 · .sql 파일 본문) · dbcat = DB 카탈로그 판의 DB에만 있는 테이블 가져오기(T-P5-208 C3-5 — dbcat 조각 dbcatImportSnapshot이 만든다, file_name ‘DB 카탈로그 <판>’)"
      },
      "systemCode": {
        "type": "string"
      },
      "target": {
        "$ref": "#/components/schemas/ImportTarget"
      },
      "areaId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "areaName": {
        "type": [
          "string",
          "null"
        ]
      },
      "status": {
        "$ref": "#/components/schemas/ImportStatus"
      },
      "progress": {
        "type": "integer",
        "minimum": 0,
        "maximum": 100
      },
      "errorCode": {
        "type": [
          "string",
          "null"
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "by": {
        "type": "string"
      },
      "byName": {
        "type": "string"
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "updatedAt": {
        "type": "string",
        "format": "date-time"
      },
      "appliedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "changeBatchId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "fileName": {
        "type": "string",
        "description": "model_def = 올린 파일 이름, ddl = 화면이 고른 .sql 파일 이름(붙여넣기는 화면 기본값)"
      },
      "fileSha256": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      },
      "fileBytes": {
        "type": "integer",
        "minimum": 0
      },
      "baseVer": {
        "type": [
          "integer",
          "null"
        ]
      },
      "baseSeq": {
        "type": [
          "integer",
          "null"
        ]
      },
      "basis": {
        "$ref": "#/components/schemas/ImportBasis"
      },
      "choices": {
        "$ref": "#/components/schemas/ImportChoices"
      }
    },
    "description": "intake.batches 한 행(저장 키 file_key는 내보내지 않는다)"
  },
  "HeaderColumn": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "index",
      "header",
      "key",
      "status"
    ],
    "properties": {
      "index": {
        "type": "integer",
        "minimum": 0
      },
      "header": {
        "type": "string"
      },
      "key": {
        "type": [
          "string",
          "null"
        ]
      },
      "status": {
        "type": "string",
        "enum": [
          "auto",
          "override",
          "ignored",
          "duplicate",
          "append"
        ],
        "description": "append = 설명에 덧붙이기(overrides 값 @desc+ — T-P4-101 · F-1315)"
      }
    },
    "description": "@neodb/rules mapHeaders 열 하나(T-P2-301 공용)"
  },
  "SheetMapping": {
    "type": "object",
    "required": [
      "sheet",
      "data",
      "legacy",
      "req",
      "missing",
      "columns"
    ],
    "additionalProperties": false,
    "properties": {
      "sheet": {
        "type": "string"
      },
      "data": {
        "type": "boolean"
      },
      "legacy": {
        "type": "boolean"
      },
      "req": {
        "type": "string",
        "pattern": "^[0-9]+/[0-9]+$"
      },
      "missing": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "columns": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/HeaderColumn"
        }
      }
    }
  },
  "ImportSummary": {
    "type": "object",
    "required": [
      "tables",
      "ok",
      "excluded",
      "dup",
      "skipped",
      "revived",
      "columns",
      "relations",
      "errors",
      "blocking",
      "warns"
    ],
    "additionalProperties": false,
    "properties": {
      "tables": {
        "type": "integer",
        "minimum": 0
      },
      "ok": {
        "type": "integer",
        "minimum": 0
      },
      "excluded": {
        "type": "integer",
        "minimum": 0
      },
      "dup": {
        "type": "integer",
        "minimum": 0
      },
      "skipped": {
        "type": "integer",
        "minimum": 0
      },
      "revived": {
        "type": "integer",
        "minimum": 0
      },
      "columns": {
        "type": "integer",
        "minimum": 0
      },
      "relations": {
        "type": "integer",
        "minimum": 0
      },
      "errors": {
        "type": "integer",
        "minimum": 0
      },
      "blocking": {
        "type": "integer",
        "minimum": 0
      },
      "warns": {
        "type": "integer",
        "minimum": 0
      }
    },
    "description": "미리보기 요약 — 등록 가능 n · 등록 불가 n(중복 n) · 컬럼 n · 만들 관계 n · 막는 오류 n · 경고 n(26 §2 ④)"
  },
  "ModelImportDetail": {
    "type": "object",
    "required": [
      "batch",
      "sheets",
      "summary"
    ],
    "additionalProperties": false,
    "properties": {
      "batch": {
        "$ref": "#/components/schemas/ModelImport"
      },
      "sheets": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/SheetMapping"
        }
      },
      "summary": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ImportSummary"
          },
          {
            "type": "null"
          }
        ]
      },
      "ddl": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DdlRead"
          },
          {
            "type": "null"
          }
        ],
        "description": "kind = ddl 묶음만(model_def는 없음 또는 null) — 올릴 때 만든 읽기 결과"
      }
    }
  },
  "ImportIssue": {
    "type": "object",
    "required": [
      "n",
      "lv",
      "whole",
      "sheet",
      "row",
      "col",
      "code",
      "msg",
      "params",
      "tablePhys"
    ],
    "additionalProperties": false,
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 1
      },
      "lv": {
        "$ref": "#/components/schemas/ImportIssueLevel"
      },
      "whole": {
        "type": "boolean"
      },
      "sheet": {
        "type": "string"
      },
      "row": {
        "type": "integer",
        "minimum": 0
      },
      "col": {
        "type": "string"
      },
      "code": {
        "type": "string",
        "description": "domain IMPORT_ISSUE_CODES"
      },
      "msg": {
        "type": "string"
      },
      "params": {
        "type": [
          "object",
          "null"
        ]
      },
      "tablePhys": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "ImportIssuePage": {
    "type": "object",
    "required": [
      "items",
      "nextCursor"
    ],
    "additionalProperties": false,
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ImportIssue"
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
  "SourceAt": {
    "type": "object",
    "required": [
      "sheet",
      "row"
    ],
    "additionalProperties": false,
    "properties": {
      "sheet": {
        "type": "string"
      },
      "row": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "DraftColumn": {
    "type": "object",
    "required": [
      "phys",
      "logical",
      "t",
      "len",
      "scale",
      "pk",
      "required",
      "defaultValue",
      "desc",
      "fkCand",
      "at"
    ],
    "additionalProperties": false,
    "properties": {
      "phys": {
        "type": "string"
      },
      "logical": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "len": {
        "type": [
          "string",
          "null"
        ]
      },
      "scale": {
        "type": [
          "string",
          "null"
        ]
      },
      "pk": {
        "type": "boolean"
      },
      "required": {
        "type": "boolean"
      },
      "defaultValue": {
        "type": [
          "string",
          "null"
        ]
      },
      "desc": {
        "type": [
          "string",
          "null"
        ]
      },
      "fkCand": {
        "oneOf": [
          {
            "type": "object",
            "required": [
              "table",
              "column"
            ],
            "additionalProperties": false,
            "properties": {
              "table": {
                "type": "string"
              },
              "column": {
                "type": [
                  "string",
                  "null"
                ]
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "at": {
        "$ref": "#/components/schemas/SourceAt"
      }
    }
  },
  "DraftAlt": {
    "type": "object",
    "required": [
      "value",
      "at"
    ],
    "additionalProperties": false,
    "properties": {
      "value": {
        "type": "string"
      },
      "at": {
        "$ref": "#/components/schemas/SourceAt"
      }
    },
    "description": "쓰지 않은 값과 출처 행(26 §3-1 · A-5)"
  },
  "DraftTable": {
    "type": "object",
    "required": [
      "phys",
      "logical",
      "desc",
      "logicalAlts",
      "descAlts",
      "columns",
      "at"
    ],
    "additionalProperties": false,
    "properties": {
      "phys": {
        "type": "string"
      },
      "logical": {
        "type": "string",
        "description": "채택한 첫 행 값"
      },
      "desc": {
        "type": [
          "string",
          "null"
        ]
      },
      "logicalAlts": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DraftAlt"
        },
        "description": "다른 행의 다른 논리명(목업 xDiff.n)"
      },
      "descAlts": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DraftAlt"
        },
        "description": "다른 행의 다른 설명(목업 xDiff.d)"
      },
      "columns": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DraftColumn"
        }
      },
      "at": {
        "$ref": "#/components/schemas/SourceAt"
      }
    }
  },
  "ModelDefDraft": {
    "type": "object",
    "required": [
      "ver",
      "tables"
    ],
    "additionalProperties": false,
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "tables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DraftTable"
        }
      }
    },
    "description": "domain ModelDefDraft — 파일 중립 모양"
  },
  "PlanMatch": {
    "type": "object",
    "required": [
      "areaId",
      "entityId",
      "source",
      "ver",
      "samePhys"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "entityId": {
        "type": "string"
      },
      "source": {
        "type": "string",
        "enum": [
          "working",
          "confirmed"
        ]
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ]
      },
      "samePhys": {
        "type": "boolean"
      }
    },
    "description": "일치 대상(열람 범위 안만 — 저장 모양은 범위 밖 포함 전체 + 대상별 fileDiff)"
  },
  "PlanRevive": {
    "type": "object",
    "required": [
      "source",
      "entityId",
      "ver"
    ],
    "additionalProperties": false,
    "properties": {
      "source": {
        "type": "string",
        "enum": [
          "deleted",
          "confirmed"
        ]
      },
      "entityId": {
        "type": "string"
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ]
      }
    },
    "description": "되살리기 후보 — 지운 항목 · 기준 확정본"
  },
  "PlanFileDiff": {
    "type": "object",
    "required": [
      "areaId",
      "entityId",
      "items"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "entityId": {
        "type": "string"
      },
      "items": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    },
    "description": "볼 수 있는 일치 대상 하나와 파일의 차이(26 §8-2) — 같은 영역 · 같은 물리명 우선(목업 357줄)"
  },
  "PlanTable": {
    "type": "object",
    "required": [
      "phys",
      "action",
      "matches",
      "hiddenMatches",
      "revive",
      "reviveChoice",
      "issues",
      "fileDiff"
    ],
    "additionalProperties": false,
    "properties": {
      "phys": {
        "type": "string"
      },
      "action": {
        "type": "string",
        "enum": [
          "add",
          "skip",
          "revive",
          "exclude"
        ]
      },
      "matches": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PlanMatch"
        }
      },
      "hiddenMatches": {
        "type": "integer",
        "minimum": 0,
        "description": "열람 범위 밖 일치 대상 수"
      },
      "revive": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PlanRevive"
          },
          {
            "type": "null"
          }
        ]
      },
      "reviveChoice": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "revive",
          "new",
          null
        ],
        "description": "되살리기 후보가 있을 때 선택(revive = 원래 엔터티로 · new = 새로 추가), 후보 없으면 null"
      },
      "issues": {
        "type": "array",
        "items": {
          "type": "integer",
          "minimum": 1
        }
      },
      "fileDiff": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PlanFileDiff"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "PlanRelation": {
    "type": "object",
    "required": [
      "child",
      "parentKind",
      "parentPhys",
      "parentAreaId",
      "parentEntityId",
      "columns",
      "status",
      "take"
    ],
    "additionalProperties": false,
    "properties": {
      "child": {
        "type": "string"
      },
      "parentKind": {
        "type": "string",
        "enum": [
          "file",
          "target",
          "other"
        ]
      },
      "parentPhys": {
        "type": "string"
      },
      "parentAreaId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "parentEntityId": {
        "type": [
          "string",
          "null"
        ]
      },
      "columns": {
        "type": "array",
        "items": {
          "type": "object",
          "required": [
            "col",
            "parentCol"
          ],
          "additionalProperties": false,
          "properties": {
            "col": {
              "type": "string"
            },
            "parentCol": {
              "type": "string"
            }
          }
        }
      },
      "status": {
        "type": "string",
        "enum": [
          "new",
          "skip"
        ]
      },
      "take": {
        "type": "boolean"
      }
    },
    "description": "domain PlanRelation — 파일 참조 열로 만들 관계(file = 같은 파일 · target = 기존 부모 연결 · other = 다른 영역 참조). 관계 키 = domain planRelationKey(연결 컬럼 포함)"
  },
  "ModelDefPlanView": {
    "type": "object",
    "required": [
      "target",
      "areaId",
      "tables",
      "relations",
      "hiddenRelations",
      "summary"
    ],
    "additionalProperties": false,
    "properties": {
      "target": {
        "$ref": "#/components/schemas/ImportTarget"
      },
      "areaId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "tables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PlanTable"
        }
      },
      "relations": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PlanRelation"
        }
      },
      "hiddenRelations": {
        "type": "integer",
        "minimum": 0,
        "description": "부모가 열람 범위 밖인 관계 수"
      },
      "summary": {
        "type": "object",
        "required": [
          "ok",
          "excluded",
          "dup",
          "skipped",
          "revived",
          "columns",
          "relations",
          "blocking",
          "errors",
          "warns"
        ],
        "additionalProperties": false,
        "properties": {
          "ok": {
            "type": "integer",
            "minimum": 0
          },
          "excluded": {
            "type": "integer",
            "minimum": 0
          },
          "dup": {
            "type": "integer",
            "minimum": 0
          },
          "skipped": {
            "type": "integer",
            "minimum": 0
          },
          "revived": {
            "type": "integer",
            "minimum": 0
          },
          "columns": {
            "type": "integer",
            "minimum": 0
          },
          "relations": {
            "type": "integer",
            "minimum": 0
          },
          "blocking": {
            "type": "integer",
            "minimum": 0
          },
          "errors": {
            "type": "integer",
            "minimum": 0
          },
          "warns": {
            "type": "integer",
            "minimum": 0
          },
          "stdEst": {
            "$ref": "#/components/schemas/ImportStdEst",
            "description": "선택 칸(T-P2-G6F18) — 옛 계획 · 아직 계산하지 않은 계획은 칸 없음(화면은 띠를 숨김)"
          }
        }
      }
    },
    "description": "domain ModelDefPlanView — 저장 계획(ModelDefPlan)을 viewPlan으로 거른 응답 모양. 저장 모양: matches = 범위 밖 포함 전체 + 대상마다 fileDiff, relations = 전체, hiddenMatches · hiddenRelations · 테이블 fileDiff 없음"
  },
  "ModelImportPlan": {
    "type": "object",
    "required": [
      "batchId",
      "draftVer",
      "planSeq",
      "plannedAt",
      "draft",
      "plan",
      "commitGate"
    ],
    "additionalProperties": false,
    "properties": {
      "batchId": {
        "type": "string",
        "format": "uuid"
      },
      "draftVer": {
        "type": "integer",
        "minimum": 1
      },
      "planSeq": {
        "type": "integer",
        "minimum": 0
      },
      "plannedAt": {
        "type": "string",
        "format": "date-time"
      },
      "draft": {
        "$ref": "#/components/schemas/ModelDefDraft"
      },
      "plan": {
        "$ref": "#/components/schemas/ModelDefPlanView"
      },
      "commitGate": {
        "type": "string",
        "enum": [
          "ok",
          "blocked",
          "empty",
          "needChoice"
        ],
        "description": "domain importCommitGate"
      }
    }
  },
  "ModelImportChoicesUpdate": {
    "type": "object",
    "required": [
      "choices"
    ],
    "additionalProperties": false,
    "properties": {
      "target": {
        "$ref": "#/components/schemas/ImportTarget"
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "areaName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "choices": {
        "$ref": "#/components/schemas/ImportChoices"
      }
    }
  },
  "ModelImportCommit": {
    "type": "object",
    "required": [
      "planSeq"
    ],
    "additionalProperties": false,
    "properties": {
      "planSeq": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "ModelImportCommitResult": {
    "type": "object",
    "required": [
      "areaId",
      "ver",
      "changeBatchId",
      "created"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "changeBatchId": {
        "type": "string",
        "format": "uuid"
      },
      "created": {
        "type": "object",
        "required": [
          "area",
          "tables",
          "columns",
          "relations",
          "revived"
        ],
        "additionalProperties": false,
        "properties": {
          "area": {
            "type": "boolean"
          },
          "tables": {
            "type": "integer",
            "minimum": 0
          },
          "columns": {
            "type": "integer",
            "minimum": 0
          },
          "relations": {
            "type": "integer",
            "minimum": 0
          },
          "revived": {
            "type": "integer",
            "minimum": 0
          }
        }
      }
    }
  },
  "PlanChangedDetail": {
    "type": "object",
    "required": [
      "basis",
      "changes"
    ],
    "additionalProperties": false,
    "properties": {
      "basis": {
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "namingTemplateId",
            "namingTemplateVer",
            "typeMapRev",
            "editionVer",
            "rulesVer",
            "dictRev"
          ]
        }
      },
      "changes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PlanChange"
        }
      }
    },
    "description": "IMPORT_PLAN_CHANGED detail"
  },
  "PlanChange": {
    "type": "object",
    "required": [
      "table",
      "before",
      "after",
      "why"
    ],
    "additionalProperties": false,
    "properties": {
      "table": {
        "type": "string"
      },
      "before": {
        "type": "string"
      },
      "after": {
        "type": "string"
      },
      "why": {
        "type": "string"
      }
    },
    "description": "IMPORT_PLAN_CHANGED detail.changes 한 줄"
  },
  "ModelImportHistoryEntry": {
    "type": "object",
    "required": [
      "id",
      "kind",
      "fileName",
      "by",
      "byName",
      "appliedAt",
      "status",
      "tables",
      "excluded",
      "changeBatchId",
      "undoable",
      "ver",
      "undoableHere"
    ],
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "kind": {
        "type": "string",
        "enum": [
          "model_def",
          "ddl",
          "dbcat"
        ],
        "description": "가져오기 종류(목업 import.html 이력 ‘종류’ 열 — 엑셀 정의서 · DDL) · dbcat = DB 카탈로그 판의 DB에만 있는 테이블 가져오기(T-P5-208 C3-5 — dbcat 조각 dbcatImportSnapshot이 만든다, file_name ‘DB 카탈로그 <판>’)"
      },
      "fileName": {
        "type": "string"
      },
      "by": {
        "type": "string"
      },
      "byName": {
        "type": "string"
      },
      "appliedAt": {
        "type": "string",
        "format": "date-time"
      },
      "status": {
        "type": "string",
        "enum": [
          "applied",
          "undone"
        ]
      },
      "tables": {
        "type": "integer",
        "minimum": 0
      },
      "excluded": {
        "type": "integer",
        "minimum": 0
      },
      "changeBatchId": {
        "type": "string",
        "format": "uuid"
      },
      "undoable": {
        "type": "boolean"
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "그 가져오기가 반영된 모델 버전(변경 묶음 change_batches.ver). 변경 묶음을 찾지 못하면 null"
      },
      "undoableHere": {
        "type": "boolean",
        "description": "지금 작업 버전에서 이 가져오기를 취소할 수 있음 — 상태 applied · ver = 영역의 지금 버전(확정 아닌 최신, 없으면 최신 확정본) · 그 버전이 편집 중(결재 중 · 확정본이면 false) · 이미 취소 안 됨(26 §8-1 · F-590). 범위 · 권한은 취소 요청 때 다시 본다"
      }
    }
  },
  "ModelImportHistoryPage": {
    "type": "object",
    "required": [
      "items",
      "nextCursor"
    ],
    "additionalProperties": false,
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ModelImportHistoryEntry"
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
  "ModelImportUndo": {
    "type": "object",
    "required": [
      "dryRun"
    ],
    "additionalProperties": false,
    "properties": {
      "dryRun": {
        "type": "boolean"
      },
      "seq": {
        "type": "integer",
        "minimum": 0,
        "description": "dryRun 응답의 seq — 실행 때 필수"
      },
      "alsoRemove": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "가져온 뒤 고친 항목 중 함께 지울 항목 id(기본 남김)"
      }
    }
  },
  "ModelImportUndoResult": {
    "type": "object",
    "required": [
      "dryRun",
      "seq",
      "remove",
      "relations",
      "areaDeleted",
      "changeBatchId",
      "edited"
    ],
    "additionalProperties": false,
    "properties": {
      "dryRun": {
        "type": "boolean"
      },
      "seq": {
        "type": "integer",
        "minimum": 0
      },
      "remove": {
        "type": "integer",
        "minimum": 0
      },
      "relations": {
        "type": "integer",
        "minimum": 0
      },
      "areaDeleted": {
        "type": "boolean"
      },
      "changeBatchId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "edited": {
        "type": "array",
        "items": {
          "type": "object",
          "required": [
            "itemId",
            "name",
            "by",
            "byName",
            "at",
            "removed"
          ],
          "additionalProperties": false,
          "properties": {
            "itemId": {
              "type": "string"
            },
            "name": {
              "type": "string"
            },
            "by": {
              "type": "string"
            },
            "byName": {
              "type": "string"
            },
            "at": {
              "type": "string",
              "format": "date-time"
            },
            "removed": {
              "type": "boolean"
            },
            "entityId": {
              "type": "string",
              "description": "(선택 · T-P2-G6F20 · F-742) 이 항목이 속한 엔터티 id — 속성 행이면 그 속성의 엔터티, 엔터티 행이면 자기(itemId와 같음). 화면이 고친 항목을 엔터티 단위로 묶는 열쇠(목업 import-excel.html 734 ~ 735줄 — 엔터티 한 줄마다 상태 · 근거 · 고친 사람). 옛 응답(칸 없음)은 지금처럼 항목 하나 = 한 줄"
            },
            "entityName": {
              "type": "string",
              "description": "(선택 · T-P2-G6F25 · D-088) 이 항목이 속한 엔터티의 지금 이름 — 엔터티 행이면 자기 이름, 속성 행이면 그 속성의 엔터티 이름. 화면은 취소 창 엔터티 행 이름(목업 import-excel.html 734 — ‘${r.name} 지우기’)으로 쓴다. 엔터티명에 마침표가 있을 수 있어 화면은 name을 잘라 추측하지 않는다. 옛 응답(칸 없음)은 화면이 원래 이름으로 물러남"
            }
          }
        }
      }
    }
  },
  "ImportStdEst": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "cols",
      "term",
      "comb",
      "unreg",
      "unregWords",
      "pend"
    ],
    "description": "domain ImportStdEst — 사전 기준 표준 예상(T-P2-G6F18 · F-436 · BH-import-excel-090, 목업 import-excel.html 486 ~ 493줄 drawStd). 띠 ‘사전 기준 표준 예상 {round(term × 100 / cols)}%(가져올 컬럼 {cols}개 중 {term}개가 사전 용어) · 사전에 없는 용어(단어는 있음) {comb}개 · 미등록 단어 {unreg}개({unregWords} …) — 가져온 뒤 표준 맞추기 → 용어 자동분석’ + pend > 0이면 ‘결재 중인 단어 · 용어 추가 신청 {pend}건 — 승인 뒤 표준이 늘어납니다’. 표준률이 domain IMPORT_STD_EST_LOW(50) 미만이면 경고 띠 + [사전 엑셀 일괄]. 대상 = 반영 가능한 테이블(오류 · 중복 · 이미 있음 제외)의 컬럼. cols 0이면 띠 숨김 · summary.blocking > 0(파일 전체 막힘)이면 화면은 이 값 대신 ‘막힘(가져올 컬럼 0개)’. 사전 값은 기관 전체(dict.view 전체 공개)라 숨길 것이 없다. 단 pend는 호출자가 볼 수 있는 문서만 센다(설계 §13.2 — 집계에도 문서 열람 필터. 결재 열람 판정 canUserSeeDoc · docMatchesVisibility와 같은 규칙이라 신청자 · 결재선 등 열람 가능한 사람에게만 그 신청이 수에 든다) — 수만 내보낸다(제목 · 신청자 없음)",
    "properties": {
      "cols": {
        "type": "integer",
        "minimum": 0,
        "description": "가져올 컬럼 수(반영 가능한 테이블의 컬럼)"
      },
      "term": {
        "type": "integer",
        "minimum": 0,
        "description": "컬럼 이름이 사전 ‘사용’ 상태 용어와 같은 수(F-11 — 다른 상태 용어는 세지 않음)"
      },
      "comb": {
        "type": "integer",
        "minimum": 0,
        "description": "사전에 없는 용어(단어는 있음) — 용어는 없지만 단어로 모두 나뉘는 컬럼 수(rules decompose ok)"
      },
      "unreg": {
        "type": "integer",
        "minimum": 0,
        "description": "미등록 단어 수 — 나뉘지 않은 컬럼들의 모르는 단어, 서로 다른 것만"
      },
      "unregWords": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 5,
        "description": "미등록 단어 앞 5개(domain IMPORT_STD_EST_WORDS_MAX — 처음 나온 순). unreg > 5면 화면이 뒤에 ‘ …’"
      },
      "pend": {
        "type": "integer",
        "minimum": 0,
        "description": "호출자가 볼 수 있는(결재 열람 판정 canUserSeeDoc · docMatchesVisibility와 같은 규칙 — 설계 §13.2 집계에도 열람 필터) 결재 중인(LIVE_STEPS) 사전 신청 중 단어 · 용어 추가 항목이 있는 문서 수(U-23). 볼 수 없는 신청은 세지 않는다"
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
  },
  "DdlDialect": {
    "type": "string",
    "enum": [
      "Oracle",
      "Tibero",
      "PostgreSQL",
      "MySQL"
    ],
    "description": "domain DDL_DIALECTS(= DBMS_LIST). Tibero는 Oracle 호환 문법으로 읽는다"
  },
  "DdlNote": {
    "type": "object",
    "required": [
      "line",
      "code",
      "lv",
      "head",
      "params",
      "msg"
    ],
    "additionalProperties": false,
    "description": "알림 줄(domain DdlNote) — 모르는 문장 · 읽지 않는 구문 = warn(건너뜀), 문법 오류 · 닫히지 않음 · 테이블 없음 = err. line = 1부터",
    "properties": {
      "line": {
        "type": "integer",
        "minimum": 1
      },
      "code": {
        "type": "string",
        "enum": [
          "DDL_UNKNOWN_STATEMENT",
          "DDL_UNSUPPORTED",
          "DDL_TARGET_MISSING",
          "DDL_COLUMN_MISSING",
          "DDL_FK_COLS_MISMATCH",
          "DDL_DUP_TABLE",
          "DDL_SYNTAX",
          "DDL_UNCLOSED",
          "DDL_NO_TABLE"
        ],
        "description": "domain DDL_NOTE_CODES"
      },
      "lv": {
        "type": "string",
        "enum": [
          "warn",
          "err"
        ]
      },
      "head": {
        "type": "string",
        "maxLength": 61,
        "description": "문장 앞부분(공백 한 칸으로 접음, 60자 넘으면 ‘…’) — 닫히지 않음 · 테이블 없음은 빈 문자열"
      },
      "params": {
        "type": "object",
        "additionalProperties": {
          "type": [
            "string",
            "integer"
          ]
        }
      },
      "msg": {
        "type": "string",
        "description": "domain ddlNoteMsg(code, params)"
      }
    }
  },
  "DdlParseStats": {
    "type": "object",
    "required": [
      "statements",
      "tables",
      "columns",
      "indexes",
      "warnings",
      "errors"
    ],
    "additionalProperties": false,
    "properties": {
      "statements": {
        "type": "integer",
        "minimum": 0
      },
      "tables": {
        "type": "integer",
        "minimum": 0
      },
      "columns": {
        "type": "integer",
        "minimum": 0
      },
      "indexes": {
        "type": "integer",
        "minimum": 0
      },
      "warnings": {
        "type": "integer",
        "minimum": 0
      },
      "errors": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DdlReverseItem": {
    "type": "object",
    "required": [
      "kind",
      "table",
      "column",
      "logical",
      "type",
      "std",
      "line"
    ],
    "additionalProperties": false,
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "no_pk",
          "no_type",
          "type_unmapped",
          "std_unmapped"
        ],
        "description": "domain DDL_REVERSE_KINDS — PK 없음 · 타입 없음 · 시스템 타입 매핑에 없음 · 표준용어 미매핑"
      },
      "table": {
        "type": "string"
      },
      "column": {
        "type": [
          "string",
          "null"
        ]
      },
      "logical": {
        "type": "string"
      },
      "type": {
        "type": [
          "string",
          "null"
        ]
      },
      "std": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "comb",
          "unreg",
          null
        ],
        "description": "std_unmapped만 — comb = 표준 단어 조합 가능 · unreg = 미등록"
      },
      "line": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "DdlReverseCheck": {
    "type": "object",
    "required": [
      "items",
      "counts",
      "stdAlign"
    ],
    "additionalProperties": false,
    "description": "RV-R03 리버스 결과 점검(domain ddlReverseCheck — 서버가 시스템 타입 매핑 · 사전 판정으로 계산). 가져온 뒤 표준 맞추기는 domain stdAlignHref(영역 id) — /standardize?area=…&f=todo",
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DdlReverseItem"
        }
      },
      "counts": {
        "type": "object",
        "required": [
          "no_pk",
          "no_type",
          "type_unmapped",
          "std_unmapped"
        ],
        "additionalProperties": false,
        "properties": {
          "no_pk": {
            "type": "integer",
            "minimum": 0
          },
          "no_type": {
            "type": "integer",
            "minimum": 0
          },
          "type_unmapped": {
            "type": "integer",
            "minimum": 0
          },
          "std_unmapped": {
            "type": "integer",
            "minimum": 0
          }
        }
      },
      "stdAlign": {
        "type": "object",
        "required": [
          "columns",
          "tables"
        ],
        "additionalProperties": false,
        "properties": {
          "columns": {
            "type": "integer",
            "minimum": 0
          },
          "tables": {
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        }
      }
    }
  },
  "DdlRead": {
    "type": "object",
    "required": [
      "dialect",
      "notes",
      "stats",
      "reverse"
    ],
    "additionalProperties": false,
    "description": "DDL 읽기 결과 — 알림 줄(경고 · 오류 줄 번호) · 수 · 리버스 점검. 테이블별 미리보기(추가 · 건너뜀 · 되살림 · 제외)는 엑셀과 같은 modelImportsGetPlan",
    "properties": {
      "dialect": {
        "$ref": "#/components/schemas/DdlDialect"
      },
      "notes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DdlNote"
        }
      },
      "stats": {
        "$ref": "#/components/schemas/DdlParseStats"
      },
      "reverse": {
        "$ref": "#/components/schemas/DdlReverseCheck"
      }
    }
  },
  "ModelImportDdlUpload": {
    "type": "object",
    "required": [
      "sql"
    ],
    "additionalProperties": false,
    "properties": {
      "sql": {
        "type": "string",
        "minLength": 1,
        "description": "DDL 본문(붙여넣기 또는 화면이 읽은 .sql 파일 내용, UTF-8). 5242880바이트(domain DDL_LIMITS.maxBytes)를 넘으면 413"
      },
      "fileName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 255,
        "description": ".sql 파일 이름(붙여넣기면 생략 — 서버 기본값 ‘DDL 붙여넣기.sql’)"
      },
      "dialect": {
        "$ref": "#/components/schemas/DdlDialect"
      },
      "target": {
        "$ref": "#/components/schemas/ImportTarget"
      },
      "areaId": {
        "type": "string",
        "format": "uuid",
        "description": "target = existing_area일 때 필수"
      },
      "areaName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100,
        "description": "target = new_area(기본)일 때 필수 — 새 업무 영역 이름"
      }
    }
  },
  "ModelImportDdlCreated": {
    "type": "object",
    "required": [
      "batch",
      "ddl"
    ],
    "additionalProperties": false,
    "properties": {
      "batch": {
        "$ref": "#/components/schemas/ModelImport"
      },
      "ddl": {
        "$ref": "#/components/schemas/DdlRead"
      }
    }
  }
} as const;

export const MODEL_IMPORTS_OPS = {
  "modelImportsUpload": {
    "summary": "엑셀 정의서 올리기 — 묶음을 만들고 읽기를 시작한다(202)",
    "description": "권한: model.edit(담당 시스템). 대상이 새 업무 영역(target = new_area, 기본)이면 추가로 area.create(목업 import-excel.html 153 · 629줄) — 없으면 403 FORBIDDEN. 파일: .xlsx만(400 VALIDATION_FILE_TYPE), 10485760바이트(10MiB)를 넘으면 413 VALIDATION_FILE_TOO_LARGE — 업로드 단계에서 막는다. 압축 해제 크기(104857600) · 행(100000) · 셀(2000000) · 처리 시간(120000ms) 상한은 읽는 중에 보고 넘으면 묶음을 failed로(문제 FILE_UNZIP_TOO_LARGE · FILE_TOO_MANY_CELLS · FILE_READ_TIMEOUT, whole). 입력 근거 고정(§13.7): 서버가 sha256을 계산해 uploads/<yyyy>/<mm>/<sha256>.xlsx(불변 키)에 저장하고, 기존 영역이면 대상 작업본의 (ver, seq)와 판정 근거(basis)를 묶음에 남긴다. 기존 영역(existing_area + areaId): 대상 버전이 작업 중(edit)이 아니면 409 CONFLICT_STATE(확정본 — 새 작업 버전을 먼저 시작), 결재 중이면 409 LOCK_HELD(26 §2 ⑥). 범위 밖 영역 · 시스템은 403 FORBIDDEN_SCOPE. 새 영역(new_area + areaName): 이름 1 ~ 100자(areas_name_ck), 같은 시스템에 같은 이름이 있으면 409 CONFLICT_DUPLICATE. 영역은 적용(commit) 때 만든다. 응답 202 = 묶음(status reading). 진행률은 GET /api/v1/model-imports/{id}로 본다. 멱등(0006): multipart라 요청 지문은 req.body가 아니라 **서버가 계산한 파일 SHA-256 + 정규화한 target · areaId · areaName**(domain modelImportFingerprintBody의 결과를 db requestFingerprint의 body로 — method · 경로는 그대로)이다. 정규화: target 기본 new_area, new_area면 areaId 무시 · areaName NFC + 앞뒤 공백 제거, existing_area면 areaName 무시 · areaId 소문자. 같은 키 + 같은 지문 재시도는 같은 묶음(202 재생), 같은 키 + 다른 파일 · 다른 대상은 409 CONFLICT_DUPLICATE(field Idempotency-Key, detail.reason idempotency_key_reused).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        },
        "description": "시스템 코드(도메인 SYSTEM_CODE_RE)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    }
  },
  "modelImportsGet": {
    "summary": "가져오기 묶음 — 상태 · 진행률 · 입력 근거 · 시트별 머리글 매핑 · 요약 수",
    "description": "권한: 올린 사람, 또는 model.view + 그 시스템 열람 범위(§13.2). 범위 밖이면 403 FORBIDDEN_SCOPE. sheets = 시트마다 공용 헤더 매핑(@neodb/rules mapHeaders) 결과 — 데이터 시트가 아닌 것(ERD · 작성가이드 · 검사 요약)은 빠지고, 인덱스 시트는 data false. summary는 ready 이후(읽는 중이면 null).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      }
    }
  },
  "modelImportsListIssues": {
    "summary": "문제 목록 — 문제 탭 · 검사 결과 파일(번호 순)",
    "description": "권한: modelImportsGet과 같다. lv로 거른다(err = 오류(막음) · excluded = 오류 · 제외 · skip = 이미 있음 · 건너뜀 · warn = 경고). 문구(msg)는 목업 그대로 채운 값, code = domain IMPORT_ISSUE_CODES. 검사 결과 파일(.xlsx)은 서버 끝점 없이 화면이 이 목록으로 만든다(조정자 판단).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      },
      "lv": {
        "name": "lv",
        "in": "query",
        "required": false,
        "schema": {
          "$ref": "#/components/schemas/ImportIssueLevel"
        }
      },
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string"
        },
        "description": "앞 페이지 응답의 nextCursor. 첫 페이지는 비운다"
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
  "modelImportsGetPlan": {
    "summary": "모델 초안 · 추가 계획 — 테이블 탭 · 추가 계획 탭",
    "description": "권한: modelImportsGet과 같다. 초안은 파일 중립 모양(타입 · 길이 · 소수점 따로, 26 §1) — 안정 id는 적용 때 발급한다. 테이블 논리명 · 설명은 채택한 첫 행 값이고, 다른 행의 다른 값은 logicalAlts · descAlts(값 · 출처 행)로 남긴다(26 §3-1 · A-5 — 목업 566 · 576줄 xDiff). **저장 모양과 응답 모양이 다르다**: 저장 계획(intake.model_drafts.plan = domain ModelDefPlan)은 테이블마다 일치 대상 전체(건너뜀 복수 일치 — 범위 밖 영역 포함) · 되살리기 출처(deleted / confirmed)를 담아 서버 재판정(domain planSignature — 목업 planSig 434 · 435줄과 같은 범위)에 쓰고, 이 응답은 domain viewPlan으로 거른 ModelDefPlanView — 열람 범위 밖 일치는 hiddenMatches 개수만, 범위 밖 부모의 관계는 hiddenRelations 개수만, 차이(fileDiff)는 **볼 수 있는 일치 대상 하나의 것만**(같은 영역 · 같은 물리명 우선 → 아니면 볼 수 있고 내용을 읽은 첫 대상, 목업 357줄 — 없으면 null; 범위 밖 엔터티의 이름 · 컬럼은 응답에 남지 않는다, 26 §2 R2-01). 계획 서명 범위: add(적용 테이블) · out(빼는 테이블 + 일치 대상 전체 또는 bad) · link(만들고 고른 관계 — 관계 키(연결 컬럼 포함) + 부모 엔터티 id) · rev(되살리기 후보가 있는 적용 테이블마다 출처/id 또는 new). commitGate = domain importCommitGate(ok · blocked · empty · needChoice): 새 영역에 막힌 테이블이 있고 skipBlocked가 아니면 needChoice, **기존 영역은 막힌 테이블을 자동으로 빼고 ok**(26 §8-3 · R2-06). 계획 = 테이블마다 add · skip · revive · exclude + 부모 연결 · 참조 엔터티 후보 · 요약. planSeq = 계획을 계산한 작업본 seq(새 영역 0) — 적용(commit)에 그대로 보낸다. 묶음이 ready가 아니면 409 CONFLICT_STATE. 범위 밖 영역의 이름은 계획에 넣지 않는다(§13.2 · R2-01).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      }
    }
  },
  "modelImportsUpdateChoices": {
    "summary": "선택 바꾸기 — 대상(새 영역 · 기존 영역) · 막힌 테이블 빼기 · 참조로 가져오기 · 되살리기, 바꾸면 다시 계획",
    "description": "권한: model.edit(담당 시스템). 대상을 새 영역으로 바꾸면 추가로 area.create(없으면 403 FORBIDDEN). If-Match = 묶음 rev(다르면 409 CONFLICT_STALE_REVISION). ready 묶음만(아니면 409 CONFLICT_STATE). 기존 영역으로 바꾸면 그 작업본의 (ver, seq)를 기준으로 다시 고정하고, 작업 중이 아니면 409 CONFLICT_STATE · 결재 중이면 409 LOCK_HELD. 응답 = 다시 계획한 묶음(rev + 1).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "modelImportsCommit": {
    "summary": "적용 — 작업본에 변경 묶음 하나로(§5.4 · §13.1)",
    "description": "권한: model.edit(담당 시스템). 새 영역 대상이면 추가로 area.create — 적용 직전 다시 본다(목업 629줄, 없으면 403 FORBIDDEN). If-Match = 묶음 rev, 본문 planSeq = 받은 계획의 planSeq. 적용 직전 다시 판정(26 §8-1 · R2-07): 계획이 같으면 seq가 움직였어도 적용하고, 다르면 409 IMPORT_PLAN_CHANGED(detail.changes = 바뀐 목록, detail.basis = 바뀐 근거 칸 — 명명 템플릿 id · 버전 · 타입 매핑 rev 등, domain basisChanges)로 멈춘다 — 묶음은 ready로 남고 새 근거 · 새 계획이 저장된다. 비교는 domain planSignature(일치 대상 전체 · 되살리기 출처 포함)로 한다. 전체 막음(파일 자체 오류 · 시스템 테이블명 유일 — 저장 직전 재검사 포함, 26 §8-3)이 남으면 409 IMPORT_BLOCKED. 가져올 테이블이 하나도 없어도 409 IMPORT_BLOCKED. **새 영역**에 막힌 테이블이 있는데 skipBlocked가 아니면 409 IMPORT_BLOCKED(detail.need = skipBlocked). **기존 영역은 막힌 테이블을 자동으로 빼고 정상 테이블만 적용한다**(26 §8-3 · R2-06, 목업 360 · 432줄 — domain importCommitGate). 대상 버전이 작업 중이 아니면 409 CONFLICT_STATE, 결재 중이면 409 LOCK_HELD. 새 영역 이름이 그사이 겹치면 409 CONFLICT_DUPLICATE. 적용 = 새 영역이면 영역을 만들고(ver 1 작업본 — 0004 트리거) · before_import 시점 기록(출처와 상관없이 — 엑셀 · DDL 모두, domain importCheckpointLabel) · 한 Y 트랜잭션 · model.change_batches(kind = 묶음 출처별 domain IMPORT_CHANGE_BATCH_KIND — 묶음 kind model_def → import_excel · 묶음 kind ddl → import_ddl, file_hash = 입력 해시 — 엑셀 파일 · DDL sql UTF-8 바이트의 sha256)에 만든 항목 id · 순번 구간(W-1 · S-20 ‘엑셀과 같은 규칙’). 쓰기는 collab 쓰기 주인(§13.1)을 거친다 — 경로는 T-P2-302 · 403(기존 영역 collab 경로도 change_batches kind는 같은 출처별 값 — 묶음 요청 종류에 import_ddl을 더하는 것은 공동 편집 model-doc BATCH_KINDS 몫, T-P5-102와 함께). 감사 ‘모델 엑셀 가져오기’ · ‘모델 DDL 가져오기’(출처별). 응답 created = 새 영역을 만들었는지 + 만든 수. 같은 Idempotency-Key 재시도는 같은 결과. IMPORT_BLOCKED detail(F-386 — 서버 model-imports.service와 같음): gate = blocked(파일 전체를 막는 오류 — whole 수) · needChoice(새 영역에 막힌 **테이블**이 있음 — need: skipBlocked, tables: 막힌 테이블 물리명). message는 공통 문구라 화면은 gate · tables로 테이블 단위 안내(‘막힌 테이블 n개 — 빼고 가져오기를 고르세요’)를 보인다.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    }
  },
  "modelImportsDiscard": {
    "summary": "버리기 — 적용 전 묶음을 discarded로(행은 지우지 않음)",
    "description": "권한: model.edit(담당 시스템). If-Match = 묶음 rev. reading · ready · failed 묶음만(applying · applied · undone · discarded면 409 CONFLICT_STATE). 입력 근거 행은 남고(DB 권한상 앱은 묶음을 지우지 못함), 초안 · 문제는 302가 지워도 된다.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "modelImportsUndo": {
    "summary": "가져오기 취소 — 그 묶음이 만든 항목 중 살아 있는 것만 제자리 지움(26 §8-1) · 계약만(구현 배정은 조정자)",
    "description": "권한: model.edit(담당 시스템). 영역 되살리기 · 영구 삭제는 area.manage(이 operation 밖). If-Match = 묶음 rev. applied 묶음만, 그 버전 확정 신청 전에만(결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE). dryRun true = 확인 창 요약(지울 것 n · 가져온 뒤 고친 항목(기본 남김) · 함께 지워지는 관계 n)만 계산하고 seq를 돌려준다. dryRun false = alsoRemove(고친 항목 중 함께 지울 것)와 seq를 보내 실행 — 실행 직전 다시 비교해 바뀌었으면 409 IMPORT_PLAN_CHANGED(detail.changes). 새 영역 가져오기 취소: 그 뒤 다른 편집 · 영역 정보 변경 · 다른 영역 참조 · 결재가 없을 때만 영역째 ‘삭제됨(30일 보관)’(areaDeleted true), 아니면 묶음 항목만 지운다(W-6 · W-7). 영역 id는 다시 쓰지 않는다(F-025). 결과: restore 변경 묶음 + 직전 시점(before_restore) — 취소도 되돌릴 수 있다. 묶음 상태 undone. 감사 ‘모델 엑셀 가져오기 취소’.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 묶음 id(intake.batches.id)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    }
  },
  "modelImportsListByArea": {
    "summary": "가져오기 이력 — 영역의 적용 · 취소된 가져오기(최근 먼저)",
    "description": "권한: model.view + 그 영역 열람 범위(§13.2, 범위 밖이면 403 FORBIDDEN_SCOPE). 26 §8-1 더 보기 › 가져오기 이력(시각 · 파일 · 가져온 사람 · 테이블 n · 제외 n · 상태 적용/취소됨). applied · undone 묶음만 — F-026(파일 오류로 failed가 된 묶음 표시)은 302 · 303 화면 판단. 행마다 ver = 그 가져오기가 반영된 모델 버전, undoableHere = 지금 작업 버전(영역의 확정 아닌 최신 버전, 없으면 최신 확정본)에서 취소할 수 있음(적용 상태 · 같은 버전 · 그 버전이 편집 중 — 결재 중 · 확정본이면 false, F-590). 화면 띠 · 메뉴 · [가져오기 취소…]는 undoableHere로 그린다.",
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
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string"
        },
        "description": "앞 페이지 응답의 nextCursor. 첫 페이지는 비운다"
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
  "modelImportsUploadDdl": {
    "summary": "DDL 가져오기 묶음 만들기(붙여넣기 · .sql 파일 본문)",
    "description": "권한: model.edit(담당 시스템 — 서비스가 다시 본다, 없으면 403 FORBIDDEN). 대상이 새 업무 영역(target = new_area, 기본)이면 추가로 area.create — 없으면 403 FORBIDDEN(엑셀과 같다). 대상 시스템 상태(W-6): 시스템이 사용 중지 · 삭제됐으면 409 CONFLICT_STATE(목업 import.html SYS_OFF 배너), 범위 밖 시스템 · 영역은 403 FORBIDDEN_SCOPE. 기존 영역(existing_area + areaId): 대상 버전이 작업 중(edit)이 아니면 409 CONFLICT_STATE(확정본 — 새 작업 버전을 먼저 시작), 결재 중이면 409 LOCK_HELD. 새 영역 이름 규칙 · 중복(409 CONFLICT_DUPLICATE)은 엑셀과 같다. 본문: JSON(sql · fileName · dialect · target · areaId · areaName). dialect를 비우면 시스템 DBMS. sql이 비면 400 VALIDATION_REQUIRED_INPUT, UTF-8 5242880바이트(domain DDL_LIMITS.maxBytes)를 넘으면 413 VALIDATION_FILE_TOO_LARGE. 읽기는 동기: 서버가 @neodb/rules parseDdl(sql, dialect) → checkDdl(같은 초안 · 파일 문제, 문제 sheet = ‘DDL’ · row = 줄 번호) → 리버스 점검(domain ddlReverseCheck)을 돌려 묶음을 ready(테이블 있음) 또는 failed(errorCode DDL_NO_TABLE — 테이블 없음)로 만든다. 모르는 문장은 경고 줄, 문법 오류는 그 문장만 빼고, 테이블 안이면 읽지 못한 줄만 버리고 테이블은 가져온다(경고 DDL_TABLE_SYNTAX — 버린 줄 번호 · 원문) — 목업 import.html parse() ‘읽을 수 없는 줄’. 스키마를 적은 COMMENT · ALTER · INDEX · FK 참조는 그 스키마로만 찾는다(없으면 경고 DDL_TARGET_MISSING). 입력 근거 고정(§13.7): sql UTF-8 바이트의 sha256으로 uploads/<yyyy>/<mm>/<sha256>.sql(불변 키)에 저장하고 dialect는 묶음에 남긴다(intake.batches.dbms — 마이그레이션 0043). 응답 201 = 묶음 + 읽기 결과(ModelImportDdlCreated). 그 뒤는 엑셀과 같은 operation: 미리보기 modelImportsGetPlan · 문제 modelImportsListIssues · 대상 바꾸기 modelImportsUpdateChoices · 가져오기 modelImportsCommit(적용 직전 다시 판정 · before_import 시점 · change_batches kind import_ddl) · 버리기 · 가져오기 취소 modelImportsUndo · 이력 modelImportsListByArea(kind = ddl). 멱등(0006): 요청 지문 = 서버가 계산한 sql SHA-256 + dialect + 정규화한 target · areaId · areaName(엑셀 modelImportFingerprintBody와 같은 정규화). 같은 키 + 같은 지문 재시도는 같은 묶음(201 재생), 같은 키 + 다른 본문은 409 CONFLICT_DUPLICATE(detail.reason idempotency_key_reused).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        },
        "description": "시스템 코드(도메인 SYSTEM_CODE_RE)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    }
  }
} as const;
