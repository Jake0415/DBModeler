/**
 * model-p3 계약(T-P3-014a) — 계약 조각 packages/api-client/contract/fragments/model-p3.openapi.json(T-P3-011)의 components.schemas(공용 오류 · x-adds-to 칸 제외) ·
 * operation summary · description · 매개변수 · 성공 응답 설명을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/model-versions/model-p3-contract.test.ts가 대조한다.
 */
export const MODEL_P3_SCHEMAS = {
  "TrashPurgeRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "grp",
      "itemKeys"
    ],
    "properties": {
      "grp": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200,
        "description": "지운 묶음 id(문서 del.grp)"
      },
      "itemKeys": {
        "type": "array",
        "minItems": 1,
        "maxItems": 20000,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "pattern": "^(?:[ERMV]|A:[A-Za-z0-9_.~-]+):[A-Za-z0-9_.~-]+$"
        },
        "description": "확인 창을 열 때 본 묶음의 항목 키 전부 — @neodb/domain trashItemKey(종류:id, 속성은 A:엔터티 id:속성 id — 속성 id는 엔터티 안에서만 고유하다)"
      }
    }
  },
  "TrashGroup": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "grp",
      "label",
      "at",
      "by",
      "n",
      "itemKeys"
    ],
    "properties": {
      "grp": {
        "type": "string"
      },
      "label": {
        "type": "string",
        "description": "‘엔터티 삭제 · 산출물이력’"
      },
      "at": {
        "type": "string",
        "description": "가장 늦게 지운 때(ISO)"
      },
      "by": {
        "type": "string",
        "description": "지운 사람 id"
      },
      "n": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "E",
          "A",
          "R",
          "M",
          "V"
        ],
        "description": "엔터티 · 속성 · 관계 · 메모 · 보기 수",
        "properties": {
          "E": {
            "type": "integer",
            "minimum": 0
          },
          "A": {
            "type": "integer",
            "minimum": 0
          },
          "R": {
            "type": "integer",
            "minimum": 0
          },
          "M": {
            "type": "integer",
            "minimum": 0
          },
          "V": {
            "type": "integer",
            "minimum": 0
          }
        }
      },
      "itemKeys": {
        "type": "array",
        "minItems": 1,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "pattern": "^(?:[ERMV]|A:[A-Za-z0-9_.~-]+):[A-Za-z0-9_.~-]+$"
        },
        "description": "항목 키 전부(@neodb/domain trashItemKey)"
      }
    },
    "description": "지금 묶음 — 409 changed에서 다시 보여 줄 것"
  },
  "TrashPurgedGroup": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "grp",
      "label",
      "at",
      "by",
      "n"
    ],
    "description": "지운 묶음의 머리 — 항목 키는 주지 않는다(재응답도 같은 모양)",
    "properties": {
      "grp": {
        "type": "string"
      },
      "label": {
        "type": "string",
        "description": "‘엔터티 삭제 · 산출물이력’"
      },
      "at": {
        "type": "string",
        "description": "가장 늦게 지운 때(ISO)"
      },
      "by": {
        "type": "string",
        "description": "지운 사람 id"
      },
      "n": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "E",
          "A",
          "R",
          "M",
          "V"
        ],
        "description": "엔터티 · 속성 · 관계 · 메모 · 보기 수",
        "properties": {
          "E": {
            "type": "integer",
            "minimum": 0
          },
          "A": {
            "type": "integer",
            "minimum": 0
          },
          "R": {
            "type": "integer",
            "minimum": 0
          },
          "M": {
            "type": "integer",
            "minimum": 0
          },
          "V": {
            "type": "integer",
            "minimum": 0
          }
        }
      }
    }
  },
  "TrashPurgeResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "seq",
      "at",
      "group"
    ],
    "properties": {
      "seq": {
        "type": "integer",
        "minimum": 0,
        "description": "지운 뒤 문서 순번"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "group": {
        "$ref": "#/components/schemas/TrashPurgedGroup"
      }
    }
  },
  "TrashStaleConflict": {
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
        "const": "CONFLICT_STALE_REVISION"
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
          "reason",
          "group"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "changed",
              "gone"
            ]
          },
          "group": {
            "oneOf": [
              {
                "$ref": "#/components/schemas/TrashGroup"
              },
              {
                "type": "null"
              }
            ]
          },
          "seq": {
            "type": "integer",
            "minimum": 0,
            "description": "바뀜 · 없음을 판정한 작업본의 저장 순번(선택 — F-1160). 화면은 이 순번을 확인 기준으로 잡는다: 문서가 이 순번에 닿기 전(중간 상태)에는 보여 준 확인을 유지하고, 닿으면 group 그대로 지우며, 더 새 순번이 들어오면 지금 문서의 묶음으로 다시 보이고 다시 확인받는다."
          }
        }
      }
    }
  },
  "ModelEditConflict": {
    "type": "object",
    "required": [
      "code",
      "message"
    ],
    "properties": {
      "code": {
        "type": "string",
        "enum": [
          "CONFLICT_STATE",
          "CONFLICT_FROZEN",
          "CONFLICT_DUPLICATE",
          "LOCK_HELD"
        ]
      },
      "message": {
        "type": "string"
      },
      "field": {
        "type": "string"
      },
      "detail": {},
      "requestId": {
        "type": "string"
      }
    }
  },
  "TrashPurgeConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/TrashStaleConflict"
      },
      {
        "$ref": "#/components/schemas/ModelEditConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "PhysBasis": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "n",
      "hash",
      "at",
      "by"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 1,
        "description": "반영 순번"
      },
      "hash": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
        "type": "string"
      }
    }
  },
  "PhysBasisResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "basis",
      "model"
    ],
    "properties": {
      "basis": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PhysBasis"
          },
          {
            "type": "null"
          }
        ]
      },
      "model": {
        "oneOf": [
          {
            "type": "object",
            "required": [
              "entities",
              "relations"
            ],
            "properties": {
              "entities": {
                "type": "array",
                "items": {
                  "type": "object"
                }
              },
              "relations": {
                "type": "array",
                "items": {
                  "type": "object"
                }
              }
            },
            "description": "model-doc Snapshot(엔터티 · 관계) — physModelOf에 그대로 넘긴다"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "PhysReflectRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "expectHash"
    ],
    "properties": {
      "expectHash": {
        "oneOf": [
          {
            "type": "string",
            "pattern": "^[0-9a-f]{64}$"
          },
          {
            "type": "null"
          }
        ]
      },
      "undoTo": {
        "oneOf": [
          {
            "type": "string",
            "pattern": "^[0-9a-f]{64}$"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "PhysReflectResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "seq",
      "basis",
      "same"
    ],
    "properties": {
      "seq": {
        "type": "integer",
        "minimum": 0
      },
      "basis": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PhysBasis"
          },
          {
            "type": "null"
          }
        ]
      },
      "same": {
        "type": "boolean",
        "description": "이미 같아 아무것도 쓰지 않음"
      }
    }
  },
  "PhysBasisConflict": {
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
        "const": "CONFLICT_STALE_REVISION"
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
          "reason"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "const": "basis_changed"
          }
        }
      }
    }
  },
  "PhysReflectConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/PhysBasisConflict"
      },
      {
        "$ref": "#/components/schemas/ModelEditConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "ModelDictLinks": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "dictGen",
      "goneTerms",
      "entityTerms"
    ],
    "properties": {
      "dictGen": {
        "type": "integer",
        "minimum": 0,
        "description": "읽은 때의 사전 세대(model.judge_gens dict)"
      },
      "goneTerms": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "entityTerms": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "phys",
            "active"
          ],
          "properties": {
            "id": {
              "type": "string"
            },
            "phys": {
              "type": "string"
            },
            "active": {
              "type": "boolean",
              "description": "준수율 · 표준 판정이 쓰는 용어인가 — 공표된 판(ver > 0) · 사용 중(rules entityTermActive, stdJudge entityTerms와 같은 판정, T-P5-407). 사용 중지(retired)는 목록에 남고 false — 모델 화면 · 산출물 부록은 false를 ‘연결 끊김’으로 센다"
            }
          }
        }
      }
    }
  },
  "ModelPeople": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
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
              "type": "string"
            }
          }
        }
      }
    }
  }
} as const;

