/**
 * outputs 계약(T-P2-702) — 계약 조각 packages/api-client/contract/fragments/outputs.openapi.json(T-P2-701 · 601b)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수 · 성공 응답(파일 응답의 content · 헤더)을 그대로 옮겼다.
 * 다른 조각과 이름이 같은 공유 스키마는 옮기지 않는다 — NamingTemplateRef는 catalog 조각(CATALOG_SCHEMAS) 한 곳(G4 — 같은 이름을 다른 모양으로 덮어쓰지 않게). 조각과 같은지는 test/outputs/outputs-contract.test.ts가 대조한다.
 */
export const OUTPUTS_SCHEMAS = {
  "DdlBasisKind": {
    "type": "string",
    "enum": [
      "confirmed",
      "review",
      "work",
      "ended"
    ],
    "description": "confirmed 확정본(공식) · review 결재 중 제출 사본(검토용) · work 작업본(미리보기만) · ended 반려 · 회수 사본(미리보기만)"
  },
  "DdlPreset": {
    "type": "string",
    "enum": [
      "create",
      "alter"
    ]
  },
  "DdlScope": {
    "type": "string",
    "enum": [
      "area",
      "pick",
      "sys"
    ]
  },
  "DdlBasis": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "ver",
      "docId",
      "snapshotHash",
      "official"
    ],
    "properties": {
      "kind": {
        "$ref": "#/components/schemas/DdlBasisKind"
      },
      "ver": {
        "type": "integer",
        "minimum": 0
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "결재 문서 id — review = 그 제출 사본의 진행 중 문서, ended = 반려 · 회수 문서, confirmed = 이 사본을 가리키는 완료 문서 중 호출자가 열람할 수 있는 문서 중 가장 최근(at · id 내림차순, F-449). 호출자가 그 결재 문서를 열람할 수 있을 때만 채우고, 아니면 null(확정본은 문서를 못 봐도 그대로 허용). 결재 문서 없는 시드 확정본 · 작업본도 null"
      },
      "snapshotHash": {
        "type": [
          "string",
          "null"
        ],
        "description": "사본 내용 sha256(601) — 작업본은 null",
        "pattern": "^sha256:[0-9a-f]{64}$"
      },
      "official": {
        "type": "boolean",
        "description": "kind = confirmed일 때만 true(M-7)"
      },
      "step": {
        "type": "string",
        "enum": [
          "rejected",
          "withdrawn"
        ],
        "description": "선택 칸(F-439) — kind = ended일 때만: 반려됨(rejected) · 회수됨(withdrawn) 배지 · 띠(domain DDL_ENDED_STEPS · DDL_ENDED_STEP_NAME). 다른 kind는 생략"
      }
    },
    "description": "DDL 기준(T-P2-G6F18 · BH-ddl-027). 스키마 이름: 사본 기준(review · ended · confirmed — ?snap=)이면 제출 당시 스키마 = 그 사본의 model.snapshots.schema_name(0019 — 목업 model.html 1524줄 sysAt.schema), null(0019 이전 사본)이면 지금 시스템 스키마(catalog.systems.schema_name). 작업본(work)은 늘 지금 시스템 스키마"
  },
  "DdlProvenance": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "snapshotHash",
      "typeRulesVer",
      "namingTemplate",
      "rendererVer"
    ],
    "description": "§13.7 — 같은 확정본 · 같은 판이면 같은 결과",
    "properties": {
      "snapshotHash": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^sha256:[0-9a-f]{64}$"
      },
      "typeRulesVer": {
        "type": "integer",
        "minimum": 0
      },
      "namingTemplate": {
        "$ref": "#/components/schemas/NamingTemplateRef"
      },
      "rendererVer": {
        "type": "integer",
        "minimum": 1,
        "description": "domain DDL_RENDERER_VER"
      }
    }
  },

  "GateBFinding": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "lvl",
      "msg",
      "fix"
    ],
    "properties": {
      "id": {
        "type": "string",
        "enum": [
          "GB-SCOPE-SYS",
          "GB-EMPTY",
          "GB-TBL-PHYS",
          "GB-COL-PHYS",
          "GB-COL-TYPE",
          "GB-INVARIANT",
          "GB-NAME-LEN",
          "GB-RESERVED",
          "GB-RENAME-ORDER",
          "GB-RENAME-TMP",
          "GB-RENAME-DROPPED",
          "GB-IDENT",
          "GB-FK-SETNULL",
          "GB-POLICY",
          "GB-STD-EXC",
          "GB-STD-NONCOMP",
          "GB-FK-MISSING",
          "GB-READD"
        ],
        "description": "domain GATE_B_RULES"
      },
      "lvl": {
        "type": "string",
        "enum": [
          "block",
          "warn"
        ]
      },
      "msg": {
        "type": "string"
      },
      "entityId": {
        "type": "string"
      },
      "attrId": {
        "type": "string"
      },
      "relId": {
        "type": "string"
      },
      "fix": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "model",
          "std",
          null
        ],
        "description": "고칠 곳(BH-ddl-020) — model 모델에서 열기 · std 표준 맞추기(작업본만)"
      }
    }
  },
  "GateB": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "block",
      "warn",
      "counts"
    ],
    "properties": {
      "block": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/GateBFinding"
        }
      },
      "warn": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/GateBFinding"
        }
      },
      "counts": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "tables",
          "relations",
          "block",
          "warn"
        ],
        "properties": {
          "tables": {
            "type": "integer",
            "minimum": 0
          },
          "relations": {
            "type": "integer",
            "minimum": 0
          },
          "block": {
            "type": "integer",
            "minimum": 0
          },
          "warn": {
            "type": "integer",
            "minimum": 0
          }
        }
      }
    }
  },
  "DdlView": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "sql",
      "lineCount",
      "gate",
      "provenance",
      "fileName"
    ],
    "properties": {
      "basis": {
        "$ref": "#/components/schemas/DdlBasis"
      },
      "sql": {
        "type": "string",
        "description": "@neodb/rules ddl().text(BOM 없음)"
      },
      "lineCount": {
        "type": "integer",
        "minimum": 0
      },
      "gate": {
        "$ref": "#/components/schemas/GateB"
      },
      "provenance": {
        "$ref": "#/components/schemas/DdlProvenance"
      },
      "fileName": {
        "type": "string",
        "description": "domain ddlFileName — 내려받을 때 이름"
      },
      "tables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DdlTable"
        },
        "description": "선택 칸(F-434) — 그 기준 사본의 범위 안 엔터티(참조 사본 제외), 물리명 순(물리명 없는 것은 뒤에 논리명 순). 선택한 테이블 고르기(BH-ddl-007)"
      },
      "lineEntity": {
        "type": "array",
        "items": {
          "type": [
            "string",
            "null"
          ]
        },
        "description": "선택 칸(F-434) — 응답 sql의 물리 줄마다(sql을 \\n으로 나눈 줄, F-413 — 길이 = lineCount) 그 줄이 속한 테이블의 엔터티 id(@neodb/rules DdlLine.entityId), 없으면 null. ?focus= 강조(BH-ddl-026)"
      },
      "syncPending": {
        "type": "integer",
        "minimum": 0,
        "description": "선택 칸(F-434) — 물리에 반영하지 않은 논리 변경 건수(작업본, BH-ddl-042). model-doc에 물리 미반영 표시가 없어 702는 보내지 않는다(칸 생략 → 화면이 띠를 숨김). 406c 동기화 칸이 생기면 채운다"
      },
      "piiCount": {
        "type": "integer",
        "minimum": 0,
        "description": "선택 칸(F-439) — 범위 안 개인정보 컬럼 수. 1 이상이면 화면이 내려받기 사유 칸을 미리 띄운다(R-14)"
      }
    }
  },
  "DdlGateView": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "gate"
    ],
    "properties": {
      "basis": {
        "$ref": "#/components/schemas/DdlBasis"
      },
      "gate": {
        "$ref": "#/components/schemas/GateB"
      }
    }
  },
  "DdlDownloadRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "preset",
      "scope",
      "expectedHash"
    ],
    "properties": {
      "basis": {
        "type": "string",
        "enum": [
          "confirmed",
          "review",
          "work",
          "ended"
        ],
        "description": "기준 사본 종류 전체를 받는다 — 내려받을 수 있는 기준은 confirmed · review(DDL_DOWNLOADABLE_BASIS)뿐이고 work · ended는 업무 상태 검사에서 409 CONFLICT_STATE(TP2701-08)"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "snap": {
        "type": "string",
        "maxLength": 64
      },
      "preset": {
        "$ref": "#/components/schemas/DdlPreset"
      },
      "scope": {
        "$ref": "#/components/schemas/DdlScope"
      },
      "tables": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 2000
      },
      "comments": {
        "type": "boolean",
        "default": true
      },
      "fk": {
        "type": "boolean",
        "default": true
      },
      "expectedHash": {
        "type": "string",
        "minLength": 1,
        "maxLength": 128,
        "description": "미리 본 사본의 snapshotHash — 다르면 409 CONFLICT_STALE_REVISION(BH-ddl-039)",
        "pattern": "^sha256:[0-9a-f]{64}$"
      },
      "reason": {
        "type": "string",
        "maxLength": 500,
        "description": "개인정보 컬럼이 든 내려받기의 사유(29 R-14) — 필요한데 없으면 400 VALIDATION_REQUIRED_INPUT(field reason)"
      }
    }
  },
  "Compliance": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "rate",
      "bad",
      "ex",
      "na",
      "req",
      "tot",
      "rule",
      "gone",
      "off"
    ],
    "properties": {
      "basis": {
        "$ref": "#/components/schemas/DdlBasis"
      },
      "rate": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "maximum": 100,
        "description": "floor(준수 / 분모 × 100) — 분모 0이면 null(미산정)"
      },
      "bad": {
        "type": "integer",
        "minimum": 0
      },
      "ex": {
        "type": "integer",
        "minimum": 0
      },
      "na": {
        "type": "integer",
        "minimum": 0
      },
      "req": {
        "type": "integer",
        "minimum": 0
      },
      "tot": {
        "type": "integer",
        "minimum": 0
      },
      "rule": {
        "type": "integer",
        "minimum": 0
      },
      "gone": {
        "type": "integer",
        "minimum": 0
      },
      "off": {
        "type": "integer",
        "minimum": 0,
        "description": "끈 규칙 수(미적용 규칙 n개)"
      },
      "entities": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ComplianceEntity"
        },
        "description": "선택 칸(F-439 · ST-R08) — 엔터티별 대상 · 미준수 수 + 위반 바로가기. 엔터티 이름 순"
      }
    }
  },
  "ExportKind": {
    "type": "string",
    "enum": [
      "ddl",
      "table_def"
    ]
  },
  "ExportStatus": {
    "type": "string",
    "enum": [
      "queued",
      "running",
      "done",
      "failed"
    ]
  },
  "ExportCreate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "table_def"
        ],
        "description": "지금은 테이블 정의서(xlsx)만 — DDL은 POST …/ddl/download"
      },
      "basis": {
        "type": "string",
        "enum": [
          "confirmed",
          "review",
          "work",
          "ended"
        ],
        "description": "work · ended는 409 CONFLICT_STATE(내려받기와 같은 규칙)"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "snap": {
        "type": "string",
        "maxLength": 64
      },
      "reason": {
        "type": "string",
        "maxLength": 500
      }
    }
  },
  "Export": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "kind",
      "systemCode",
      "areaId",
      "ver",
      "basisKind",
      "docId",
      "snapshotHash",
      "dbms",
      "preset",
      "options",
      "typeRulesVer",
      "namingTemplate",
      "rendererVer",
      "fileName",
      "fileSha256",
      "bytes",
      "lineCount",
      "piiCols",
      "reason",
      "by",
      "at",
      "status"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "kind": {
        "$ref": "#/components/schemas/ExportKind"
      },
      "systemCode": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$"
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "basisKind": {
        "type": "string",
        "enum": [
          "confirmed",
          "review"
        ]
      },
      "docId": {
        "type": [
          "string",
          "null"
        ]
      },
      "snapshotHash": {
        "type": "string",
        "pattern": "^sha256:[0-9a-f]{64}$"
      },
      "dbms": {
        "type": "string",
        "enum": [
          "Oracle",
          "Tibero",
          "PostgreSQL",
          "MySQL"
        ]
      },
      "preset": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "create",
          "alter",
          null
        ]
      },
      "options": {
        "type": "object",
        "description": "scope · tables · comments · fk 등 만든 옵션"
      },
      "typeRulesVer": {
        "type": "integer",
        "minimum": 0
      },
      "namingTemplate": {
        "$ref": "#/components/schemas/NamingTemplateRef"
      },
      "rendererVer": {
        "type": "integer",
        "minimum": 1
      },
      "fileName": {
        "type": "string"
      },
      "fileSha256": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^[0-9a-f]{64}$"
      },
      "bytes": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "lineCount": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "piiCols": {
        "type": "integer",
        "minimum": 0,
        "description": "개인정보 컬럼 수(사유 필수 판단)"
      },
      "reason": {
        "type": [
          "string",
          "null"
        ]
      },
      "by": {
        "type": "string"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "status": {
        "$ref": "#/components/schemas/ExportStatus"
      },
      "byName": {
        "type": "string",
        "description": "선택 칸(F-439) — 만든 사람 이름(by = 사용자 id). 계정이 지워졌으면 생략"
      }
    }
  },
  "ExportPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Export"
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
  "DdlTable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "phys",
      "name"
    ],
    "description": "범위 고르기 상자의 테이블 한 줄(BH-ddl-007)",
    "properties": {
      "id": {
        "type": "string",
        "description": "엔터티 id(model-doc 안정 id)"
      },
      "phys": {
        "type": [
          "string",
          "null"
        ],
        "description": "물리명(테이블 이름) — 없으면 null"
      },
      "name": {
        "type": "string",
        "description": "논리명"
      }
    }
  },
  "ComplianceViolationLink": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "entityId",
      "attrId"
    ],
    "description": "위반 바로가기 — 모델 화면의 그 속성으로(?focus=)",
    "properties": {
      "entityId": {
        "type": "string"
      },
      "attrId": {
        "type": "string"
      }
    }
  },
  "ComplianceEntity": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "entityId",
      "name",
      "tot",
      "bad",
      "violations"
    ],
    "description": "엔터티별 준수 — 전체 Compliance와 같은 규칙(@neodb/rules complianceOf)을 그 엔터티 속성에만",
    "properties": {
      "entityId": {
        "type": "string"
      },
      "name": {
        "type": "string",
        "description": "논리명"
      },
      "phys": {
        "type": [
          "string",
          "null"
        ],
        "description": "물리명 — 없으면 null"
      },
      "tot": {
        "type": "integer",
        "minimum": 0,
        "description": "대상(분모에 드는) 속성 수"
      },
      "bad": {
        "type": "integer",
        "minimum": 0,
        "description": "미준수 속성 수"
      },
      "violations": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ComplianceViolationLink"
        },
        "description": "미준수 속성 바로가기(bad개)"
      }
    }
  }
} as const;

