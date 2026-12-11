/**
 * 공표 차수 · 영구 삭제 · 연관 재진단 계약(T-P3-202b) — 계약 조각 packages/api-client/contract/fragments/dict-publish.openapi.json(T-P3-201)의
 * components.schemas(공용 오류 · DictKind · IdempotencyKeyConflict 제외)와 operation summary · description · 매개변수($ref는 풀어서 — 행위자 헤더 제외)를 그대로 옮겼다.
 * x-adds-to 칸은 가리킨 조각의 앱 사본(dict-schemas · dict-changes-contract)에 옮겼다. 조각과 같은지는 test/dict/dict-publish-contract.test.ts가 대조한다.
 */
export const DICT_PUBLISH_SCHEMAS = {
  "ActorConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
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
  "DictLife": {
    "type": "string",
    "enum": [
      "active",
      "retired",
      "archived"
    ],
    "description": "유효 · 사용 중지 · 삭제 보관(V0)"
  },
  "PublicationState": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "round",
      "at",
      "by",
      "why",
      "pending"
    ],
    "properties": {
      "round": {
        "type": "integer",
        "minimum": 0,
        "description": "지금 차수(0 = 공표 전)"
      },
      "at": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "by": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/Person"
          },
          {
            "type": "null"
          }
        ]
      },
      "why": {
        "type": [
          "string",
          "null"
        ]
      },
      "pending": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "targetHash",
          "changes",
          "items",
          "adds",
          "chgs",
          "rets"
        ],
        "properties": {
          "targetHash": {
            "type": "string",
            "pattern": "^[0-9a-f]{64}$"
          },
          "changes": {
            "type": "integer",
            "minimum": 0,
            "description": "변경 기록 수"
          },
          "items": {
            "type": "integer",
            "minimum": 0,
            "description": "항목 수(같은 항목의 여러 변경은 하나)"
          },
          "adds": {
            "type": "integer",
            "minimum": 0
          },
          "chgs": {
            "type": "integer",
            "minimum": 0
          },
          "rets": {
            "type": "integer",
            "minimum": 0,
            "description": "사용 중지(삭제 포함)"
          }
        }
      }
    }
  },
  "Publication": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "round",
      "at",
      "by",
      "why",
      "changes",
      "items",
      "adds",
      "chgs",
      "rets"
    ],
    "properties": {
      "round": {
        "type": "integer",
        "minimum": 1
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      },
      "why": {
        "type": "string"
      },
      "changes": {
        "type": "integer",
        "minimum": 0,
        "description": "변경 기록 수"
      },
      "items": {
        "type": "integer",
        "minimum": 0,
        "description": "항목 수(같은 항목의 여러 변경은 하나)"
      },
      "adds": {
        "type": "integer",
        "minimum": 0
      },
      "chgs": {
        "type": "integer",
        "minimum": 0
      },
      "rets": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 중지(삭제 포함)"
      }
    }
  },
  "PublicationPage": {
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
          "$ref": "#/components/schemas/Publication"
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
  "PublicationItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "docId",
      "docVisible",
      "itemKey",
      "kind",
      "itemId",
      "name",
      "act"
    ],
    "properties": {
      "docId": {
        "type": "string"
      },
      "docVisible": {
        "type": "boolean"
      },
      "itemKey": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "itemId": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": "string"
      },
      "act": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire",
          "delete"
        ]
      }
    }
  },
  "PublicationDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "round",
      "at",
      "by",
      "why",
      "changes",
      "items",
      "adds",
      "chgs",
      "rets",
      "changeItems",
      "nextCursor"
    ],
    "properties": {
      "round": {
        "type": "integer",
        "minimum": 1
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      },
      "why": {
        "type": "string"
      },
      "changes": {
        "type": "integer",
        "minimum": 0,
        "description": "변경 기록 수"
      },
      "items": {
        "type": "integer",
        "minimum": 0,
        "description": "항목 수(같은 항목의 여러 변경은 하나)"
      },
      "adds": {
        "type": "integer",
        "minimum": 0
      },
      "chgs": {
        "type": "integer",
        "minimum": 0
      },
      "rets": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 중지(삭제 포함)"
      },
      "changeItems": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PublicationItem"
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
  "PublishRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "why",
      "targetHash"
    ],
    "properties": {
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      },
      "targetHash": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      }
    }
  },
  "PublishStaleConflict": {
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
          "reason",
          "state"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "round",
              "targets"
            ]
          },
          "state": {
            "$ref": "#/components/schemas/PublicationState"
          }
        }
      }
    },
    "description": "round = 그사이 다른 공표 · targets = 확인한 뒤 대상이 바뀜"
  },
  "PublishEmptyConflict": {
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
              "empty"
            ]
          }
        }
      }
    },
    "description": "공표할 변경이 없음"
  },
  "PublishConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/PublishStaleConflict"
      },
      {
        "$ref": "#/components/schemas/PublishEmptyConflict"
      },
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "PurgeRefs": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "models",
      "terms",
      "domains",
      "codes",
      "archived"
    ],
    "properties": {
      "models": {
        "type": "integer",
        "minimum": 0
      },
      "terms": {
        "type": "integer",
        "minimum": 0
      },
      "domains": {
        "type": "integer",
        "minimum": 0
      },
      "codes": {
        "type": "integer",
        "minimum": 0
      },
      "archived": {
        "type": "integer",
        "minimum": 0
      }
    },
    "description": "남은 참조 수(@neodb/rules DictRefCounts) — archived = 외래 키가 남은 삭제 보관 항목(먼저 영구 삭제)"
  },
  "PurgeCheck": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "ver",
      "block",
      "impact",
      "doc"
    ],
    "properties": {
      "name": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "block": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "reason",
              "refs",
              "text"
            ],
            "properties": {
              "reason": {
                "type": "string",
                "enum": [
                  "not_archived",
                  "pending",
                  "referenced"
                ]
              },
              "refs": {
                "oneOf": [
                  {
                    "$ref": "#/components/schemas/PurgeRefs"
                  },
                  {
                    "type": "null"
                  }
                ]
              },
              "text": {
                "type": "string",
                "description": "참조 글(‘모델 2곳 · 용어 3개’) — 다른 이유면 빈 문자열"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "impact": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "work",
              "review",
              "confirmed"
            ],
            "properties": {
              "work": {
                "type": "integer",
                "minimum": 0
              },
              "review": {
                "type": "integer",
                "minimum": 0
              },
              "confirmed": {
                "type": "integer",
                "minimum": 0
              }
            }
          },
          {
            "type": "null"
          }
        ]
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
                "type": "string"
              },
              "visible": {
                "type": "boolean"
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "근거 결재 — 삭제가 반영된 문서"
      }
    }
  },
  "PurgeRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "confirmName",
      "why"
    ],
    "properties": {
      "confirmName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200,
        "description": "항목 이름과 글자 그대로 같아야 한다 — 다르면 400 VALIDATION_FORMAT(field confirmName)"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "PurgeLogEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "at",
      "kind",
      "itemId",
      "name",
      "who",
      "why",
      "doc"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^[1-9][0-9]*$"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "itemId": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "who": {
        "$ref": "#/components/schemas/Person"
      },
      "why": {
        "type": "string"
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
                "type": "string"
              },
              "visible": {
                "type": "boolean"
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
  "PurgeLogPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PurgeLogEntry"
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
        "minimum": 0
      }
    }
  },
  "PurgeBlockedConflict": {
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
          "refs",
          "text"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "not_archived",
              "pending",
              "referenced"
            ]
          },
          "refs": {
            "oneOf": [
              {
                "$ref": "#/components/schemas/PurgeRefs"
              },
              {
                "type": "null"
              }
            ]
          },
          "text": {
            "type": "string"
          }
        }
      }
    },
    "description": "not_archived = 삭제 보관이 아님 · pending = 진행 중 신청 · referenced = 참조가 남음"
  },
  "PurgeStaleConflict": {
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
          "ver"
        ],
        "properties": {
          "ver": {
            "type": "integer",
            "minimum": 1
          }
        }
      }
    },
    "description": "지금 항목 버전"
  },
  "PurgeConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/PurgeBlockedConflict"
      },
      {
        "$ref": "#/components/schemas/PurgeStaleConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "DictRelatedRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "relation",
      "id",
      "kind",
      "name",
      "abbr",
      "why"
    ],
    "properties": {
      "relation": {
        "type": "string",
        "description": "관계(‘이 단어를 쓰는 용어’ · ‘구성 단어’ · ‘도메인’ …)"
      },
      "id": {
        "type": [
          "string",
          "null"
        ],
        "description": "사전에 없는 항목이면 null"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string"
      },
      "why": {
        "type": [
          "string",
          "null"
        ],
        "description": "재검토 사유 — null이면 정상"
      }
    }
  },
  "DictRelated": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "total",
      "bad",
      "domainCandidates",
      "at"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictRelatedRow"
        },
        "maxItems": 200
      },
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "bad": {
        "type": "integer",
        "minimum": 0,
        "description": "재검토 수"
      },
      "domainCandidates": {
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
        },
        "maxItems": 3,
        "description": "용어의 도메인이 사전에 없을 때 같은 이름의 도메인 후보"
      },
      "at": {
        "type": "string",
        "format": "date-time",
        "description": "계산한 때"
      }
    }
  },
  "DictChangePublishRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "pos",
      "round",
      "at",
      "by",
      "why",
      "changes",
      "items"
    ],
    "properties": {
      "pos": {
        "type": "integer",
        "minimum": 0,
        "description": "이 쪽에서 몇 번째 줄인가(0부터 — items와 합친 순서)"
      },
      "round": {
        "type": "integer",
        "minimum": 1
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      },
      "why": {
        "type": "string"
      },
      "changes": {
        "type": "integer",
        "minimum": 1
      },
      "items": {
        "type": "integer",
        "minimum": 1
      }
    }
  }
} as const;

