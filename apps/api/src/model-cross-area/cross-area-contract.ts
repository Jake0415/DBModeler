/**
 * model-work-cross-area 계약(T-P5-102) — 계약 조각 packages/api-client/contract/fragments/model-work-cross-area.openapi.json(T-P5-101)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수를 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/model-cross-area/cross-area-contract.test.ts가 대조한다.
 */
export const MODEL_CROSS_AREA_SCHEMAS = {
  "EntityMoveDenyReason": {
    "type": "string",
    "enum": [
      "not_found",
      "ref_entity",
      "same_area",
      "other_system",
      "no_edit",
      "archived",
      "review",
      "confirmed",
      "work_done",
      "source_unsaved"
    ],
    "description": "@neodb/domain ENTITY_MOVE_DENY_REASONS — 오류 코드 · 문구는 ENTITY_MOVE_DENY"
  },
  "EntityMoveDeny": {
    "type": "object",
    "required": [
      "reason",
      "side",
      "areaId",
      "msg"
    ],
    "additionalProperties": false,
    "description": "옮기기 거절 오류의 detail — side = 이유가 원본(source) · 대상(target) 영역 중 어디 것인지, msg = 목업 문구(domain entityMoveGate)",
    "properties": {
      "reason": {
        "$ref": "#/components/schemas/EntityMoveDenyReason"
      },
      "side": {
        "type": "string",
        "enum": [
          "source",
          "target"
        ]
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "msg": {
        "type": "string"
      }
    }
  },
  "AreaRef": {
    "type": "object",
    "required": [
      "areaId",
      "name"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "name": {
        "type": "string"
      }
    }
  },
  "EntityMoveTarget": {
    "type": "object",
    "required": [
      "areaId",
      "name",
      "ok",
      "reason",
      "msg"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "name": {
        "type": "string"
      },
      "ok": {
        "type": "boolean"
      },
      "reason": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/EntityMoveDenyReason"
          },
          {
            "type": "null"
          }
        ]
      },
      "msg": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "EntityMoveImpact": {
    "type": "object",
    "required": [
      "to",
      "attrs",
      "selfRelations",
      "cutRelations",
      "fkToPlain",
      "targetRef",
      "refsFollow",
      "refsLater"
    ],
    "additionalProperties": false,
    "properties": {
      "to": {
        "type": "string",
        "format": "uuid"
      },
      "attrs": {
        "type": "integer",
        "minimum": 0,
        "description": "함께 옮겨지는 속성 수"
      },
      "selfRelations": {
        "type": "integer",
        "minimum": 0,
        "description": "함께 옮겨지는 자기 참조 관계 수(FK 묶음 이름이 대상과 겹치면 바꿈)"
      },
      "cutRelations": {
        "type": "array",
        "description": "끊기는 관계 — 이 영역에 남는 엔터티와의 관계",
        "items": {
          "type": "object",
          "required": [
            "relId",
            "from",
            "to"
          ],
          "additionalProperties": false,
          "properties": {
            "relId": {
              "type": "string"
            },
            "from": {
              "type": "object",
              "required": [
                "id",
                "name"
              ],
              "additionalProperties": false,
              "properties": {
                "id": {
                  "type": "string"
                },
                "name": {
                  "type": "string"
                }
              }
            },
            "to": {
              "type": "object",
              "required": [
                "id",
                "name"
              ],
              "additionalProperties": false,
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
      },
      "fkToPlain": {
        "type": "array",
        "description": "끊기는 관계의 FK 속성 — 일반 속성으로 남는다(X-02)",
        "items": {
          "type": "object",
          "required": [
            "entityId",
            "entityName",
            "attrId",
            "attrName"
          ],
          "additionalProperties": false,
          "properties": {
            "entityId": {
              "type": "string"
            },
            "entityName": {
              "type": "string"
            },
            "attrId": {
              "type": "string"
            },
            "attrName": {
              "type": "string"
            }
          }
        }
      },
      "targetRef": {
        "oneOf": [
          {
            "type": "object",
            "required": [
              "entityId"
            ],
            "additionalProperties": false,
            "properties": {
              "entityId": {
                "type": "string"
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "대상 영역에 이 엔터티의 참조 사본이 있으면 그 id — 실체로 바뀌고 관계가 그대로 이어진다(X-03)"
      },
      "refsFollow": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AreaRef"
        },
        "description": "이 엔터티를 참조하는 다른 작업 중 영역 — 참조가 새 원본을 따라간다"
      },
      "refsLater": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AreaRef"
        },
        "description": "잠긴(결재 중 · 확정본) · 작업 완료 영역 — 다음 버전에서 갱신"
      }
    }
  },
  "EntityMovePlan": {
    "type": "object",
    "required": [
      "entity",
      "baseSeq",
      "targets",
      "impact"
    ],
    "additionalProperties": false,
    "properties": {
      "entity": {
        "type": "object",
        "required": [
          "id",
          "name",
          "phys",
          "attrs"
        ],
        "additionalProperties": false,
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "phys": {
            "type": "string"
          },
          "attrs": {
            "type": "integer",
            "minimum": 0
          }
        }
      },
      "baseSeq": {
        "type": "integer",
        "minimum": 0,
        "description": "원본 작업본 서버 순번 — 옮기기 요청에 그대로"
      },
      "targets": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/EntityMoveTarget"
        }
      },
      "impact": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/EntityMoveImpact"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "EntityMoveRequest": {
    "type": "object",
    "required": [
      "to",
      "baseSeq"
    ],
    "additionalProperties": false,
    "properties": {
      "to": {
        "type": "string",
        "format": "uuid",
        "description": "대상 업무 영역 id"
      },
      "baseSeq": {
        "type": "integer",
        "minimum": 0,
        "description": "화면이 저장 확인한 원본 서버 순번(move-plan의 baseSeq) — 다르면 409 CONFLICT_STALE_REVISION"
      }
    }
  },
  "EntityMoveResult": {
    "type": "object",
    "required": [
      "fromAreaId",
      "toAreaId",
      "entityId",
      "newEntityId",
      "cut",
      "fkToPlain",
      "refsFollowed",
      "refsLater",
      "batches"
    ],
    "additionalProperties": false,
    "properties": {
      "fromAreaId": {
        "type": "string",
        "format": "uuid"
      },
      "toAreaId": {
        "type": "string",
        "format": "uuid"
      },
      "entityId": {
        "type": "string",
        "description": "원본에서의 id"
      },
      "newEntityId": {
        "type": "string",
        "description": "대상에서의 id — 같은 id(대상에 같은 id가 있으면 새 id, 참조 사본이 있었으면 그 id — X-03)"
      },
      "cut": {
        "type": "integer",
        "minimum": 0
      },
      "fkToPlain": {
        "type": "integer",
        "minimum": 0
      },
      "refsFollowed": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AreaRef"
        }
      },
      "refsLater": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AreaRef"
        }
      },
      "batches": {
        "type": "object",
        "required": [
          "source",
          "target"
        ],
        "additionalProperties": false,
        "description": "change_batches(kind move) id — 두 영역에 한 행씩",
        "properties": {
          "source": {
            "type": "string",
            "format": "uuid"
          },
          "target": {
            "type": "string",
            "format": "uuid"
          }
        }
      }
    }
  },
  "RefImportDenyReason": {
    "type": "string",
    "enum": [
      "same_area",
      "other_system",
      "no_confirmed",
      "not_in_confirmed",
      "already_ref"
    ],
    "description": "@neodb/domain REF_IMPORT_DENY_REASONS — 문구는 REF_IMPORT_MSG. 중복(already_ref) = 원본 영역 + 원본 ID가 같은 참조가 이미 있음. 로컬 ID 충돌은 이유가 아니다(RefCandidateRow.localId)"
  },
  "RefCandidateRow": {
    "type": "object",
    "required": [
      "id",
      "name",
      "phys",
      "ok",
      "reason",
      "msg",
      "localId"
    ],
    "additionalProperties": false,
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "phys": {
        "type": "string"
      },
      "ok": {
        "type": "boolean"
      },
      "reason": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/RefImportDenyReason"
          },
          {
            "type": "null"
          }
        ]
      },
      "msg": {
        "type": [
          "string",
          "null"
        ]
      },
      "localId": {
        "type": [
          "string",
          "null"
        ],
        "description": "가져오면 문서에 넣을 참조 사본의 엔터티 id(domain refImportJudge localId) — 로컬 엔터티 · 다른 참조 사본과 겹치지 않으면 원본 id, 겹치면 원본영역_원본ID(그것도 겹치면 _2 …, 목업 model.html 3392 ~ 3395 addRef). 막히면 null"
      }
    }
  },
  "RefCandidateArea": {
    "type": "object",
    "required": [
      "areaId",
      "name",
      "baseVer",
      "reason",
      "msg",
      "entities"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "name": {
        "type": "string"
      },
      "baseVer": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "원본 최신 확정본 판 — EntityRef.ver"
      },
      "reason": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/RefImportDenyReason"
          },
          {
            "type": "null"
          }
        ]
      },
      "msg": {
        "type": [
          "string",
          "null"
        ]
      },
      "entities": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/RefCandidateRow"
        }
      }
    }
  },
  "RefCandidateList": {
    "type": "object",
    "required": [
      "areaId",
      "items"
    ],
    "additionalProperties": false,
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/RefCandidateArea"
        }
      }
    }
  }
} as const;

