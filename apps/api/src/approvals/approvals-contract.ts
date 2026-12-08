/**
 * approvals 계약(T-P2-202) — 계약 조각 packages/api-client/contract/fragments/approvals.openapi.json의 components.schemas(ApiError · DictKind 제외 — schemas.ts 공용 · dict 조각과 같은 이름) ·
 * operation summary · description · 매개변수($ref는 풀어서)를 그대로 옮겼다. 조각과 같은지는 test/approvals/approvals-contract.test.ts가 대조한다.
 */
import { APPR_HIST_ACTS } from '@neodb/domain';

export const APPROVALS_SCHEMAS = {
  "ApprovalDocType": {
    "type": "string",
    "enum": [
      "dict",
      "model"
    ]
  },
  "ApprovalStep": {
    "type": "string",
    "enum": [
      "da",
      "biz",
      "final",
      "done",
      "rejected",
      "withdrawn"
    ],
    "description": "결재 중 = da · biz · final, 끝남 = done · rejected · withdrawn"
  },
  "ApprovalLineStep": {
    "type": "string",
    "enum": [
      "da",
      "biz",
      "final"
    ]
  },
  "DictItemOp": {
    "type": "string",
    "enum": [
      "add",
      "change",
      "retire",
      "delete"
    ],
    "description": "추가 · 변경 · 미사용 · 삭제"
  },
  "ApprovalLine": {
    "type": "object",
    "required": [
      "steps",
      "systemCode",
      "policyVer"
    ],
    "additionalProperties": false,
    "description": "결재선 스냅샷 — 신청 당시(실제 자격은 실행 때 다시 평가)",
    "properties": {
      "steps": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalLineStep"
        },
        "minItems": 1,
        "maxItems": 3
      },
      "systemCode": {
        "type": [
          "string",
          "null"
        ],
        "description": "모델 문서: 신청 당시 시스템 코드, 사전: null"
      },
      "policyVer": {
        "type": "integer",
        "minimum": 0,
        "description": "신청 당시 결재 정책 판"
      }
    }
  },
  "ApprovalHistoryEntry": {
    "type": "object",
    "required": [
      "at",
      "step",
      "act",
      "label",
      "who",
      "forId",
      "self",
      "why",
      "items"
    ],
    "additionalProperties": false,
    "properties": {
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "step": {
        "$ref": "#/components/schemas/ApprovalStep"
      },
      "act": {
        "type": "string",
        // 이력 act 값 목록 = 신청 submit + @neodb/domain APPR_HIST_ACTS(단일 출처 — T-P2-605a)
        "enum": ["submit", ...APPR_HIST_ACTS],
        "description": "이력 act. submit = 신청, approve · reject · reject_items · withdraw · recheck_fail = 사용자 요청 행위(전이표). 서버가 남기는 이력(요청 act로는 받지 않음 — T-P2-605a): attach_final = 자기 승인으로 최종 단계를 붙임 — 그 자기 승인 승인과 같은 트랜잭션, step da · who = 승인자 · why = 자기 승인한 문서는 최종 승인을 거칩니다(R-02) · label 자기 승인 — 최종 승인 단계 추가(F-438). biz_unassigned = 업무 검토 단계로 넘어갔는데 결재할 수 있는 할당자(approversFor biz)가 0명 — 그 전이와 같은 트랜잭션, step biz · who = 그 전이를 만든 승인자 · label 업무 검토 담당자 없음 — 할당 필요(FB-7)."
      },
      "label": {
        "type": "string",
        "description": "이력 문구(apprActLabel — 예 DA 승인)"
      },
      "who": {
        "type": "string"
      },
      "whoName": {
        "type": "string"
      },
      "forId": {
        "type": [
          "string",
          "null"
        ],
        "description": "대리 처리면 원 담당자"
      },
      "self": {
        "type": "boolean",
        "description": "자기 문서 승인"
      },
      "why": {
        "type": "string"
      },
      "items": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "항목별 반려 대상"
      }
    }
  },
  "ApprovalItem": {
    "type": "object",
    "required": [
      "key",
      "seq",
      "kind",
      "op",
      "itemId",
      "itemVer",
      "name",
      "abbr",
      "dep",
      "status",
      "rejectWhy"
    ],
    "additionalProperties": false,
    "properties": {
      "key": {
        "type": "string"
      },
      "seq": {
        "type": "integer",
        "minimum": 1,
        "description": "의존 순서(basketOrder)"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "op": {
        "$ref": "#/components/schemas/DictItemOp"
      },
      "itemId": {
        "type": [
          "string",
          "null"
        ]
      },
      "itemVer": {
        "type": [
          "integer",
          "null"
        ]
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string"
      },
      "before": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": true
      },
      "after": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": true
      },
      "dep": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "같은 신청 안에서 먼저 판정할 항목 이름(MD-14)"
      },
      "status": {
        "type": "string",
        "enum": [
          "pending",
          "rejected",
          "applied"
        ]
      },
      "rejectWhy": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "ApprovalSummary": {
    "type": "object",
    "required": [
      "id",
      "type",
      "step",
      "title",
      "req",
      "line",
      "area",
      "createdAt",
      "doneAt",
      "rev",
      "myTurn"
    ],
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string",
        "description": "신청번호"
      },
      "type": {
        "$ref": "#/components/schemas/ApprovalDocType"
      },
      "step": {
        "$ref": "#/components/schemas/ApprovalStep"
      },
      "title": {
        "type": "string"
      },
      "req": {
        "type": "string"
      },
      "reqName": {
        "type": "string"
      },
      "line": {
        "$ref": "#/components/schemas/ApprovalLine"
      },
      "area": {
        "type": [
          "string",
          "null"
        ]
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "doneAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "myTurn": {
        "type": "boolean",
        "description": "지금 단계를 내가 처리할 수 있음(canUserAct)"
      }
    }
  },
  "ApprovalActions": {
    "type": "object",
    "required": [
      "approve",
      "reject",
      "rejectItems",
      "withdraw"
    ],
    "additionalProperties": false,
    "properties": {
      "approve": {
        "type": "boolean"
      },
      "reject": {
        "type": "boolean"
      },
      "rejectItems": {
        "type": "boolean"
      },
      "withdraw": {
        "type": "boolean"
      }
    }
  },
  "ApprovalDetail": {
    "type": "object",
    "description": "결재 문서 상세 — ApprovalSummary의 칸 전부 + 상세 칸(why · cc · items · history · actions) + 모델 문서 칸(ver ~ diffCount) + stepApprovers를 한 객체에 평평하게 둔다(TP2602a2-02: allOf로 ApprovalSummary(additionalProperties false)를 합치면 상세 칸이 거부돼 평평한 한 스키마로 바꿈 — 요약 칸을 바꾸면 여기도 같이 바꾼다, 계약 시험이 두 칸 목록을 대조).",
    "required": [
      "id",
      "type",
      "step",
      "title",
      "req",
      "line",
      "area",
      "createdAt",
      "doneAt",
      "rev",
      "myTurn",
      "why",
      "cc",
      "items",
      "history",
      "actions"
    ],
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string",
        "description": "신청번호"
      },
      "type": {
        "$ref": "#/components/schemas/ApprovalDocType"
      },
      "step": {
        "$ref": "#/components/schemas/ApprovalStep"
      },
      "title": {
        "type": "string"
      },
      "req": {
        "type": "string"
      },
      "reqName": {
        "type": "string"
      },
      "line": {
        "$ref": "#/components/schemas/ApprovalLine"
      },
      "area": {
        "type": [
          "string",
          "null"
        ]
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "doneAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "myTurn": {
        "type": "boolean",
        "description": "지금 단계를 내가 처리할 수 있음(canUserAct)"
      },
      "why": {
        "type": "string"
      },
      "cc": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalItem"
        }
      },
      "history": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalHistoryEntry"
        }
      },
      "actions": {
        "$ref": "#/components/schemas/ApprovalActions"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "모델 문서: 신청 버전(appr.documents.model_ver). 사전 문서에는 이 칸부터 diffCount까지 없다"
      },
      "snapshotId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid",
        "description": "모델 문서: 제출 사본 id(model.snapshots) — 이전 판(snapshotLegacy) 문서는 null"
      },
      "snapshotHash": {
        "type": "string",
        "pattern": "^sha256:[0-9a-f]{64}$",
        "description": "모델 문서: 제출 사본 해시 — sha256: 접두 꼴(API 꼴, DB는 64자). R2-15 d.hash · 결재함 · DDL · 산출물이 같은 값"
      },
      "snapshotLegacy": {
        "type": "boolean",
        "description": "모델 문서: 0009 이전 문서 — 제출 사본 없이 해시만(화면 ‘제출 사본 없음’ — approvals.html 560 · 592줄)"
      },
      "check": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ApprovalModelCheckAt"
          },
          {
            "type": "null"
          }
        ],
        "description": "모델 문서: 신청 시점 모델 검증 — 기록 없으면 null(화면 ‘신청 시점 기록 없음’)"
      },
      "rate": {
        "type": [
          "number",
          "null"
        ],
        "minimum": 0,
        "maximum": 100,
        "description": "모델 문서: 신청 시점 준수율(%) — 기록 없으면 null"
      },
      "bad": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "description": "모델 문서: 신청 시점 미준수 수 — 기록 없으면 null"
      },
      "exList": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "$ref": "#/components/schemas/ApprovalExItem"
        },
        "description": "모델 문서: 신청 시점 표준 예외 목록 — 기록 없으면 null"
      },
      "linkedReqs": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "$ref": "#/components/schemas/ApprovalLinkedReq"
        },
        "description": "모델 문서: 연결 용어 신청 — docId · step은 이 열람자가 그 사전 문서를 볼 수 있을 때만(canUserSeeDoc), 못 보거나 없으면 둘 다 null. step = 읽을 때 지금 단계. 기록 없으면 null"
      },
      "diffCount": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ModelDiffCount"
          },
          {
            "type": "null"
          }
        ],
        "description": "모델 문서: vN-1 확정본 대비 변경 수(BH-approvals-076 ‘vN-1 대비 변경’) — 첫 버전 · 기록 없으면 null"
      },
      "stepApprovers": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "description": "지금 단계를 처리할 수 있는 사람 수(목업 approversFor(d, d.step).length — 승인 토스트 ‘업무 담당자 N명에게 알렸습니다’ · ‘최종 승인 담당자 N명’ · 0이면 멈춤 문구, approvals.html 912 · 917줄). 끝난 문서는 null. 사전 · 모델 문서 모두"
      }
    }
  },
  "ApprovalPage": {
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
          "$ref": "#/components/schemas/ApprovalSummary"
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
  "DictRequestItem": {
    "type": "object",
    "required": [
      "key",
      "kind",
      "op",
      "name"
    ],
    "additionalProperties": false,
    "properties": {
      "key": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "description": "문서 안 항목 키"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "op": {
        "$ref": "#/components/schemas/DictItemOp"
      },
      "itemId": {
        "type": "string",
        "description": "변경 · 미사용 · 삭제: 대상 항목 ID(필수)"
      },
      "itemVer": {
        "type": "integer",
        "minimum": 1,
        "description": "변경 · 미사용 · 삭제: 읽을 때 항목 버전(기대 버전, 필수)"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "abbr": {
        "type": "string",
        "maxLength": 200
      },
      "dom": {
        "type": "string",
        "description": "용어: 도메인 이름"
      },
      "parts": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 30,
        "description": "용어 · 엔터티 용어: 분해한 단어 이름(의존 판정)"
      },
      "dupReason": {
        "type": "string",
        "maxLength": 1000,
        "description": "이름 · 약어 한쪽만 중복일 때 허용 사유(MD-01 📝)"
      },
      "after": {
        "type": "object",
        "additionalProperties": true,
        "description": "신청 값(영문명 · 설명 · 이음동의어 · 금칙어 · 타입 등 — 신청 검사가 본다)"
      }
    }
  },
  "ApprovalCreate": {
    "type": "object",
    "required": [
      "type",
      "basket",
      "title",
      "why",
      "items"
    ],
    "additionalProperties": false,
    "properties": {
      "type": {
        "type": "string",
        "enum": [
          "dict"
        ]
      },
      "basket": {
        "type": "string",
        "minLength": 1,
        "maxLength": 128,
        "description": "바구니 · 직접 등록 · 엑셀 묶음 ID — 문서 key(dict:<basket>), 같은 바구니 진행 중 두 번째 신청은 409"
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000,
        "description": "사유(앞뒤 공백 제외 1 ~ 1,000자)"
      },
      "cc": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 20
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictRequestItem"
        },
        "minItems": 1,
        "maxItems": 1000
      }
    }
  },
  "ApprovalActBody": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "step": {
        "$ref": "#/components/schemas/ApprovalLineStep",
        "description": "요청이 본 단계 — 지금 단계와 다르면 409 CONFLICT_STATE"
      },
      "why": {
        "type": "string",
        "maxLength": 1000,
        "description": "승인 의견 — 남의 문서면 선택, 자기 승인(신청자 = 처리자)이면 필수(앞뒤 공백 제외 1 ~ 1,000자, 없거나 공백만이면 400 VALIDATION_REQUIRED_INPUT)"
      }
    }
  },
  "ApprovalRejectBody": {
    "type": "object",
    "required": [
      "why"
    ],
    "additionalProperties": false,
    "properties": {
      "step": {
        "$ref": "#/components/schemas/ApprovalLineStep"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "ApprovalRejectItemsBody": {
    "type": "object",
    "required": [
      "why",
      "items"
    ],
    "additionalProperties": false,
    "properties": {
      "step": {
        "$ref": "#/components/schemas/ApprovalLineStep"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      },
      "items": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "minItems": 1,
        "maxItems": 1000
      }
    }
  },
  "ApprovalWithdrawBody": {
    "type": "object",
    "required": [
      "why"
    ],
    "additionalProperties": false,
    "properties": {
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000,
        "pattern": "\\S",
        "description": "회수 사유 — 필수, 앞뒤 공백 제외 1 ~ 1,000자(공백만 = 빈 사유 400)"
      }
    }
  },
  "ApprovalPolicy": {
    "type": "object",
    "required": [
      "ver",
      "finalDict",
      "selfAppr",
      "updatedAt",
      "updatedBy"
    ],
    "additionalProperties": false,
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 0,
        "description": "정책 판(저장 전 0)"
      },
      "finalDict": {
        "type": "boolean",
        "description": "사전 신청 최종 승인 사용"
      },
      "selfAppr": {
        "type": "boolean",
        "description": "자기 승인 허용(허용하면 최종 승인 자동 부착)"
      },
      "updatedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "updatedBy": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "ApprovalPolicyUpdate": {
    "type": "object",
    "required": [
      "finalDict",
      "selfAppr",
      "why"
    ],
    "additionalProperties": false,
    "properties": {
      "finalDict": {
        "type": "boolean"
      },
      "selfAppr": {
        "type": "boolean"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "ModelDiffCount": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "addE",
      "delE",
      "chgE",
      "addA",
      "delA",
      "chgA",
      "addR",
      "delR",
      "chgR",
      "total"
    ],
    "description": "비교 수(@neodb/domain ModelDiffCount · rules modelDiffCount — 목업 docDiffCount). total = 아홉 칸의 합. 문구는 rules modelDiffText",
    "properties": {
      "addE": {
        "type": "integer",
        "minimum": 0
      },
      "delE": {
        "type": "integer",
        "minimum": 0
      },
      "chgE": {
        "type": "integer",
        "minimum": 0
      },
      "addA": {
        "type": "integer",
        "minimum": 0
      },
      "delA": {
        "type": "integer",
        "minimum": 0
      },
      "chgA": {
        "type": "integer",
        "minimum": 0
      },
      "addR": {
        "type": "integer",
        "minimum": 0
      },
      "delR": {
        "type": "integer",
        "minimum": 0
      },
      "chgR": {
        "type": "integer",
        "minimum": 0
      },
      "total": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "ApprovalModelCheckAt": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "block",
      "warn",
      "rulesVer"
    ],
    "description": "신청 시점 모델 검증(R2-10 · approvals.html 463 ~ 467줄 d.check) — rulesVer = 그 신청 사본의 검수 기준 판(model.snapshots.check_ver)",
    "properties": {
      "block": {
        "type": "integer",
        "minimum": 0
      },
      "warn": {
        "type": "integer",
        "minimum": 0
      },
      "rulesVer": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "ApprovalExItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "at",
      "item",
      "why"
    ],
    "description": "표준 예외 한 행(approvals.html 523줄 — 위치 · 항목 · 사유)",
    "properties": {
      "at": {
        "type": "string",
        "description": "위치(테이블 물리명, 없으면 엔터티 이름)"
      },
      "item": {
        "type": "string",
        "description": "항목(컬럼 물리명, 없으면 속성 이름)"
      },
      "why": {
        "type": "string",
        "description": "예외 사유(없으면 —)"
      }
    }
  },
  "ApprovalLinkedReq": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "item",
      "entityId",
      "attrId",
      "docId",
      "step"
    ],
    "description": "연결 용어 신청(model.html 505 ~ 515줄) — 신청 시점에 신청 중이던 항목. docId · step은 열람자가 그 사전 신청 문서를 볼 수 있을 때만(canUserSeeDoc — §13.2): step = **읽을 때** 지금 단계(047 ‘확정 차단 n건’ · 086 ‘반려 · 회수 n건’). 볼 수 없거나 문서가 없거나 연결이 없으면 docId · step 둘 다 null(존재 · 진행 상태 비공개 — TP2602a2-01)",
    "properties": {
      "item": {
        "type": "string",
        "description": "엔터티.속성(엔터티 용어면 엔터티 이름)"
      },
      "entityId": {
        "type": "string"
      },
      "attrId": {
        "type": [
          "string",
          "null"
        ]
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "연결된 사전 신청 문서 id — 열람자가 볼 수 없거나 없으면 null"
      },
      "step": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ApprovalStep"
          },
          {
            "type": "null"
          }
        ],
        "description": "그 문서의 지금 단계 — docId가 null이면 null"
      }
    }
  }
} as const;

