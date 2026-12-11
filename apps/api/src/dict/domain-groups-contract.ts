/**
 * domain-groups 계약(T-P3-302) — 계약 조각 packages/api-client/contract/fragments/domain-groups.openapi.json(T-P3-301)의 components.schemas(공용 오류 · Person · x-adds-to 칸 제외 —
 * x-adds-to 칸은 가리킨 조각의 앱 사본에 옮겼다) · operation summary · description · 매개변수(행위자 헤더 제외 — 문서 내보내기가 붙인다) · 성공 응답 · 409 스키마.
 * (손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/rules-policy/rules-policy-contract.test.ts가 대조한다.
 */
export const DOMAIN_GROUPS_SCHEMAS = {
  "DomainClassRequestMark": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "doc",
      "op"
    ],
    "description": "이 분류를 바꾸는 진행 중 신청",
    "properties": {
      "doc": {
        "type": [
          "string",
          "null"
        ],
        "description": "신청번호 — 볼 수 없는 문서면 null"
      },
      "op": {
        "type": "string",
        "enum": [
          "change",
          "retire"
        ]
      }
    }
  },
  "DomainClass": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "ver",
      "src",
      "groupId",
      "name",
      "fw",
      "description",
      "status",
      "domainCount",
      "termCount",
      "request"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "src": {
        "type": "string",
        "enum": [
          "common",
          "org"
        ]
      },
      "groupId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "fw": {
        "type": "string",
        "description": "연결 형식단어(없으면 빈 글자) — domain_classes.format_word, 비어 있으면 이 분류를 가리키는 형식단어"
      },
      "description": {
        "type": "string"
      },
      "status": {
        "type": "string",
        "enum": [
          "active",
          "retired"
        ],
        "description": "active 유효 · retired 사용 중지"
      },
      "domainCount": {
        "type": "integer",
        "minimum": 0
      },
      "termCount": {
        "type": "integer",
        "minimum": 0
      },
      "request": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DomainClassRequestMark"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "DomainGroupBlocks": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "edit",
      "status",
      "name"
    ],
    "description": "못 하는 이유(@neodb/rules domainGroupBlocks) — null이면 할 수 있다. 권한과 내 바구니는 화면이 더 본다",
    "properties": {
      "edit": {
        "type": [
          "string",
          "null"
        ]
      },
      "status": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "DomainGroup": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "rev",
      "src",
      "name",
      "description",
      "status",
      "domainCount",
      "termCount",
      "classes",
      "blocks"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "src": {
        "type": "string",
        "enum": [
          "common",
          "org"
        ]
      },
      "name": {
        "type": "string"
      },
      "description": {
        "type": "string"
      },
      "status": {
        "type": "string",
        "enum": [
          "active",
          "retired"
        ],
        "description": "active 유효 · retired 사용 중지"
      },
      "domainCount": {
        "type": "integer",
        "minimum": 0
      },
      "termCount": {
        "type": "integer",
        "minimum": 0
      },
      "classes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainClass"
        }
      },
      "blocks": {
        "$ref": "#/components/schemas/DomainGroupBlocks"
      }
    }
  },
  "DomainClassPending": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "doc",
      "groupId",
      "name",
      "fw",
      "description"
    ],
    "description": "결재 중인 새 분류 — 볼 수 없는 문서면 doc null · fw · description 빈 글자. 내 바구니의 새 분류는 화면이 더한다",
    "properties": {
      "doc": {
        "type": [
          "string",
          "null"
        ]
      },
      "groupId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "fw": {
        "type": "string"
      },
      "description": {
        "type": "string"
      }
    }
  },
  "DomainGroupList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "pending"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainGroup"
        }
      },
      "pending": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainClassPending"
        }
      }
    }
  },
  "DomainRef": {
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
  },
  "DomainGroupLogRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "at",
      "act",
      "target",
      "detail",
      "why",
      "by"
    ],
    "properties": {
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "act": {
        "type": "string",
        "enum": [
          "add",
          "edit",
          "retire",
          "reuse"
        ]
      },
      "target": {
        "type": "string"
      },
      "detail": {
        "type": "object",
        "additionalProperties": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "minItems": 2,
          "maxItems": 2
        },
        "description": "바뀐 칸 [전, 후]"
      },
      "why": {
        "type": "string"
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      }
    }
  },
  "DomainGroupDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "group",
      "domains",
      "log"
    ],
    "properties": {
      "group": {
        "$ref": "#/components/schemas/DomainGroup"
      },
      "domains": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainRef"
        },
        "maxItems": 200,
        "description": "이름 순 200개까지 — 전체 수는 group.domainCount"
      },
      "log": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainGroupLogRow"
        },
        "maxItems": 100,
        "description": "최근 순"
      }
    }
  },
  "DomainClassHistoryRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "op",
      "doc",
      "at",
      "by",
      "why",
      "diff"
    ],
    "description": "반영된 신청 — 원천은 결재 문서 항목(appr.doc_items kind class)",
    "properties": {
      "ver": {
        "type": [
          "integer",
          "null"
        ]
      },
      "op": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire"
        ]
      },
      "doc": {
        "type": "string"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      },
      "why": {
        "type": [
          "string",
          "null"
        ],
        "description": "사용 중지 사유 — 그 밖은 null"
      },
      "diff": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "field",
            "before",
            "after"
          ],
          "properties": {
            "field": {
              "type": "string",
              "enum": [
                "name",
                "fw",
                "group",
                "description"
              ]
            },
            "before": {
              "type": "string"
            },
            "after": {
              "type": "string"
            }
          }
        }
      }
    }
  },
  "DomainClassDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "class",
      "group",
      "domains",
      "terms",
      "history"
    ],
    "properties": {
      "class": {
        "$ref": "#/components/schemas/DomainClass"
      },
      "group": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "id",
          "name",
          "src"
        ],
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string"
          },
          "src": {
            "type": "string",
            "enum": [
              "common",
              "org"
            ]
          }
        }
      },
      "domains": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainRef"
        },
        "maxItems": 200
      },
      "terms": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainRef"
        },
        "maxItems": 20,
        "description": "이 분류의 도메인을 쓰는 용어 — 전체 수는 class.termCount"
      },
      "history": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DomainClassHistoryRow"
        },
        "maxItems": 100
      }
    }
  },
  "DomainGroupRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "description",
      "why"
    ],
    "description": "@neodb/domain checkDomainGroupBody — 셋 다 필수",
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 40,
        "pattern": "^[^<>]*$"
      },
      "description": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "DomainGroupStatusRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status",
      "why"
    ],
    "description": "@neodb/domain checkDomainGroupStatusBody",
    "properties": {
      "status": {
        "type": "string",
        "enum": [
          "active",
          "retired"
        ],
        "description": "active 유효 · retired 사용 중지"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "DomainGroupStaleConflict": {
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
      "field": {
        "type": "string"
      },
      "requestId": {
        "type": "string"
      },
      "detail": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "rev"
        ],
        "properties": {
          "rev": {
            "type": "integer",
            "minimum": 1
          }
        }
      }
    },
    "description": "지금 rev"
  },
  "DomainGroupStateConflict": {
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
        "const": "CONFLICT_STATE"
      },
      "message": {
        "type": "string"
      },
      "field": {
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
            "enum": [
              "common",
              "name_locked",
              "in_use",
              "pending",
              "same"
            ]
          }
        }
      }
    },
    "description": "common 공통 그룹 · name_locked 묶인 분류 · 도메인이 있어 이름 잠김 · in_use 사용 중인 분류 · pending 신청 중인 분류 · same 바뀐 것 없음"
  },
  "DomainGroupNameConflict": {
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
        "const": "CONFLICT_DUPLICATE"
      },
      "message": {
        "type": "string"
      },
      "field": {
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
            "const": "name"
          }
        }
      }
    },
    "description": "같은 이름의 그룹(대소문자 무시) — field name"
  },
  "DomainGroupCreateConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/DomainGroupNameConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "DomainGroupConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/DomainGroupStaleConflict"
      },
      {
        "$ref": "#/components/schemas/DomainGroupStateConflict"
      },
      {
        "$ref": "#/components/schemas/DomainGroupNameConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "ClassFields": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "fw",
      "groupId",
      "description"
    ],
    "description": "분류의 네 칸(@neodb/domain ClassFields)",
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 20,
        "pattern": "\\S"
      },
      "fw": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200,
        "pattern": "\\S",
        "description": "연결 형식단어"
      },
      "groupId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "\\S"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      }
    }
  },
  "ClassFieldsChanged": {
    "type": "object",
    "additionalProperties": false,
    "required": [],
    "description": "바뀐 칸만(하나 이상)",
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 20,
        "pattern": "\\S"
      },
      "fw": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200,
        "pattern": "\\S"
      },
      "groupId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "\\S"
      },
      "description": {
        "type": "string",
        "maxLength": 500
      }
    },
    "minProperties": 1
  },
  "ApprovalClassAdd": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "op",
      "name",
      "after"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "const": "class"
      },
      "op": {
        "type": "string",
        "const": "add"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 20,
        "pattern": "\\S"
      },
      "after": {
        "$ref": "#/components/schemas/ClassFields"
      }
    }
  },
  "ApprovalClassChange": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "op",
      "id",
      "ver",
      "name",
      "after"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "const": "class"
      },
      "op": {
        "type": "string",
        "const": "change"
      },
      "id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "\\S",
        "description": "분류 id"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "읽을 때의 버전(DomainClass.ver)"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 20,
        "pattern": "\\S"
      },
      "after": {
        "$ref": "#/components/schemas/ClassFieldsChanged"
      }
    }
  },
  "ApprovalClassRetire": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "op",
      "id",
      "ver",
      "name",
      "why"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "const": "class"
      },
      "op": {
        "type": "string",
        "const": "retire"
      },
      "id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "pattern": "\\S",
        "description": "분류 id"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "읽을 때의 버전(DomainClass.ver)"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 20,
        "pattern": "\\S"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000,
        "pattern": "\\S",
        "description": "사용 중지 사유(BH-domain-groups-054) — appr.doc_items.why에 저장하고 결재 상세 · 분류 변경 이력에 보인다. 신청 전체의 사유(documents.why)와 따로다"
      }
    }
  }
} as const;