export const DICT_PUBLISH_OPS = {
  "publicationsGetState": {
    "summary": "지금 차수 · 미공표 변경",
    "description": "머리 배지 · [공표 (미공표 n건)] · 공표 창의 요약. 한 번도 공표하지 않았으면 round 0 · at null. pending = 직전 공표 이후 반영된 변경(진행 중 신청 제외) — 대상이 없으면 changes 0. ETag = round(공표 요청의 If-Match).",
    "params": {},
    "ok": {
      "description": "성공",
      "headers": {
        "ETag": {
          "description": "round",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "publicationsList": {
    "summary": "공표 차수 목록",
    "description": "최근 차수부터.",
    "params": {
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
      "description": "성공"
    }
  },
  "publicationsCreate": {
    "summary": "공표",
    "description": "차수 + 1. 한 트랜잭션(@neodb/db publishDict): 대상 확인 → 차수 · 실린 변경 저장 → 기관 항목의 제정차수(공통 항목은 그대로) → 감사(사전 공표) → 모두에게 알림(rules dictPublishedNotices). If-Match = 화면이 본 round, targetHash = 공표 창을 열 때 받은 값. 그사이 다른 공표면 409 reason round, 새 승인이 반영됐으면 reason targets(detail.state = 지금 상태 — 요약을 다시 보여 준다), 대상이 없으면 reason empty. 항목 버전 · 변경일 · 판정 세대는 바뀌지 않는다.",
    "params": {
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag. 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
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
      "description": "성공"
    }
  },
  "publicationsGet": {
    "summary": "차수 하나 · 실린 변경",
    "description": "공표 때 고정된 목록 — 그 뒤 항목이 바뀌거나 영구 삭제돼도 그대로다. changeItems는 커서로 다음 쪽.",
    "params": {
      "round": {
        "name": "round",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 2147483647
        }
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
      "description": "성공"
    }
  },
  "dictionaryExportChanges": {
    "summary": "변경 내역 내려받기(CSV)",
    "description": "목록과 같은 조건(q · act · per)으로 걸러 1만 건까지. UTF-8 BOM, 첫 줄 ‘필터: {기간 · 종류 · 검색}’, 열 = 반영 시각 · 항목 · 항목 ID · 종류 · 변경 · 반영 구분 · 버전 · 내용(칸별 전후) · 신청 · 처리 · 공표(‘n차’ · ‘미공표’) · 모델 사용처 수(호출자가 볼 수 있는 시스템만). = + - @ 탭 · 줄바꿈으로 시작하는 값은 작은따옴표로 막는다. 공표 행도 한 줄. 파일 이름 ‘표준사전_변경내역_{기간}_{n}건.csv’(Content-Disposition). 감사 ‘내려받기 — 사전 변경 내역’을 남기지 못하면 파일을 주지 않는다. 0건이면 머리만.",
    "params": {
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 100
        }
      },
      "act": {
        "name": "act",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "add",
            "change",
            "retire",
            "publish"
          ],
          "default": "all"
        }
      },
      "per": {
        "name": "per",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "7",
            "30",
            "pub",
            "all"
          ],
          "default": "30"
        }
      }
    },
    "ok": {
      "description": "성공",
      "headers": {
        "Content-Disposition": {
          "description": "attachment; filename*=UTF-8''…",
          "schema": {
            "type": "string"
          }
        }
      },
      "content": {
        "text/csv": {
          "schema": {
            "type": "string"
          },
          "example": "﻿필터: 최근 30일\r\n반영 시각,항목,항목 ID,종류,변경,반영 구분,버전,내용,신청,처리,공표,모델 사용처 수\r\n"
        }
      }
    }
  },
  "dictionaryListPurged": {
    "summary": "영구 삭제 로그",
    "description": "최근 순. 항목과 개별 이력은 지워지고 이 기록과 결재 기록만 남는다. total = 전체 건수.",
    "params": {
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
      "description": "성공"
    }
  },
  "dictionaryCheckPurge": {
    "summary": "영구 삭제할 수 있는가",
    "description": "[영구 삭제]를 누를 때 — 막히면 block(이유 · 남은 참조 · 글), 막지 않으면 확인 상자를 연다. 참조는 모든 시스템의 최신 작업 모델에서 다시 센다(숫자만 — 위치는 싣지 않는다). impact = 용어 · 엔터티 용어가 아직 쓰이는 수(경고 글 — BH-dictionary-217), 그 밖은 null. ETag = 항목 버전.",
    "params": {
      "kind": {
        "name": "kind",
        "in": "path",
        "required": true,
        "schema": {
          "$ref": "#/components/schemas/DictKind"
        }
      },
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    },
    "ok": {
      "description": "성공",
      "headers": {
        "ETag": {
          "description": "ver",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "dictionaryPurge": {
    "summary": "영구 삭제",
    "description": "삭제 보관(V0 — 폐기 + 반영된 삭제 항목, rules dictLifeOf) 항목을 지운다. 한 트랜잭션: 결재 반영이 쓰는 사전 업무 잠금을 같은 순서로(권고 잠금 → 사전 행 FOR UPDATE — API lockApply · lockPlan의 순서) 잡은 뒤 참조를 센다 — 사전 안 참조(단어 배열 · 도메인 · 코드)를 새로 만드는 반영은 이 잠금에서 기다린다. 모델이 지운 항목을 가리키게 되면 연결 끊김으로 보인다(FB-4). 그다음 상태 · 진행 중 신청 · 참조를 다시 확인(rules purgeBlock) → 이름 확인 → 사전 행 삭제 · 재진단 결과 삭제 → 영구 삭제 로그 → 감사(domain dictPurgeAudit) → outbox dict.applied(업무 키 dict.purged:<종류>:<id>, 본문 rediag — domain dictRediagOutbox). 단어 · 도메인 · 코드는 참조가 남으면 막고, 용어 · 엔터티 용어는 막지 않는다(FB-4 — 작업본은 연결 끊김, 확정본은 그대로). 결재 기록은 지우지 않는다. 지운 id는 다시 쓰지 않는다.",
    "params": {
      "kind": {
        "name": "kind",
        "in": "path",
        "required": true,
        "schema": {
          "$ref": "#/components/schemas/DictKind"
        }
      },
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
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
      "description": "성공"
    }
  },
  "dictionaryGetRelated": {
    "summary": "연관 항목 · 재검토 사유",
    "description": "단어 → 그 단어를 쓰는 용어 · 도메인 → 그 도메인의 용어 · 코드 → 같은 도메인의 코드 용어 · 용어 → 구성 단어 · 도메인(@neodb/rules dictRelated). 재검토가 먼저, 200건까지 싣고 total · bad는 전부 센다. 저장된 결과가 지금 사전 세대면 그대로, 아니면 새로 계산한다(읽기 · 저장 규칙은 dictionaryRediagnose와 같다).",
    "params": {
      "kind": {
        "name": "kind",
        "in": "path",
        "required": true,
        "schema": {
          "$ref": "#/components/schemas/DictKind"
        }
      },
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    },
    "ok": {
      "description": "성공"
    }
  },
  "dictionaryRediagnose": {
    "summary": "재진단",
    "description": "저장된 결과를 쓰지 않고 다시 계산해 저장한다. 입력과 사전 세대를 같은 스냅샷에서 읽고(@neodb/db readRediagInput), 저장할 때 대상이 있고 세대가 그대로일 때만 쓴다(saveItemDiag — 아니면 false). 세대가 바뀌었으면 읽기부터 다시 하고(세 번까지, 그래도 바뀌면 마지막 계산을 저장 없이 돌려준다), 대상이 없어졌으면 404. 단어 → 그 단어를 쓰는 용어 · 도메인 → 그 도메인의 용어 · 코드 → 같은 도메인의 코드 용어 · 용어 → 구성 단어 · 도메인(@neodb/rules dictRelated). 재검토가 먼저, 200건까지 싣고 total · bad는 전부 센다. 몇 번 불러도 같다 — 사전 · 모델은 바꾸지 않으므로 잠금 · 멱등 키 · 감사가 없다.",
    "params": {
      "kind": {
        "name": "kind",
        "in": "path",
        "required": true,
        "schema": {
          "$ref": "#/components/schemas/DictKind"
        }
      },
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    },
    "ok": {
      "description": "성공"
    }
  }
} as const;
