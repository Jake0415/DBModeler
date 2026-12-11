/**
 * candidates 계약(T-P3-202a) — 계약 조각 packages/api-client/contract/fragments/candidates.openapi.json(T-P3-201)의 components.schemas(공용 오류 · IdempotencyKeyConflict · x-adds-to 칸 제외 —
 * candLinks는 approvals-contract.ts ApprovalCreate에) · operation summary · description · 매개변수(행위자 헤더 제외 — 문서 내보내기가 붙인다) · 성공 응답 · 409 스키마를 그대로 옮겼다
 * (손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/candidates/candidates-contract.test.ts가 대조한다.
 */
export const CANDIDATES_SCHEMAS = {
  "Person": {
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
        ]
      }
    },
    "description": "사람 — 계정이 지워졌으면 name null"
  },
  "CandKind": {
    "type": "string",
    "enum": [
      "word",
      "term"
    ],
    "description": "단어 · 용어"
  },
  "CandState": {
    "type": "string",
    "enum": [
      "open",
      "converting",
      "done",
      "rejected",
      "guided"
    ],
    "description": "대기 · 신청 전환 · 등록 완료 · 반려 · 기존 표준어 안내"
  },
  "CandStandard": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "kind",
      "src",
      "name",
      "abbr"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "kind": {
        "type": "string",
        "enum": [
          "word",
          "term",
          "entity-term"
        ]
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
      "abbr": {
        "type": "string"
      }
    }
  },
  "CandPlaceHere": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "entId",
      "entName",
      "attrId",
      "attrName"
    ],
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "entId": {
        "type": "string"
      },
      "entName": {
        "type": "string"
      },
      "attrId": {
        "type": [
          "string",
          "null"
        ]
      },
      "attrName": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "Candidate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "rev",
      "kind",
      "name",
      "abbr",
      "state",
      "placeCount",
      "createdAt",
      "createdBy",
      "doc",
      "similar"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "rev": {
        "type": "integer",
        "minimum": 1,
        "description": "낙관적 잠금 — 처리 요청의 If-Match"
      },
      "kind": {
        "$ref": "#/components/schemas/CandKind"
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string",
        "description": "제안 약어(없으면 빈 문자열)"
      },
      "state": {
        "$ref": "#/components/schemas/CandState"
      },
      "placeCount": {
        "type": "integer",
        "minimum": 0,
        "description": "발생 위치 수(전체)"
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "createdBy": {
        "$ref": "#/components/schemas/Person",
        "description": "최초 요청자"
      },
      "doc": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "visible"
            ],
            "properties": {
              "id": {
                "type": [
                  "string",
                  "null"
                ],
                "description": "신청번호 — 볼 수 없는 문서면 null(진행 중 문서의 번호를 드러내지 않는다 — 설계 §13.2)"
              },
              "visible": {
                "type": "boolean",
                "description": "열람할 수 있는가(false면 링크하지 않는다)"
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "전환 · 연결한 신청(없으면 null). 반려 · 회수된 신청이면 state는 다시 open이고 번호는 남는다"
      },
      "similar": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/CandStandard"
          },
          {
            "type": "null"
          }
        ],
        "description": "유사 표준어 하나(@neodb/rules similarStandard)"
      },
      "here": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CandPlaceHere"
        },
        "description": "(area를 준 목록에만) 그 업무 영역의 발생 위치 — 모델 화면의 단어 승인 대기 띠 · 후보 승인 알림(BH-model-017 · 125 · 126)"
      }
    }
  },
  "CandidatePage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "total",
      "counts"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Candidate"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "description": "state 조건까지 적용한 수"
      },
      "counts": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "all",
          "open",
          "converting",
          "done",
          "rejected",
          "guided"
        ],
        "properties": {
          "all": {
            "type": "integer",
            "minimum": 0
          },
          "open": {
            "type": "integer",
            "minimum": 0
          },
          "converting": {
            "type": "integer",
            "minimum": 0
          },
          "done": {
            "type": "integer",
            "minimum": 0
          },
          "rejected": {
            "type": "integer",
            "minimum": 0
          },
          "guided": {
            "type": "integer",
            "minimum": 0
          }
        }
      }
    }
  },
  "CandPlace": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "areaId",
      "areaName",
      "systemName",
      "ver",
      "entId",
      "entName",
      "attrId",
      "attrName",
      "by",
      "at"
    ],
    "properties": {
      "areaId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "areaName": {
        "type": [
          "string",
          "null"
        ]
      },
      "systemName": {
        "type": [
          "string",
          "null"
        ]
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1
      },
      "entId": {
        "type": [
          "string",
          "null"
        ]
      },
      "entName": {
        "type": "string"
      },
      "attrId": {
        "type": [
          "string",
          "null"
        ]
      },
      "attrName": {
        "type": [
          "string",
          "null"
        ]
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      }
    },
    "description": "areaId가 null이면 열 수 없는 위치(조회 범위 밖 · 지워진 영역) — 그때 areaName · systemName · ver · entId · attrId도 null이고 이름(entName · attrName)만 온다(D-109 3 · rules candPlaceView)"
  },
  "CandidateDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "rev",
      "kind",
      "name",
      "abbr",
      "state",
      "placeCount",
      "createdAt",
      "createdBy",
      "doc",
      "similar",
      "why",
      "places",
      "requesters",
      "openRequest",
      "closed"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "rev": {
        "type": "integer",
        "minimum": 1,
        "description": "낙관적 잠금 — 처리 요청의 If-Match"
      },
      "kind": {
        "$ref": "#/components/schemas/CandKind"
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string",
        "description": "제안 약어(없으면 빈 문자열)"
      },
      "state": {
        "$ref": "#/components/schemas/CandState"
      },
      "placeCount": {
        "type": "integer",
        "minimum": 0,
        "description": "발생 위치 수(전체)"
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "createdBy": {
        "$ref": "#/components/schemas/Person",
        "description": "최초 요청자"
      },
      "doc": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "visible"
            ],
            "properties": {
              "id": {
                "type": [
                  "string",
                  "null"
                ],
                "description": "신청번호 — 볼 수 없는 문서면 null(진행 중 문서의 번호를 드러내지 않는다 — 설계 §13.2)"
              },
              "visible": {
                "type": "boolean",
                "description": "열람할 수 있는가(false면 링크하지 않는다)"
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "전환 · 연결한 신청(없으면 null). 반려 · 회수된 신청이면 state는 다시 open이고 번호는 남는다"
      },
      "similar": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/CandStandard"
          },
          {
            "type": "null"
          }
        ],
        "description": "유사 표준어 하나(@neodb/rules similarStandard)"
      },
      "why": {
        "type": "string",
        "description": "등록 사유"
      },
      "places": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CandPlace"
        }
      },
      "requesters": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Person"
        },
        "description": "최초 요청자 먼저 — 처리 알림을 받는 사람"
      },
      "openRequest": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "docId",
              "itemKey"
            ],
            "properties": {
              "docId": {
                "type": "string"
              },
              "itemKey": {
                "type": "string"
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "같은 이름을 추가하는 다른 진행 중 신청 — 배너 · [연결]. 없거나 호출자가 볼 수 없는 신청이면 null(docId · itemKey를 싣지 않는다)"
      },
      "closed": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "state",
              "why",
              "by",
              "at",
              "standard"
            ],
            "properties": {
              "state": {
                "type": "string",
                "enum": [
                  "rejected",
                  "guided"
                ]
              },
              "why": {
                "type": "string"
              },
              "by": {
                "$ref": "#/components/schemas/Person"
              },
              "at": {
                "type": "string",
                "format": "date-time"
              },
              "standard": {
                "oneOf": [
                  {
                    "$ref": "#/components/schemas/CandStandard"
                  },
                  {
                    "type": "null"
                  }
                ]
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "DA가 닫은 처리"
      }
    }
  },
  "CandPlaceInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "areaId",
      "ver",
      "entId",
      "entName"
    ],
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "maximum": 2147483647
      },
      "entId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "entName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "attrId": {
        "type": [
          "string",
          "null"
        ],
        "minLength": 1,
        "maxLength": 100
      },
      "attrName": {
        "type": [
          "string",
          "null"
        ],
        "minLength": 1,
        "maxLength": 200
      }
    },
    "description": "속성 없이 엔터티만이면 attrId · attrName 둘 다 null"
  },
  "CandRegisterItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "name"
    ],
    "properties": {
      "kind": {
        "$ref": "#/components/schemas/CandKind"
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
      "why": {
        "type": "string",
        "maxLength": 1000
      },
      "places": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CandPlaceInput"
        },
        "maxItems": 200
      }
    }
  },
  "CandRegisterRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CandRegisterItem"
        },
        "minItems": 1,
        "maxItems": 100
      }
    }
  },
  "CandRegistered": {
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
            "candidate",
            "created",
            "reopened",
            "added"
          ],
          "properties": {
            "candidate": {
              "$ref": "#/components/schemas/Candidate"
            },
            "created": {
              "type": "boolean",
              "description": "새 후보인가"
            },
            "reopened": {
              "type": "boolean",
              "description": "닫힌 후보를 다시 열었나"
            },
            "added": {
              "type": "integer",
              "minimum": 0,
              "description": "새로 더한 발생 위치 수"
            }
          }
        },
        "description": "요청 순서"
      }
    }
  },
  "CandLinkRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "docId",
      "itemKey"
    ],
    "properties": {
      "docId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      },
      "itemKey": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64
      }
    }
  },
  "CandRejectRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "why"
    ],
    "properties": {
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "CandGuideRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "why",
      "itemId"
    ],
    "properties": {
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      },
      "itemId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      }
    }
  },
  "CandidateDecided": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "candidate",
      "notified"
    ],
    "properties": {
      "candidate": {
        "$ref": "#/components/schemas/CandidateDetail"
      },
      "notified": {
        "type": "integer",
        "minimum": 0,
        "description": "알림을 받을 요청자 수(토스트 ‘요청자 n명에게 알림’)"
      }
    }
  },
  "CandStateConflict": {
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
          "reason",
          "state"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "state",
              "doc",
              "standard"
            ]
          },
          "state": {
            "$ref": "#/components/schemas/CandState"
          }
        }
      }
    },
    "description": "state = 그사이 처리됨 · doc = 이을 수 없는 신청 · standard = 안내할 표준이 사용 중이 아님"
  },
  "CandStaleConflict": {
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
  "CandConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/CandStateConflict"
      },
      {
        "$ref": "#/components/schemas/CandStaleConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "CandRegisterConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  }
} as const;

