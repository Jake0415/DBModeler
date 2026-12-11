/**
 * types 계약(T-P3-402) — 계약 조각 packages/api-client/contract/fragments/datatypes.openapi.json(T-P3-401)의 components.schemas(공용 오류 · IdempotencyKeyConflict 제외) ·
 * operation summary · description · 매개변수(행위자 헤더 제외 — 문서 내보내기가 붙인다) · 본문 · 성공 응답 · 409 스키마를 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다).
 * 조각과 같은지는 test/types/types-contract.test.ts가 대조한다.
 */
export const TYPES_SCHEMAS = {
  "Dbms": {
    "type": "string",
    "enum": [
      "Oracle",
      "Tibero",
      "PostgreSQL",
      "MySQL"
    ],
    "description": "등록 뒤 변경 불가(‘MySQL / MariaDB’는 MySQL)"
  },
  "TypeRule": {
    "type": "object",
    "required": [
      "lo",
      "hi",
      "t"
    ],
    "properties": {
      "lo": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "hi": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "t": {
        "type": "string",
        "minLength": 1,
        "maxLength": 60
      }
    },
    "additionalProperties": false
  },
  "TypeArg": {
    "type": "string",
    "enum": [
      "n",
      "p,s",
      "f",
      ""
    ],
    "description": "길이 인자 — n 길이 · p,s 정밀도 · 소수점 · f 초 아래 자릿수 · '' 없음"
  },
  "TypeKind": {
    "type": "string",
    "enum": [
      "std",
      "add",
      "dbms"
    ],
    "description": "std 표준(1자) · add 추가 · dbms DBMS 전용(2 ~ 3자)"
  },
  "TypePhys": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "Oracle": {
        "type": "string",
        "maxLength": 60
      },
      "Tibero": {
        "type": "string",
        "maxLength": 60
      },
      "PostgreSQL": {
        "type": "string",
        "maxLength": 60
      },
      "MySQL": {
        "type": "string",
        "maxLength": 60
      }
    },
    "description": "DBMS → 물리 타입 틀(예 VARCHAR2(n)). 빈 칸은 싣지 않는다 — 그 DBMS는 ‘매핑 없음’"
  },
  "TypeUseCount": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "domains",
      "attrs"
    ],
    "properties": {
      "domains": {
        "type": "integer",
        "minimum": 0
      },
      "attrs": {
        "type": "integer",
        "minimum": 0
      }
    },
    "description": "쓰는 곳 — 볼 수 있는 시스템만(R-28)"
  },
  "DataType": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ab",
      "name",
      "arg",
      "kind",
      "dbms",
      "scope",
      "scopeName",
      "status",
      "phys",
      "description",
      "why",
      "movedTo",
      "rev",
      "by",
      "at",
      "usage"
    ],
    "properties": {
      "ab": {
        "type": "string",
        "pattern": "^[A-Z]{1,3}$"
      },
      "name": {
        "type": "string"
      },
      "arg": {
        "$ref": "#/components/schemas/TypeArg"
      },
      "kind": {
        "$ref": "#/components/schemas/TypeKind"
      },
      "dbms": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/Dbms"
          },
          {
            "type": "null"
          }
        ]
      },
      "scope": {
        "type": "string",
        "pattern": "^(공통|[A-Z][A-Z0-9]{1,9})$",
        "description": "'공통' 또는 시스템 코드"
      },
      "scopeName": {
        "type": [
          "string",
          "null"
        ],
        "description": "시스템 전용이면 그 시스템 이름, 기관 공통이면 null"
      },
      "status": {
        "type": "string",
        "enum": [
          "사용",
          "중지"
        ]
      },
      "phys": {
        "$ref": "#/components/schemas/TypePhys"
      },
      "description": {
        "type": "string"
      },
      "why": {
        "type": "string",
        "description": "등록 사유"
      },
      "movedTo": {
        "type": [
          "string",
          "null"
        ],
        "description": "새 축약명으로 옮겼으면 그 축약명"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "by": {
        "type": "string",
        "description": "등록자 이름"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "usage": {
        "$ref": "#/components/schemas/TypeUseCount"
      }
    }
  },
  "TypeList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "partial",
      "items"
    ],
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "타입 규칙 판"
      },
      "partial": {
        "type": "boolean",
        "description": "조회 범위 안만 셌다"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DataType"
        }
      }
    }
  },
  "TypeSystemState": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "name",
      "dbms",
      "dbmsVersion",
      "state",
      "rules"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "dbms": {
        "$ref": "#/components/schemas/Dbms"
      },
      "dbmsVersion": {
        "type": "string"
      },
      "state": {
        "type": "string",
        "enum": [
          "ok",
          "no_map",
          "not_target"
        ],
        "description": "ok 규칙 있음 · no_map 매핑 없음 · not_target 대상 아님(rules typeStateOf)"
      },
      "rules": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeRule"
        }
      }
    }
  },
  "TypeLogEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "ver",
      "act",
      "abs",
      "target",
      "why",
      "at",
      "by"
    ],
    "properties": {
      "id": {
        "type": "integer",
        "minimum": 1
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "act": {
        "type": "string",
        "enum": [
          "add",
          "edit",
          "move",
          "promote",
          "stop",
          "reuse",
          "map",
          "rename",
          "reject"
        ]
      },
      "abs": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "target": {
        "type": "string"
      },
      "why": {
        "type": "string"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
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
        }
      }
    }
  },
  "TypeDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "type",
      "systems",
      "domains",
      "direct",
      "directCount",
      "terms",
      "partial",
      "log"
    ],
    "properties": {
      "type": {
        "$ref": "#/components/schemas/DataType"
      },
      "systems": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeSystemState"
        }
      },
      "domains": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "쓰는 도메인 이름 전부"
      },
      "direct": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 10,
        "description": "직접 고른 속성 ‘영역 · 엔터티.속성’"
      },
      "directCount": {
        "type": "integer",
        "minimum": 0
      },
      "terms": {
        "type": "integer",
        "minimum": 0,
        "description": "그 도메인을 쓰는 용어 수"
      },
      "partial": {
        "type": "boolean"
      },
      "log": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeLogEntry"
        },
        "maxItems": 8
      }
    }
  },
  "TypeLogPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "items",
      "nextCursor"
    ],
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeLogEntry"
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
  "TypeCreateRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "scope",
      "ab",
      "name",
      "arg",
      "phys",
      "description",
      "why"
    ],
    "properties": {
      "kind": {
        "$ref": "#/components/schemas/TypeKind"
      },
      "dbms": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/Dbms"
          },
          {
            "type": "null"
          }
        ],
        "description": "대상 DBMS — DBMS 전용일 때만"
      },
      "scope": {
        "type": "string",
        "pattern": "^(공통|[A-Z][A-Z0-9]{1,9})$",
        "description": "'공통' 또는 시스템 코드"
      },
      "ab": {
        "type": "string",
        "pattern": "^[A-Z]{1,3}$"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 30,
        "pattern": "\\S"
      },
      "arg": {
        "$ref": "#/components/schemas/TypeArg"
      },
      "phys": {
        "$ref": "#/components/schemas/TypePhys"
      },
      "description": {
        "type": "string",
        "maxLength": 100
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500,
        "pattern": "\\S"
      },
      "requestId": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^TR-\\d{4}-\\d{4,}$",
        "description": "이 등록으로 닫을 타입 추가 요청"
      },
      "requestRev": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "화면이 본 그 요청의 rev — requestId가 있으면 필수"
      }
    },
    "if": {
      "required": [
        "requestId"
      ],
      "properties": {
        "requestId": {
          "type": "string"
        }
      }
    },
    "then": {
      "required": [
        "requestRev"
      ],
      "properties": {
        "requestRev": {
          "type": "integer"
        }
      }
    },
    "else": {
      "properties": {
        "requestRev": {
          "type": "null"
        }
      }
    }
  },
  "TypeUpdateRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ab",
      "name",
      "arg",
      "phys",
      "description",
      "why"
    ],
    "properties": {
      "ab": {
        "type": "string",
        "pattern": "^[A-Z]{1,3}$"
      },
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 30,
        "pattern": "\\S"
      },
      "arg": {
        "$ref": "#/components/schemas/TypeArg"
      },
      "phys": {
        "$ref": "#/components/schemas/TypePhys"
      },
      "description": {
        "type": "string",
        "maxLength": 100
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500,
        "pattern": "\\S"
      }
    }
  },
  "TypeMoveRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "to",
      "why"
    ],
    "properties": {
      "to": {
        "type": "string",
        "pattern": "^[A-Z]{1,3}$"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500,
        "pattern": "\\S"
      }
    }
  },
  "TypeStatusRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "status",
      "why"
    ],
    "properties": {
      "status": {
        "type": "string",
        "enum": [
          "사용",
          "중지"
        ]
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500,
        "pattern": "\\S"
      }
    }
  },
  "TypeImpactRequest": {
    "oneOf": [
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "act",
          "kind",
          "scope",
          "phys"
        ],
        "properties": {
          "act": {
            "type": "string",
            "const": "add"
          },
          "kind": {
            "$ref": "#/components/schemas/TypeKind"
          },
          "dbms": {
            "oneOf": [
              {
                "$ref": "#/components/schemas/Dbms"
              },
              {
                "type": "null"
              }
            ],
            "description": "대상 DBMS — DBMS 전용일 때만"
          },
          "scope": {
            "type": "string",
            "pattern": "^(공통|[A-Z][A-Z0-9]{1,9})$",
            "description": "'공통' 또는 시스템 코드"
          },
          "phys": {
            "$ref": "#/components/schemas/TypePhys"
          }
        }
      },
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "act",
          "ab",
          "phys"
        ],
        "properties": {
          "act": {
            "type": "string",
            "const": "edit"
          },
          "ab": {
            "type": "string",
            "pattern": "^[A-Z]{1,3}$"
          },
          "phys": {
            "$ref": "#/components/schemas/TypePhys"
          }
        }
      },
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "act",
          "ab",
          "to"
        ],
        "properties": {
          "act": {
            "type": "string",
            "const": "move"
          },
          "ab": {
            "type": "string",
            "pattern": "^[A-Z]{1,3}$"
          },
          "to": {
            "type": "string",
            "pattern": "^[A-Z]{1,3}$"
          }
        }
      },
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "act",
          "ab",
          "to"
        ],
        "properties": {
          "act": {
            "type": "string",
            "const": "promote"
          },
          "ab": {
            "type": "string",
            "pattern": "^[A-Z]{1,3}$"
          },
          "to": {
            "type": "string",
            "pattern": "^[A-Z]{1,3}$"
          }
        }
      },
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "act",
          "ab"
        ],
        "properties": {
          "act": {
            "type": "string",
            "const": "stop"
          },
          "ab": {
            "type": "string",
            "pattern": "^[A-Z]{1,3}$"
          }
        }
      }
    ]
  },
  "TypeSaved": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "type",
      "ver",
      "noMap",
      "remapped",
      "request"
    ],
    "properties": {
      "type": {
        "$ref": "#/components/schemas/DataType"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "저장한 뒤의 판"
      },
      "noMap": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "매핑 없음으로 남은 시스템 코드(볼 수 있는 것)"
      },
      "remapped": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "첫 규칙을 새 물리 타입으로 바꾼 시스템 코드(볼 수 있는 것)"
      },
      "request": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/TypeRequest"
          },
          {
            "type": "null"
          }
        ],
        "description": "이 등록으로 닫은 요청"
      }
    }
  },
  "TypeRename": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "from",
      "to"
    ],
    "properties": {
      "from": {
        "type": "string"
      },
      "to": {
        "type": "string"
      }
    }
  },
  "TypeMoved": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "from",
      "type",
      "ver",
      "renames",
      "counts"
    ],
    "properties": {
      "from": {
        "type": "string"
      },
      "type": {
        "$ref": "#/components/schemas/DataType"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "renames": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeRename"
        }
      },
      "counts": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "domains",
          "terms",
          "attrs"
        ],
        "properties": {
          "domains": {
            "type": "integer",
            "minimum": 0
          },
          "terms": {
            "type": "integer",
            "minimum": 0
          },
          "attrs": {
            "type": "integer",
            "minimum": 0,
            "description": "따라 바뀐 속성 — 볼 수 있는 것만"
          }
        }
      }
    }
  },
  "TypeImpact": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "nextVer",
      "systems",
      "domains",
      "attrs",
      "direct",
      "terms",
      "renames",
      "conflicts",
      "partial"
    ],
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "nextVer": {
        "type": "integer",
        "minimum": 1
      },
      "systems": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "code",
            "name",
            "blank"
          ],
          "properties": {
            "code": {
              "type": "string"
            },
            "name": {
              "type": "string"
            },
            "blank": {
              "type": "boolean"
            }
          }
        }
      },
      "domains": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "attrs": {
        "type": "integer",
        "minimum": 0
      },
      "direct": {
        "type": "integer",
        "minimum": 0
      },
      "terms": {
        "type": "integer",
        "minimum": 0
      },
      "renames": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeRename"
        }
      },
      "conflicts": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "새 이름이 이미 있는 도메인"
      },
      "partial": {
        "type": "boolean"
      }
    }
  },
  "TypeRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "rev",
      "system",
      "phys",
      "where",
      "why",
      "by",
      "at",
      "state",
      "ab",
      "rejectWhy",
      "doneBy",
      "doneAt",
      "canHandle"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^TR-\\d{4}-\\d{4,}$"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "system": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "code",
          "name"
        ],
        "properties": {
          "code": {
            "type": "string"
          },
          "name": {
            "type": "string"
          }
        }
      },
      "phys": {
        "type": "string"
      },
      "where": {
        "type": "string"
      },
      "why": {
        "type": "string"
      },
      "by": {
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
        }
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "state": {
        "type": "string",
        "enum": [
          "open",
          "registered",
          "rejected",
          "withdrawn"
        ],
        "description": "open 대기 · registered 등록 · rejected 거절 · withdrawn 회수"
      },
      "ab": {
        "type": [
          "string",
          "null"
        ],
        "description": "등록된 축약명"
      },
      "rejectWhy": {
        "type": [
          "string",
          "null"
        ]
      },
      "doneBy": {
        "oneOf": [
          {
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
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "doneAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "canHandle": {
        "type": "boolean"
      }
    }
  },
  "TypeRequestList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "open",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/TypeRequest"
        },
        "maxItems": 200
      },
      "open": {
        "type": "integer",
        "minimum": 0
      },
      "total": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "TypeRequestCreate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "system",
      "phys",
      "where",
      "why"
    ],
    "properties": {
      "system": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$"
      },
      "phys": {
        "type": "string",
        "minLength": 1,
        "maxLength": 60,
        "pattern": "\\S"
      },
      "where": {
        "type": "string",
        "maxLength": 200
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500,
        "pattern": "\\S"
      }
    }
  },
  "TypeRejectRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "why"
    ],
    "properties": {
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 500,
        "pattern": "\\S"
      }
    }
  },
  "TypeStaleConflict": {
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
    "description": "그사이 다른 사람이 바꿨다 — 지금 rev. 화면은 고치던 값을 남기고 다시 읽는다"
  },
  "TypeDuplicateConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "field"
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
        "type": "string",
        "enum": [
          "ab",
          "name",
          "to"
        ]
      },
      "requestId": {
        "type": "string"
      }
    },
    "description": "축약명(ab · to) · 이름(name)이 이미 있다 — message = rules typeAbbrError · typeCreateProblems의 글"
  },
  "TypeStateConflict": {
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
              "in_use",
              "in_use_ab",
              "in_use_arg",
              "unused",
              "retired",
              "status",
              "moved",
              "dbms_promote",
              "std_promote",
              "domain_exists",
              "domain_reserved",
              "domain_common",
              "request_closed",
              "request_system"
            ]
          }
        }
      }
    },
    "description": "@neodb/domain TYPE_CONFLICTS — message = TYPE_CONFLICT_MSG"
  },
  "TypeCreateConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/TypeStaleConflict"
      },
      {
        "$ref": "#/components/schemas/TypeDuplicateConflict"
      },
      {
        "$ref": "#/components/schemas/TypeStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "TypeEditConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/TypeStaleConflict"
      },
      {
        "$ref": "#/components/schemas/TypeDuplicateConflict"
      },
      {
        "$ref": "#/components/schemas/TypeStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "TypeRequestConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/TypeStaleConflict"
      },
      {
        "$ref": "#/components/schemas/TypeStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "TypeIdempotencyConflict": {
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

export const TYPES_OPS = {
  "typesList": {
    "summary": "논리 타입 · 축약명 목록",
    "description": "사용 중지 포함 전부(쪽 없음 — 화면이 검색 · 종류 · 상태로 거른다). 조회 범위 밖 시스템의 전용 타입은 빠진다(rules typeVisible). usage = 쓰는 도메인 · 속성 수 — 볼 수 있는 것만 센다(남의 시스템 전용 도메인도 뺀다)(rules typeUsageOf, R-28). partial이 true면 화면은 ‘열람 범위 밖은 세지 않았습니다’를 보인다(계정 조회 범위로만 정한다 — 범위 밖에 쓰는 곳이 있는지 알리지 않는다). 목록의 ‘예’ 열은 화면이 rules typeSample(타입, 지금 시스템의 typesGetSystemMap)로 만든다.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeList"
      }
    }
  },
  "typesCreate": {
    "summary": "타입 등록",
    "description": "결재 없이 바로 반영한다. 권한은 가드(표시한 권한 가운데 하나) 뒤 서비스가 @neodb/rules typeDenyCode로 다시 본다 — **저장된** 타입의 종류(표준 = type.std, 그 밖 = type.add)와, 시스템 전용이면 그 시스템을 맡았는지(R-27 — 아니면 403 FORBIDDEN_SCOPE). 등록은 본문의 종류 · 적용 범위로 본다. 검사는 rules typeCreateProblems의 block(축약명 · 이름 겹침은 409 CONFLICT_DUPLICATE, 나머지는 400 — detail.reason = 그 글), 물리 타입이 빈 DBMS는 막지 않고 noMap으로 돌려준다. 타입 · 매핑 · 변경 기록(types.type_log, 판 +1) · 감사 한 줄(@neodb/domain typeAuditAct)을 한 트랜잭션에 쓴다. 매핑 표에는 행을 만들지 않아도 된다 — 저장된 칸이 없으면 defaultTypeRules가 phys를 쓴다. requestId가 있으면 같은 트랜잭션에서 그 요청을 ‘등록’으로 닫고 요청자에게 알린다(rules typeResultNotice): 그 요청의 시스템을 맡아야 하고(typeRequestHandleDenyCode), 적용 범위는 기관 공통이거나 그 시스템이어야 한다(request_system). requestId가 있으면 requestRev(화면이 본 그 요청의 rev)도 필수다 — 타입을 만드는 같은 트랜잭션에서 요청 행을 잠그고 견줘 다르면 409 CONFLICT_STALE_REVISION(detail.rev = 그 요청의 지금 rev, 아무것도 만들지 않는다), 이미 끝난 요청이면 request_closed.",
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
    "body": {
      "$ref": "#/components/schemas/TypeCreateRequest"
    },
    "ok": {
      "status": 201,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeSaved"
      },
      "headers": {
        "ETag": {
          "description": "새 타입의 rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/TypeCreateConflict"
    }
  },
  "typesGet": {
    "summary": "타입 상세",
    "description": "상세 패널 한 번에 쓸 값 — 시스템별 물리 타입(볼 수 있는 시스템만) · 쓰는 도메인 · 직접 고른 속성(앞 10개와 전체 수) · 변경 기록(최근 8줄). 버튼을 막는 이유는 화면이 rules typeActWhy로 만든다. 남의 시스템 전용 도메인 · 볼 수 없는 시스템의 속성은 이름도 수도 싣지 않는다(R-28, rules typeVisibleDomains).",
    "params": {
      "ab": {
        "name": "ab",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z]{1,3}$"
        },
        "description": "축약명"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeDetail"
      },
      "headers": {
        "ETag": {
          "description": "rev — 수정 · 옮기기 · 상태 변경의 If-Match",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "typesUpdate": {
    "summary": "타입 수정",
    "description": "종류 · 대상 DBMS · 적용 범위는 바꿀 수 없다. 권한은 가드(표시한 권한 가운데 하나) 뒤 서비스가 @neodb/rules typeDenyCode로 다시 본다 — **저장된** 타입의 종류(표준 = type.std, 그 밖 = type.add)와, 시스템 전용이면 그 시스템을 맡았는지(R-27 — 아니면 403 FORBIDDEN_SCOPE). 쓰는 곳이 있으면(볼 수 없는 시스템 · 휴지통 영역까지 **모두** 세어) 축약명 · 인자를 바꿀 수 없다(in_use_ab · in_use_arg). 쓰는 곳이 없어 축약명을 바꾸면 매핑 표의 그 칸 이름도 함께 바꾼다. 물리 타입을 바꾸면 아직 기본값인 시스템의 첫 규칙도 바뀐다(rules remappedRules — 바뀐 시스템은 remapped). 타입 · 매핑 · 변경 기록(types.type_log, 판 +1) · 감사 한 줄(@neodb/domain typeAuditAct)을 한 트랜잭션에 쓴다.",
    "params": {
      "ab": {
        "name": "ab",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z]{1,3}$"
        },
        "description": "축약명"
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
    "body": {
      "$ref": "#/components/schemas/TypeUpdateRequest"
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeSaved"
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
      "$ref": "#/components/schemas/TypeEditConflict"
    }
  },
  "typesMove": {
    "summary": "새 축약명으로 옮기기",
    "description": "새 축약명의 타입을 만들고(정의 · 시스템별 매핑 복사) 쓰는 도메인의 이름(+ 데이터 타입 칸이 옛 축약명이면 그것도)을 한꺼번에 바꾼 뒤 옛 타입을 사용 중지 + movedTo로 남긴다. 권한은 가드(표시한 권한 가운데 하나) 뒤 서비스가 @neodb/rules typeDenyCode로 다시 본다 — **저장된** 타입의 종류(표준 = type.std, 그 밖 = type.add)와, 시스템 전용이면 그 시스템을 맡았는지(R-27 — 아니면 403 FORBIDDEN_SCOPE). 용어 · 모델 속성은 도메인을 id로 가리키므로 고치지 않는다. 타입을 바로 고른 속성도 **문서를 고치지 않는다**: 확정 사본은 불변이라, 읽을 때 rules logicalTypeOf가 옛 축약명을 새 타입으로 잇는다(수는 counts.attrs로 알린다). 막힘: 쓰는 곳이 없으면 unused, 바뀔 이름이 이미 있으면 domain_exists, 그 도메인이 결재 중(dict.item_reservations)이면 domain_reserved, 공통표준 도메인이 있으면 domain_common. 타입 · 매핑 · 변경 기록(types.type_log, 판 +1) · 감사 한 줄(@neodb/domain typeAuditAct)을 한 트랜잭션에 쓴다. 감사는 두 줄 — 옮기기와 도메인 이름 변경(rename).",
    "params": {
      "ab": {
        "name": "ab",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z]{1,3}$"
        },
        "description": "축약명"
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
    "body": {
      "$ref": "#/components/schemas/TypeMoveRequest"
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeMoved"
      },
      "headers": {
        "ETag": {
          "description": "새 타입의 rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/TypeEditConflict"
    }
  },
  "typesPromote": {
    "summary": "표준으로 올리기",
    "description": "옮기기와 같은 일을 하되 새 타입이 표준(1자) · 기관 공통이 된다. 쓰는 곳이 없어도 된다. 권한은 rules typePromoteDenyCode(type.std + 시스템 전용이었다면 그 시스템). DBMS 전용(dbms_promote) · 이미 표준(std_promote)은 막는다. 새 타입의 물리 타입(phys)에는 각 시스템 매핑의 첫 규칙을 더한다(목업 datatypes.html 246줄). 타입 · 매핑 · 변경 기록(types.type_log, 판 +1) · 감사 한 줄(@neodb/domain typeAuditAct)을 한 트랜잭션에 쓴다.",
    "params": {
      "ab": {
        "name": "ab",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z]{1,3}$"
        },
        "description": "축약명"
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
    "body": {
      "$ref": "#/components/schemas/TypeMoveRequest"
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeMoved"
      },
      "headers": {
        "ETag": {
          "description": "새 타입의 rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/TypeEditConflict"
    }
  },
  "typesSetStatus": {
    "summary": "사용 중지 · 다시 사용",
    "description": "권한은 가드(표시한 권한 가운데 하나) 뒤 서비스가 @neodb/rules typeDenyCode로 다시 본다 — **저장된** 타입의 종류(표준 = type.std, 그 밖 = type.add)와, 시스템 전용이면 그 시스템을 맡았는지(R-27 — 아니면 403 FORBIDDEN_SCOPE). 사용 중지는 쓰는 곳(이 타입으로 옮긴 옛 축약명을 쓰는 곳 포함 — rules logicalTypeOf)이 하나라도 있으면 막는다(in_use) — **볼 수 없는 시스템 · 휴지통 영역까지 모두** 세고(되살렸을 때 타입이 없으면 안 된다), 응답에는 수를 싣지 않는다(R-28). 옮긴 축약명은 다시 쓸 수 없다(moved). 다시 쓸 때 같은 이름의 타입이 있으면 409 CONFLICT_DUPLICATE. 타입 · 매핑 · 변경 기록(types.type_log, 판 +1) · 감사 한 줄(@neodb/domain typeAuditAct)을 한 트랜잭션에 쓴다.",
    "params": {
      "ab": {
        "name": "ab",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z]{1,3}$"
        },
        "description": "축약명"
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
    "body": {
      "$ref": "#/components/schemas/TypeStatusRequest"
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeSaved"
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
      "$ref": "#/components/schemas/TypeEditConflict"
    }
  },
  "typesPreviewImpact": {
    "summary": "저장 전 영향 미리보기",
    "description": "등록 · 수정 · 옮기기 · 올리기 · 사용 중지 전에 보이는 값 — 아무것도 쓰지 않는다(감사도 없음). 저장할 때 이 결과를 요구하지 않고 서버가 다시 검사한다. 쓰는 곳은 볼 수 있는 것만 센다(R-28 — partial) — domains · terms · renames · conflicts 모두 남의 시스템 전용 도메인을 뺀다(rules typeVisibleDomains). systems = 매핑 행이 생기거나 쓰이는 시스템(볼 수 있는 것만), blank = 그 시스템의 DBMS 물리 타입이 비어 ‘매핑 없음’. conflicts = 새 이름이 이미 있는 도메인.",
    "params": {},
    "body": {
      "$ref": "#/components/schemas/TypeImpactRequest"
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeImpact"
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/SessionActorMismatchError"
    }
  },
  "typesListLog": {
    "summary": "변경 이력",
    "description": "최근 순. 한 시스템의 일(매핑 저장 · 시스템 전용 타입 · 요청 거절)은 그 시스템을 볼 수 있을 때만 싣는다(R-28). ver = 지금 타입 규칙 판.",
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
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeLogPage"
      }
    }
  },
  "typeRequestsList": {
    "summary": "타입 추가 요청 목록",
    "description": "type.add가 있으면 모두, 없으면 내가 보낸 것만(rules typeRequestVisible). 최근 순 200건까지. open · total은 보이는 요청 전체의 대기 수 · 전체 수(탭 배지 · 목록 머리). canHandle = 내가 처리할 수 있는 대기 요청(type.add + 그 시스템 담당 — R-27).",
    "params": {},
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeRequestList"
      }
    }
  },
  "typeRequestsCreate": {
    "summary": "타입 추가 요청 보내기",
    "description": "담당 시스템의 모델러만 — 가드 뒤 rules typeRequestDenyCode(본문의 시스템 코드)로 다시 본다(R-27). 번호는 TR-<해>-<순번>(@neodb/db nextTypeRequestId). 같은 트랜잭션에서 그 시스템을 맡은 DA에게 알림(종류 dict — rules typeRequestNotices + finishNotices, 업무 키 `type-req:<id>:<rev>`)과 감사 한 줄을 쓴다.",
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
    "body": {
      "$ref": "#/components/schemas/TypeRequestCreate"
    },
    "ok": {
      "status": 201,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeRequest"
      },
      "headers": {
        "ETag": {
          "description": "rev",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/TypeIdempotencyConflict"
    }
  },
  "typeRequestsReject": {
    "summary": "타입 추가 요청 거절",
    "description": "사유 필수. 서비스가 rules typeRequestHandleDenyCode(요청의 시스템 코드)로 다시 본다(R-27). 같은 트랜잭션에서 요청자 알림 · 변경 기록(reject — 판은 그대로) · 감사 한 줄을 쓴다. 등록은 typesCreate의 requestId로 한다.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^TR-\\d{4}-\\d{4,}$"
        },
        "description": "요청 번호"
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
    "body": {
      "$ref": "#/components/schemas/TypeRejectRequest"
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/TypeRequest"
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
      "$ref": "#/components/schemas/TypeRequestConflict"
    }
  },
  "typeRequestsWithdraw": {
    "summary": "타입 추가 요청 회수",
    "description": "내가 보낸 대기 요청만. 남의 요청은 404(목록에 보이지 않는다). 본문 없음. 감사 한 줄.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^TR-\\d{4}-\\d{4,}$"
        },
        "description": "요청 번호"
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
        "$ref": "#/components/schemas/TypeRequest"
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
      "$ref": "#/components/schemas/TypeRequestConflict"
    }
  }
} as const;
