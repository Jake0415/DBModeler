/**
 * std-align 계약(T-P2-503b) — 계약 조각 packages/api-client/contract/fragments/std-align.openapi.json(T-P2-501)의 components.schemas(ApiError · IdempotencyKeyConflict 제외 — 공용 · model-versions 것과 같은 모양) ·
 * operation summary · description · 매개변수 · 성공 응답 설명을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/std-align/std-align-contract.test.ts가 본다.
 */
export const STD_ALIGN_SCHEMAS = {
  "JudgeHeadState": {
    "type": "string",
    "enum": [
      "building",
      "fresh",
      "stale",
      "failed"
    ],
    "description": "@neodb/domain JUDGE_HEAD_STATES — building 처음 만드는 중 · fresh 최신 · stale 세대가 올라 다시 판정 대기 · failed 계산 실패"
  },
  "StdJudgeState": {
    "type": "string",
    "enum": [
      "ok",
      "okapply",
      "comb",
      "req",
      "unreg",
      "rule",
      "ex",
      "na"
    ],
    "description": "@neodb/domain STD_JUDGE_STATES(목업 st — 02-flows 327줄 이름 순서)"
  },
  "StdJudgeCode": {
    "type": "string",
    "enum": [
      "OK",
      "T-HAVE",
      "T-WAIT",
      "T-DONE",
      "T-ENDED",
      "T-GONE",
      "T-COMB",
      "T-SUS",
      "E-NAME",
      "W-PEND",
      "W-CAND",
      "W-UNREG",
      "P-RULE",
      "X-EX",
      "X-NA",
      "X-NA-RULE"
    ],
    "description": "@neodb/domain STD_JUDGE_CODES(목업 code)"
  },
  "StdReason": {
    "type": "string",
    "enum": [
      "name_missing",
      "term_unset",
      "term_missing",
      "term_link_error",
      "link_basis_changed",
      "term_abbr_mismatch",
      "term_unapproved",
      "col_name_ne_term",
      "domain_missing",
      "domain_changed",
      "db_type_ne_domain",
      "code_group_mismatch",
      "entity_term_unset",
      "table_ne_entity_term",
      "class_suffix_mismatch"
    ],
    "description": "@neodb/domain STD_REASONS — MD-53 컬럼 사유 12 + MD-54 엔터티 사유 3(보조 칸 — 화면 상태 · 숫자는 st · code). 이름표 = STD_REASON_LABEL"
  },
  "StdStatus": {
    "type": "string",
    "enum": [
      "ok",
      "ex",
      "req",
      "comb",
      "unreg",
      "na"
    ],
    "description": "@neodb/domain STD_STATUSES — 판정을 표준 상태로 옮긴 값"
  },
  "StdAlignAction": {
    "type": "string",
    "enum": [
      "apply_term",
      "wait_term",
      "relink",
      "keep_ex",
      "mark_na",
      "request_term",
      "decompose_request",
      "cand_register",
      "wait_prior"
    ],
    "description": "@neodb/domain STD_ALIGN_ACTIONS — 목업 문구는 STD_ALIGN_ACTION_LABEL(용어 적용 · 신청 중 용어로 맞춤 · 다른 용어로 연결 · 예외로 유지 · 비대상 지정 · 용어 신청 묶음 · 분해 확인 후 용어 신청 · 후보 등록 · 선행 승인 대기)"
  },
  "StdAlignWizardAction": {
    "type": "string",
    "enum": ["apply_term", "wait_term", "relink", "keep_ex", "mark_na", "request_term", "decompose_request", "cand_register", "wait_prior", "name_only"],
    "description": "고른 처리 — name_only(‘이름만 맞춤’ — 이름 · 물리명 · 타입만 proposal대로, 도메인 연결은 그대로 · 다른 도메인이 이어져 있으면 타입도 그대로)는 source wizard에서만 받는다(아니면 400 VALIDATION_FORMAT). 속성의 was 열쇠 = name · phys · t · len · scale · domain · s, 엔터티 = name · phys(domain alignWatch). 목록 · 판정 응답의 StdAlignAction은 그대로다"
  },
  "StdAlignItemKind": {
    "type": "string",
    "enum": [
      "entity",
      "attr"
    ],
    "description": "entity = 엔터티(테이블명) 행 · attr = 속성 행"
  },
  "StdAlignValue": {
    "type": [
      "string",
      "number",
      "boolean",
      "null"
    ],
    "description": "필드 값 — 문자열 · 수 · 참거짓(cand) · null(없음 — 빈 문자열과 같게 본다)"
  },
  "StdAlignValues": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "name": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "phys": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "t": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "len": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "scale": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "domain": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "term": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "s": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "doc": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "cand": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "why": {
        "$ref": "#/components/schemas/StdAlignValue"
      }
    },
    "description": "필드(@neodb/domain STD_ALIGN_FIELDS) → 값"
  },
  "StdAlignFieldChange": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "before",
      "after"
    ],
    "properties": {
      "before": {
        "$ref": "#/components/schemas/StdAlignValue"
      },
      "after": {
        "$ref": "#/components/schemas/StdAlignValue"
      }
    }
  },
  "StdAlignFieldChanges": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "name": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "phys": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "t": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "len": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "scale": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "domain": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "term": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "s": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "doc": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "cand": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      },
      "why": {
        "$ref": "#/components/schemas/StdAlignFieldChange"
      }
    },
    "description": "필드 → 전후(바뀌는 필드만)"
  },
  "JudgeBasis": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "srcSeq",
      "dictGen",
      "typeGen",
      "policyGen",
      "rulesVer"
    ],
    "description": "판정 기준(@neodb/domain JudgeBasis) — 작업본 순번(확정본이면 null) · 사전 · 타입 · 정책 세대(model.judge_gens) · 판정 규칙 판(JUDGE_RULES_VER)",
    "properties": {
      "srcSeq": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "dictGen": {
        "type": "integer",
        "minimum": 0
      },
      "typeGen": {
        "type": "integer",
        "minimum": 0
      },
      "policyGen": {
        "type": "integer",
        "minimum": 0
      },
      "rulesVer": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "StdJudgeCounts": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ok",
      "okapply",
      "comb",
      "req",
      "unreg",
      "rule",
      "ex",
      "na",
      "total",
      "done",
      "todo",
      "left"
    ],
    "description": "상태별 수(@neodb/domain StdJudgeCounts · @neodb/rules judgeCounts — 목업 flowCounts): left = unreg + comb + rule(신청 중 제외) · todo = + okapply(SC-34 ‘할 일’) · done = T-DONE 행",
    "properties": {
      "ok": {
        "type": "integer",
        "minimum": 0
      },
      "okapply": {
        "type": "integer",
        "minimum": 0
      },
      "comb": {
        "type": "integer",
        "minimum": 0
      },
      "req": {
        "type": "integer",
        "minimum": 0
      },
      "unreg": {
        "type": "integer",
        "minimum": 0
      },
      "rule": {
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
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "done": {
        "type": "integer",
        "minimum": 0
      },
      "todo": {
        "type": "integer",
        "minimum": 0
      },
      "left": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "StdAlignHead": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "state",
      "basis",
      "counts",
      "builtAt",
      "stale",
      "check"
    ],
    "description": "투영 머리(model.judge_heads). 투영이 아직 없으면 state building · basis null · counts 0 · stale true(화면 ‘판정 갱신 중’). stale = state가 building · stale이거나 머리 세대 < 지금 세대",
    "properties": {
      "state": {
        "$ref": "#/components/schemas/JudgeHeadState"
      },
      "basis": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/JudgeBasis"
          },
          {
            "type": "null"
          }
        ]
      },
      "counts": {
        "$ref": "#/components/schemas/StdJudgeCounts"
      },
      "builtAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "stale": {
        "type": "boolean"
      },
      "check": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "block",
              "warn"
            ],
            "properties": {
              "block": {
                "type": "integer",
                "minimum": 0
              },
              "warn": {
                "type": "integer",
                "minimum": 0
              }
            }
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "StdAlignProposal": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "termId",
      "name",
      "phys",
      "domainId"
    ],
    "description": "제안(목업 행 아랫줄) — 사전에 있는 용어면 termId와 그 이름 · 약어 · 도메인, 신청할 용어면 termId null과 분해 약어 · 추정 도메인",
    "properties": {
      "termId": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": "string"
      },
      "phys": {
        "type": "string"
      },
      "domainId": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "StdAlignRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "itemId",
      "kind",
      "entityId",
      "entityName",
      "name",
      "phys",
      "t",
      "len",
      "scale",
      "domainId",
      "termId",
      "st",
      "code",
      "reason",
      "cand",
      "s",
      "gone",
      "xt",
      "actions",
      "proposal",
      "docId",
      "candSt",
      "rule"
    ],
    "description": "목록 한 행 = 투영 칸(attr_idx · entity_idx) + 고를 수 있는 처리(@neodb/rules alignActions — 목업 procOpts + 일괄 줄) + 제안. 목업 표 머리 51줄(상태 · 테이블 · 이름(현재/제안) · 물리명(현재 → 제안) · 도메인 · 처리 · 진단)",
    "properties": {
      "itemId": {
        "type": "string",
        "description": "model-doc 안정 id(속성 · 엔터티)"
      },
      "kind": {
        "$ref": "#/components/schemas/StdAlignItemKind"
      },
      "entityId": {
        "type": "string"
      },
      "entityName": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "phys": {
        "type": "string"
      },
      "t": {
        "type": [
          "string",
          "null"
        ]
      },
      "len": {
        "type": [
          "integer",
          "null"
        ]
      },
      "scale": {
        "type": [
          "integer",
          "null"
        ]
      },
      "domainId": {
        "type": [
          "string",
          "null"
        ]
      },
      "termId": {
        "type": [
          "string",
          "null"
        ]
      },
      "st": {
        "$ref": "#/components/schemas/StdJudgeState"
      },
      "code": {
        "$ref": "#/components/schemas/StdJudgeCode"
      },
      "reason": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/StdReason"
          },
          {
            "type": "null"
          }
        ]
      },
      "cand": {
        "type": [
          "string",
          "null"
        ],
        "description": "승인 대기 · 후보 · 미등록 단어(W-PEND · W-CAND · W-UNREG — W-UNREG는 판정 규칙 판 3부터, F-636)"
      },
      "s": {
        "$ref": "#/components/schemas/StdStatus"
      },
      "gone": {
        "type": "boolean",
        "description": "연결 용어가 사전에서 사라짐(T-GONE)"
      },
      "xt": {
        "type": [
          "string",
          "null"
        ],
        "description": "표준 외 타입 문구(F-482 — 602 몫, 그 전엔 null)"
      },
      "sig": {
        "type": "string",
        "description": "(선택) 판정 입력 지문(T-P2-G6F26 · D-086) — 이 행 판정(st · code · s)을 낸 문서 입력의 지문. @neodb/rules judgeInputSigs(attrJudgeSig · entityJudgeSig)가 std-judge가 그 행 판정에 읽는 문서 칸만으로 만든 **해시 지문**(정규화한 입력의 SHA-256 앞 32자 16진수 — 원문 문서 ID · 이름 · 용어 id가 복원되지 않는다, TPG6F26-01)이고, 투영이 판정과 같은 모델에서 함께 저장한다(판정 뒤 문서를 다시 읽지 않는다). 화면은 이 값이 지금 문서 행의 지문과 같을 때만 이 행 판정을 지금 문서의 판정으로 쓴다. 문서 밖 입력(사전 · 검수 기준 · 신청 문서 상태)은 담지 않는다(머리 basis 세대가 다룬다). 이 칸이 생기기 전에 만든 투영 행은 칸을 생략한다"
      },
      "actions": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StdAlignAction"
        },
        "description": "이 행에서 고를 수 있는 처리 — 빈 배열이면 고를 수 없는 행(표준 · 예외 · 비대상 · 연결된 신청 중)"
      },
      "proposal": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/StdAlignProposal"
          },
          {
            "type": "null"
          }
        ]
      },
      "doc": {
        "type": "string",
        "description": "(선택) 이 행에 이어진 진행 중 용어 신청 문서 id — 두 경로뿐이다. ① 처리에 wait_term(신청 중 용어로 맞춤)이 있는 행: 같은 종류(속성 = 용어 · 엔터티 = 엔터티 용어) · 같은 이름(속성은 제안 이름, 없으면 지금 이름)의 추가 항목을 반려되지 않은 채 품은 진행 중 사전 신청 가운데 호출자가 볼 수 있는 문서 중 가장 먼저 올린 문서. ② 이미 신청에 연결된 행(st req · 처리에 wait_term 없음 — F-740 · 목업 standardize.html 166 ~ 169): 모델에 기록된 연결 문서(reqDoc)가 D-057 §2 연결 판정(@neodb/rules stdJudge linkState — 그 문서에 행과 같은 이름 · 종류의 반려되지 않은 추가 항목이 있고 문서가 진행 중)을 통과하고 호출자가 볼 수 있을 때만. 볼 수 있음 = 결재 상세와 같은 열람 판정(§13.2 · canUserSeeDoc). 어느 쪽도 아니면 칸을 생략한다(문서 존재를 드러내지 않는다). 엔터티 T-DONE 행에 apply_term을 적용하면 신청 연결(reqDoc)을 지우므로(D-082 덧붙임 2 · 목업 model.html 2750) 그 뒤 목록에서는 ② 경로의 doc이 사라진다. ① 경로의 doc만 미리보기 · 적용 pick.docId로 보낸다(F-610 — wait_term 처리의 신청 문서). ② 경로(이미 신청에 연결된 행)의 doc은 표시용(연결 문서 번호 · 링크)이고 pick.docId로 보내지 않는다"
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "T-WAIT · W-PEND · T-ENDED · T-DONE의 신청 문서 번호 — 이 사람이 볼 수 있는 문서만(아니면 null)"
      },
      "candSt": {
        "type": [
          "string",
          "null"
        ],
        "description": "W-CAND 후보 상태(후보 큐가 생기기 전에는 null)"
      },
      "rule": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "msg"
            ],
            "properties": {
              "name": {
                "type": "string"
              },
              "msg": {
                "type": "string"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "StdAlignImport": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "src",
      "tables",
      "cols",
      "warnings",
      "at"
    ],
    "description": "가져오기(model_imports) 요약 — id = 가져오기 id, 수는 그 가져오기를 적용한 변경 묶음으로 센다. 목업 standardize.html 118 ~ 123줄 진입 문구(&from=import&imp=<id> — ‘테이블 n · 컬럼 n · 경고 n’). 행을 거르지는 않는다",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "src": {
        "type": "string",
        "enum": [
          "excel",
          "ddl"
        ]
      },
      "tables": {
        "type": "integer",
        "minimum": 0
      },
      "cols": {
        "type": "integer",
        "minimum": 0
      },
      "warnings": {
        "type": "integer",
        "minimum": 0,
        "description": "그 가져오기의 경고 수(문제 목록 lv = warn — 목업 ‘경고 n(모델 검증에서 처리)’)"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "StdAlignList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "head",
      "items",
      "nextCursor",
      "import"
    ],
    "properties": {
      "head": {
        "$ref": "#/components/schemas/StdAlignHead"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StdAlignRow"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      },
      "import": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/StdAlignImport"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "StdAlignPickProposal": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "phys": {
        "type": "string",
        "maxLength": 128
      },
      "domainId": {
        "type": "string",
        "maxLength": 64
      }
    }
  },
  "StdAlignPick": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "itemId",
      "kind",
      "action"
    ],
    "description": "고른 행(@neodb/domain StdAlignPick) — 대상은 안정 id로만 찾는다(이름으로 찾지 않음). termId = 용어 적용 · 다른 용어로 연결(relink 필수), docId = 신청 중 용어로 맞춤(필수 — approvalsCreate 결과 · 진행 중 문서), why = 예외로 유지 · 비대상 지정(필수). entityId(F-1212) = 대상의 엔터티(속성이면 소속 엔터티, 엔터티면 itemId와 같음 — 다르면 400) — 속성 id는 엔터티 안에서만 고유하므로 (entityId, itemId) 쌍으로 찾는다. web은 늘 보낸다. 없으면(옛 web) 그 속성 id가 문서에서 한 엔터티에만 있을 때만 그 엔터티로 처리하고, 둘 이상이면 409 CONFLICT_STATE(field picks[i].entityId · detail { reason: ambiguousItem, itemId, entityIds }) — 첫 번째를 고르지 않는다",
    "properties": {
      "itemId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "kind": {
        "$ref": "#/components/schemas/StdAlignItemKind"
      },
      "entityId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "description": "대상 엔터티 id(F-1212) — 속성이면 소속 엔터티, 엔터티면 itemId"
      },
      "action": {
        "$ref": "#/components/schemas/StdAlignWizardAction"
      },
      "termId": {
        "type": "string",
        "maxLength": 64
      },
      "docId": {
        "type": "string",
        "maxLength": 64
      },
      "proposal": {
        "$ref": "#/components/schemas/StdAlignPickProposal"
      },
      "why": {
        "type": "string",
        "maxLength": 1000
      },
      "was": {
        "$ref": "#/components/schemas/StdAlignValues"
      }
    }
  },
  "StdAlignApplyPick": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "itemId",
      "kind",
      "action",
      "was"
    ],
    "description": "StdAlignPick + was 필수 — 미리보기 응답 change.was 그대로(§13.1 316줄 ‘미리보기 당시 값’). was는 항목 종류 · 처리 방법별 비교 필드(@neodb/domain alignWatch) **전체**를 담아야 한다(값 null 허용 · 키 누락 = 400 VALIDATION_REQUIRED_INPUT, field picks[i].was — domain alignWasMissing). 빈 객체 · 일부 필드만이면 동료 편집을 견줄 수 없다(TP2501-07). 엔터티 apply_term은 doc(신청 연결)도 비교 필드다 — 승인 완료(T-DONE) 행 반영이 신청 연결을 지우므로(D-082 덧붙임 2 · 목업 model.html 2750). entityId는 StdAlignPick과 같다(F-1212)",
    "properties": {
      "itemId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "kind": {
        "$ref": "#/components/schemas/StdAlignItemKind"
      },
      "entityId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "description": "대상 엔터티 id(F-1212) — 속성이면 소속 엔터티, 엔터티면 itemId"
      },
      "action": {
        "$ref": "#/components/schemas/StdAlignWizardAction"
      },
      "termId": {
        "type": "string",
        "maxLength": 64
      },
      "docId": {
        "type": "string",
        "maxLength": 64
      },
      "proposal": {
        "$ref": "#/components/schemas/StdAlignPickProposal"
      },
      "why": {
        "type": "string",
        "maxLength": 1000
      },
      "was": {
        "$ref": "#/components/schemas/StdAlignValues"
      }
    },
    "allOf": [
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "apply_term"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "phys",
                "t",
                "len",
                "scale",
                "domain",
                "term",
                "s",
                "doc",
                "cand"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "wait_term"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "phys",
                "t",
                "len",
                "scale",
                "domain",
                "s",
                "doc",
                "cand"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "relink"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "phys",
                "t",
                "len",
                "scale",
                "domain",
                "term",
                "s"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "keep_ex"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s",
                "cand",
                "why"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "mark_na"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s",
                "why"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "request_term"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "decompose_request"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "cand_register"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "attr"
            },
            "action": {
              "const": "wait_prior"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "apply_term"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "phys",
                "term",
                "doc"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "wait_term"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "phys",
                "doc"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "relink"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "keep_ex"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name",
                "s",
                "why"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "mark_na"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "request_term"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "decompose_request"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "cand_register"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name"
              ]
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity"
            },
            "action": {
              "const": "wait_prior"
            }
          },
          "required": [
            "kind",
            "action"
          ]
        },
        "then": {
          "properties": {
            "was": {
              "required": [
                "name"
              ]
            }
          }
        }
      },
      { "if": { "required": ["kind", "action"], "properties": { "kind": { "const": "attr" }, "action": { "const": "name_only" } } }, "then": { "properties": { "was": { "required": ["name", "phys", "t", "len", "scale", "domain", "s"] } } } },
      { "if": { "required": ["kind", "action"], "properties": { "kind": { "const": "entity" }, "action": { "const": "name_only" } } }, "then": { "properties": { "was": { "required": ["name", "phys"] } } } }
    ]
  },
  "StdAlignPreviewRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "picks"
    ],
    "properties": {
      "source": {
        "type": "string",
        "enum": ["align", "wizard"],
        "description": "요청이 온 화면 — 없으면 align. wizard(용어 자동분석 ⑤)면 rules alignChanges 대신 wizardChanges로 계산하고, 되돌릴 시점 · 감사에 ‘용어 자동분석 반영’으로 남긴다. 동료 편집 보호 · 잠금 · 멱등 · 한 묶음 저장은 그대로"
      },
      "picks": {
        "type": "array",
        "minItems": 1,
        "maxItems": 2000,
        "items": {
          "$ref": "#/components/schemas/StdAlignPick"
        }
      }
    }
  },
  "StdAlignChange": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "itemId",
      "kind",
      "entityId",
      "action",
      "fields",
      "was"
    ],
    "description": "@neodb/rules alignChanges 한 항목 — fields = 실제로 바뀌는 필드 전후(빈 객체 = 모델 변경 없음), was = 비교 필드의 지금 값(적용 요청에 그대로), skip = 계산하지 못한 까닭(적용 안 함)",
    "properties": {
      "itemId": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/StdAlignItemKind"
      },
      "entityId": {
        "type": "string"
      },
      "action": {
        "$ref": "#/components/schemas/StdAlignWizardAction"
      },
      "fields": {
        "$ref": "#/components/schemas/StdAlignFieldChanges"
      },
      "was": {
        "$ref": "#/components/schemas/StdAlignValues"
      },
      "skip": {
        "type": "string",
        "enum": [
          "gone",
          "not_allowed",
          "no_term",
          "no_doc",
          "no_why"
        ]
      }
    }
  },
  "StdAlignReviewItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "itemId",
      "kind",
      "entityId",
      "why"
    ],
    "description": "재검토로 남긴 대상(목업 drawRev) — changed 그사이 비교 필드가 바뀜(fields = 미리보기 → 지금) · gone 지워짐. why 값은 403b BatchReviewItem과 같은 이름. entityId(F-1212 — 늘 채움) = 대상의 엔터티(속성 id는 엔터티 안에서만 고유)",
    "properties": {
      "itemId": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/StdAlignItemKind"
      },
      "entityId": {
        "type": "string",
        "maxLength": 64,
        "description": "대상 엔터티 id — 속성이면 소속 엔터티, 엔터티면 itemId. entityId 없는 옛 요청에서 사라진 속성처럼 엔터티를 알 수 없으면 빈 문자열"
      },
      "why": {
        "type": "string",
        "enum": [
          "changed",
          "gone"
        ]
      },
      "fields": {
        "$ref": "#/components/schemas/StdAlignFieldChanges"
      }
    }
  },
  "StdAlignSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "modelChanges",
      "dictRequests",
      "candidates",
      "left",
      "physChanges"
    ],
    "description": "목업 352줄 미리보기 줄 · 417 ~ 431줄 적용 요약 — 모델 변경 n · 결재 신청(용어 수 — 문서는 1건) · 후보 등록 · 남는 미준수 · 물리명 변경(운영 DB 경고 — 목업 84줄)",
    "properties": {
      "modelChanges": {
        "type": "integer",
        "minimum": 0
      },
      "dictRequests": {
        "type": "integer",
        "minimum": 0
      },
      "candidates": {
        "type": "integer",
        "minimum": 0
      },
      "left": {
        "type": "integer",
        "minimum": 0
      },
      "physChanges": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "StdAlignPreview": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "changes",
      "summary",
      "review"
    ],
    "properties": {
      "basis": {
        "$ref": "#/components/schemas/JudgeBasis"
      },
      "changes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StdAlignChange"
        }
      },
      "summary": {
        "$ref": "#/components/schemas/StdAlignSummary"
      },
      "review": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StdAlignReviewItem"
        }
      }
    }
  },
  "StdAlignApplyRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "picks"
    ],
    "properties": {
      "basis": {
        "$ref": "#/components/schemas/JudgeBasis"
      },
      "source": {
        "type": "string",
        "enum": ["align", "wizard"],
        "description": "요청이 온 화면 — 없으면 align. wizard(용어 자동분석 ⑤)면 rules alignChanges 대신 wizardChanges로 계산하고, 되돌릴 시점 · 감사에 ‘용어 자동분석 반영’으로 남긴다. 동료 편집 보호 · 잠금 · 멱등 · 한 묶음 저장은 그대로"
      },
      "picks": {
        "type": "array",
        "minItems": 1,
        "maxItems": 2000,
        "items": {
          "$ref": "#/components/schemas/StdAlignApplyPick"
        }
      }
    }
  },
  "StdAlignResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "changeBatchId",
      "seqFrom",
      "seqTo",
      "checkpointId",
      "applied",
      "review",
      "counts"
    ],
    "description": "@neodb/domain StdAlignResult — 적용 0건이면 changeBatchId · seqFrom · seqTo · checkpointId null. counts = 적용 뒤 다시 판정한 상태별 수. 화면 문구(목업 463줄) ‘표준 맞추기 — 적용 n건 · 재검토로 남김 m건’",
    "properties": {
      "changeBatchId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "seqFrom": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1
      },
      "seqTo": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1
      },
      "checkpointId": {
        "type": [
          "string",
          "null"
        ],
        "description": "묶음 적용 직전 시점 id(`<seq>-before_bulk` — 시점 목록 modelCheckpointsList · 되돌리기 modelCheckpointsRestore의 id). collab bulk가 묶음 직전 순번(seqFrom - 1)에 남긴 시점이다. 화면 [실행 취소]가 이 시점으로 되돌린다(F-608). 적용 0건 · 시점 행이 없으면 null"
      },
      "applied": {
        "type": "integer",
        "minimum": 0
      },
      "review": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StdAlignReviewItem"
        }
      },
      "counts": {
        "$ref": "#/components/schemas/StdJudgeCounts"
      }
    }
  },
  "AlignBasisChangedError": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "detail"
    ],
    "properties": {
      "code": {
        "type": "string",
        "const": "ALIGN_BASIS_CHANGED"
      },
      "message": {
        "type": "string"
      },
      "requestId": {
        "type": "string"
      },
      "detail": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "changed",
          "basis"
        ],
        "properties": {
          "changed": {
            "type": "array",
            "minItems": 1,
            "items": {
              "type": "string",
              "enum": [
                "dict",
                "type",
                "policy",
                "rules"
              ]
            }
          },
          "basis": {
            "$ref": "#/components/schemas/JudgeBasis"
          }
        }
      }
    }
  },
  "StdAlignApplyConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/AlignBasisChangedError"
      },
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/StdAlignStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ],
    "description": "409 — 기준 바뀜 · 멱등 키 충돌 · 상태(결재 중 LOCK_HELD · 확정본 · collab 불가 CONFLICT_STATE · 고정 중 CONFLICT_FROZEN) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)"
  },
  "StdAlignStateConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message"
    ],
    "properties": {
      "code": {
        "type": "string",
        "enum": [
          "LOCK_HELD",
          "CONFLICT_STATE",
          "CONFLICT_FROZEN"
        ]
      },
      "message": {
        "type": "string"
      },
      "requestId": {
        "type": "string"
      },
      "field": {
        "type": "string",
        "description": "F-1212 — ambiguousItem이면 picks[i].entityId(entityId를 넣어야 하는 고름)"
      },
      "detail": {
        "type": "object",
        "properties": {
          "state": {
            "type": "string"
          },
          "reason": {
            "type": "string",
            "description": "ambiguousItem(F-1212 — entityId 없는 고름의 속성 id가 둘 이상의 엔터티에 있음) 등"
          },
          "itemId": {
            "type": "string"
          },
          "entityIds": {
            "type": "array",
            "items": {
              "type": "string"
            }
          }
        }
      }
    }
  },
  "StdAlignJudgeName": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name"
    ],
    "properties": {
      "entityId": {
        "type": "string",
        "maxLength": 64,
        "description": "엔터티 행 판정(테이블명)이면 그 엔터티, 속성 이름이면 소속 엔터티(제안 키)"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "phys": {
        "type": "string",
        "maxLength": 128
      }
    }
  },
  "StdAlignJudgeRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "minItems": 1,
        "maxItems": 50,
        "items": {
          "$ref": "#/components/schemas/StdAlignJudgeName"
        }
      }
    }
  },
  "StdAlignJudgeRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "st",
      "code",
      "reason",
      "cand",
      "proposal"
    ],
    "properties": {
      "entityId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "st": {
        "$ref": "#/components/schemas/StdJudgeState"
      },
      "code": {
        "$ref": "#/components/schemas/StdJudgeCode"
      },
      "reason": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/StdReason"
          },
          {
            "type": "null"
          }
        ]
      },
      "cand": {
        "type": [
          "string",
          "null"
        ]
      },
      "proposal": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/StdAlignProposal"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "StdAlignJudgeResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "items"
    ],
    "properties": {
      "basis": {
        "$ref": "#/components/schemas/JudgeBasis"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/StdAlignJudgeRow"
        }
      }
    }
  },
  "JudgeRebuildRequest": {
    "type": "object",
    "additionalProperties": false,
    "description": "비우면 전체(모든 영역 · 버전), areaId만 주면 그 영역의 모든 버전, ver까지 주면 그 버전만",
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "JudgeRebuildAccepted": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "scope",
      "heads",
      "requestedAt"
    ],
    "properties": {
      "scope": {
        "type": "string",
        "enum": [
          "all",
          "area",
          "version"
        ]
      },
      "heads": {
        "type": "integer",
        "minimum": 0,
        "description": "stale로 표시한 투영 머리 수(없는 머리는 502가 만들며 building)"
      },
      "requestedAt": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "StdAlignPreviewConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/StdAlignStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ],
    "description": "409 — 상태(결재 중 LOCK_HELD · 확정본 · collab 불가 CONFLICT_STATE · 고정 중 CONFLICT_FROZEN) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)"
  }
} as const;

