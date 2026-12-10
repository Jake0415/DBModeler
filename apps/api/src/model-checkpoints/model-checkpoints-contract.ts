/**
 * model-checkpoints 계약(T-P2-406kb) — 계약 조각 packages/api-client/contract/fragments/model-checkpoints.openapi.json(T-P2-406k)의 components.schemas ·
 * operation summary · description · 매개변수를 그대로 옮겼다. 조각과 같은지는 test/model-checkpoints/model-checkpoints-contract.test.ts가 대조한다.
 * 빠진 공유 스키마: ApiError(core) · IdempotencyKeyConflict · ModelVersionState(model-versions 조각이 주인 — 이 조각 사본은 설명만 다름, 보고).
 */
export const MODEL_CHECKPOINTS_SCHEMAS = {
  "CheckpointListedKind": {
    "type": "string",
    "enum": [
      "before_import",
      "before_bulk",
      "before_restore",
      "daily_first",
      "manual"
    ],
    "description": "@neodb/domain MODEL_CHECKPOINT_LISTED — periodic · submit은 목록에 없다"
  },
  "CheckpointId": {
    "type": "string",
    "pattern": "^(0|[1-9][0-9]{0,15})-(before_import|before_bulk|before_restore|daily_first|manual)$",
    "description": "`<seq>-<kind>`(@neodb/domain checkpointIdOf)"
  },
  "CheckpointStats": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "entities",
      "attrs",
      "relations"
    ],
    "description": "@neodb/domain CheckpointStats — 지운 항목 제외(liveItems)",
    "properties": {
      "entities": {
        "type": "integer",
        "minimum": 0
      },
      "attrs": {
        "type": "integer",
        "minimum": 0
      },
      "relations": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "NullableCheckpointStats": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/CheckpointStats"
      },
      {
        "type": "null"
      }
    ],
    "description": "null = 0015 전에 쓴 시점(collab이 stats를 채우기 전)"
  },
  "ModelCheckpointItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "seq",
      "kind",
      "label",
      "by",
      "byName",
      "at",
      "stats"
    ],
    "properties": {
      "id": {
        "$ref": "#/components/schemas/CheckpointId"
      },
      "seq": {
        "type": "integer",
        "minimum": 0
      },
      "kind": {
        "$ref": "#/components/schemas/CheckpointListedKind"
      },
      "label": {
        "type": [
          "string",
          "null"
        ],
        "description": "ydoc_checkpoints.label(가져오기 파일명 · 되돌린 시점 이름 등). null이면 화면이 종류 이름을 쓴다"
      },
      "by": {
        "type": [
          "string",
          "null"
        ],
        "description": "시점을 만든 사람 id(null = 서버)"
      },
      "byName": {
        "type": [
          "string",
          "null"
        ],
        "description": "그 사람 이름(지운 사용자 · 서버 = null)"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "stats": {
        "$ref": "#/components/schemas/NullableCheckpointStats"
      }
    }
  },
  "ModelCheckpointConfirmed": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "baseVer",
      "at",
      "stats"
    ],
    "properties": {
      "id": {
        "type": "string",
        "const": "confirmed"
      },
      "baseVer": {
        "type": "integer",
        "minimum": 1
      },
      "at": {
        "type": "string",
        "format": "date-time",
        "description": "확정본 사본을 만든 때(model.snapshots.at)"
      },
      "stats": {
        "$ref": "#/components/schemas/NullableCheckpointStats"
      }
    }
  },
  "ModelCheckpointList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "versionState",
      "items",
      "confirmed",
      "nextCursor"
    ],
    "properties": {
      "versionState": {
        "$ref": "#/components/schemas/ModelVersionState"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ModelCheckpointItem"
        },
        "description": "새 것부터(seq · kind 내림차순)"
      },
      "confirmed": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ModelCheckpointConfirmed"
          },
          {
            "type": "null"
          }
        ],
        "description": "마지막 확정본(목록 끝 ‘v<n> 확정본 — 마지막 확정본으로’). base_ver가 없으면 null. 첫 페이지에만 채우고 다음 페이지는 null"
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "ModelCheckpointDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "seq",
      "kind",
      "label",
      "by",
      "byName",
      "at",
      "schemaVer",
      "stats",
      "snapshot"
    ],
    "properties": {
      "id": {
        "type": "string",
        "description": "`<seq>-<kind>` 또는 confirmed"
      },
      "seq": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "description": "confirmed = null"
      },
      "kind": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/CheckpointListedKind"
          },
          {
            "type": "string",
            "const": "confirmed"
          }
        ]
      },
      "label": {
        "type": [
          "string",
          "null"
        ]
      },
      "by": {
        "type": [
          "string",
          "null"
        ]
      },
      "byName": {
        "type": [
          "string",
          "null"
        ]
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "schemaVer": {
        "type": "integer",
        "minimum": 1,
        "description": "시점 상태를 만든 문서 스키마 버전(ydoc_checkpoints.schema_ver · 확정본은 body.schemaVer)"
      },
      "stats": {
        "$ref": "#/components/schemas/NullableCheckpointStats"
      },
      "snapshot": {
        "type": "object",
        "description": "model-doc Snapshot(toSnapshot 결과 — schemaVer · meta · entities · relations · views · memos, 지운 항목 없음). model-versions 조각 ModelSnapshot.body와 같은 형식"
      }
    }
  },
  "CheckpointChangeUser": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": [
          "string",
          "null"
        ],
        "description": "지운 사용자 = null"
      }
    }
  },
  "CheckpointItemChange": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "itemKey",
      "users",
      "lastSeq",
      "lastAt"
    ],
    "properties": {
      "itemKey": {
        "type": "string",
        "description": "item_changes.item_key(model-doc 안정 id)"
      },
      "users": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CheckpointChangeUser"
        },
        "description": "그 시점 뒤 그 항목을 바꾼 사람(collab 보정 = user_id null은 빼고, 처음 바꾼 순서)"
      },
      "lastSeq": {
        "type": "integer",
        "minimum": 1
      },
      "lastAt": {
        "type": "string",
        "format": "date-time",
        "description": "마지막 변경 갱신(ydoc_updates.at)"
      }
    }
  },
  "ModelCheckpointChanges": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "fromSeq",
      "toSeq",
      "items"
    ],
    "properties": {
      "fromSeq": {
        "type": "integer",
        "minimum": 0,
        "description": "조회 시작 순번(이 값보다 큰 seq) — 시점 = 그 seq, confirmed = 0(확정본 사본 seq는 이전 버전 순번이라 쓰지 않는다 — @neodb/domain checkpointChangesFromSeq)"
      },
      "toSeq": {
        "type": "integer",
        "minimum": 0,
        "description": "지금 작업본 순번"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CheckpointItemChange"
        }
      }
    }
  },
  "CheckpointRestoreBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mode",
      "keys",
      "baseSeq"
    ],
    "description": "@neodb/domain CheckpointRestoreBody",
    "properties": {
      "mode": {
        "type": "string",
        "enum": [
          "pick",
          "all"
        ],
        "description": "pick = 선택 되돌리기(기본) · all = 전체 되돌리기(화면이 두 번 확인)"
      },
      "keys": {
        "type": "array",
        "minItems": 0,
        "maxItems": 20000,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 200
        },
        "description": "406kc 비교 행 키(형식은 406kc checkpointDiff). 하한은 모드별이라 스키마는 0 — all은 keys를 무시하고 빈 목록 허용, pick은 빈 목록이면 400 VALIDATION_REQUIRED_SELECT(서버 판정 = @neodb/domain checkCheckpointRestoreBody). 상한 20000(CHECKPOINT_RESTORE_MAX_KEYS)은 두 모드 모두"
      },
      "baseSeq": {
        "type": "integer",
        "minimum": 0,
        "description": "비교할 때 본 작업본 순번 — 그 뒤 남이 바꾼 항목이 keys와 겹치면 409 RESTORE_PLAN_CHANGED"
      }
    }
  },
  "CheckpointRestoreResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "changeBatchId",
      "seqFrom",
      "seqTo",
      "applied",
      "replayed"
    ],
    "description": "@neodb/domain CheckpointRestoreResult",
    "properties": {
      "changeBatchId": {
        "type": "string",
        "format": "uuid"
      },
      "seqFrom": {
        "type": "integer",
        "minimum": 1
      },
      "seqTo": {
        "type": "integer",
        "minimum": 1
      },
      "applied": {
        "type": "integer",
        "minimum": 0,
        "description": "바뀐 항목 수"
      },
      "replayed": {
        "type": "boolean",
        "description": "true = 이번 요청이 새로 쓰지 않고 change_batches.request_key로 이미 커밋된 묶음을 DB에서 찾아 돌려줌(collab 묶음 RPC 결과 불명 · 재시도 뒤 복구). 같은 Idempotency-Key 재요청을 공용 멱등 인터셉터가 처리하면 첫 응답 본문 그대로라 이 값도 첫 응답과 같다(보통 false)"
      }
    }
  },
  "RestorePlanChangedError": {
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
        "const": "RESTORE_PLAN_CHANGED"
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
          "review",
          "seq"
        ],
        "description": "@neodb/domain RestorePlanChangedDetail",
        "properties": {
          "review": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "id",
                "kind",
                "why"
              ],
              "properties": {
                "id": {
                  "type": "string"
                },
                "kind": {
                  "type": "string",
                  "description": "항목 종류(entity · attr · rel · memo · view)"
                },
                "why": {
                  "type": "string",
                  "description": "다시 볼 이유(406kc — 예 changed_by_other · forced · dropped)"
                }
              }
            }
          },
          "seq": {
            "type": "integer",
            "minimum": 0,
            "description": "서버가 본 지금 순번 — 다시 비교할 때 새 baseSeq"
          }
        }
      }
    }
  },
  "RestoreStateConflict": {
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
      "detail": {
        "type": "object",
        "properties": {
          "state": {
            "type": "string"
          },
          "reason": {
            "type": "string"
          }
        }
      }
    }
  },
  "CheckpointRestoreConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/RestorePlanChangedError"
      },
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/RestoreStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ],
    "description": "409 — 저장본 바뀜(다시 비교) · 멱등 키 충돌 · 상태(결재 중 LOCK_HELD · 확정본 CONFLICT_STATE · 고정 중 CONFLICT_FROZEN) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)"
  }
} as const;