export const OUTPUTS_OPS = {
  "outputsGetDdl": {
    "summary": "DDL 미리보기 — 기준 사본 · 옵션으로 SQL · 게이트 B · 출처",
    "description": "권한: model.view + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038). 서버가 기준 사본(스냅샷)을 고르고 @neodb/rules ddl()로 만든다(FE가 rules.ddl로 직접 계산해도 같은 결과 — §13.7). 작업본은 미리보기만(M-7). 형식이 틀린 쿼리(모르는 enum · ver 없는 확정본)는 400 VALIDATION_FORMAT.",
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
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "confirmed",
            "review",
            "work",
            "ended"
          ]
        },
        "description": "기준 사본 — 비우면 그 영역의 최신 확정본(공식, BH-ddl-032). 확정본이 없으면 작업본 미리보기(작업 버전이 결재 중이면 볼 수 있는 사람에게 제출 사본)"
      },
      "ver": {
        "name": "ver",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "확정본 버전(basis = confirmed — 이전 확정본 고르기, BH-ddl-033)"
      },
      "snap": {
        "name": "snap",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 64
        },
        "description": "결재 문서 id(basis = review · ended — 그 제출 사본, BH-ddl-027)"
      },
      "preset": {
        "name": "preset",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "create",
            "alter"
          ],
          "default": "create"
        }
      },
      "scope": {
        "name": "scope",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "area",
            "pick",
            "sys"
          ],
          "default": "area"
        },
        "description": "sys(시스템 전체)는 조회용 — 게이트 B 차단 GB-SCOPE-SYS"
      },
      "tables": {
        "name": "tables",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 20000
        },
        "description": "scope = pick일 때 엔터티 id를 쉼표로"
      },
      "comments": {
        "name": "comments",
        "in": "query",
        "required": false,
        "schema": {
          "type": "boolean",
          "default": true
        }
      },
      "fk": {
        "name": "fk",
        "in": "query",
        "required": false,
        "schema": {
          "type": "boolean",
          "default": true
        },
        "description": "FK 포함(CREATE에서만)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "outputsGetDdlGate": {
    "summary": "출력 전 점검(게이트 B)만",
    "description": "권한: model.view + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038). 쿼리는 GET …/ddl과 같다. 결과는 ddl().gate와 같다(rules gateB).",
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
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "confirmed",
            "review",
            "work",
            "ended"
          ]
        },
        "description": "기준 사본 — 비우면 그 영역의 최신 확정본(공식, BH-ddl-032). 확정본이 없으면 작업본 미리보기(작업 버전이 결재 중이면 볼 수 있는 사람에게 제출 사본)"
      },
      "ver": {
        "name": "ver",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "확정본 버전(basis = confirmed — 이전 확정본 고르기, BH-ddl-033)"
      },
      "snap": {
        "name": "snap",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 64
        },
        "description": "결재 문서 id(basis = review · ended — 그 제출 사본, BH-ddl-027)"
      },
      "preset": {
        "name": "preset",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "create",
            "alter"
          ],
          "default": "create"
        }
      },
      "scope": {
        "name": "scope",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "area",
            "pick",
            "sys"
          ],
          "default": "area"
        },
        "description": "sys(시스템 전체)는 조회용 — 게이트 B 차단 GB-SCOPE-SYS"
      },
      "tables": {
        "name": "tables",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 20000
        },
        "description": "scope = pick일 때 엔터티 id를 쉼표로"
      },
      "comments": {
        "name": "comments",
        "in": "query",
        "required": false,
        "schema": {
          "type": "boolean",
          "default": true
        }
      },
      "fk": {
        "name": "fk",
        "in": "query",
        "required": false,
        "schema": {
          "type": "boolean",
          "default": true
        },
        "description": "FK 포함(CREATE에서만)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "outputsDownloadDdl": {
    "summary": "DDL 내려받기(.sql, UTF-8 BOM) — 기록 · 감사",
    "description": "권한: out.export(모델러는 담당 시스템만 — rules canUser, BH-ddl-024 · 025) + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038). 기준은 확정본(공식) · 결재 중 제출 사본(검토용)만 — 작업본 · 반려 · 회수 사본은 409 CONFLICT_STATE(BH-ddl-034 · 038). 서버가 다시 만들어 게이트 B 차단이 있으면 409 CONFLICT_GATE_BLOCKED(detail.block = 차단 수). 미리 본 사본 해시(expectedHash)와 지금 사본이 다르거나 그사이 사본 상태가 바뀌면 409 CONFLICT_STALE_REVISION(BH-ddl-039), 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION. 개인정보 컬럼이 들어 있으면 사유(reason) 필수(PERMS note · 29 R-14). 응답 본문 = UTF-8 BOM + ddl().text, Content-Disposition 파일 이름 = domain ddlFileName(<스키마>_<영역>_v<버전>(_REVIEW)(_ALTER).sql, BH-ddl-023). 내려받을 때마다 outputs.exports 한 행(601 표) + 감사 ‘내려받기 — DDL’(검토용이면 ‘ (검토용)’)에 시스템 · 줄 수 · 결재 문서 · 스냅숏 해시.",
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
    },
    "ok": {
      "status": 200,
      "description": "SQL 파일",
      "headers": {
        "Content-Disposition": {
          "schema": {
            "type": "string"
          },
          "description": "attachment; filename*=UTF-8''ERP_ORD_v3.sql"
        },
        "X-Export-Id": {
          "schema": {
            "type": "string",
            "format": "uuid"
          },
          "description": "outputs.exports 행 id"
        }
      },
      "content": {
        "application/sql; charset=utf-8": {
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "outputsGetCompliance": {
    "summary": "표준 준수율 — rules complianceOf(목업 compOf 식)",
    "description": "권한: model.view + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038). 판정(속성 표준 상태)은 501 투영을 쓴다. 기준 쿼리는 GET …/ddl과 같다(basis · ver · snap).",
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
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "confirmed",
            "review",
            "work",
            "ended"
          ]
        },
        "description": "기준 사본 — 비우면 그 영역의 최신 확정본(공식, BH-ddl-032). 확정본이 없으면 작업본 미리보기(작업 버전이 결재 중이면 볼 수 있는 사람에게 제출 사본)"
      },
      "ver": {
        "name": "ver",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "확정본 버전(basis = confirmed — 이전 확정본 고르기, BH-ddl-033)"
      },
      "snap": {
        "name": "snap",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 64
        },
        "description": "결재 문서 id(basis = review · ended — 그 제출 사본, BH-ddl-027)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "exportsCreate": {
    "summary": "산출물 만들기(테이블 정의서 xlsx) — worker 작업(202)",
    "description": "권한: out.export + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038). 기준은 확정본 · 결재 중 제출 사본만(아니면 409 CONFLICT_STATE). 개인정보 컬럼이 들어 있으면 reason 필수(400 VALIDATION_REQUIRED_INPUT). 같은 Idempotency-Key 재시도는 같은 작업. 만든 파일은 GET /api/v1/exports/{id}/file로 받는다(받을 때마다 감사).",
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
    },
    "ok": {
      "status": 202,
      "description": "작업을 만들었다"
    }
  },
  "exportsList": {
    "summary": "내려받기 · 산출물 기록 목록(최근 먼저)",
    "description": "권한: model.view + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038).",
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
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "exportsGet": {
    "summary": "산출물 작업 하나(상태 queued · running · done · failed)",
    "description": "권한: model.view + 그 영역 열람 범위. 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "outputs.exports.id"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "exportsDownloadFile": {
    "summary": "산출물 파일 받기 — 받을 때마다 감사",
    "description": "권한: out.export + 그 영역 열람 범위. 아직 끝나지 않았거나 실패한 작업은 409 CONFLICT_STATE. 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION. 파일은 인증된 핸들러로만(§13.7).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "outputs.exports.id"
      }
    },
    "ok": {
      "status": 200,
      "description": "파일",
      "headers": {
        "Content-Disposition": {
          "schema": {
            "type": "string"
          }
        }
      },
      "content": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
          "schema": {
            "type": "string",
            "format": "binary"
          }
        },
        "application/sql; charset=utf-8": {
          "schema": {
            "type": "string"
          }
        }
      }
    }
  }
} as const;