export const STD_ALIGN_OPS = {
  "stdAlignList": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/std-align",
    "method": "get",
    "summary": "표준 맞추기 목록(SC-34) — 판정 투영 조회",
    "description": "설계 §13.3 — 투영(model.judge_heads · attr_idx · entity_idx)을 읽는 **조회용** 목록. 결정(미리보기 · 적용)은 이 목록이 아니라 원본에서 다시 계산한다. 투영이 아직 없으면 200 head.state building · 빈 목록(화면 ‘판정 갱신 중’ — 502가 만든다), 세대가 올라 다시 판정 중이면 head.stale true(행은 직전 값). 권한: model.view + 열람 범위(§13.2 — 범위 밖 영역 403 FORBIDDEN_SCOPE). 조회만 가능한 계정(조회 전용 · 감리 · 외주 범위 안 · 담당 시스템 밖 모델러)도 목록은 보고, 적용은 stdAlignApply가 막는다(화면 숨김 · 흐리게 이유는 504 — 목업 standardize.html 303 · 304줄 조회 전용 배너). 쿼리: st = 칩(판정 상태, 또는 todo = 사전에 있음 · 조합 가능 · 미등록 단어 · 검수 기준 위반 — 목업 TODO 247줄), entityId = 한 엔터티, importId = 가져오기 묶음(change_batches import_excel · import_ddl) 요약을 함께 돌려준다(목업 118 ~ 123줄 진입 문구 — 행은 거르지 않음, 그 영역 · 버전의 묶음이 아니면 import null), q = 이름 · 물리명 부분 일치(trigram). 정렬 = 엔터티 이름 · 엔터티 행 먼저 · 속성 순서. 지운 항목 · 참조 엔터티는 투영에 없다(§13.1 liveItems). actions = @neodb/rules alignActions, proposal = 제안 용어(사전에 있으면 그 용어).",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      },
      "st": {
        "name": "st",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "ok",
            "okapply",
            "comb",
            "req",
            "unreg",
            "rule",
            "ex",
            "na",
            "todo"
          ]
        },
        "description": "칩 — 판정 상태 하나 또는 todo(할 일)"
      },
      "entityId": {
        "name": "entityId",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 64
        }
      },
      "importId": {
        "name": "importId",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "가져오기 id(model_imports — 가져오기 완료 화면 링크 &imp=<id> · GET /model-imports/{id}와 같은 id) — 응답 import에 요약"
      },
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 100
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
          "maximum": 500,
          "default": 200
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "목록 — 투영이 없으면 building · 빈 목록"
    }
  },
  "stdAlignPreview": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/std-align/preview",
    "method": "post",
    "summary": "표준 맞추기 미리보기(SC-34 [선택 적용] 창) — 원본에서 다시 계산, 쓰기 없음",
    "description": "설계 §13.3 — 투영으로 결정하지 않는다: 작업본 최신 순번(collab 최신본)과 지금 사전 · 타입 · 정책 세대로 @neodb/rules stdJudge를 다시 돌리고, 고른 행마다 @neodb/rules alignChanges(처리 → 바꿀 필드 전후 · 비교 필드 값 was)를 계산한다. 시스템 타입 매핑(types.type_maps)은 도메인 → 모델 타입으로 풀어 넘긴다. 응답 basis = 계산 기준(적용 요청에 그대로), summary = 목업 352줄 미리보기 줄 · 417 ~ 431줄 적용 요약(left = 적용 뒤 다시 판정한 judgeCounts.left), review = 고른 대상 중 이미 지워진 것(gone). 그 행에서 고를 수 없는 처리 · 용어 · 문서 · 사유 없음은 change.skip(적용 안 함 — 화면이 그 행을 다시 고르게). 용어 신청 묶음 · 분해 확인 후 용어 신청은 모델을 바꾸지 않는다 — 504가 approvalsCreate(dict.request — 같은 용어 이름 + 물리명은 한 번, 목업 U-13)로 먼저 신청하고 받은 문서 id로 wait_term(신청 중 용어로 맞춤)을 고른다. 후보 등록 · 선행 승인 대기도 모델 변경 0(후보 큐 API = P3). 권한: model.edit(모델러 · 업무 담당자, 담당 시스템 — 업무 담당자는 담당 시스템 안 모든 업무 영역) — 조회만 가능한 계정 403 FORBIDDEN, 담당 시스템 밖 403 FORBIDDEN_SCOPE, 세션 중 권한이 바뀌면 403 FORBIDDEN_STALE_PERMISSION. 버전이 결재 중이면 409 LOCK_HELD, 확정본이면 409 CONFLICT_STATE.",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      }
    },
    "ok": {
      "status": 200,
      "description": "미리보기(쓰기 없음)"
    }
  },
  "stdAlignApply": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/std-align/apply",
    "method": "post",
    "summary": "표준 맞추기 적용 — 이름 · 타입 변경을 모델에 반영(묶음 bulk 하나)",
    "description": "목업 standardize.html 432 ~ 465줄 순서 · 설계 §13.1 316줄(동료 편집 보호). ① 잠금 · 버전 · 권한 재확인(결재 중 409 LOCK_HELD · 확정본 · collab 쓰기 불가 409 CONFLICT_STATE · 고정 중 409 CONFLICT_FROZEN · 권한 바뀜 403 FORBIDDEN_STALE_PERMISSION) ② 지금 세대 · 판정 규칙 판을 요청 basis와 비교(@neodb/domain alignBasisChanged — 다르면 409 ALIGN_BASIS_CHANGED, detail = { changed, basis: 지금 기준 } → 화면은 다시 미리보기) ③ 최신본에서 항목마다 @neodb/domain · rules alignItemNow → alignStale(pick.was — 그 행의 비교 필드만, 안정 id로만 찾음): 바뀜 · 사라짐은 적용하지 않고 review(changed · gone)로 — 값이 그대로면 원본 seq가 달라도 적용 ④ 남은 항목으로 alignChanges를 다시 계산(skip은 적용 안 함) ⑤ before_bulk 시점(model.ydoc_checkpoints — 목업 wcCheckpoint) ⑥ collab 묶음 끝점(403b BatchRequest kind 'bulk' — payload 형식은 503) 한 번 + 감사(같은 트랜잭션) ⑦ 적용 뒤 다시 판정한 counts. 적용 0건(모두 재검토)이어도 200(changeBatchId null). 용어 신청은 이 operation이 하지 않는다(504가 approvalsCreate를 먼저 — 신청 실패면 모델은 그대로). Idempotency-Key 필수 — 같은 키 재시도는 같은 결과, 같은 키 다른 본문 · 처리 중은 409 CONFLICT_DUPLICATE(field Idempotency-Key). 권한: model.edit + 담당 시스템(밖 403 FORBIDDEN_SCOPE). 412는 쓰지 않는다(05 §1 — 경합은 409).",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 적용 재시도를 한 번만 처리하는 키(0006)"
      }
    },
    "ok": {
      "status": 200,
      "description": "적용됨(0건이어도 200)"
    }
  },
  "stdAlignJudgeNames": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/std-align/judge",
    "method": "post",
    "summary": "입력 즉시 표준 판정(PN-33) — 이름 묶음, 쓰기 없음(선택)",
    "description": "02-flows §5.2(PN-33 입력 즉시 맞추기) · 목업 model.html 1655 ~ 1699줄 showAC · commitAttr. 이름을 입력하는 동안 사전 항목을 브라우저에 모두 내리지 않도록 이름 묶음(최대 50개)을 지금 사전으로 @neodb/rules stdJudge와 같은 규칙으로 판정하고 제안(사전에 있는 용어 · 약어 · 도메인)을 돌려준다. 쓰기 없음. **선택 operation** — 504가 브라우저 공통 계산(§13.8)으로 충분하다고 보면 BE는 구현하지 않아도 된다(확인 필요 ⑥). 권한: model.edit + 담당 시스템.",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      }
    },
    "ok": {
      "status": 200,
      "description": "판정 행 + 제안"
    }
  },
  "judgeProjectionRebuild": {
    "path": "/api/v1/judge-projection/rebuild",
    "method": "post",
    "summary": "판정 투영 전체 재구축 요청(운영 명령) — 202",
    "description": "설계 §13.3 ‘전체 재구축 명령’. 범위(전체 · 영역 · 버전)의 투영 머리를 stale로 표시하고 재구축 작업을 큐에 넣는다 — 처리(stdJudge 계산 · writeJudgeRows full)는 502 worker. 판정 규칙 판(JUDGE_RULES_VER)을 올린 배포 뒤에도 쓴다. 화면 없음. 권한: settings(Admin — 조정자 판단, 확인 필요 ④). 감사 남김.",
    "params": {},
    "ok": {
      "status": 202,
      "description": "접수됨 — 처리는 502"
    }
  }
} as const;
