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
      "table_def",
      "compliance",
      "term_usage",
      "pii_cols",
      "erd",
      "model_review",
      "change_log"
    ],
    "description": "산출물 종류(@neodb/domain EXPORT_KINDS — DDL + 목업 outputs.html 카드 순서): ddl DDL · table_def 테이블 정의서 · compliance 표준 준수검사 결과 · term_usage 용어 사용 현황 · pii_cols 개인정보 컬럼 목록 · erd ERD(공식, 서버 렌더) · model_review 모델 검토 결과 · change_log 변경 이력. 개인정보 열(T-P3-801 — @neodb/domain EXPORT_PRIVACY_HEADERS · 값 @neodb/rules privacyCells): 개인정보 구분 · 암호화 · 출처 — pii_cols는 ‘테이블.컬럼’ 뒤에, table_def는 컬럼마다 더한다. 출처 = 도메인 상속(도메인명) · 직접 지정 · 직접 지정 · 사유 있음 · —"
  },
  "ExportFormat": {
    "type": "string",
    "enum": [
      "sql",
      "xlsx",
      "pdf",
      "png",
      "svg",
      "html"
    ],
    "description": "파일 형식(@neodb/domain EXPORT_FORMATS — 확장자와 같다)"
  },
  "ErdRenderOptions": {
    "type": "object",
    "additionalProperties": false,
    "description": "공식 ERD 옵션(@neodb/domain ErdRenderOptions) — 빠진 칸은 기본값 A3 · landscape · logical(목업 미리보기 ‘논리 ERD · A3 가로 1쪽’)",
    "properties": {
      "paper": {
        "type": "string",
        "enum": [
          "A4",
          "A3",
          "A2",
          "A1"
        ],
        "description": "용지(ISO 216)"
      },
      "orient": {
        "type": "string",
        "enum": [
          "landscape",
          "portrait"
        ],
        "description": "방향 — landscape 가로 · portrait 세로"
      },
      "notation": {
        "type": "string",
        "enum": [
          "logical",
          "physical"
        ],
        "description": "표기 — logical 논리 ERD · physical 물리 ERD(물리명 · 타입)"
      }
    }
  },
  "ErdRenderMeta": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "pages",
      "paper",
      "orient",
      "widthMm",
      "heightMm",
      "widthPx",
      "heightPx",
      "rendererVer"
    ],
    "description": "공식 ERD 렌더 결과(@neodb/domain ErdRenderMeta · outputs.exports.render_meta) — worker가 done으로 바꿀 때 채운다",
    "properties": {
      "pages": {
        "type": "integer",
        "minimum": 1,
        "description": "쪽 수(PDF) — PNG · SVG는 1"
      },
      "paper": {
        "type": "string",
        "enum": [
          "A4",
          "A3",
          "A2",
          "A1"
        ]
      },
      "orient": {
        "type": "string",
        "enum": [
          "landscape",
          "portrait"
        ]
      },
      "widthMm": {
        "type": "number",
        "minimum": 0
      },
      "heightMm": {
        "type": "number",
        "minimum": 0
      },
      "widthPx": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "PNG · SVG 픽셀 너비 — PDF는 null"
      },
      "heightPx": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "PNG · SVG 픽셀 높이 — PDF는 null"
      },
      "rendererVer": {
        "type": "integer",
        "minimum": 1,
        "description": "ERD 렌더러 판(@neodb/domain ERD_RENDERER_VER)"
      }
    }
  },
  "ErdRenderInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "exportId",
      "areaId",
      "ver",
      "basis",
      "docId",
      "snapshotHash",
      "entityIds",
      "format",
      "options",
      "titleBlock",
      "model"
    ],
    "description": "공식 ERD 렌더 입력(@neodb/domain ErdRenderInput) — web 인쇄 전용 화면(/print/erd/:exportId)이 그린다. 인쇄 화면은 세션이 없어 사본 API를 부를 수 없으므로 그 사본 본문(model)을 함께 싣는다(D-096)",
    "properties": {
      "exportId": {
        "type": "string",
        "format": "uuid"
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "basis": {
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
        ],
        "description": "결재 문서 id — 없으면 null"
      },
      "snapshotHash": {
        "type": "string",
        "pattern": "^sha256:[0-9a-f]{64}$"
      },
      "entityIds": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "type": "string",
          "minLength": 1
        },
        "description": "선택한 테이블 — null = 업무 영역 전체"
      },
      "format": {
        "type": "string",
        "enum": [
          "pdf",
          "png",
          "svg"
        ]
      },
      "options": {
        "$ref": "#/components/schemas/ErdRenderOptions"
      },
      "titleBlock": {
        "type": "array",
        "items": {
          "type": "array",
          "minItems": 2,
          "maxItems": 2,
          "items": {
            "type": "string"
          }
        },
        "description": "표제란 [이름, 값] 줄(목업 erdTitle — 시스템 › 영역 · 버전 · 승인)"
      },
      "model": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "entities",
          "relations",
          "views",
          "extra"
        ],
        "description": "그릴 모델(D-096 · @neodb/domain ErdRenderModel) — snapshotHash 사본 본문의 엔터티 · 관계 · 보기 배치 · extra를 그대로(선택 범위로 거르지 않은 원본 — 화면이 entityIds로 거른다). 칸 모양은 @neodb/model-doc 스냅샷과 같다",
        "properties": {
          "entities": {
            "type": "array",
            "items": {
              "type": "object"
            },
            "description": "엔터티(속성 포함 — 참조 사본 ref · 지운 항목 del도 원본 그대로)"
          },
          "relations": {
            "type": "array",
            "items": {
              "type": "object"
            }
          },
          "views": {
            "type": "array",
            "items": {
              "type": "object"
            },
            "description": "보기 — 엔터티 위치 · 크기 배치"
          },
          "extra": {
            "type": [
              "object",
              "null"
            ],
            "description": "표준 표시 등 extra — 없으면 null"
          }
        }
      }
    }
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
          "table_def",
          "compliance",
          "term_usage",
          "pii_cols",
          "erd",
          "model_review",
          "change_log"
        ],
        "description": "만들 산출물(worker 작업 — DDL은 POST …/ddl/download)"
      },
      "format": {
        "$ref": "#/components/schemas/ExportFormat",
        "description": "파일 형식 — 없으면 그 종류의 첫 형식. 종류마다 만들 수 있는 형식(@neodb/domain EXPORT_KIND_SPECS — 목업 FMT): table_def = xlsx · pdf, compliance = xlsx, term_usage = xlsx, pii_cols = xlsx · pdf, erd = pdf · png · svg, model_review = xlsx, change_log = xlsx · html. 짝 밖이면 400 VALIDATION_FORMAT(detail { field: 'format', reason: 'format', allowed })"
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
      "scope": {
        "type": "string",
        "enum": [
          "area",
          "pick"
        ],
        "description": "범위 — area 업무 영역 전체(기본, entityIds를 보내면 400 VALIDATION_FORMAT detail { field: 'entityIds', reason: 'scopeArea' }) · pick 선택한 테이블(F-808 — 목업 outputs.html 118 ~ 127 트리 선택)"
      },
      "entityIds": {
        "type": "array",
        "minItems": 1,
        "maxItems": 2000,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1
        },
        "description": "선택한 테이블의 엔터티 id(model-doc 안정 id — model-doc은 id 길이를 묶지 않으므로 여기서도 길이 상한 없음, 빈 문자열만 거절. 요청 크기는 API 본문 상한이 묶는다) — scope = pick일 때만, 1 ~ 2,000개(@neodb/domain EXPORT_PICK_MAX). 빠지면 400 VALIDATION_REQUIRED_SELECT(field entityIds) · 상한 넘음 · 중복 · 빈 문자열 id는 400 VALIDATION_FORMAT(detail.reason tooMany · duplicate · blank) · 고른 사본에 없거나 참조(ref) 엔터티면 400 VALIDATION_FORMAT detail { field: 'entityIds', reason: 'unknownEntities', ids: [없는 id] }"
      },
      "reason": {
        "type": "string",
        "maxLength": 500,
        "description": "내려받기 사유(R-14) — pii_cols는 늘, 그 밖은 산출물에 개인정보 컬럼이 들어가면 필수: table_def · 물리 ERD(erd.notation = physical — 물리명 · 타입 열 표시)(400 VALIDATION_REQUIRED_INPUT field reason, @neodb/domain exportNeedsReason). 논리 ERD는 사유를 받지 않아도 된다(열을 싣지 않음 — pii_cols 비움). 감사 기록에 남는다"
      },
      "fromVer": {
        "type": "integer",
        "minimum": 1,
        "description": "변경 이력(change_log)만 — 비교 기준 확정본 버전(없으면 직전 확정본). 다른 종류에 보내면 400 VALIDATION_FORMAT(field fromVer)"
      },
      "erd": {
        "$ref": "#/components/schemas/ErdRenderOptions",
        "description": "ERD(erd)만 — 다른 종류에 보내면 400 VALIDATION_FORMAT(field erd)"
      },
      "template": {
        "type": "string",
        "enum": [
          "org",
          "basic"
        ],
        "default": "org",
        "description": "양식(T-P4-001 · F-1266, BH-outputs-019 — 목업 outputs.html 72줄 o-tpl) — org = 기관 양식(설정의 기관 산출물 양식) · basic = 기본 양식. 없으면 org(@neodb/domain EXPORT_TEMPLATE_DEFAULT). 만든 행의 options.template에 남는다"
      },
      "cover": {
        "type": "boolean",
        "default": true,
        "description": "표지에 버전 · 확정일 · 승인자 넣기(목업 73줄 o-cover — 기본 켬, @neodb/domain EXPORT_COVER_DEFAULT). 만든 행의 options.cover에 남는다. 표지가 없는 형식(png · svg)은 값을 남기되 그리지 않는다"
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
      "status",
      "format",
      "entityIds",
      "renderMeta"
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
        "description": "scope · tables · comments · fk 등 만든 옵션. 만들기(exportsCreate)로 만든 행은 template · cover를 늘 싣는다(요청에 없으면 기본값 org · true — 만들기 결과 토스트 ‘{양식 이름}{ · 표지 포함}’, BH-outputs-019 · T-P4-001). DDL 내려받기 행에는 없다",
        "properties": {
          "template": {
            "type": "string",
            "enum": [
              "org",
              "basic"
            ],
            "description": "양식 — org 기관 양식 · basic 기본 양식(@neodb/domain EXPORT_TEMPLATE_NAME)"
          },
          "cover": {
            "type": "boolean",
            "description": "표지 포함"
          }
        }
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
      "format": {
        "$ref": "#/components/schemas/ExportFormat",
        "description": "파일 형식 — T-P3-501 전 행(format 칸 비어 있음)은 그 종류의 첫 형식(ddl = sql, table_def = xlsx)"
      },
      "entityIds": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "type": "string"
        },
        "description": "선택한 테이블(scope = pick) — null = 업무 영역 전체"
      },
      "renderMeta": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ErdRenderMeta"
          },
          {
            "type": "null"
          }
        ],
        "description": "ERD 렌더 결과 — erd가 done일 때만, 그 밖 null"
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
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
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
          },
          "example": "-- NeoDB · ERP 시스템 / 주문관리 · v3 확정본 · 신규 생성(CREATE)\n-- 공식 DDL · 기준 v3 확정본 · 결재 AP-2026-0012 · 스냅숏 sha256:9f2c41d051a1840fc701d3294ec31eeb8aa8410663f05b635229ab73c547de7f\n-- ORD 주문\nCREATE TABLE ERP.ORD (\n  ORD_NO              NUMBER(10) NOT NULL,\n  CONSTRAINT ORD_PK PRIMARY KEY (ORD_NO)\n);"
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
    "summary": "산출물 만들기(테이블 정의서 · 준수검사 결과 · 용어 사용 현황 · 개인정보 컬럼 목록 · ERD · 모델 검토 결과 · 변경 이력) — worker 작업(202)",
    "description": "권한: out.export + 열람 범위(§13.2): 담당 범위 밖 영역은 403 FORBIDDEN_SCOPE(BH-ddl-001). 결재 중 제출 사본(basis = review)은 신청자 · 결재 담당자만(appr-visibility — BH-ddl-005 · 035), 아니면 403 FORBIDDEN. 반려 · 회수 사본은 그 결재 문서를 볼 수 있는 사람만(BH-ddl-038). 기준은 확정본 · 결재 중 제출 사본만(아니면 409 CONFLICT_STATE). 개인정보 컬럼이 들어 있으면 reason 필수(400 VALIDATION_REQUIRED_INPUT) — 개인정보 컬럼 목록(pii_cols)은 늘 필수이고 DA · 기관 담당자 · 감리만(29 R-14 · @neodb/rules PII_EXPORT_ROLES, 그 밖은 403 FORBIDDEN detail { reason: 'piiRole' }). 본문 검사 = @neodb/domain checkExportCreate(형식 짝 · 범위 · entityIds · fromVer · erd · 사유) 뒤 사본을 읽어 entityIds가 그 사본에 있는지(400 VALIDATION_FORMAT reason unknownEntities). 감사(R-14): 만들 때 act ‘산출물 만들기 — <산출물>’( (검토용)) · why = 사유(있으면) + 출처 · after = kind · format · scope · entityCount · entityIds · piiCols · reason · basis · ver · docId · snapshotHash(@neodb/domain exportAuditAct · exportAuditAfter), 역할 제한 · 사유 없음으로 거절하면 같은 act에 result denied. 같은 Idempotency-Key 재시도는 같은 작업. 만든 파일은 GET /api/v1/exports/{id}/file로 받는다(받을 때마다 감사).",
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
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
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
    "description": "권한: out.export + 그 영역 열람 범위. 아직 끝나지 않았거나 실패한 작업은 409 CONFLICT_STATE. 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION. 파일은 인증된 핸들러로만(§13.7). 개인정보 컬럼 목록(pii_cols)은 받을 때도 DA · 기관 담당자 · 감리만(403 FORBIDDEN detail { reason: 'piiRole' } — 만든 뒤 역할이 바뀐 경우). 감사(R-14): 받을 때마다 act ‘내려받기 — <산출물>’( (검토용)) · why = 사유(있으면) + 출처.",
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
  },
  "exportsRenderInput": {
    "summary": "공식 ERD 렌더 입력(worker 헤드리스 인쇄 화면 전용 — 일회 토큰)",
    "description": "세션 없이 부른다(D-095 ③): 세션 쿠키를 보지 않고 요청 헤더 X-NeoDB-Render-Token(일회 렌더 토큰 — @neodb/domain ERD_RENDER_TOKEN_HEADER)만으로 인증한다(F-1054 · D-098: 토큰이 요청 줄 · 접근 로그 · Referer에 남지 않게 쿼리로 받지 않는다) — security 비움 · x-perm @public(허용 목록 사유: 토큰 전용). 사용자 · 브라우저가 부르는 경로가 아니다: worker가 queued → running으로 바꾸는 UPDATE에서 outputs.exports.render_nonce를 넣고, HMAC-SHA256(서버 비밀) 서명 { exportId, nonce, exp }(@neodb/domain erdRenderSigningInput · formatErdRenderToken, 수명 ERD_RENDER_TOKEN_TTL_SEC 120초)을 인쇄 경로 /print/erd/:exportId#rt=(fragment — 서버로 가지 않는다)에 붙여 헤드리스 Chromium으로 연다. 인쇄 화면은 fragment에서 토큰을 읽어 곧바로 주소 · 기록에서 지우고 이 API를 헤더로 부른다(no-referrer). 검사 순서: 쿼리에 rt가 있으면 토큰을 쓰지도 소비하지도 않고 400 VALIDATION_MALFORMED detail.reason tokenInQuery(헤더가 함께 와도) → parseErdRenderToken(없음 · 모양 → 401 missing · malformed) → 서명 시간 일정 비교(401 signature) → checkErdRenderClaims(경로 id와 다름 → 401 mismatch · 만료 → 401 expired) → @neodb/db consumeErdRenderNonce(id, nonce) — UPDATE 한 줄로 nonce를 비워 첫 사용만 1행. 0행이면 행을 다시 읽어 없음 404 notFound · running 아님 409 notRunning · 그 밖 409 consumed(@neodb/domain ERD_RENDER_TOKEN_REJECTS). 감사 없음(만들기 · 내려받기 감사가 남는다). 응답은 no-store",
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
      },
      "X-NeoDB-Render-Token": {
        "name": "X-NeoDB-Render-Token",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 512
        },
        "description": "일회 렌더 토큰 <exportId>.<nonce>.<exp>.<서명>(@neodb/domain ERD_RENDER_TOKEN_HEADER · parseErdRenderToken — F-1054). 빠지면 401 detail.reason missing. 쿼리 rt로 보내면 400 detail.reason tokenInQuery"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공 — 렌더 입력(토큰은 이것으로 소비됨)"
    }
  }
} as const;
