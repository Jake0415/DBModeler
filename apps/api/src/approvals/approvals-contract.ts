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
        "description": "이력 act. submit = 신청, approve · reject · reject_items · withdraw · recheck_fail = 사용자 요청 행위(전이표). 서버가 남기는 이력(요청 act로는 받지 않음 — T-P2-605a): attach_final = 자기 승인으로 최종 단계를 붙임 — 그 자기 승인 승인과 같은 트랜잭션, step da · who = 승인자 · why = 자기 승인한 문서는 최종 승인을 거칩니다(R-02) · label 자기 승인 — 최종 승인 단계 추가(F-438). biz_unassigned = 업무 검토 단계로 넘어갔는데 결재할 수 있는 할당자(approversFor biz)가 0명 — 그 전이와 같은 트랜잭션, step biz · who = 그 전이를 만든 승인자 · label 업무 검토 담당자 없음 — 할당 필요(FB-7). final_unassigned = 최종 승인 단계로 넘어갔는데 결재할 수 있는 사람(approversFor final)이 0명 — 그 전이를 만든 승인과 같은 트랜잭션, step final · who = 그 승인자 · label 최종 승인 담당자 없음 — 담당 지정 필요(목업 approvals.html 917줄, BH-approvals-118 · T-P2-G6F15). comment = 의견(POST /approvals/{id}/comments — 결재에 영향 없음: 단계 · 상태 · rev를 바꾸지 않는다. step = 그때 문서 단계 · who = 쓴 사람 · why = 의견 글 · label 의견, 목업 699 · 731줄, BH-approvals-090). act comment 행은 상세 · 목록의 결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다 — 참여로 세는 행은 @neodb/domain APPR_PART_ACTS(approve · reject · reject_items · withdraw · recheck_fail)뿐이다(신청 submit · 서버 이력 attach_final · biz_unassigned · final_unassigned도 세지 않는다). 서버는 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)에 넣는 이력(ApprovalDoc.hist)과 목록 SQL의 ‘이미 처리한 사람’ 조건을 이 묶음의 행으로만 만든다(목업: 의견은 d.comments에 따로 두고 열람 판정은 d.hist만 본다 — approvals.html 699 · 773줄, app.js 1679줄). · undo = 처리 [실행 취소](T-P3-004 — why = 되돌린 결정 문구, 되돌린 결정 행은 그대로 남는다) handover(T-P4-201 · F-1372) = 사업 종료가 진행 중 신청을 인수자에게 넘김 — 사업 종료 트랜잭션이 남긴다(step = 그때 단계 · who = 종료 실행자 · why = ‘인계 — 원래 신청자 … → 인수자 …’ · forId 없음) · label 인계."
      },
      "label": {
        "type": "string",
        "description": "이력 문구(@neodb/domain apprActLabel — 예 DA 승인 · 재검사 실패. 승인 취소(목업 approvals.html 898줄, BH-approvals-115) · 의견)"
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
      "forName": {
        "type": [
          "string",
          "null"
        ],
        "description": "대리 처리면 원 담당자 이름(처리 당시 — T-P4-201 선택 칸). 화면 = label + @neodb/domain apprProxySuffix(forName) → ‘DA 승인 (대리 — 김DA)’(BH-approvals-089 · 124)"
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
        "$ref": "#/components/schemas/ApprovalItemKind"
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
      },
      "why": {
        "type": "string",
        "description": "분류 사용 중지의 사유(domain-groups 조각 ApprovalClassRetire) — 그 밖의 항목에는 없다"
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
      },
      "stepAt": {
        "type": "string",
        "format": "date-time",
        "description": "지금 단계에 들어온 시각 — 앞 단계의 마지막 승인(실행 취소한 결정 제외), 첫 단계면 신청 시각. 진행 중 문서(da · biz · final)에만 있다. 머문 일 · 기한 넘김을 이 값부터 센다(목업 app.js docAge 2705줄 · rules stepEnteredAt — 결재 집계와 같은 기준, TP4107-01 · D-139). 선택 칸"
      },
      "n": {
        "type": "integer",
        "minimum": 0,
        "description": "건수(목록 ‘건수’ 열 — 목업 approvals.html 272줄 d.n, BH-approvals-023). 사전 문서 = 신청 항목 수(항목별 반려 포함). 모델 문서 = 제출 모델의 엔터티 수(목업 model.html 1524줄 n: E.length — 제출 사본에서 센다, 지운 엔터티 제외. 제출 사본이 없는 옛 문서는 0). 변경 수는 diffCount를 쓴다(TPG6F15-06). 선택 칸(T-P2-G6F15)"
      },
      "batch": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ApprovalBatchRef"
          },
          {
            "type": "null"
          }
        ],
        "description": "엑셀 일괄 문서면 묶음(선택 칸 — 없거나 null이면 바구니 문서)"
      },
      "common": {
        "oneOf": [{ "$ref": "#/components/schemas/ApprovalCommon" }, { "type": "null" }],
        "description": "공통표준 신청 문서면 묶음 · 판 · 반영 상태(T-P3-601). 다른 문서는 없거나 null"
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
    "description": "결재 문서 상세 — ApprovalSummary의 칸 전부 + 상세 칸(why · cc · items · history · actions) + 모델 문서 칸(ver ~ diffCount) + stepApprovers를 한 객체에 평평하게 둔다(TP2602a2-02: allOf로 ApprovalSummary(additionalProperties false)를 합치면 상세 칸이 거부돼 평평한 한 스키마로 바꿈 — 요약 칸을 바꾸면 여기도 같이 바꾼다, 계약 시험이 두 칸 목록을 대조). T-P2-G6F15 선택 칸: n · approveBlock · impact · warnAtSubmit · recheck · rulesVerAtSubmit.",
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
      "stepAt": {
        "type": "string",
        "format": "date-time",
        "description": "지금 단계에 들어온 시각 — 앞 단계의 마지막 승인(실행 취소한 결정 제외), 첫 단계면 신청 시각. 진행 중 문서(da · biz · final)에만 있다. 머문 일 · 기한 넘김을 이 값부터 센다(목업 app.js docAge 2705줄 · rules stepEnteredAt — 결재 집계와 같은 기준, TP4107-01 · D-139). 선택 칸"
      },
      "n": {
        "type": "integer",
        "minimum": 0,
        "description": "건수(목록 ‘건수’ 열 — 목업 approvals.html 272줄 d.n, BH-approvals-023). 사전 문서 = 신청 항목 수(항목별 반려 포함). 모델 문서 = 제출 모델의 엔터티 수(목업 model.html 1524줄 n: E.length — 제출 사본에서 센다, 지운 엔터티 제외. 제출 사본이 없는 옛 문서는 0). 변경 수는 diffCount를 쓴다(TPG6F15-06). 선택 칸(T-P2-G6F15)"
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
      },
      "approveBlock": {
        "type": "string",
        "enum": [
          "self",
          "no_final"
        ],
        "description": "자기 승인 조건 때문에 승인 버튼이 막힌 이유 — 화면이 결재 정책(settings)을 읽지 않고 문구를 가른다(BH-approvals-108). 값을 주는 조건은 넷 모두다(TPG6F15-04 — @neodb/rules apprTransition 판정 순서 그대로: 진행 상태 → 단계 → 행위자 권한 → 자기 승인 조건): ① 진행 중 문서(step이 da · biz · final) ② 지금 단계가 da ③ 호출자에게 그 단계 승인 권한이 있다(appr.da — 범위 · 계정 상태 포함) ④ 내 신청(req = 호출자)이고, 자기 승인 조건 하나 때문에만 actions.approve가 false다. 값: self = 자기 승인 비허용 정책(org.selfAppr = false), no_final = 자기 승인은 허용(org.selfAppr = true)인데 @neodb/rules selfApprovalHasFinal(ctx, doc, 호출자) === false(TPG6F15-R1-01). 풀어 쓰면 — 업무 검토(biz) 단계가 없을 때: 신청자가 아닌 최종 승인자가 한 명도 없다. 업무 검토(biz) 단계가 있을 때: ‘신청자가 아닌 업무 검토자 → 신청자도 그 업무 검토자도 아닌 최종 승인자’ 조합이 하나도 없다 — 최종 승인자가 있어도 적격 업무 검토자가 없으면, 또는 남는 최종 승인자가 그 업무 검토자뿐이면 false다(F7-07 — 업무 검토 · 최종이 서로 다른 사람으로 끝까지). 서버는 ‘최종 승인자 유무’만 따로 계산하지 않고 이 함수의 결과를 그대로 쓴다(승인 전이 apprTransition이 같은 함수로 403을 낸다 — 버튼 흐림과 실제 거부가 어긋나지 않게). 화면 문구는 두 경우 모두 ‘자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요’(목업 approvals.html 904줄). 그 밖에는 칸을 내지 않는다 — 승인 권한이 없는 신청자 · 끝난 문서 · 다른 단계(biz · final) · 남의 신청 · 승인할 수 있는 경우(actions.approve = true) 모두. 정책 · 최종 승인자 유무가 드러나지 않게 하기 위해서다. 값 목록 = @neodb/domain APPR_APPROVE_BLOCKS. 선택 칸(T-P2-G6F15)"
      },
      "impact": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalImpactItem"
        },
        "description": "사전 문서: ‘영향’ 탭 — 항목별 사용처 · 기대는 항목 · 주의(신청 순서, 항목이 있는 사전 문서만 — BH-approvals-053 · 087 · 088). 모델 문서에는 없다. 선택 칸(T-P2-G6F15)"
      },
      "warnAtSubmit": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalWarnAtSubmit"
        },
        "description": "사전 문서: 신청 시점 경고(BH-dictionary-197 — 경고가 있던 항목만, 없으면 빈 배열). 모델 문서에는 없다. 선택 칸(T-P2-G6F15)"
      },
      "recheck": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ApprovalRecheckDict"
          },
          {
            "$ref": "#/components/schemas/ApprovalRecheckModelDoc"
          }
        ],
        "description": "결재자가 읽는 검사 결과(검사 결과 탭 · 머리 ‘검사 실패 n건 / 검사 통과’ — BH-approvals-046 · 047 · 086 · 165) — 읽는 때에 서버가 다시 돌린 조회용 계산값이다(이력 · 상태를 바꾸지 않는다). 문서를 볼 수 있는 사람이면 읽는다(상세 열람 규칙 그대로) — dict.request가 없는 최종 승인자도. 칸을 낼 때는 문서 유형에 맞는 하나가 반드시 있다: 사전 문서 = ApprovalRecheckDict(items), 모델 문서 = ApprovalRecheckModelDoc(model) — 둘을 함께 싣거나 둘 다 없이 rulesVer만 싣지 않는다. 문서 type이 dict(사전 신청)면 ApprovalRecheckDict, model이면 ApprovalRecheckModelDoc만 낸다 — 종류와 다른 갈래를 내지 않는다(스키마의 oneOf는 갈래의 모양만 가른다 — 문서 type과의 짝은 이 문장이 정한다, TPG6F15-R1-03). 기준(TPG6F15-05): 조회 = 오늘 검수 기준 판(rulesVer — 목업 462 ~ 468줄 ‘제출 모델 재검사 (현재 vB)’, BH-approvals-086). 승인 = 제출 사본의 검수 기준 판(model.snapshots.check_ver)으로 다시 검사한다 — 모델 문서의 승인 재검사는 신청 때 판으로 고정돼 있어, 두 판이 다르면(rulesVerAtSubmit ≠ recheck.rulesVer) 이 조회 결과와 승인 때 결과가 다를 수 있다. 화면은 그때 ‘신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다’를 보인다. 사전 문서의 승인 재검사는 승인하는 때의 사전 · 검수 기준으로 한다. recheck 칸을 내지 않는다: 끝난 문서(done · rejected · withdrawn — 목업 469줄, 끝난 문서는 반영 결과를 보인다) · 제출 사본이 없는 옛 모델 문서(snapshotLegacy = true — 다시 계산할 원본이 없다. 승인 재검사도 건너뛴다) · 항목이 없는 사전 문서. 선택 칸(T-P2-G6F15)"
      },
      "rulesVerAtSubmit": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "신청 시점 검수 기준 판(‘검수 기준: 신청 시점 vA · 현재 vB’ — BH-approvals-081 · 086). 모델 문서 = 제출 사본의 판(model.snapshots.check_ver — check.rulesVer와 같은 값, 0009 이전 문서는 null). 사전 문서 = 신청 때 저장한 검수 기준 판(appr.documents.check_ver — 0022, 신청 · 엑셀 일괄 · 공통표준 신청이 그때의 검사 정책 판을 남긴다). 사전 문서도 늘 싣는다: 판을 남기지 않은 문서(0022 이전에 신청한 사전 문서)는 null — 화면 ‘신청 시점 기록 없음’. 두 종류 모두 recheck.rulesVer(오늘 판)와 다르면 ‘신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다’ + ‘무엇이 바뀌었나’(rules.html?from=vA). 선택 칸(T-P2-G6F15 · 사전 문서 T-P4-001 · F-842 · F-938)"
      },
      "batch": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ApprovalBatchRef"
          },
          {
            "type": "null"
          }
        ],
        "description": "엑셀 일괄 문서면 묶음(선택 칸 — 없거나 null이면 바구니 문서)"
      },
      "common": {
        "oneOf": [{ "$ref": "#/components/schemas/ApprovalCommon" }, { "type": "null" }],
        "description": "공통표준 신청 문서면 묶음 · 판 · 반영 상태(T-P3-601). 다른 문서는 없거나 null"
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
      },
      "handledAny": {
        "type": "boolean",
        "description": "호출자가 작성자(who)인 결재 이력 행이 하나라도 있는지 — 빈 대기함 문구 갈래: true면 ‘처리할 결재를 모두 마쳤습니다’ + ‘내 신청 보기’, 아니면 ‘지금 처리할 결재가 없습니다’(목업 approvals.html 273줄 d.hist.some(h => h.who === ME.name), BH-approvals-027). 세는 act = @neodb/domain APPR_PART_ACTS: approve · reject · reject_items · withdraw · recheck_fail(목업이 d.hist에 쌓는 행 — 895 ~ 899 · 945줄). 세지 않는다: submit · comment(서버가 이력 표에 함께 저장하지만 목업 d.hist의 처리 행이 아니다) · 서버 이력(attach_final · biz_unassigned · final_unassigned). 대리 처리는 실제 처리한 사람(who) 기준. 쪽 · 필터 · box와 상관없이 같은 값(TPG6F15-07). 선택 칸(T-P2-G6F15)"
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
        "anyOf": [
          {
            "$ref": "#/components/schemas/DictAfterWord"
          },
          {
            "$ref": "#/components/schemas/DictAfterDomain"
          },
          {
            "$ref": "#/components/schemas/DictAfterTerm"
          },
          {
            "$ref": "#/components/schemas/DictAfterEntityTerm"
          },
          {
            "$ref": "#/components/schemas/DictAfterCode"
          }
        ],
        "description": "신청 값(영문명 · 설명 · 이음동의어 · 금칙어 · 타입 등 — 신청 검사가 본다, 키 = 사전 상세와 같은 camelCase). 반영 칸 표 = @neodb/rules DICT_AFTER_FIELDS(신청 검사 · 반영이 같은 표 — 표에 없는 키는 반영하지 않는다), 칸 형식 = dictAfterProblems(정수 칸은 0 ~ 2147483647 — F-402). 적용 범위(BH-dictionary-069 · 105 · 118, D-073 · F-693 · F-801): 다섯 종류 모두(단어 · 용어 · 엔터티 용어 · 도메인 · 코드) scope(common | system) · targetSystem(시스템 코드 — system이면 필수, common이면 null)을 싣는다 — 각 표의 scope · target_system(0022)에 반영된다. 최종 값 = @neodb/rules finalDictScope(빈 값 → 신규 common · 변경은 원본), 판정 = dictScopeProblems(신청 · 반영 같은 함수 — F-414). 도메인은 groupId · classId(도메인 그룹 · 분류 id — F-398)도 반영 칸이다. 종류별 칸 · 형식(F-387 · T-P3-004): kind에 맞는 DictAfter* 스키마(allOf if/then — 다른 종류의 칸은 그 종류에서 보지 않는다)."
      }
    },
    "allOf": [
      {
        "if": {
          "properties": {
            "kind": {
              "const": "word"
            }
          },
          "required": [
            "kind"
          ]
        },
        "then": {
          "properties": {
            "after": {
              "$ref": "#/components/schemas/DictAfterWord"
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "domain"
            }
          },
          "required": [
            "kind"
          ]
        },
        "then": {
          "properties": {
            "after": {
              "$ref": "#/components/schemas/DictAfterDomain"
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "term"
            }
          },
          "required": [
            "kind"
          ]
        },
        "then": {
          "properties": {
            "after": {
              "$ref": "#/components/schemas/DictAfterTerm"
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "entity-term"
            }
          },
          "required": [
            "kind"
          ]
        },
        "then": {
          "properties": {
            "after": {
              "$ref": "#/components/schemas/DictAfterEntityTerm"
            }
          }
        }
      },
      {
        "if": {
          "properties": {
            "kind": {
              "const": "code"
            }
          },
          "required": [
            "kind"
          ]
        },
        "then": {
          "properties": {
            "after": {
              "$ref": "#/components/schemas/DictAfterCode"
            }
          }
        }
      }
    ]
  },
  "ApprovalClassItem": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/ApprovalClassAdd"
      },
      {
        "$ref": "#/components/schemas/ApprovalClassChange"
      },
      {
        "$ref": "#/components/schemas/ApprovalClassRetire"
      }
    ],
    "description": "분류 신청(domain-groups 조각) — 사전 신청의 항목 종류 class. 추가는 네 칸 모두, 변경은 바뀐 칸만, 사용 중지는 사유. 서버가 rules classProblems로 다시 검사한다(신청 · 승인 직전)"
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
      },
      "area": {
        "type": "string",
        "format": "uuid",
        "description": "선택 칸(T-P2-G6F18 · F-729 · BH-approvals-163) — 표준 맞추기(standardize.html)에서 낸 용어 신청의 업무 영역. 저장하면 문서 area가 되고 완료 뒤 신청자 띠 [표준 맞추기에서 반영](standardize.html?area=)이 이 값을 쓴다. 없으면(사전 화면 · 엑셀 일괄) 영역 없는 사전 신청 — 지금과 같다. 서버는 신청자가 그 영역을 볼 수 있는지(model.view + 열람 범위 §13.2) 다시 판정한다: 없는 영역 · 범위 밖 영역 · 사용 중지 영역은 같은 400 VALIDATION_FORMAT(field area) — 영역 존재를 드러내지 않고 새 오류 코드를 만들지 않는다. 사전 문서의 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)은 area와 상관없다(사전 = 기관 전체, areas 절은 모델 문서만)"
      },
      "candLinks": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "candId",
            "itemKey"
          ],
          "properties": {
            "candId": {
              "type": "string",
              "format": "uuid"
            },
            "itemKey": {
              "type": "string",
              "minLength": 1,
              "maxLength": 64
            }
          }
        },
        "maxItems": 100,
        "description": "이 신청으로 전환하는 후보(/dictionary?cand= — BH-dictionary-200). 신청과 같은 트랜잭션에서 후보를 항목에 잇는다. 후보 전환은 후보 처리라 비어 있지 않으면 서버가 approvalsCreate의 dict.request에 더해 cand.decide를 다시 검사한다(rules candLinksAllowed — 임시 비밀번호 막음 포함, D-109 1). 아니면 403 FORBIDDEN이고 신청도 만들지 않는다. cand.decide가 없는 사람(모델러)이 ?cand=로 열면 폼만 채워지고, 화면은 candLinks를 빼고 연결 없이 보통 신청을 낸다. 후보가 대기가 아니면 409 CONFLICT_STATE(detail { reason: cand, candId }), 항목이 같은 종류 · 같은 이름의 추가가 아니면(rules candLinkable) 400 VALIDATION_FORMAT(field candLinks) — 화면은 이름을 바꾼 항목의 링크를 빼고 보낸다",
        "x-perm": "cand.decide",
        "x-errors": [
          "FORBIDDEN",
          "CONFLICT_STATE",
          "VALIDATION_FORMAT"
        ]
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
      },
      "opId": {
        "type": "string",
        "format": "uuid",
        "description": "처리 id(선택 · TP3004-R1-02) — 반려 표시와 승인을 한 번의 처리로 할 때 화면이 그 처리마다 새 UUID 하나를 만들어 항목별 반려(reject-items)와 승인(approve) 두 요청에 같은 값을 보낸다. 서버는 승인(approve) 이력 행 op_id에 그대로 남긴다(없으면 NULL). 실행 취소는 되돌릴 승인보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items만 함께 되돌린다(@neodb/rules apprUndoWithItems — 결정은 이력 행 id로 찾는다 · TP3004-R3-01) — 따로 끝낸 반려(opId 없음 · 다름)는 유지. 반려 표시 없는 승인 · 단독 항목별 반려는 보내지 않는다. 한 결정에 한 번(TP3004-R2-01) — 같은 문서에서 이미 결정(승인 · 반려) 이력 행이 쓴 처리 id로 승인 · 항목별 반려를 요청하면 409 CONFLICT_STATE(detail.reason OP_ID_USED · 문구 @neodb/domain APPR_OP_ID_USED_MSG — 결정 행은 DB 0026 부분 유일 색인 doc_history_op_uq(doc_id, op_id)가 한 번 더 막는다 · 23505). 다음 처리는 새 UUID를 만든다(승인이 실패해 같은 처리를 다시 보낼 때는 아직 결정 행이 쓰지 않았으니 같은 값). uuid 형식이 아니면 400 VALIDATION_FORMAT(field opId)."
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
      },
      "opId": {
        "type": "string",
        "format": "uuid",
        "description": "처리 id(선택 · TP3004-R1-02) — 반려 표시와 승인을 한 번의 처리로 할 때 화면이 그 처리마다 새 UUID 하나를 만들어 항목별 반려(reject-items)와 승인(approve) 두 요청에 같은 값을 보낸다. 서버는 항목별 반려(reject_items) 이력 행 op_id에 그대로 남긴다(없으면 NULL). 실행 취소는 되돌릴 승인보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items만 함께 되돌린다(@neodb/rules apprUndoWithItems — 결정은 이력 행 id로 찾는다 · TP3004-R3-01) — 따로 끝낸 반려(opId 없음 · 다름)는 유지. 반려 표시 없는 승인 · 단독 항목별 반려는 보내지 않는다. 한 결정에 한 번(TP3004-R2-01) — 같은 문서에서 이미 결정(승인 · 반려) 이력 행이 쓴 처리 id로 승인 · 항목별 반려를 요청하면 409 CONFLICT_STATE(detail.reason OP_ID_USED · 문구 @neodb/domain APPR_OP_ID_USED_MSG — 결정 행은 DB 0026 부분 유일 색인 doc_history_op_uq(doc_id, op_id)가 한 번 더 막는다 · 23505). 다음 처리는 새 UUID를 만든다(승인이 실패해 같은 처리를 다시 보낼 때는 아직 결정 행이 쓰지 않았으니 같은 값). uuid 형식이 아니면 400 VALIDATION_FORMAT(field opId)."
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
    "description": "신청 시점 모델 검증(R2-10 · approvals.html 463 ~ 467줄 d.check) — rulesVer = 그 신청 사본의 검수 기준 판(model.snapshots.check_ver). 묶음별 수(T-P2-G6F18 · BH-model-535 — model.html 1524줄 check = modelCheck(copy)를 grp마다 { block, warn }): struct(구조) · std(표준) · name(이름 · 설명) · sync(논리 · 물리 동기화) — 이름은 @neodb/domain MODEL_CHECK_GROUPS(rules modelCheck items의 grp). 선택 칸 — 넷 다 있거나(새 기록) 넷 다 없다(옛 기록 — 화면은 묶음 표시 없이 전체 수만). 있으면 묶음 합 = block · warn. 묶음 칸이 일부만 · 모양 틀림 · 합 불일치면 domain parseApprovalModelSubmitMeta가 **묶음 칸만 빼고** 나머지(block · warn · rulesVer · 준수율 등)는 그대로 싣는다(F-734 ① · TPG6F18-02 — 화면은 옛 기록처럼 묶음 없이 전체 수만)",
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
      },
      "struct": {
        "$ref": "#/components/schemas/ApprovalModelCheckCount"
      },
      "std": {
        "$ref": "#/components/schemas/ApprovalModelCheckCount"
      },
      "name": {
        "$ref": "#/components/schemas/ApprovalModelCheckCount"
      },
      "sync": {
        "$ref": "#/components/schemas/ApprovalModelCheckCount"
      }
    },
    "dependentRequired": {
      "struct": [
        "std",
        "name",
        "sync"
      ],
      "std": [
        "struct",
        "name",
        "sync"
      ],
      "name": [
        "struct",
        "std",
        "sync"
      ],
      "sync": [
        "struct",
        "std",
        "name"
      ]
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
  },
  "ApprovalImpactItem": {
    "type": "object",
    "required": [
      "key",
      "isNew",
      "use",
      "deps",
      "warn"
    ],
    "additionalProperties": false,
    "description": "사전 문서 ‘영향’ 탭의 항목 한 줄(목업 approvals.html 481 ~ 497줄 impactOf · 499 ~ 510줄 impact) — 읽을 때의 사전 · 작업 모델 기준 계산값(저장하지 않는다)",
    "properties": {
      "key": {
        "type": "string",
        "description": "문서 안 항목 키(ApprovalItem.key)"
      },
      "isNew": {
        "type": "boolean",
        "description": "새로 추가하는 항목(지금 사전에 없음) — ‘신규 — 사용하는 모델 컬럼 0곳’"
      },
      "use": {
        "type": "integer",
        "minimum": 0,
        "description": "이 항목을 쓰는 모델 컬럼 수(‘사용하는 모델 컬럼 n곳’) — 호출자가 볼 수 있는 영역(시스템)의 컬럼만 센다. 조회 범위 밖 영역의 컬럼은 세지 않는다(설계 §13.2 — 집계에도 열람 필터: 수만으로도 범위 밖 모델의 존재 · 크기가 드러나므로). 그래서 사람마다 값이 다를 수 있다. 신규 항목은 0"
      },
      "deps": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "이 항목에 기대는 사전 항목 이름 — 단어 = 이 단어를 쓰는 용어 · 엔터티 용어, 도메인 = 이 도메인을 쓰는 용어, 그 밖은 빈 배열. 같은 신청 안의 항목이면 이름 뒤에 ‘ (이 신청)’을 붙인다(목업 487 ~ 489줄). 화면은 6개까지 보이고 ‘외 n건’"
      },
      "warn": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "주의 문구(화면은 받은 글을 그대로 보인다 — 목업 490 ~ 494줄): ‘허용 값이 바뀜 — 기존 데이터 위반 가능. 반영 전 운영 데이터 점검 필요’ · ‘이름·약어·규격이 바뀜 — 사용처 다시 판정 필요’ · ‘{사용 중지|삭제} 대상인데 아직 쓰는 곳이 있음’ · 용어 삭제의 연결 끊김 안내(FB-4) 문구에 들어가는 건수도 use와 같은 규칙이다(설계 §13.2 — 집계에도 열람 필터, TPG6F15-02): 용어 · 엔터티 용어 삭제의 ‘삭제되면 작업본 {n}곳 · 결재 중 {n}건 · 확정본 {n}버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)’(목업 approvals.html 494줄 · app.js 685 ~ 689줄 termImpact)에서 작업본 = 호출자가 볼 수 있는 영역(시스템)의 컬럼만, 결재 중 = 호출자가 볼 수 있는(@neodb/rules canUserSeeDoc) 모델 문서만, 확정본 = 호출자가 볼 수 있는 영역의 버전만 센다 — 범위 밖 영역 · 문서는 세지 않는다. ‘아직 쓰는 곳이 있음’ · ‘사용처 다시 판정 필요’ 경고를 낼지도 이 걸러진 수(use · deps)로 정한다(범위 밖에만 쓰는 곳이 있으면 경고를 내지 않는다 — 경고 유무로 범위 밖 사용이 드러나지 않게)."
      }
    }
  },
  "ApprovalWarnAtSubmit": {
    "type": "object",
    "required": [
      "key",
      "name",
      "problems"
    ],
    "additionalProperties": false,
    "description": "신청 시점 경고 한 항목(목업 dictionary.html createDoc warnAtSubmit [{ name, problems }], BH-dictionary-197) — 막음 없이 통과한 항목의 경고 문구. 신청 때 문서에 굳힌 기록이라 반려된 항목도 그대로 남는다",
    "properties": {
      "key": {
        "type": "string",
        "description": "문서 안 항목 키(ApprovalItem.key)"
      },
      "name": {
        "type": "string",
        "description": "항목 이름(신청 때 값)"
      },
      "problems": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "경고 문구"
      }
    }
  },
  "ApprovalCheckProblem": {
    "type": "object",
    "required": [
      "f",
      "msg",
      "lvl"
    ],
    "additionalProperties": false,
    "description": "@neodb/domain CheckProblem — 신청 검사(rules checkItem) 결과 한 줄. 신청 · 승인 재검사가 쓰는 것과 같은 모양",
    "properties": {
      "f": {
        "type": "string",
        "description": "칸(name · abbr · …)"
      },
      "msg": {
        "type": "string",
        "description": "문구 — 다른 진행 중 신청을 가리키는 문구는 호출자가 그 문서를 볼 수 있을 때만 신청번호를 싣는다(볼 수 없는 문서는 번호 없는 문구)"
      },
      "lvl": {
        "type": "string",
        "enum": [
          "block",
          "warn"
        ],
        "description": "막음(승인 재검사 실패) · 경고"
      },
      "rule": {
        "type": "string",
        "description": "규칙 id — 예 word.abbr.max · naming.compose(필드 규칙 · 명명 규칙에서 나온 줄만)"
      },
      "k": {
        "type": "string",
        "description": "필드 규칙의 종류"
      },
      "field": {
        "type": "string",
        "description": "필드 규칙의 칸"
      },
      "ver": {
        "type": "integer",
        "description": "검수 기준 판"
      }
    }
  },
  "ApprovalRecheckItem": {
    "type": "object",
    "required": [
      "key",
      "problems"
    ],
    "additionalProperties": false,
    "description": "사전 문서 재검사 — 항목 하나의 문제 전부(막음 · 경고). 문제가 없으면 빈 배열(‘통과’). 항목별 반려된 항목은 싣지 않는다(목업 checkDictDoc — 반려 항목은 건너뜀) 문제 문구가 다른 진행 중 신청을 가리킬 때(같은 이름을 먼저 올린 신청 — rules checkItem ‘{신청번호}에서 같은 이름을 신청 중’)는 그 다른 문서에 호출자 기준 열람 판정(@neodb/rules canUserSeeDoc과 같은 판정)을 적용한다: 볼 수 있으면 번호 있는 문구, 볼 수 없으면 신청번호를 싣지 않는다 — 번호 없는 문구 ‘같은 이름으로 다른 신청이 진행 중입니다’(검사 문맥 GET /dictionary/check-context의 볼 수 없는 문서 규칙과 같다 — 설계 §13.2, TPG6F15-03). 막음 여부(lvl)는 번호를 가려도 그대로다. 그래서 같은 문서라도 읽는 사람에 따라 문구가 다를 수 있다.",
    "properties": {
      "key": {
        "type": "string",
        "description": "문서 안 항목 키(ApprovalItem.key)"
      },
      "problems": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalCheckProblem"
        }
      }
    }
  },
  "ApprovalRecheckCount": {
    "type": "object",
    "required": [
      "block",
      "warn"
    ],
    "additionalProperties": false,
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
  "ApprovalRecheckModelRow": {
    "type": "object",
    "required": [
      "grp",
      "code",
      "lvl",
      "e",
      "en",
      "ai",
      "a",
      "msg"
    ],
    "additionalProperties": false,
    "description": "@neodb/domain ModelCheckItem — rules modelCheck 결과 한 줄(목업 modelCheck item)",
    "properties": {
      "grp": {
        "type": "string",
        "enum": [
          "std",
          "name",
          "struct",
          "sync"
        ],
        "description": "묶음 — 표준 · 정의(이름) · 구조 · 논리/물리 동기화"
      },
      "code": {
        "type": "string"
      },
      "lvl": {
        "type": "string",
        "enum": [
          "block",
          "warn"
        ]
      },
      "e": {
        "type": [
          "string",
          "null"
        ],
        "description": "엔터티 id"
      },
      "en": {
        "type": [
          "string",
          "null"
        ],
        "description": "엔터티 이름"
      },
      "ai": {
        "type": [
          "string",
          "null"
        ],
        "description": "속성 id"
      },
      "a": {
        "type": [
          "string",
          "null"
        ],
        "description": "속성 이름"
      },
      "msg": {
        "type": "string"
      },
      "sync": {
        "type": "string",
        "description": "sync 항목: 미동기화 키"
      },
      "rel": {
        "type": "string",
        "description": "관계 항목: 관계 id"
      }
    }
  },
  "ApprovalRecheckModel": {
    "type": "object",
    "required": [
      "block",
      "warn",
      "groups"
    ],
    "additionalProperties": false,
    "description": "모델 문서 재검사 — 제출 사본(지금 작업 중인 모델이 아님)을 오늘 검수 기준으로 rules modelCheck에 넣은 결과(@neodb/domain ModelCheckBlockedDetail에 묶음별 수를 더한 모양). 제출 사본에 없는 지운 항목은 보지 않는다(BH-approvals-165). 목업 approvals.html 462 ~ 468줄 ‘제출 모델 재검사’ 열",
    "properties": {
      "block": {
        "type": "integer",
        "minimum": 0,
        "description": "막음 수(0이면 ‘통과’)"
      },
      "warn": {
        "type": "integer",
        "minimum": 0,
        "description": "경고 수(0이면 ‘없음’)"
      },
      "groups": {
        "type": "object",
        "required": [
          "std",
          "name",
          "struct",
          "sync"
        ],
        "additionalProperties": false,
        "description": "묶음별 막음 · 경고 수(목업 547줄 MC_GRP — 구조 · 표준 · 정의 · 논리 · 물리 동기화 ‘막음’ 행). 키 = @neodb/domain MODEL_CHECK_GROUPS",
        "properties": {
          "std": {
            "$ref": "#/components/schemas/ApprovalRecheckCount"
          },
          "name": {
            "$ref": "#/components/schemas/ApprovalRecheckCount"
          },
          "struct": {
            "$ref": "#/components/schemas/ApprovalRecheckCount"
          },
          "sync": {
            "$ref": "#/components/schemas/ApprovalRecheckCount"
          }
        }
      },
      "rows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalRecheckModelRow"
        },
        "description": "문제 줄(선택 — 서버가 줄 수를 줄이거나 뺄 수 있다. 수는 block · warn · groups가 기준)"
      },
      "stdJudged": {
        "type": "boolean",
        "description": "표준 판정(std 묶음)을 했는가 — false면 std 항목 0건(공용 판정 없음 — 화면 ‘미준수 (조합 가능·미등록)’ 갈래)"
      },
      "syncBasis": {
        "type": "string",
        "enum": [
          "phys",
          "none"
        ],
        "description": "동기화 묶음 기준 — none이면 sync 항목을 만들지 않았다"
      }
    }
  },
  "ApprovalRecheckDict": {
    "type": "object",
    "required": [
      "rulesVer",
      "items"
    ],
    "additionalProperties": false,
    "description": "사전 문서의 조회 재검사 — 항목별 문제(신청 순서, 항목별 반려된 항목 제외)",
    "properties": {
      "rulesVer": {
        "type": "integer",
        "minimum": 1,
        "description": "이 조회 재검사에 쓴 오늘의 검수 기준 판(‘현재 vB’ — 목업 approvals.html 464 · 472줄)"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalRecheckItem"
        },
        "description": "사전 문서: 항목별 문제(신청 순서)"
      }
    }
  },
  "ApprovalRecheckModelDoc": {
    "type": "object",
    "required": [
      "rulesVer",
      "model"
    ],
    "additionalProperties": false,
    "description": "모델 문서의 조회 재검사 — 제출 사본을 오늘 검수 기준 판으로 다시 검사한 막음 · 경고 수",
    "properties": {
      "rulesVer": {
        "type": "integer",
        "minimum": 1,
        "description": "이 조회 재검사에 쓴 오늘의 검수 기준 판(‘현재 vB’ — 목업 approvals.html 464 · 472줄)"
      },
      "model": {
        "$ref": "#/components/schemas/ApprovalRecheckModel"
      }
    }
  },
  "ApprovalCommentBody": {
    "type": "object",
    "required": [
      "text"
    ],
    "additionalProperties": false,
    "properties": {
      "text": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200,
        "pattern": "\\S",
        "description": "의견(1 ~ 200자 — 목업 approvals.html 732줄 maxlength 200). 서버는 앞뒤 공백을 뺀 글을 저장한다 — 공백만이면 빈 값(400 VALIDATION_REQUIRED_INPUT · field text). 판정 = @neodb/domain apprCommentText"
      }
    }
  },
  "ApprovalModelCheckCount": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "block",
      "warn"
    ],
    "description": "묶음 하나의 신청 시점 수 — 막음 · 경고",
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
  "ApprovalItemKind": {
    "type": "string",
    "enum": ["word", "domain", "term", "entity-term", "code", "class"],
    "description": "결재 · 변경 내역 항목의 종류(domain APPR_ITEM_KINDS) — 사전 다섯 종류 + 도메인 분류. 사전 검색 · 상세의 DictKind는 그대로 다섯"
  },
  "ApprovalCommon": {
    "type": "object",
    "additionalProperties": false,
    "required": ["batchId", "no", "ver", "round", "apply"],
    "properties": {
      "batchId": { "type": "string", "format": "uuid" },
      "no": { "type": "string" },
      "ver": { "type": "string" },
      "round": { "type": "integer" },
      "apply": { "$ref": "#/components/schemas/CommonApply" }
    }
  },
  "ApprovalBatchRef": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "no",
      "part",
      "kind",
      "fileName",
      "sub"
    ],
    "description": "엑셀 일괄 문서(T-P3-101 · appr.documents.batch_id) — 결재함 표시 · 업로드 이력 연결 · 행 숫자(domain DictBatchDocSub — 결과 화면 · 알림과 같은 값). 바구니 문서는 batch 칸이 null",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "no": {
        "type": "string",
        "pattern": "^UP-\\d{4}-\\d{4,}$"
      },
      "part": {
        "type": "integer",
        "minimum": 0
      },
      "kind": {
        "type": "string",
        "enum": [
          "word",
          "domain",
          "term",
          "code"
        ]
      },
      "fileName": {
        "type": [
          "string",
          "null"
        ],
        "description": "원본 파일 이름 — 올린 사람 · excel.viewall(DA)에게만, 그 밖에는 null(T-P3-052)"
      },
      "baselineId": {
        "type": [
          "string",
          "null"
        ],
        "description": "선택 칸(T-P3-052 · BH-approvals-075) — 올린 편집용 파일의 기준본 번호(BL-…). 기준본 없이 올렸으면 null(화면 ‘기준본 없음’)"
      },
      "sub": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "new",
          "chg",
          "pick",
          "conflict",
          "unuse",
          "hold",
          "ex"
        ],
        "properties": {
          "new": {
            "type": "integer",
            "minimum": 0
          },
          "chg": {
            "type": "integer",
            "minimum": 0
          },
          "pick": {
            "type": "integer",
            "minimum": 0
          },
          "conflict": {
            "type": "integer",
            "minimum": 0
          },
          "unuse": {
            "type": "integer",
            "minimum": 0
          },
          "hold": {
            "type": "integer",
            "minimum": 0
          },
          "ex": {
            "type": "integer",
            "minimum": 0
          }
        }
      }
    }
  },
  "ApprovalRecheckBody": {
    "type": "object",
    "required": [
      "exclude"
    ],
    "additionalProperties": false,
    "description": "반려 표시 재검사 요청(F-828) — 검사에서 뺄 항목 키(화면의 반려 · 반려 표시 항목)",
    "properties": {
      "exclude": {
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "uniqueItems": true,
        "maxItems": 1000,
        "description": "뺄 항목 키(ApprovalItem.key) — 빈 배열 = 반려되지 않은 항목 전부"
      }
    }
  },
  "DictAfterWord": {
    "type": "object",
    "additionalProperties": true,
    "description": "word 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['word'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).",
    "properties": {
      "eng": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "synonyms": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "forbidden": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "scope": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^\\s*(common|system)?\\s*$",
        "description": "적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ]
      },
      "isFormat": {
        "type": "boolean"
      },
      "entityWord": {
        "type": "boolean"
      },
      "entitySuffix": {
        "type": [
          "string",
          "null"
        ]
      },
      "dupReason": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": "string",
        "description": "변경: 바뀐 이름"
      },
      "abbr": {
        "type": "string",
        "description": "변경: 바뀐 영문약어"
      },
      "why": {
        "type": "string",
        "description": "미사용 · 삭제 사유 메모(반영 칸 아님)"
      }
    }
  },
  "DictAfterDomain": {
    "type": "object",
    "additionalProperties": true,
    "description": "domain 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['domain'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).",
    "properties": {
      "eng": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "synonyms": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "forbidden": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "scope": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^\\s*(common|system)?\\s*$",
        "description": "적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ]
      },
      "groupId": {
        "type": [
          "string",
          "null"
        ]
      },
      "classId": {
        "type": [
          "string",
          "null"
        ]
      },
      "dataType": {
        "type": "string"
      },
      "length": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "maximum": 2147483647
      },
      "scale": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "maximum": 2147483647
      },
      "unit": {
        "type": "string"
      },
      "allowed": {
        "type": "string"
      },
      "storeFmt": {
        "type": "string"
      },
      "showFmt": {
        "type": "string"
      },
      "personal": {
        "type": "boolean"
      },
      "protectLevel": {
        "type": [
          "string",
          "null"
        ]
      },
      "encrypted": {
        "type": "boolean"
      },
      "encryptMethod": {
        "type": [
          "string",
          "null"
        ]
      },
      "privacyKind": {
        "type": "string",
        "enum": [
          "none",
          "general",
          "unique",
          "sensitive"
        ],
        "description": "개인정보 구분(T-P3-801 · D-111, @neodb/domain PRIVACY_KINDS). @neodb/rules securityAfter가 옛 칸과 같이 만든다 — personal과 뜻이 어긋나면 400(dictAfterProblems)"
      },
      "privacyBasis": {
        "type": [
          "string",
          "null"
        ],
        "maxLength": 500,
        "description": "법정 근거 메모 — 구분이 없음이면 저장하지 않는다"
      },
      "name": {
        "type": "string",
        "description": "변경: 바뀐 이름"
      },
      "abbr": {
        "type": "string",
        "description": "변경: 바뀐 영문약어"
      },
      "why": {
        "type": "string",
        "description": "미사용 · 삭제 사유 메모(반영 칸 아님)"
      }
    }
  },
  "DictAfterTerm": {
    "type": "object",
    "additionalProperties": true,
    "description": "term 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['term'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).",
    "properties": {
      "eng": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "synonyms": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "forbidden": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "scope": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^\\s*(common|system)?\\s*$",
        "description": "적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ]
      },
      "allowed": {
        "type": "string"
      },
      "storeFmt": {
        "type": "string"
      },
      "showFmt": {
        "type": "string"
      },
      "name": {
        "type": "string",
        "description": "변경: 바뀐 이름"
      },
      "abbr": {
        "type": "string",
        "description": "변경: 바뀐 영문약어"
      },
      "why": {
        "type": "string",
        "description": "미사용 · 삭제 사유 메모(반영 칸 아님)"
      },
      "dom": {
        "type": "string",
        "description": "도메인 이름(참조 — 서버가 따로 푼다)"
      },
      "parts": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "DictAfterEntityTerm": {
    "type": "object",
    "additionalProperties": true,
    "description": "entity-term 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['entity-term'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).",
    "properties": {
      "eng": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "synonyms": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "forbidden": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "scope": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^\\s*(common|system)?\\s*$",
        "description": "적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": "string",
        "description": "변경: 바뀐 이름"
      },
      "abbr": {
        "type": "string",
        "description": "변경: 바뀐 영문약어"
      },
      "why": {
        "type": "string",
        "description": "미사용 · 삭제 사유 메모(반영 칸 아님)"
      },
      "parts": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "DictAfterCode": {
    "type": "object",
    "additionalProperties": true,
    "description": "code 신청 값(F-387 · T-P3-004) — 반영 칸 = @neodb/rules DICT_AFTER_FIELDS['code'](신청 검사 · 반영이 같은 표 · 같은 형식 dictAfterProblems). 표 밖 키는 반영하지 않는다(받아도 무시 — 옛 화면 호환으로 거부하지 않음).",
    "properties": {
      "eng": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "synonyms": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "forbidden": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "scope": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^\\s*(common|system)?\\s*$",
        "description": "적용 범위 — 'common' · 'system' · 빈 값 · null(최종 값 = @neodb/rules finalDictScope)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ]
      },
      "structure": {
        "type": "string",
        "enum": [
          "flat",
          "tree"
        ]
      },
      "codeType": {
        "type": "string"
      },
      "orgName": {
        "type": "string"
      },
      "allowedRaw": {
        "type": "string"
      },
      "name": {
        "type": "string",
        "description": "변경: 바뀐 이름"
      },
      "abbr": {
        "type": "string",
        "description": "변경: 바뀐 영문약어"
      },
      "why": {
        "type": "string",
        "description": "미사용 · 삭제 사유 메모(반영 칸 아님)"
      },
      "ownType": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "CHAR",
          "VARCHAR",
          "NUMERIC",
          null
        ],
        "description": "코드의 자체 규격(MD-30 · 0033) — 도메인(dom)을 고르지 않은 코드만. 타입 · 길이는 함께 있거나 함께 null. CHAR 길이 꼭 맞게 · VARCHAR 길이까지 · NUMERIC 숫자만. 변경 신청에서 도메인을 고르면 두 칸을 null로 함께 보낸다(빠뜨려도 서버가 비운다). 도메인도 자체 규격도 없는 신규 코드는 막는다"
      },
      "ownLength": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 4000
      },
      "values": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": true,
          "required": [
            "value",
            "meaning"
          ],
          "description": "코드값 한 줄(MD-31) — values는 목록 전체를 보낸다. 목록에서 빠진 값은 사용 중지, 하나라도 걸리면 신청 · 반영 전체를 막는다. 읽기 = @neodb/rules codeValuesFrom. 공통표준 코드값 보완(BH-std-common-014)도 항목의 모양은 같다 — { kind: code, op: change, itemId, itemVer, after: { values } }",
          "properties": {
            "value": {
              "type": "string",
              "description": "코드값 — 글자(앞자리 0 보존)"
            },
            "meaning": {
              "type": "string"
            },
            "sort": {
              "type": "integer",
              "minimum": 0,
              "maximum": 2147483647,
              "description": "없으면 목록 순서(1부터)"
            },
            "parentValue": {
              "type": [
                "string",
                "null"
              ],
              "description": "상위 코드값 — 같은 목록 안, 순환 금지"
            },
            "status": {
              "type": "string",
              "enum": [
                "active",
                "retired"
              ],
              "description": "retired = ‘(미사용)’. 없으면 active"
            },
            "validFrom": {
              "type": [
                "string",
                "null"
              ],
              "format": "date",
              "description": "유효 시작일 — 칸이 없으면 지금 값 그대로"
            },
            "validTo": {
              "type": [
                "string",
                "null"
              ],
              "format": "date",
              "description": "유효 종료일 — 칸이 없으면 지금 값 그대로"
            }
          }
        },
        "description": "코드값(참조 — 서버가 따로 푼다)"
      }
    }
  }
} as const;