export const MODEL_P3_OPS = {
  "modelVersionsPurgeTrash": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/trash/purge",
    "method": "post",
    "summary": "지운 항목 묶음 완전히 지우기 — [완전히 지우기…](BH-model-516)",
    "description": "지운 항목 묶음(del.grp) 하나를 작업본에서 없앤다 — 되살릴 수 없다(목업 model.html 2505 ~ 2516줄). 누르는 순간의 최신 저장본에 대고 한다: 화면이 확인 창에서 보인 항목 키 전부(itemKeys — @neodb/domain trashItemKey: 종류:id, 속성은 A:엔터티 id:속성 id)가 지금 그 묶음의 항목과 같아야 하고(@neodb/domain trashGroupSame), 다르면 아무것도 지우지 않고 409 CONFLICT_STALE_REVISION detail { reason: changed, group: 지금 묶음 } — 화면은 다시 보여 주고 멈춘다. 묶음이 없으면(이미 되살렸거나 완전히 지움) reason gone · group null. 실행은 collab RPC(@neodb/domain COLLAB_EDIT_RPC_PATHS.purgeTrash)가 한 트랜잭션으로: 버전 잠금 → 실행자 · 버전 상태 · 고정 다시 확인 → 묶음 항목(+ 엔터티가 없어져 홀로 남는 지운 속성)을 맵에서 제거 → 갱신 저장 · change_batches(kind purge · request_key) → 감사(act ‘지운 항목 완전히 지우기’ — trashPurgeAudit) → 커밋 → 방송. 감사를 남기지 못하면 지우지 않는다. 같은 사람이 같은 Idempotency-Key로 다시 보내면 다시 지우지 않는다 — 본문(묶음 · 항목 키, 순서 무관)이 같으면 첫 결과(seq · at · group — 묶음 머리, 항목 키 없음)를, 다르면 409 CONFLICT_DUPLICATE detail { reason: idempotency_key_reused }를 준다. 근거는 지움과 같은 트랜잭션의 change_batches.request_key와 감사 after의 fp(@neodb/rules trashPurgeFingerprint · trashPurgeReplay). 요청 본문 상한은 2MiB(@neodb/domain COLLAB_PURGE_BODY_MAX_BYTES). 시점(되돌리기 목록)은 새로 남기지 않는다. 서버가 지우므로 화면의 실행 취소로 되돌릴 수 없다. 결재 중 LOCK_HELD · 확정본 · 보관된 영역 CONFLICT_STATE · 확정 신청 처리 중 CONFLICT_FROZEN.",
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
          "minLength": 1,
          "maxLength": 128
        },
        "description": "같은 요청 재시도를 한 번만 처리하는 키(@neodb/domain isIdempotencyKey)"
      }
    },
    "ok": {
      "status": 200,
      "description": "지움 — 지운 묶음의 머리(같은 키 · 같은 본문 재요청도 같은 응답)"
    }
  },
  "modelVersionsGetPhysBasis": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/phys-basis",
    "method": "get",
    "summary": "물리 반영 기준 — 마지막 [물리에 반영] 때의 모델(BH-model-501 · 502 · 525)",
    "description": "작업본 문서 pm(model-doc PhysBasis)이 가리키는 스냅샷(@neodb/db model.phys_bases). 화면은 model을 model-doc physModelOf로 바꿔 rules modelCheck opts.phys에 넘겨 물리 반영 대기(sync)를 세고, 물리 보기 · 작업본 DDL도 이 모델을 그린다. 반영한 적이 없으면 basis · model 모두 null(검사 syncBasis none). pm은 있는데 스냅샷이 없으면 basis만 있고 model은 null. 서버의 확정 신청 재검사 · 승인 재검사도 같은 행을 쓴다. 열람 규칙은 modelVersionsGetSnapshot · 모델 화면과 같다(model.view + 조회 범위, 결재 중 버전은 그 결재 문서를 볼 수 있는 사람만 — 아니면 404).",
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
      "description": "기준"
    }
  },
  "modelVersionsReflectPhys": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/phys-basis",
    "method": "post",
    "summary": "물리에 반영 — 지금 모델을 물리 기준으로(BH-model-501) · 실행 취소",
    "description": "지금 저장본을 물리 모델 기준으로 삼는다(목업 model.html syncApply 2640줄). 실행은 collab RPC(COLLAB_EDIT_RPC_PATHS.reflectPhys): 한 트랜잭션에서 physSnapshotOf를 model.phys_bases에 저장하고 문서 pm을 쓴다. expectHash = 화면이 본 지금 기준(없으면 null) — 다르면 409 CONFLICT_STALE_REVISION detail { reason: basis_changed }. 지금 모델이 이미 기준과 같으면 아무것도 쓰지 않고 same true(두 번 누름 · 재시도 안전 — 그래서 Idempotency-Key를 받지 않는다). undoTo가 있으면 반영이 아니라 실행 취소: 그 해시의 기준으로 되돌린다(null = 반영 전, 그 영역에 저장된 기준만 — 아니면 400).",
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
      "description": "반영함(또는 이미 같음)"
    }
  },
  "modelVersionsGetDictLinks": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/dict-links",
    "method": "get",
    "summary": "사전 연결 상태 — 사전에서 삭제된 용어 · 엔터티 용어 물리명(BH-model-536 · 537)",
    "description": "이 버전의 살아 있는 속성 · 엔터티 이름 가운데 지금 사전 기준으로 알아야 할 것. goneTerms = 사전에서 삭제된(삭제 보관 · 영구 삭제, 같은 이름의 살아 있는 용어 없음) 용어 이름 — @neodb/db readJudgeDictRows → rules judgeDictOf → goneTermNames. 작업본이면 그 이름의 표준 속성(s ok)을 ‘연결 끊김’으로 보이고 준수율 · 미준수에 미준수로 센다(rules complianceJudgeByEnt(model, goneTerms)). 확정본 · 결재 중 사본이면 ‘당시 표준 · 지금 삭제됨’ 표시만 하고 준수율은 그대로다. entityTerms = 문서가 연결한 엔터티 용어 id의 지금 물리명 — 사전에 없으면(삭제 포함) 목록에서 빠진다(rules complianceOf entityTerms, F-788). 저장된 문서는 바꾸지 않는다. 열람 규칙은 modelVersionsGetSnapshot · 모델 화면과 같다(model.view + 조회 범위, 결재 중 버전은 그 결재 문서를 볼 수 있는 사람만 — 아니면 404).",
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
      "description": "연결 상태"
    }
  },
  "modelVersionsListPeople": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/people",
    "method": "get",
    "summary": "이 버전을 고친 사람 이름 — 지운 사람 · 작업자(BH-model-514)",
    "description": "이 버전 문서에 남은 사용자 id(지움 표시 del.by · 변경 묶음 by · 작성 상태 by)의 이름. 다른 id의 이름을 물어볼 수 없다(받는 값 없음 — 사용자 목록을 열지 않는다). id · 이름만 싣는다. 계정이 지워져 이름을 모르는 id는 빠진다(화면 ‘다른 사용자’). 열람 규칙은 modelVersionsGetSnapshot · 모델 화면과 같다(model.view + 조회 범위, 결재 중 버전은 그 결재 문서를 볼 수 있는 사람만 — 아니면 404).",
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
      "description": "id순"
    }
  }
} as const;