export const CANDIDATES_OPS = {
  "candidatesList": {
    "summary": "후보 목록",
    "description": "기본은 대기(state=open). 정렬 = 등록 순(createdAt · id). counts는 state 조건 없이 센 상태별 수(area를 주면 그 영역 안에서) — 칩 숫자 · 메뉴 숫자 · 모델 화면의 ‘후보 대기 n’. area는 호출자가 model.view로 볼 수 있는 업무 영역만(아니면 403).",
    "params": {
      "state": {
        "name": "state",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "open",
            "converting",
            "done",
            "rejected",
            "guided"
          ],
          "default": "open"
        }
      },
      "area": {
        "name": "area",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "발생 위치가 이 업무 영역인 후보만"
      },
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 500
        },
        "description": "앞 응답의 nextCursor. 첫 쪽은 비운다"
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
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/CandidatePage"
      }
    }
  },
  "candidatesRegister": {
    "summary": "후보 등록",
    "description": "모델 화면 사전 패널 · 자동 완성 · 표준 맞추기에서 한 번에 여러 건. 같은 (종류, 이름) 후보가 있으면 발생 위치만 더한다 — 이미 있는 위치(영역 · 엔터티 · 속성)는 건너뛰고, 닫힌 후보는 새 위치가 생기면 대기로, 등록 완료는 그 이름의 표준이 사전에서 사라졌을 때만 다시 대기(rules candTransition register). 발생 위치의 업무 영역마다 model.edit 권한을 다시 본다(아니면 403 FORBIDDEN_SCOPE). 엔터티 · 속성 이름은 저장 전 편집일 수 있어 화면이 보낸 글자를 기록한다. 모두 한 트랜잭션, DA에게 알림(rules candRegisterNotices).",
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
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/CandRegistered"
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/CandRegisterConflict"
    }
  },
  "candidatesGet": {
    "summary": "후보 상세",
    "description": "발생 위치 · 요청자 · 같은 이름의 진행 중 신청 · DA가 닫은 처리. 조회 범위 밖 시스템의 발생 위치는 areaId · areaName · systemName · ver · entId · attrId가 null이고 이름만 온다(화면 ‘다른 시스템 › 엔터티’ — BH-candidates-019, rules candPlaceView).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "후보 id"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/CandidateDetail"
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
  "candidatesLink": {
    "summary": "진행 중 신청에 연결",
    "description": "[{신청번호}에 연결] — 대기 후보를 같은 이름을 추가하는 결재 중 사전 신청 항목에 잇는다(rules candLinkable). 이을 수 없는 문서 · 항목이면 409 reason doc. 요청자에게 알림. 감사 한 줄을 같은 트랜잭션에 쓴다(@neodb/domain CAND_AUDIT_ACTS — 대상 = 후보 이름).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "후보 id"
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
        "$ref": "#/components/schemas/CandidateDecided"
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
      "$ref": "#/components/schemas/CandConflict"
    }
  },
  "candidatesReject": {
    "summary": "반려",
    "description": "대기 후보를 반려로 닫는다. 사유 필수, 요청자에게 알림. 해당 속성은 미준수로 남는다. 감사 한 줄을 같은 트랜잭션에 쓴다(@neodb/domain CAND_AUDIT_ACTS — 대상 = 후보 이름).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "후보 id"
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
        "$ref": "#/components/schemas/CandidateDecided"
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
      "$ref": "#/components/schemas/CandConflict"
    }
  },
  "candidatesGuide": {
    "summary": "기존 표준어 사용 안내",
    "description": "대기 후보를 기존 표준어 안내로 닫는다. itemId = 안내할 표준(같은 종류의 사용 중 항목 — 아니면 409 reason standard). 안내 문구 필수, 요청자에게 알림. 감사 한 줄을 같은 트랜잭션에 쓴다(@neodb/domain CAND_AUDIT_ACTS — 대상 = 후보 이름).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "후보 id"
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
        "$ref": "#/components/schemas/CandidateDecided"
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
      "$ref": "#/components/schemas/CandConflict"
    }
  },
  "candidatesReopen": {
    "summary": "다시 열기",
    "description": "반려 · 기존 표준어 안내로 닫은 후보를 대기로. 신청 전환 · 등록 완료는 되돌리지 않는다(그 신청을 회수 · 반려하면 저절로 대기). 알림 없음(notified 0). 감사 한 줄을 같은 트랜잭션에 쓴다(@neodb/domain CAND_AUDIT_ACTS — 대상 = 후보 이름).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "후보 id"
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
        "$ref": "#/components/schemas/CandidateDecided"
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
      "$ref": "#/components/schemas/CandConflict"
    }
  }
} as const;