export const MODEL_CHECKPOINTS_OPS = {
  "modelCheckpointsList": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/checkpoints",
    "method": "get",
    "summary": "작업본 시점 목록(새 것부터) + 마지막 확정본 + 버전 상태",
    "description": "권한: model.view(모든 역할 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만 · 범위 밖 403 FORBIDDEN_SCOPE · 역할 없음 403 FORBIDDEN). 화면 숨김 · 흐리게는 406r. model.ydoc_checkpoints에서 목록 종류(MODEL_CHECKPOINT_LISTED)만 seq · kind 내림차순으로, 상태(state)는 풀지 않고 stats 칸만 돌려준다. 시점이 없으면 빈 목록(화면 ‘아직 남은 시점이 없습니다’). versionState는 되돌리기 흐림 이유용(BH-model-523 — review · confirmed). cursor = 앞 페이지 nextCursor(불투명), limit 기본 50 · 최대 100.",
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
          "maximum": 100,
          "default": 50
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "modelCheckpointGet": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}",
    "method": "get",
    "summary": "시점 하나의 스냅샷(toSnapshot 형식) + 머리 칸",
    "description": "권한: model.view(모든 역할 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만 · 범위 밖 403 FORBIDDEN_SCOPE · 역할 없음 403 FORBIDDEN). 화면 숨김 · 흐리게는 406r. cpId = <seq>-<kind>이면 그 체크포인트 state(Yjs 갱신)를 @neodb/model-doc으로 풀어 toSnapshot, confirmed면 base_ver 행 snapshot_id의 model.snapshots.body 그대로. periodic · submit · 형식 틀림 · 없는 시점 = 404(제출본은 model-versions 조각 snapshot API). 화면은 이 스냅샷과 지금 작업본을 406kc checkpointDiff로 비교한다.",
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
      "cpId": {
        "name": "cpId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^(confirmed|(0|[1-9][0-9]{0,15})-(before_import|before_bulk|before_restore|daily_first|manual))$"
        },
        "description": "시점 id — `<seq>-<kind>`(목록 종류만 — periodic · submit은 404) 또는 `confirmed`(마지막 확정본, 없으면 404)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "modelCheckpointChanges": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/changes",
    "method": "get",
    "summary": "그 시점 뒤 항목별 변경자(남이 바꿈 · 이름 — BH-model-520)",
    "description": "권한: model.view(모든 역할 — 내부는 기관 전체, 외주 · 감리는 담당 시스템만 · 범위 밖 403 FORBIDDEN_SCOPE · 역할 없음 403 FORBIDDEN). 화면 숨김 · 흐리게는 406r. model.item_changes에서 seq > fromSeq(시점 = 그 seq, confirmed = 0 — 확정본 사본 seq는 이전 버전 순번이라 지금 버전 순번과 비교하지 않는다, @neodb/domain checkpointChangesFromSeq)인 행을 항목 키별로 묶고 사용자 이름을 붙인다(user_id null = collab 보정은 뺀다). 화면은 지금 사용자가 아닌 사람이 있는 항목을 ‘남이 바꿈 · 이름’으로 보이고 기본 해제한다(§13.1 309 ~ 313줄). F-530(사용자 이름 일반 조회)과 달리 이 시점 뒤 변경자 이름만 준다.",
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
      "cpId": {
        "name": "cpId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^(confirmed|(0|[1-9][0-9]{0,15})-(before_import|before_bulk|before_restore|daily_first|manual))$"
        },
        "description": "시점 id — `<seq>-<kind>`(목록 종류만 — periodic · submit은 404) 또는 `confirmed`(마지막 확정본, 없으면 404)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "modelCheckpointRestore": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/checkpoints/{cpId}/restore",
    "method": "post",
    "summary": "시점으로 되돌리기(선택 · 전체) — 앞으로 가는 변경 한 묶음",
    "description": "권한: model.edit(modeler · biz — scope sys: 담당 시스템 안 업무 영역, 범위 밖 403 FORBIDDEN_SCOPE · 역할 없음 403 FORBIDDEN · 세션 중 권한 바뀜 403 FORBIDDEN_STALE_PERMISSION). Idempotency-Key 필수. 설계 §13.1 309 ~ 316줄: 되돌리기는 과거로 지우는 것이 아니라 앞으로 가는 변경(새 갱신 · 새 묶음)이다. ① 권한 · 버전 상태 재확인(결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE reason confirmed · 고정 중 409 CONFLICT_FROZEN) ② 본문 검사(@neodb/domain checkCheckpointRestoreBody) — pick인데 keys가 비면 400 VALIDATION_REQUIRED_SELECT(‘되돌릴 항목을 고르세요’), all은 keys를 무시하고 빈 목록 허용, 두 모드 상한 20000 ③ collab 내부 RPC 묶음(403b POST /internal/v1/areas/{areaId}/versions/{ver}/batches) 종류 checkpoint_restore, payload = @neodb/domain CheckpointRestorePayload(source = 시점 식별자 — collab이 상태를 DB에서 직접 읽는다) ④ collab이 문서 쓰기 잠금 → 재검사 → before_restore 체크포인트 → 한 Y 트랜잭션으로 고른 항목만 적용(406kc 종속 규칙) → item_changes · change_batches(kind restore, request_key = @neodb/rules checkpointRestoreRequestKey) → 감사(작업본 되돌리기 · 작업본 전체 되돌리기 — @neodb/domain CHECKPOINT_AUDIT_ACTS) → 커밋 → 접속자 모두에게 묶음 알림(전체는 mode all). 동료 편집 보호(§13.1 316줄): baseSeq 뒤 남이 바꾼 항목이 겹치거나 서버가 다시 맞춘 종속 규칙 결과가 keys와 다르면 409 RESTORE_PLAN_CHANGED(detail review · seq — 다시 비교). 멱등 두 경로: 같은 Idempotency-Key 재요청은 공용 멱등 인터셉터(0006)가 첫 응답 본문 그대로 돌려준다(replayed도 첫 값 그대로 · 같은 키 다른 본문 409 CONFLICT_DUPLICATE). 공용 멱등 기록이 없는데 같은 request_key 묶음이 이미 커밋돼 있으면(collab 결과 불명 · 재시도) 새로 쓰지 않고 그 묶음으로 200 replayed true. 적용 0건(비교 결과 같음)은 화면이 막는다. 412는 쓰지 않는다.",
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
      "cpId": {
        "name": "cpId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^(confirmed|(0|[1-9][0-9]{0,15})-(before_import|before_bulk|before_restore|daily_first|manual))$"
        },
        "description": "시점 id — `<seq>-<kind>`(목록 종류만 — periodic · submit은 404) 또는 `confirmed`(마지막 확정본, 없으면 404)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 되돌리기 재시도를 한 번만 처리하는 키(0006 공용 멱등 + change_batches.request_key = @neodb/rules checkpointRestoreRequestKey)"
      }
    },
    "ok": {
      "status": 200,
      "description": "되돌림(recovered = request_key로 이미 커밋된 묶음을 찾아 돌려줌 — replayed true)"
    }
  }
} as const;