export const APPROVALS_OPS = {
  "approvalsCreate": {
    "summary": "사전 신청(type=dict) — 항목 · 사유 1 ~ 1,000자 · 서버 재검사 · 항목 예약 · 결재선 스냅샷",
    "description": "서버가 rules 신청 검사를 다시 하고(MD-01 ~ 05 — 204), 항목을 의존 순서로 정렬(basketOrder — MD-14)해 dict.item_reservations에 예약한다(reservationKeys — 수정 = 항목 ID + 기대 버전, 신규 = 종류 · 정규화 이름 · 약어). 다른 진행 중 신청이 같은 항목을 예약했으면 409 CONFLICT_DUPLICATE(detail.items = 충돌 항목 키), 수정 항목의 버전이 기대와 다르면 409 CONFLICT_STALE_REVISION(detail.items). 같은 바구니(basket)가 진행 중이면 409 CONFLICT_DUPLICATE(field basket — documents_key_open_uq). 결재선은 lineFor로 계산해 문서에 스냅샷(단계 · 정책 판), 처리할 사람이 없는 단계가 있으면(lineGaps) 409 CONFLICT_STATE(detail.gaps). 문서 · 항목 · 예약 · 신청 이력 · 감사 · 알림 outbox를 한 트랜잭션. 모델 확정 신청은 modeling(T-P2-601)이 이 표에 type=model 문서를 만든다 — 이 operation은 사전만.",
    "params": {
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키"
      }
    }
  },
  "approvalsList": {
    "summary": "결재함 목록 — box=queue(내 차례) · mine(내 신청) · cc(참조) · all(볼 수 있는 문서 전체)",
    "description": "모든 탭이 열람 범위(@neodb/rules docVisibility — canUserSeeDoc과 같은 답)로 거른다: 결재 중 = 신청자 · 결재선만, 끝난 문서 = 조회 범위(appr.viewall) · 참조자 · 참여자. 볼 수 없는 문서는 403이 아니라 목록에서 빠진다. queue = 지금 단계를 내가 처리할 수 있는 문서(canUserAct, 위임 포함). 사전 문서 = dict.view, 모델 문서 = model.view(둘 다 로그인한 활성 계정 — 실제 범위는 열람 판정).",
    "params": {
      "box": {
        "name": "box",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "queue",
            "mine",
            "cc",
            "all"
          ],
          "default": "queue"
        }
      },
      "type": {
        "name": "type",
        "in": "query",
        "required": false,
        "schema": {
          "$ref": "#/components/schemas/ApprovalDocType"
        }
      },
      "step": {
        "name": "step",
        "in": "query",
        "required": false,
        "schema": {
          "$ref": "#/components/schemas/ApprovalStep"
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
  "approvalsGet": {
    "summary": "결재 문서 상세 — 결재선 스냅샷 · 항목(전후 값 · 항목별 반려) · 이력 · 내가 할 수 있는 행위",
    "description": "볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 문서 종류(사전 · 모델)마다 한 가지(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 403이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나므로 쓰지 않는다. 볼 수는 있지만 처리할 수 없는 사람은 403 FORBIDDEN. actions는 apprTransition을 미리 돌린 결과(화면 버튼 — 서버는 실행 때 다시 판정).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "신청번호"
      }
    }
  },
  "approvalsApprove": {
    "summary": "승인 — 지금 단계(DA · 업무 검토 · 최종). 마지막 단계면 같은 트랜잭션에서 반영(사전: 새 항목 V1 · 버전 +1 · 예약 해제)",
    "description": "판정은 @neodb/rules apprTransition(전이표 APPR_TRANSITIONS) — 순서: rev 어긋남 409 CONFLICT_STALE_REVISION → 끝난 문서 · 본 단계 다름 · 전이표에 없음 409 CONFLICT_STATE → 행위자 403 FORBIDDEN(canUserAct — 자기 승인 정책 · 위임 · 최종 독립성: 신청자 · 1단계 승인자는 최종 승인 불가) → 사유 400 → 항목 400. 갱신은 UPDATE … WHERE id = $1 AND rev = $expected(진 쪽 409 CONFLICT_STALE_REVISION). 자기 승인(신청자 = DA, selfAppr 허용)이면 최종 단계를 자동으로 붙인다(line.attach_final). 자기 승인은 DA 승인 이력을 넣은 뒤 신청자가 아닌 업무 검토 · 최종 승인자 조합이 있어야 한다(@neodb/rules selfApprovalHasFinal — 없으면 403 FORBIDDEN, 목업 문구 ‘자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요’) · 사유 필수(앞뒤 공백 제외 1 ~ 1,000자, 공백만이면 400 VALIDATION_REQUIRED_INPUT · field why). 실행 직전 재검사가 막으면 반영 없이 이력(recheck_fail)만 남기고 409 CONFLICT_STATE(detail.recheck = 문제 목록). 업무 검토(appr.biz) 단계 실행은 T-P2-605. 볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 문서 종류(사전 · 모델)마다 한 가지(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 403이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나므로 쓰지 않는다. 볼 수는 있지만 처리할 수 없는 사람은 403 FORBIDDEN.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "신청번호"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "approvalsReject": {
    "summary": "반려(사유 필수) — 사전: 예약 모두 해제, 모델: 버전 edit 복귀",
    "description": "판정은 @neodb/rules apprTransition(전이표 APPR_TRANSITIONS) — 순서: rev 어긋남 409 CONFLICT_STALE_REVISION → 끝난 문서 · 본 단계 다름 · 전이표에 없음 409 CONFLICT_STATE → 행위자 403 FORBIDDEN(canUserAct — 자기 승인 정책 · 위임 · 최종 독립성: 신청자 · 1단계 승인자는 최종 승인 불가) → 사유 400 → 항목 400. 갱신은 UPDATE … WHERE id = $1 AND rev = $expected(진 쪽 409 CONFLICT_STALE_REVISION). 볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 문서 종류(사전 · 모델)마다 한 가지(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 403이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나므로 쓰지 않는다. 볼 수는 있지만 처리할 수 없는 사람은 403 FORBIDDEN.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "신청번호"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "approvalsRejectItems": {
    "summary": "항목별 반려(사전 문서만 · 사유 필수) — 그 항목 예약만 해제 · 의존 항목 재검사, 남은 항목이 없으면 문서 반려",
    "description": "판정은 @neodb/rules apprTransition(전이표 APPR_TRANSITIONS) — 순서: rev 어긋남 409 CONFLICT_STALE_REVISION → 끝난 문서 · 본 단계 다름 · 전이표에 없음 409 CONFLICT_STATE → 행위자 403 FORBIDDEN(canUserAct — 자기 승인 정책 · 위임 · 최종 독립성: 신청자 · 1단계 승인자는 최종 승인 불가) → 사유 400 → 항목 400. 갱신은 UPDATE … WHERE id = $1 AND rev = $expected(진 쪽 409 CONFLICT_STALE_REVISION). 재검사 대상은 recheckTargets(반려 항목에 기대던 항목). 모델 문서는 409 CONFLICT_STATE(전이표에 없음). 볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 문서 종류(사전 · 모델)마다 한 가지(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 403이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나므로 쓰지 않는다. 볼 수는 있지만 처리할 수 없는 사람은 403 FORBIDDEN.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "신청번호"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "approvalsWithdraw": {
    "summary": "회수 — 진행 중 어느 단계든 신청자만. 사전: 예약 모두 해제, 모델: 버전 edit 복귀",
    "description": "판정은 @neodb/rules apprTransition(전이표 APPR_TRANSITIONS) — 순서: rev 어긋남 409 CONFLICT_STALE_REVISION → 끝난 문서 · 본 단계 다름 · 전이표에 없음 409 CONFLICT_STATE → 행위자 403 FORBIDDEN(canUserAct — 자기 승인 정책 · 위임 · 최종 독립성: 신청자 · 1단계 승인자는 최종 승인 불가) → 사유 400 → 항목 400. 갱신은 UPDATE … WHERE id = $1 AND rev = $expected(진 쪽 409 CONFLICT_STALE_REVISION). 신청자가 아니면 403 FORBIDDEN(문서를 볼 수 있을 때) · 404(볼 수 없을 때). 볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 문서 종류(사전 · 모델)마다 한 가지(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 403이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나므로 쓰지 않는다. 볼 수는 있지만 처리할 수 없는 사람은 403 FORBIDDEN. 회수 사유 필수(앞뒤 공백 제외 1 ~ 1,000자, 공백만이면 400 VALIDATION_REQUIRED_INPUT · field why — 목업 MO-25 ‘회수 사유 *’).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "신청번호"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "approvalsGetPolicy": {
    "summary": "결재 정책 조회(MD-41) — 사전 신청 최종 승인 · 자기 승인 · 정책 판",
    "description": "설정 › 결재 정책(T-P2-205). 시스템별 모델 확정 최종 승인은 시스템 설정(catalog.systems.finalModel — catalogUpdateSystem). 저장한 적이 없으면 ver 0 기본값(사전 최종 승인 사용 · 자기 승인 허용).",
    "params": {}
  },
  "approvalsUpdatePolicy": {
    "summary": "결재 정책 저장 — 새 판(ver + 1)을 쌓는다. 진행 중 문서의 결재선 스냅샷은 바뀌지 않는다",
    "description": "If-Match = 읽을 때 받은 ver(다르면 409 CONFLICT_STALE_REVISION). 느슨해지는 변경(사전 최종 승인 끄기 · 자기 승인 켜기)의 두 사람 확인(admin.confirm — 기관 담당자)은 P4 범위 — 지금은 settings 권한으로 바로 저장하고 감사에 남긴다. 결재선 템플릿 · 메일 설정도 P4.",
    "params": {
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  }
} as const;