export const MODEL_CROSS_AREA_OPS = {
  "modelEntitiesGetMovePlan": {
    "summary": "엔터티 옮기기 — 대상 영역 목록 · 영향 미리보기",
    "description": "권한: model.edit(원본 영역 — 서비스가 다시 본다). 범위 밖 영역은 403 FORBIDDEN_SCOPE, 엔터티가 없거나 지워졌으면 404 NOT_FOUND. targets = 같은 시스템의 다른 업무 영역 전부(열람 범위 안) — 영역마다 entityMoveGate 판정(ok · reason · msg — 목업 ‘(불가)’ 옵션과 이유 문구). 권한이 없는 대상은 reason no_edit. to(대상 영역)를 주면 impact를 채운다(없으면 null): 함께 옮겨지는 속성 수 · 자기 참조 관계, 끊기는 관계(이 영역에 남는 엔터티와의 관계), 일반 속성으로 남는 FK 속성(X-02), 대상 영역에 있던 같은 엔터티 참조가 실체로 바뀜(X-03 targetRef), 이 엔터티를 참조하는 다른 영역 — 따라감(작업 중) · 다음 버전(잠김 · 작업 완료). baseSeq = 지금 원본 작업본의 서버 순번 — 옮기기 요청에 그대로 보낸다(원본 저장 확인).",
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
      "entityId": {
        "name": "entityId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128
        },
        "description": "원본 영역 작업본의 엔터티 안정 id(model-doc)"
      },
      "to": {
        "name": "to",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "영향을 볼 대상 영역 id(같은 시스템, 원본과 다름 — 같으면 400 VALIDATION_FORMAT)"
      }
    }
  },
  "modelEntitiesMove": {
    "summary": "엔터티 다른 영역으로 옮기기(두 영역 원자적)",
    "description": "권한: 두 영역 모두 model.edit — 가드(원본)와 서비스(원본 · 대상 다시)가 본다. 대상 권한이 없으면 403 FORBIDDEN(detail.reason no_edit · side target), 범위 밖은 403 FORBIDDEN_SCOPE. 실행 직전 다시 판정(domain entityMoveGate): 결재 중 409 LOCK_HELD(reason review), 확정본 · 작업 완료 · 사용 중지 · 참조 엔터티 409 CONFLICT_STATE(reason confirmed · work_done · archived · ref_entity), 같은 영역 · 다른 시스템 400 VALIDATION_FORMAT(field to), 엔터티 없음 404 NOT_FOUND. 원본 저장 확인(ERD-06): baseSeq가 지금 원본 서버 순번과 다르면(그사이 저장 · 연결 끊김 뒤 미확인 편집) 409 CONFLICT_STALE_REVISION(reason source_unsaved) — 아무것도 바꾸지 않는다. 한 단위(X-01): 원본에서 빼고 저장 → 대상에 넣고 저장(대상 실패면 원본을 되돌려 500 SERVER_INTERNAL, 원본 실패면 대상에 쓰지 않는다). 끊기는 관계의 FK 속성은 일반 속성(X-02), 대상에 있던 같은 엔터티 참조는 실체로(X-03 — 그 id 유지), 다른 작업 중 영역의 참조는 새 원본을 따라가고 잠긴 · 작업 완료 영역은 다음 버전에서. 기록: 두 영역에 change_batches kind move 한 행씩(마이그레이션 0043) · 감사 ‘엔터티 영역 이동’(원본 → 대상 · 끊긴 관계 · FK → 일반 속성 · 참조 따라감/다음 버전) — 감사 실패면 500 SERVER_AUDIT_FAILED로 되돌린다. 실행 취소(Ctrl+Z) 경계 — 되돌리려면 대상 영역에서 다시 옮긴다. 멱등(0006): Idempotency-Key + 지문(원본 · 엔터티 · to · baseSeq). 같은 키 재시도는 같은 결과(200 재생), 같은 키 + 다른 본문은 409 CONFLICT_DUPLICATE.",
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
      "entityId": {
        "name": "entityId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128
        },
        "description": "원본 영역 작업본의 엔터티 안정 id(model-doc)"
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
  "modelRefsListCandidates": {
    "summary": "참조 가져오기 후보 — 같은 시스템 다른 영역의 최신 확정본 엔터티",
    "description": "권한: model.view + 그 영역 열람 범위(범위 밖 403 FORBIDDEN_SCOPE). 가져오기 자체는 공동 편집 문서 편집(참조 사본 추가 — model.edit, T-P5-103)이고 이 operation은 후보 · 이유만 준다. items = 같은 시스템의 다른 업무 영역(열람 범위 안)마다 원본 최신 확정본(baseVer)의 엔터티 — 참조 사본은 빼고, 행마다 domain refImportJudge(ok · reason · msg). 확정본이 없는 영역은 reason no_confirmed와 빈 entities(목업 ‘원본 영역에 확정본이 없어 아직 참조할 수 없습니다’). 가져올 때 문서에 넣는 원본 표시 = model-doc EntityRef { area: 원본 영역 id, id: 원본 엔터티 id, ver: baseVer }. 원본 내용은 modelVersionsGetSnapshot(원본 영역 · baseVer)로 읽는다. 다른 시스템 영역은 후보에 없다(other_system). 중복 판정은 원본 영역 + 원본 ID가 같은 참조(already_ref)만 — 로컬 엔터티 · 다른 참조 사본과 ID만 겹치면 막지 않고 행의 localId(원본영역_원본ID, 목업 model.html 3392 ~ 3395 addRef)로 참조 사본에 별도 id를 준다.",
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
  }
} as const;