/** 연산 설명 — 매개변수 · 성공 응답 · 409 스키마 */
export const DOMAIN_GROUPS_OPS = {
  "domainGroupsList": {
    "summary": "도메인 그룹 · 분류 목록",
    "description": "그룹(공통 먼저, 이름 순)과 그 아래 분류 전부. 검색 · 출처 · 상태는 화면이 거른다(그룹 수십 · 분류 수백이라 쪽을 나누지 않는다). 분류의 도메인 = 이름이 그 분류로 시작하는 사용 중 도메인(rules parseDomName). 머리 배지 수(공통 n · 기관 m)는 items의 src로 센다.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/DomainGroupList"
      }
    }
  },
  "domainGroupsCreate": {
    "summary": "그룹 추가",
    "description": "결재 없이 바로 만든다(기관 그룹). 변경 기록(act add) · 감사 한 줄(@neodb/domain DOMAIN_GROUP_ACT_NAME)을 같은 트랜잭션에 쓴다.",
    "params": {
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
      "status": 201,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/DomainGroup"
      },
      "headers": {
        "ETag": {
          "description": "새 rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/DomainGroupCreateConflict"
    }
  },
  "domainGroupsGet": {
    "summary": "그룹 상세",
    "description": "그룹 · 속한 도메인 · 변경 기록. ETag = rev.",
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
        "description": "그룹 id"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/DomainGroupDetail"
      },
      "headers": {
        "ETag": {
          "description": "rev",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "domainGroupsUpdate": {
    "summary": "그룹 이름 · 설명 고치기",
    "description": "이름 · 설명 · 사유를 모두 보낸다. 서버가 rules domainGroupBlocks · domainGroupFormProblems로 다시 확인한다 — 공통 그룹, 분류 · 도메인이 묶인 그룹의 이름, 바뀐 것 없음은 409. 변경 기록(act edit) · 감사를 같은 트랜잭션에 쓴다.",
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
        "description": "그룹 id"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/DomainGroup"
      },
      "headers": {
        "ETag": {
          "description": "새 rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/DomainGroupConflict"
    }
  },
  "domainGroupsSetStatus": {
    "summary": "그룹 사용 중지 · 다시 사용",
    "description": "사용 중지는 사용 중인 분류와 이 그룹을 가리키는 진행 중 신청이 없을 때만. 이미 그 상태면 409 same. 변경 기록(act retire · reuse) · 감사를 같은 트랜잭션에 쓴다.",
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
        "description": "그룹 id"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/DomainGroup"
      },
      "headers": {
        "ETag": {
          "description": "새 rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/DomainGroupConflict"
    }
  },
  "domainClassesGet": {
    "summary": "분류 상세",
    "description": "분류 · 그룹 · 도메인 · 그 도메인을 쓰는 용어 · 변경 이력. 분류의 추가 · 변경 · 사용 중지는 사전 신청이다(approvalsCreate — ApprovalClassItem).",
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
        "description": "분류 id"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/DomainClassDetail"
      }
    }
  }
} as const;
