/**
 * model-work 계약(T-P2-G6F12b) — 계약 조각 packages/api-client/contract/fragments/model-work.openapi.json(T-P2-G6F12)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수 · 성공 응답 설명을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/model-versions/model-work-contract.test.ts가 대조한다.
 */
export const MODEL_WORK_SCHEMAS = {
  "WorkSt": {
    "type": "string",
    "enum": [
      "todo",
      "doing",
      "done"
    ],
    "description": "@neodb/domain WORK_STS — 작업 전 · 작업 중 · 작업 완료(WORK_NAME). 기록(WorkState.st)에는 doing · done만 실린다 — 작업 전은 기록이 없을 때 화면이 추정하는 값(@neodb/rules workStateOf)"
  },
  "WorkSetSt": {
    "type": "string",
    "enum": [
      "doing",
      "done"
    ],
    "description": "@neodb/domain WORK_SET_STS — 요청으로 바꿀 수 있는 값(done = 작업 완료 표시 · doing = 작업 완료 풀기)"
  },
  "WorkLabelSt": {
    "type": "string",
    "enum": [
      "todo",
      "doing",
      "done",
      "review",
      "confirmed"
    ],
    "description": "@neodb/domain WORK_LABEL_STS — 한 배지로 합친 값(목업 workLabel · 시스템 홈 상태 칩 data-ws). 응답에 싣지 않는다 — 화면이 @neodb/rules workLabel(work, { state, ver, step }, tables)로 계산한다"
  },
  "WorkState": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "st",
      "rev",
      "startAt"
    ],
    "description": "작성 상태 기록(@neodb/domain WorkState · model.model_versions work_* 칸 — 0017). 버전(판)마다 하나. 기록이 없으면 응답의 work 칸은 null이고 화면이 엔터티 수로 추정한다(있으면 작업 중 · 없으면 작업 전). 잠금(결재 중 · 확정)이 우선 — 그때는 이 값과 상관없이 ‘검토 중(단계) · 확정 v<n>’(@neodb/rules workLabel)",
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "이 기록의 버전(= 버전 행의 ver)"
      },
      "st": {
        "$ref": "#/components/schemas/WorkSt"
      },
      "rev": {
        "type": "integer",
        "minimum": 1,
        "description": "바뀔 때마다 + 1(버전 행 rev와 따로) — 다음 요청의 expectRev"
      },
      "startAt": {
        "type": "string",
        "format": "date-time",
        "description": "처음 기록한 때(작업 시작)"
      },
      "doneAt": {
        "type": "string",
        "format": "date-time",
        "description": "작업 완료로 표시한 때 — st done일 때만"
      },
      "by": {
        "type": "string",
        "description": "작업 완료로 표시한 사용자 id — st done일 때만"
      }
    }
  },
  "WorkSetRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "st",
      "expectRev"
    ],
    "description": "@neodb/domain WorkSetRequest(checkWorkSetBody)",
    "properties": {
      "st": {
        "$ref": "#/components/schemas/WorkSetSt"
      },
      "expectRev": {
        "type": "integer",
        "minimum": 0,
        "description": "화면이 본 work.rev — 기록 없음(work null)이면 0. 지금 값과 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "WorkSetDenyReason": {
    "type": "string",
    "enum": [
      "archived",
      "review",
      "confirmed"
    ],
    "description": "@neodb/domain WORK_SET_DENY_REASONS 가운데 409로 나가는 것(@neodb/rules canSetWork) — review 결재 중 · confirmed 확정본 · archived 보관(사용 중지)된 영역. deleted(지운 영역)는 403 FORBIDDEN_SCOPE(modelVersionsSetWork — D-071 허용 예외, F-723)"
  },
  "WorkStaleConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "detail"
    ],
    "description": "다른 곳에서 작성 상태가 바뀜(expectRev ≠ 지금 rev) — detail.work = 지금 기록(없으면 null). 화면은 배지 · 버튼을 이 값으로 새로 맞추고 ‘다른 곳에서 작성 상태가 바뀌었습니다 — 화면을 새로 맞췄습니다. 다시 확인하세요’(model.html 335)",
    "properties": {
      "code": {
        "type": "string",
        "const": "CONFLICT_STALE_REVISION"
      },
      "message": {
        "type": "string"
      },
      "detail": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "work"
        ],
        "properties": {
          "work": {
            "oneOf": [
              {
                "$ref": "#/components/schemas/WorkState"
              },
              {
                "type": "null"
              }
            ]
          }
        }
      },
      "requestId": {
        "type": "string"
      }
    }
  },
  "WorkLockedConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "detail"
    ],
    "description": "잠김 — 결재 중은 LOCK_HELD(reason review), 확정본 · 보관된 영역은 CONFLICT_STATE(reason confirmed · archived). state = 지금 버전 상태. 화면은 버전 상태를 다시 읽는다(잠금 배지가 우선)",
    "properties": {
      "code": {
        "type": "string",
        "enum": [
          "LOCK_HELD",
          "CONFLICT_STATE"
        ]
      },
      "message": {
        "type": "string"
      },
      "detail": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "reason",
          "state"
        ],
        "properties": {
          "reason": {
            "$ref": "#/components/schemas/WorkSetDenyReason"
          },
          "state": {
            "type": "string",
            "enum": [
              "edit",
              "review",
              "confirmed"
            ],
            "description": "@neodb/domain MODEL_VERSION_STATES"
          }
        }
      },
      "requestId": {
        "type": "string"
      }
    }
  },
  "WorkSetConflict": {
    "description": "409 응답 — rev 다름(WorkStaleConflict) · 잠김(WorkLockedConflict) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)",
    "oneOf": [
      {
        "$ref": "#/components/schemas/WorkStaleConflict"
      },
      {
        "$ref": "#/components/schemas/WorkLockedConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "WorkReviewStep": {
    "type": "string",
    "enum": [
      "da",
      "biz",
      "final"
    ],
    "description": "@neodb/domain WORK_REVIEW_STEP_NAME — 결재 중 단계(검토 중 배지의 괄호 안: DA 승인 · 업무 검토 · 최종 승인)"
  },
  "WorkVersionFields": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "work"
    ],
    "description": "읽기 칸(버전) — 버전을 싣는 응답에 더하는 칸: model-versions ModelVersionSummary(modelVersionsList) · catalog ModelVersion(areasList · areasGet · areasCreate · areasUpdateInfo의 Area.version). 두 조각의 스키마에 같은 이름 · 같은 모양으로 옮긴다(옮기는 때 = BE 작업 G6F12b — x-adds-to)",
    "x-adds-to": [
      "model-versions.openapi.json#/components/schemas/ModelVersionSummary",
      "catalog.openapi.json#/components/schemas/ModelVersion"
    ],
    "properties": {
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
  "WorkAreaFields": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "tables",
      "ownerName",
      "reviewStep",
      "submittedAt"
    ],
    "description": "읽기 칸(영역) — catalog Area(areasList · areasGet)에 더하는 칸. 시스템 홈 영역 표(system.html 150 ~ 152)의 배지 · 테이블 수 · 담당 · 신청일과 상태 칩(39)을 이 칸 + version.work로 그린다(tables만 호출자 열람 기준 — 설계 §13.2, reviewStep · submittedAt은 단계 이름 · 시각뿐이라 그대로): @neodb/rules workLabel(version.work, { state: version.state, ver: version.ver, step: reviewStep }, tables)",
    "x-adds-to": [
      "catalog.openapi.json#/components/schemas/Area"
    ],
    "properties": {
      "tables": {
        "type": "integer",
        "minimum": 0,
        "description": "호출자가 열람할 수 있는 모델 기준의 살아 있는 엔터티 수 — 참조(ref) · 지운 것 제외(목업 system.html 115 sizeOf → app.js 1686 areaView). 작업 버전 · 확정본은 그 버전, 결재 중은 제출 사본을 볼 수 있는 사용자(신청자 · 결재선 — @neodb/rules canUserSeeDoc)에게만 제출 사본 기준이고 그 밖의 사용자에게는 마지막 확정본 기준(확정본이 없으면 0) — 설계 §13.2: 목록 · 집계에도 같은 열람 필터. 0이면 빈 영역(기록 없음 + 0 = 작업 전)"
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
      }
    }
  }
} as const;