export const APPROVALS_OPS = {
  "approvalsCreate": {
    "summary": "사전 신청(type=dict) — 항목 · 사유 1 ~ 1,000자 · 서버 재검사 · 항목 예약 · 결재선 스냅샷",
    "description": "서버가 rules 신청 검사를 다시 하고(MD-01 ~ 05 — 204), 항목을 의존 순서로 정렬(basketOrder — MD-14)해 dict.item_reservations에 예약한다(reservationKeys — 수정 = 항목 ID + 기대 버전, 신규 = 종류 · 정규화 이름 · 약어). 다른 진행 중 신청이 같은 항목을 예약했으면 409 CONFLICT_DUPLICATE(detail.items = 충돌 항목 키), 수정 항목의 버전이 기대와 다르면 409 CONFLICT_STALE_REVISION(detail.items). 같은 바구니(basket)가 진행 중이면 409 CONFLICT_DUPLICATE(field basket — documents_key_open_uq). 결재선은 lineFor로 계산해 문서에 스냅샷(단계 · 정책 판), 처리할 사람이 없는 단계가 있으면(lineGaps) 409 CONFLICT_STATE(detail.gaps). 문서 · 항목 · 예약 · 신청 이력 · 감사 · 알림 outbox를 한 트랜잭션. 모델 확정 신청은 modeling(T-P2-601)이 이 표에 type=model 문서를 만든다 — 이 operation은 사전만. 원본 열람(T-P3-055 · R-28): 변경 · 사용 중지 · 삭제가 ID로 가리킨 코드를 신청자가 볼 수 없으면(시스템 전용이고 그 시스템을 볼 수 없음) 사전 상세와 같은 404 NOT_FOUND — 예약 겹침 · 버전 검사보다 먼저, 이름 · 존재를 드러내지 않는다.",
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
    }
  },
  "approvalsList": {
    "summary": "결재함 목록 — box=queue(내 차례) · mine(내 신청) · cc(참조) · all(볼 수 있는 문서 전체)",
    "description": "모든 탭이 열람 범위(@neodb/rules docVisibility — canUserSeeDoc과 같은 답)로 거른다: 결재 중 = 신청자 · 결재선만, 끝난 문서 = 조회 범위(appr.viewall) · 참조자 · 참여자. 볼 수 없는 문서는 403이 아니라 목록에서 빠진다. queue = 지금 단계를 내가 처리할 수 있는 문서(canUserAct, 위임 포함). 사전 문서 = dict.view, 모델 문서 = model.view(둘 다 로그인한 활성 계정 — 실제 범위는 열람 판정). 결재 참여 판정(T-P2-G6F15 수정 1 · TPG6F15-01): act comment 행은 상세 · 목록의 결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다 — 참여로 세는 행은 @neodb/domain APPR_PART_ACTS(approve · reject · reject_items · withdraw · recheck_fail)뿐이다(신청 submit · 서버 이력 attach_final · biz_unassigned · final_unassigned도 세지 않는다). 서버는 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)에 넣는 이력(ApprovalDoc.hist)과 목록 SQL의 ‘이미 처리한 사람’ 조건을 이 묶음의 행으로만 만든다(목업: 의견은 d.comments에 따로 두고 열람 판정은 d.hist만 본다 — approvals.html 699 · 773줄, app.js 1679줄). 그래서 의견을 남긴 뒤 결재선 권한이 회수된 계정은, 다른 열람 근거(신청자 · 결재선 · 끝난 문서의 참조자 · appr.viewall)가 없을 때 목록(모든 box)에서 그 문서는 빠진다 — 다른 근거가 있으면 그 근거대로 보인다(TPG6F15-R1-02).",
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
    "description": "볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 문서 종류(사전 · 모델)마다 한 가지(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 403이면 ‘그 번호의 문서가 결재 중’이라는 사실이 드러나므로 쓰지 않는다. 볼 수는 있지만 처리할 수 없는 사람은 403 FORBIDDEN. actions는 apprTransition을 미리 돌린 결과(화면 버튼 — 서버는 실행 때 다시 판정). 모델 문서 칸(T-P2-602a2 · F-455 — 603 포트 ModelDocExtra 이름 그대로 평평한 선택 칸, 사전 문서에는 없음): ver · snapshotId · snapshotHash(sha256: 꼴) · snapshotLegacy는 appr.documents에서, 신청 시점 기록 check · rate · bad · exList · linkedReqs · diffCount는 appr.documents.submit_meta(0012 — 602가 신청 때 한 번 씀, 트리거로 불변)에서 @neodb/domain approvalModelFields로 펼친다. 신청 시점 기록은 **표시용**이다 — 승인 판정(§13.3)은 이 기록이 아니라 제출 사본을 원본(사전 · 검수 기준)으로 다시 계산한 재검사. 0012 이전 모델 문서는 기록 칸이 null(화면 ‘신청 시점 기록 없음’ — 086). linkedReqs의 docId · step은 연결 사전 신청 문서마다 이 열람자의 열람 판정(@neodb/rules canUserSeeDoc — 설계 §13.2)을 통과할 때만 싣는다: 볼 수 있으면 docId + 읽을 때 지금 단계, 볼 수 없거나 문서가 없으면 docId · step 둘 다 null(item · entityId · attrId는 이 모델 문서의 내용이라 그대로) — 숨겨진 사전 결재의 존재 · 진행 상태를 모델 문서 열람자(참조자 등)에게 드러내지 않는다(TP2602a2-01). BE는 approvalModelFields(row, visibleSteps)의 visibleSteps에 통과한 문서만 넣는다. 그 문서의 제목 · 내용은 어느 경우에도 싣지 않는다. 해시 · 사본 id는 이 문서를 볼 수 있는 사람(위 열람 규칙 — 결재 중은 신청자 · 결재선, 끝나면 + 참조자 · 조회 범위)에게 모두 싣는다: 사본 내용 열람(modelVersionsGetSnapshot · approvalsListSnapshotItems)이 같은 canUserSeeDoc 판정이라 따로 가리지 않는다(601b F-449). stepApprovers = 지금 단계를 처리할 수 있는 사람 수(승인 뒤 토스트 ‘업무 담당자 N명에게 알렸습니다’ — 605). 구현: 605 · 602(BE). T-P2-G6F15 선택 칸(문서를 볼 수 있는 사람에게만 — 위 404 규칙 그대로, 권한 id를 더 보지 않는다): n = 건수(사전 = 항목 수 · 모델 = 제출 모델의 엔터티 수), approveBlock = 자기 승인 조건 때문에 승인이 막힌 이유(self · no_final — 진행 중 · DA 단계 · 그 단계 승인 권한이 있는 내 신청일 때만. no_final은 @neodb/rules selfApprovalHasFinal이 false일 때), impact = 사전 문서 영향(use는 호출자가 볼 수 있는 영역의 모델 컬럼만), warnAtSubmit = 사전 문서 신청 시점 경고(doc_items.after의 서버 칸에서 — after 응답에는 싣지 않는다), recheck = 오늘 검수 기준 판으로 돌린 조회 재검사(진행 중 문서만 · 제출 사본 없는 옛 모델 문서 제외 — 모델 문서의 승인은 제출 사본의 판으로 다시 검사한다), rulesVerAtSubmit = 신청 시점 검수 기준 판(모델 문서 = 제출 사본 · 사전 문서 = appr.documents.check_ver, 기록 없으면 null — T-P4-001). 결재 참여 판정(T-P2-G6F15 수정 1 · TPG6F15-01): act comment 행은 상세 · 목록의 결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다 — 참여로 세는 행은 @neodb/domain APPR_PART_ACTS(approve · reject · reject_items · withdraw · recheck_fail)뿐이다(신청 submit · 서버 이력 attach_final · biz_unassigned · final_unassigned도 세지 않는다). 서버는 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)에 넣는 이력(ApprovalDoc.hist)과 목록 SQL의 ‘이미 처리한 사람’ 조건을 이 묶음의 행으로만 만든다(목업: 의견은 d.comments에 따로 두고 열람 판정은 d.hist만 본다 — approvals.html 699 · 773줄, app.js 1679줄). 그래서 의견을 남긴 뒤 결재선 권한이 회수된 계정은 상세 404 NOT_FOUND · 목록 제외(신청자 · 참조자 · APPR_PART_ACTS 행이 있는 사람은 그대로 본다).",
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
    }
  },
  "approvalsComment": {
    "summary": "의견 남기기 — 진행 중 사전 문서의 처리 이력에 의견을 붙인다(결재에는 영향 없음)",
    "description": "문서를 볼 수 있는 사람(신청자 · 결재선 · 참조자 — 상세와 같은 열람 판정)이 의견을 남긴다(목업 approvals.html 699 · 731 ~ 732 · 768 ~ 776줄, BH-approvals-090 · 158, D-072). 권한은 결재함 열람 권한 그대로(새 권한 id 없음) — 가드를 지난 뒤 서비스가 같은 트랜잭션에서 @neodb/rules canUserSeeDoc으로 다시 판정한다. 볼 수 없는 문서(결재 중인데 신청자 · 결재선이 아님, 끝났는데 조회 범위 밖)는 없는 문서와 똑같이 404 NOT_FOUND — 있는지 드러내지 않는다(설계 §13.2, @neodb/domain APPR_HIDDEN_ERROR). 판정 순서: 404(없음 · 볼 수 없음) → 409 CONFLICT_STATE(끝난 문서 done · rejected · withdrawn, 또는 모델 문서 — 목업 732줄 d.type === dict && live) → 400(의견 글). 저장 = appr.doc_history 한 행(act comment · step = 그때 문서 단계 · who = 쓴 사람 · why = 앞뒤 공백을 뺀 의견 글 · self false · items 빈 배열). 결재 단계 · 상태 · rev를 바꾸지 않는다 — If-Match를 받지 않고 ETag도 바뀌지 않으며, 진행 중인 다른 사람의 승인 · 반려(If-Match)를 깨지 않는다. 쓴 사람이 신청자가 아니면 신청자에게 알림 한 건(outbox topic appr.notify — ‘{신청번호}에 의견이 달렸습니다’ · 본문 ‘{이름} · {의견 앞 60자}’, 목업 774줄). 응답 = 붙은 이력 행 — 화면은 이 행을 처리 이력에 붙이고 [처리 이력] 탭을 연 뒤 입력 칸으로 포커스를 돌린다(BH-approvals-158). Idempotency-Key 없음 — 같은 글을 두 번 보내면 두 줄이 남는다(화면이 보내는 동안 버튼을 잠근다). act comment 행은 상세 · 목록의 결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다 — 참여로 세는 행은 @neodb/domain APPR_PART_ACTS(approve · reject · reject_items · withdraw · recheck_fail)뿐이다(신청 submit · 서버 이력 attach_final · biz_unassigned · final_unassigned도 세지 않는다). 서버는 열람 판정(@neodb/rules canUserSeeDoc · docVisibility)에 넣는 이력(ApprovalDoc.hist)과 목록 SQL의 ‘이미 처리한 사람’ 조건을 이 묶음의 행으로만 만든다(목업: 의견은 d.comments에 따로 두고 열람 판정은 d.hist만 본다 — approvals.html 699 · 773줄, app.js 1679줄). 그래서 의견을 남긴 뒤 결재선 권한이 회수된 계정은 상세 404 NOT_FOUND · 목록 제외(신청자 · 참조자 · APPR_PART_ACTS 행이 있는 사람은 그대로 본다).",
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
    }
  },
  "approvalsGetPolicy": {
    "summary": "결재 정책 조회(MD-41) — 사전 신청 최종 승인 · 자기 승인 · 정책 판",
    "description": "설정 › 결재 정책(T-P2-205). 시스템별 모델 확정 최종 승인은 시스템 설정(catalog.systems.finalModel — catalogUpdateSystem). 저장한 적이 없으면 ver 0 기본값(사전 최종 승인 사용 · 자기 승인 허용).",
    "params": {}
  },
  "approvalsUpdatePolicy": {
    "summary": "결재 정책 저장 — 새 판(ver + 1)을 쌓는다. 진행 중 문서의 결재선 스냅샷은 바뀌지 않는다",
    "description": "If-Match = 읽을 때 받은 ver(다르면 409 CONFLICT_STALE_REVISION). **느슨해지는 변경(사전 최종 승인 끄기 · 자기 승인 허용)은 두 사람 확인(R-01 · T-P4-101)** — 서버는 @neodb/rules policyUpdateLoosening(지금 정책, 본문)으로(본문 finalDict · selfAppr를 지금 정책에 덮어쓴 값으로 판정 — 시스템별 모델 확정 최종 승인 finalModel은 그대로 보존, TP4101-03) applyNow(조이기 · 그 밖 칸)는 새 판으로 바로 저장하고, 느슨해지는 칸은 관리 변경 확인 요청(org.openapi.json AdminRequest, kind policy_loosen, before · after = loosen, 사유 = why, 제목 = ‘결재 정책 — ’ + rules policyLoosenWhat)으로 만든다(같은 트랜잭션). 응답 200 = 지금 적용된 정책 + adminRequest(org.openapi.json PendingAdminRequest — x-adds-to, 느슨해짐이 없으면 null). 화면은 지금 적용된 값을 보이고(확인 대기 부분은 적용 안 됨) ‘기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(n일 안)’. 확인할 기관 담당자(나 말고 — rules adminConfirmersOf)가 없으면 **아무것도 저장하지 않고** 409 CONFLICT_STATE(detail.reason no_confirmer — 목업 ‘확인할 기관 담당자(나 말고)가 없습니다 — 바꾸지 않았습니다’). 결재선 템플릿 · 메일 설정은 T-P4-301.",
    "params": {
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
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
    }
  },
  "approvalsUndo": {
    "summary": "처리 [실행 취소] — 내가 방금 한 승인 · 반려를 결정 전 단계로 되돌린다(BH-approvals-131 · 132)",
    "description": "대기함에서 승인 · 반려한 직후 알림의 [실행 취소](목업 approvals.html 827 ~ 837 · 948 ~ 958줄). 판정은 @neodb/rules apprUndo — 순서: 되돌릴 결정 없음(이 문서의 마지막 사용자 결정이 승인 · 반려가 아님 — 항목별 반려 · 회수 · 재검사 실패는 되돌리지 않는다) 409 CONFLICT_STATE → 그 결정을 한 사람이 아님 403 FORBIDDEN(UNDO_NOT_DECIDER) → 지금은 원래 결정 단계를 처리할 수 없음 403 FORBIDDEN(UNDO_FORBIDDEN — TP3004-01 · 설계 §13.2 · §13.4: 트랜잭션 안에서 읽은 지금 사용자 · 위임 · 기관 정책으로 되돌린 뒤 문서(단계 = 결정 단계 · 결재선)에 원래 결정의 자격을 그대로 다시 본다(TP3004-R1-01 · 29 R-08). 직접 결정했으면 결정자의 직접 자격(@neodb/rules canUserActDirect — 다른 사람의 위임으로 바뀐 자격으로는 되돌리지 않는다), 대리로 결정했으면(이력 for_id) 같은 원 담당자의 위임이 지금도 살아 있고 원 담당자 자신의 직접 자격(canUserActFor — 원 담당자가 직접 범위를 잃으면 원 담당자가 다른 위임을 받았어도 · 대리인에게 직접 자격이 있어도 거부. 대리인 조건(결재 역할 · 임시 비밀번호 아님 · 독립성)도 본다). 권한 · 담당 범위(시스템 · 업무 영역)를 잃었거나 중지 · 만료면 거부 — 결정에 참여해 문서를 계속 볼 수 있어도 403) → 이후에 다른 결재를 처리함(그 사람의 더 늦은 결정 이력이 있음 — 목업 832줄) 409 CONFLICT_STATE → 그사이 바뀜(If-Match ≠ 지금 rev · 결정 뒤 rev ≠ 지금 rev · 함께 반려한 항목이 지금 반려 상태가 아님 — 목업 834줄) 409 CONFLICT_STALE_REVISION → 결정 뒤 APPR_UNDO_WINDOW_SEC(5분) 지남 409 CONFLICT_STATE → 최종 승인으로 반영된 문서(done — 사전 반영 · 모델 확정은 되돌리지 않는다) 409 CONFLICT_STATE. 문구 = @neodb/domain APPR_UNDO_MSG(화면은 받은 message를 알림으로 보인다). 실행(T-P3-005): 같은 트랜잭션에서 UPDATE … WHERE id = $1 AND rev = $expected → 단계 = 결정 단계 · rev + 1 · 이력 undo 한 줄(step = 돌아간 단계 · who = 나 · why = 되돌린 결정 문구 — 지운 행 없음) · 효과(apprUndo effects): 승인 = 알림(자기 승인으로 붙인 최종 단계면 line.detach_final. 반려 표시와 함께 한 승인이면 같은 처리에서 반려한 항목도 함께 되돌린다 — TP3004-02 · 목업 approvals.html 830 ~ 836 · 903 ~ 910줄: 같은 처리 = 처리 id(TP3004-R1-02 — 승인 · 항목별 반려 요청 본문 opId → 이력 op_id). 서버가 @neodb/rules apprUndoWithItems(문서 이력, 되돌릴 승인의 이력 행 id)로 — 결정은 이력 행 id(doc_history.id)로만 찾고 (사람 · 단계 · 처리 id) 값으로 찾지 않는다(TP3004-R3-01 — 이력에 없는 id · 승인이 아닌 행 · 앞선 결정이 이미 쓴 op_id면 빈 배열) — 그 승인보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items 행 items를 찾아 ApprUndoTarget.withItems로 넘기고(한 처리 id는 결정 하나 — TP3004-R2-01: 앞선 결정 행이 이미 쓴 op_id면 처리 id 없음으로 본다. 서버는 그런 승인 · 항목별 반려를 409 CONFLICT_STATE · OP_ID_USED로 막고 DB 0026 doc_history_op_uq가 결정 행을 한 번 더 막는다. 승인 op_id가 없거나 같은 op_id 반려가 없으면 빈 배열 — 따로 끝낸 반려는 항목 · 예약을 그대로 둔다), 결과 restoredItems에 items.restore(항목 status rejected → pending · 반려 사유 · 반려한 사람 · 때 비움) · reservations.restore_items(그 항목 예약 다시 잡기 — 그사이 다른 신청이 잡았으면 409 CONFLICT_STALE_REVISION · 롤백)를 실행하며 undo 이력 items에 그 키를 남긴다), 사전 반려 = reservations.restore(예약 다시 잡기 — 그사이 다른 신청이 잡았으면 409 CONFLICT_STALE_REVISION · 롤백), 모델 반려 = model.version_review(버전 edit → review — 그사이 버전이 바뀌었으면 409 CONFLICT_STALE_REVISION · 롤백) · 감사(act ‘결재 실행 취소’). 판정에 쓰는 이력(열람 onLine · 단계 승인자 daIds · bizIds · 처리함)은 @neodb/rules apprLiveHist로 undo 행과 되돌린 결정 행(되돌린 승인에 묶인 같은 처리의 reject_items 행까지 — apprUndoWithItems와 같은 규칙 — 따로 끝낸 반려 행은 남는다)을 뺀다. 화면 처리 이력은 전체를 보인다. 볼 수 없는 문서는 404 NOT_FOUND(결재와 같은 열람 판정).",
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
    }
  },
  "approvalsRecheck": {
    "summary": "반려 표시 재검사 — 제외 항목(반려 · 반려 표시)을 뺀 나머지 항목을 지금 사전 기준으로 다시 검사(F-828)",
    "description": "결재함 상세의 검사 결과 탭 · 요약 줄 ‘검사 실패 n건’ · 항목 거르기 ‘검사 실패’(목업 approvals.html withMarks · checkDictDoc). 화면이 사전 상세를 따로 읽어 신청 값을 다시 만들던 것(checkPort — 지금 도메인 조회)을 서버로 옮긴다: 서버가 문서 항목의 원본(사전 지금 값) + 변경 칸(신청 after)을 합쳐 판정한다 — 승인 때 재검사(apply-recheck)와 같은 판정 · 문구, 결과 꼴은 상세 조회 재검사(ApprovalDetail.recheck)와 같은 ApprovalRecheckDict. 검사할 항목 = @neodb/rules apprRecheckKeys(반려되지 않고 exclude에 없는 항목, 문서 순서) — exclude에 문서에 없는 키가 있으면 400 VALIDATION_FORMAT(field exclude). 이미 반려된 항목 키를 넣어도 된다. exclude가 비면 상세 조회 재검사와 같다. 사전 문서 · 진행 중만(모델 문서 · 끝난 문서는 409 CONFLICT_STATE). 읽기 전용(저장 · 감사 · 이력 없음) — 본문이 있어 POST. 볼 수 없는 문서는 404 NOT_FOUND(결재 상세와 같은 열람 판정).",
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
    }
  }
} as const;