export const MODEL_WORK_OPS = {
  "modelVersionsSetWork": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/work",
    "method": "put",
    "summary": "작성 상태 바꾸기 — [작업 완료 표시] · [작업 완료 풀기](FB-3 · BH-model-530 ~ 534)",
    "description": "모델러가 작업 버전(경로 ver)을 ‘작업 완료’로 표시하거나 풀어 ‘작업 중’으로 돌린다(목업 app.js workSet 716 ~ 718줄 · model.html #work-done 333 ~ 346줄). 강제가 아니다 — 결재는 시작되지 않고([확정 신청]은 따로), 확정 신청하면 잠금이 우선해 자동으로 작업 완료로 보인다. 판정 = @neodb/rules planWorkSet(지금 기록, { state, archived, deleted }, 본문, { ver, now, by }) 하나 — 버전 행을 잠근 뒤 부른다. ① deny: 결재 중(review) → 409 LOCK_HELD, 확정본(confirmed) · 보관(사용 중지)된 영역(archived) → 409 CONFLICT_STATE, 둘 다 detail { reason, state }(F3-01: 보관 · 삭제 · 잠긴 영역은 바꾸지 않는다). 없는 버전은 404 NOT_FOUND, 지운 영역 · 없는 영역은 403 FORBIDDEN_SCOPE(존재를 드러내지 않는다 — 범위 밖 영역과 같은 응답, 같은 모듈 next와 같은 규칙). ② stale: expectRev가 지금 work.rev(기록 없음 = 0)와 다름 → 409 CONFLICT_STALE_REVISION detail { work: 지금 기록 | null }(F3-06 · F3-07 — 화면 ‘다른 곳에서 작성 상태가 바뀌었습니다’). ③ same: 이미 그 상태 → 200 지금 기록 그대로(rev · 감사 · 알림 없음 — 두 번 누름). ④ set: 기록 → 200 새 기록(rev + 1, 시작일은 처음 한 번, done이면 doneAt · by, doing이면 둘을 지운다 — @neodb/rules nextWork · @neodb/db workColsOf). 같은 트랜잭션에 감사(@neodb/domain WORK_AUDIT_ACTS — done ‘작업 완료 표시’ · doing ‘작업 완료 풀기’, 대상 ‘<영역 이름> v<ver>’, 구분 work, before · after = 바뀐 st · rev). done으로 기록하면 DA 승인 단계 결재자 + 영역 담당(owner)에게 알림(본인 제외 — ‘<영역 이름> v<ver> 작업 완료 — 확정 신청 전’, model.html 345줄). 버전 행 rev는 바꾸지 않는다(확정 신청 expectedRev와 따로). 서버에 저장되지 않은 편집이 있으면 막기(model.html 337줄) · 확인 창 요약(엔터티 · 준수율 · 미준수 · 막는 항목) · 확인 창을 연 뒤 바뀜 다시 확인(342줄)은 화면 몫이다. 작업 완료인 버전을 고치려 하면 화면이 먼저 풀기를 묻는다(workAsk 326 ~ 328줄) — 서버는 편집 저장을 작성 상태로 막지 않는다. 기록이 없는 작업 버전에 편집이 저장되면 서버가 작업 중 + 시작일을 기록한다(@neodb/rules workTouch — collab 저장 경로, 이 operation 아님). 권한: model.edit + 그 시스템 담당(범위 밖 403 FORBIDDEN_SCOPE — 존재를 알리지 않음). 조회 전용 역할은 버튼이 없다. 화면을 연 뒤 역할이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION. PERMS 변경 없음(기존 id). 구현: G6F12b(BE).",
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
      "description": "바꿈(또는 이미 그 상태) — 지금 기록"
    }
  }
} as const;
