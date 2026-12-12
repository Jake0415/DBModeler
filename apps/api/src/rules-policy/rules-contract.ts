/**
 * rules 계약(T-P3-302) — 계약 조각 packages/api-client/contract/fragments/rules.openapi.json(T-P3-301)의 components.schemas(공용 오류 · Person · x-adds-to 칸 제외 —
 * x-adds-to 칸은 가리킨 조각의 앱 사본에 옮겼다) · operation summary · description · 매개변수(행위자 헤더 제외 — 문서 내보내기가 붙인다) · 성공 응답 · 409 스키마.
 * (손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/rules-policy/rules-policy-contract.test.ts가 대조한다.
 */
export const RULES_SCHEMAS = {
  "PolicyLevel": {
    "type": "string",
    "enum": [
      "block",
      "warn",
      "off"
    ],
    "description": "block 차단 · warn 경고 · off 미적용(아무 말도 하지 않는다)"
  },
  "PolicyRuleKind": {
    "type": "string",
    "enum": [
      "word",
      "domain",
      "term",
      "code",
      "entity",
      "attr"
    ],
    "description": "규칙이 있는 종류 — 사전 4종 · 모델 이름 2종"
  },
  "PolicyRule": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "lvl",
      "max",
      "min",
      "chars",
      "special",
      "noLeadDigit",
      "noDoubleSep",
      "noReserved"
    ],
    "description": "@neodb/domain FieldRule — null · [] · all은 서로 다른 뜻",
    "properties": {
      "lvl": {
        "$ref": "#/components/schemas/PolicyLevel"
      },
      "max": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 4000,
        "description": "null = 길이 제한 없음"
      },
      "min": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 4000
      },
      "chars": {
        "type": [
          "array",
          "null"
        ],
        "uniqueItems": true,
        "items": {
          "type": "string",
          "enum": [
            "hangul",
            "upper",
            "lower",
            "digit",
            "space"
          ]
        },
        "description": "null = 글자 종류 제한 없음, [] = 허용 없음"
      },
      "special": {
        "oneOf": [
          {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 2
            },
            "uniqueItems": true,
            "maxItems": 64
          },
          {
            "type": "string",
            "const": "all"
          }
        ],
        "description": "기호 한 글자씩(공백 · 글자는 안 됨), 'all' = 모든 기호"
      },
      "noLeadDigit": {
        "type": "boolean"
      },
      "noDoubleSep": {
        "type": "boolean"
      },
      "noReserved": {
        "type": "boolean"
      }
    }
  },
  "PolicyBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "schemaVersion",
      "dbms",
      "fields",
      "model",
      "naming",
      "modelInput"
    ],
    "description": "@neodb/domain PolicyBody — 모든 칸이 있어야 하고 모르는 칸은 400(field = 칸 경로)",
    "properties": {
      "schemaVersion": {
        "type": "integer",
        "const": 2
      },
      "dbms": {
        "type": "string",
        "enum": [
          "oracle",
          "postgresql"
        ]
      },
      "fields": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "word",
          "domain",
          "term",
          "code"
        ],
        "properties": {
          "word": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "abbr",
              "eng",
              "desc"
            ],
            "properties": {
              "name": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "abbr": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "eng": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "desc": {
                "$ref": "#/components/schemas/PolicyRule"
              }
            }
          },
          "domain": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "desc"
            ],
            "properties": {
              "name": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "desc": {
                "$ref": "#/components/schemas/PolicyRule"
              }
            }
          },
          "term": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "abbr",
              "desc"
            ],
            "properties": {
              "name": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "abbr": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "desc": {
                "$ref": "#/components/schemas/PolicyRule"
              }
            }
          },
          "code": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "abbr",
              "name",
              "value",
              "valueName"
            ],
            "properties": {
              "abbr": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "name": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "value": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "valueName": {
                "$ref": "#/components/schemas/PolicyRule"
              }
            }
          }
        }
      },
      "model": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "entity",
          "attr",
          "entitySuffix",
          "entitySuffixLvl"
        ],
        "properties": {
          "entity": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "phys"
            ],
            "properties": {
              "name": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "phys": {
                "$ref": "#/components/schemas/PolicyRule"
              }
            }
          },
          "attr": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "phys"
            ],
            "properties": {
              "name": {
                "$ref": "#/components/schemas/PolicyRule"
              },
              "phys": {
                "$ref": "#/components/schemas/PolicyRule"
              }
            }
          },
          "entitySuffix": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "w",
                "a"
              ],
              "properties": {
                "w": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 20
                },
                "a": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 10
                }
              }
            },
            "maxItems": 50,
            "description": "분류어 → 테이블 접미어. 분류어는 겹치지 않는다(화면이 빈 줄을 빼고 보낸다)"
          },
          "entitySuffixLvl": {
            "$ref": "#/components/schemas/PolicyLevel"
          }
        }
      },
      "naming": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "sep",
          "composeLvl",
          "endsWithFormatWordLvl",
          "splitSuspectLvl",
          "scaleSep"
        ],
        "properties": {
          "sep": {
            "type": "string",
            "enum": [
              "_",
              "",
              "-"
            ],
            "description": "단어 사이 기호 — 빈 글자 = 없음"
          },
          "composeLvl": {
            "$ref": "#/components/schemas/PolicyLevel"
          },
          "endsWithFormatWordLvl": {
            "$ref": "#/components/schemas/PolicyLevel"
          },
          "splitSuspectLvl": {
            "$ref": "#/components/schemas/PolicyLevel"
          },
          "scaleSep": {
            "type": "string",
            "enum": [
              ",",
              "_"
            ],
            "description": "도메인 소수점 기호"
          }
        }
      },
      "modelInput": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "defEmpty",
          "defShort",
          "minLen"
        ],
        "properties": {
          "defEmpty": {
            "type": "string",
            "enum": [
              "block",
              "warn"
            ]
          },
          "defShort": {
            "$ref": "#/components/schemas/PolicyLevel"
          },
          "minLen": {
            "type": "integer",
            "minimum": 1,
            "maximum": 100
          },
          "privacyEnc": {
            "type": "string",
            "enum": [
              "block",
              "warn",
              "off"
            ],
            "description": "고유식별 · 민감정보인데 암호화 없음 — 막음 · 경고 · 끔, 없으면 경고. 선택 칸이라 판 3의 본문 · 지문이 바뀌지 않는다(T-P3-801)"
          },
          "codeGroup": {
            "type": "string",
            "enum": [
              "block",
              "warn",
              "off"
            ],
            "description": "컬럼의 용어와 코드 그룹의 도메인이 다름 — 막음 · 경고 · 끔, 없으면 경고. 선택 칸이라 판 3의 본문 · 지문이 바뀌지 않는다(T-P3-901)"
          }
        }
      }
    }
  },
  "RulePolicy": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "at",
      "by",
      "body"
    ],
    "description": "검수 기준 한 판 — 저장한 적이 없으면 ver 3 · at null · by null(기본값)",
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 3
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
      "body": {
        "$ref": "#/components/schemas/PolicyBody"
      }
    }
  },
  "PolicyChange": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "k",
      "f",
      "label",
      "from",
      "to"
    ],
    "description": "@neodb/rules PolicyChange — 규칙마다 한 줄",
    "properties": {
      "k": {
        "type": "string",
        "enum": [
          "word",
          "domain",
          "term",
          "code",
          "entity",
          "attr",
          "naming",
          "sfx",
          "input"
        ]
      },
      "f": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "from": {
        "type": "string"
      },
      "to": {
        "type": "string"
      }
    }
  },
  "PolicyConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "lvl",
      "msg",
      "k",
      "f"
    ],
    "description": "설정 충돌 — block이 하나라도 있으면 저장하지 않는다(@neodb/rules policyConflicts)",
    "properties": {
      "lvl": {
        "type": "string",
        "enum": [
          "block",
          "warn"
        ]
      },
      "msg": {
        "type": "string"
      },
      "k": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PolicyRuleKind"
          },
          {
            "type": "null"
          }
        ]
      },
      "f": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "RulePolicyVersion": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "at",
      "by",
      "what",
      "why",
      "changes",
      "current"
    ],
    "description": "변경 이력 한 줄",
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 3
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
      "what": {
        "type": "string"
      },
      "why": {
        "type": "string"
      },
      "changes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PolicyChange"
        }
      },
      "current": {
        "type": "boolean"
      }
    }
  },
  "RulePolicyVersionPage": {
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
          "$ref": "#/components/schemas/RulePolicyVersion"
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
  "PolicyImpactRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "body"
    ],
    "properties": {
      "body": {
        "$ref": "#/components/schemas/PolicyBody"
      }
    }
  },
  "PolicyImpactResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "dict",
      "separator",
      "openItems",
      "attrs",
      "batches",
      "modelInput"
    ],
    "properties": {
      "dict": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "block",
          "warn",
          "pass",
          "exempt",
          "examples"
        ],
        "description": "사전 항목 — 새로 막힘 · 경고 · 통과, exempt = 막히지만 공통표준이라 예외. 예시 = 새로 막히는 것",
        "properties": {
          "block": {
            "type": "integer",
            "minimum": 0
          },
          "warn": {
            "type": "integer",
            "minimum": 0
          },
          "pass": {
            "type": "integer",
            "minimum": 0
          },
          "exempt": {
            "type": "integer",
            "minimum": 0
          },
          "examples": {
            "type": "array",
            "items": {
              "type": "object",
              "additionalProperties": false,
              "required": [
                "kind",
                "id",
                "name",
                "abbr"
              ],
              "properties": {
                "kind": {
                  "type": "string",
                  "enum": [
                    "word",
                    "domain",
                    "term",
                    "entity-term",
                    "code"
                  ]
                },
                "id": {
                  "type": "string"
                },
                "name": {
                  "type": "string"
                },
                "abbr": {
                  "type": "string"
                }
              }
            },
            "maxItems": 3
          }
        }
      },
      "separator": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PolicySeparatorImpact"
          },
          {
            "type": "null"
          }
        ]
      },
      "openItems": {
        "type": "integer",
        "minimum": 0,
        "description": "진행 중 신청 항목 중 새로 막히는 수"
      },
      "attrs": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "block",
          "examples"
        ],
        "description": "모델 속성 새 미준수 — 예시는 요청한 사람이 볼 수 있는 업무 영역만(수는 전체)",
        "properties": {
          "block": {
            "type": "integer",
            "minimum": 0
          },
          "examples": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "maxItems": 3,
            "description": "테이블.컬럼"
          }
        }
      },
      "batches": {
        "type": "integer",
        "minimum": 0,
        "description": "다시 검증해야 하는 엑셀 묶음"
      },
      "modelInput": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PolicyInputImpact"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "PolicySeparatorImpact": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "terms",
      "clashes",
      "examples"
    ],
    "description": "단어 구분자를 바꿀 때만 — 다시 검사할 용어 · 약어가 같아지는 쌍(@neodb/rules separatorImpact)",
    "properties": {
      "terms": {
        "type": "integer",
        "minimum": 0
      },
      "clashes": {
        "type": "integer",
        "minimum": 0
      },
      "examples": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "abbr",
            "a",
            "b"
          ],
          "properties": {
            "abbr": {
              "type": "string"
            },
            "a": {
              "type": "string"
            },
            "b": {
              "type": "string"
            }
          }
        },
        "maxItems": 3
      }
    }
  },
  "PolicyInputImpact": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "block",
      "warn",
      "ease",
      "examples"
    ],
    "description": "모델 입력 규칙을 바꿀 때만 — 정의 · 설명의 새 막음 · 경고 · 완화",
    "properties": {
      "block": {
        "type": "integer",
        "minimum": 0
      },
      "warn": {
        "type": "integer",
        "minimum": 0
      },
      "ease": {
        "type": "integer",
        "minimum": 0
      },
      "examples": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 3
      }
    }
  },
  "PolicyImpact": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "baseVer",
      "state",
      "createdAt",
      "doneAt",
      "changes",
      "conflicts",
      "needsAck",
      "result",
      "errorCode"
    ],
    "description": "저장 전 영향 — changes · conflicts는 만들 때 바로, result는 state = done일 때",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "baseVer": {
        "type": "integer",
        "minimum": 3,
        "description": "견준 지금 판"
      },
      "state": {
        "type": "string",
        "enum": [
          "queued",
          "running",
          "done",
          "failed"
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
      "changes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PolicyChange"
        }
      },
      "conflicts": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PolicyConflict"
        }
      },
      "needsAck": {
        "type": [
          "boolean",
          "null"
        ],
        "description": "저장할 때 ack가 필요한가(@neodb/rules policyNeedsAck) — 끝나기 전에는 null"
      },
      "result": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/PolicyImpactResult"
          },
          {
            "type": "null"
          }
        ]
      },
      "errorCode": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "PolicySaveRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "body",
      "impactId"
    ],
    "description": "@neodb/domain checkPolicySaveBody",
    "properties": {
      "body": {
        "$ref": "#/components/schemas/PolicyBody"
      },
      "impactId": {
        "type": "string",
        "format": "uuid"
      },
      "ack": {
        "type": "boolean",
        "default": false
      },
      "why": {
        "type": "string",
        "maxLength": 1000,
        "default": "",
        "description": "사유 — 목업 저장 창에는 칸이 없어 비울 수 있다"
      }
    }
  },
  "PolicySaved": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "policy",
      "what",
      "changes"
    ],
    "properties": {
      "policy": {
        "$ref": "#/components/schemas/RulePolicy"
      },
      "what": {
        "type": "string"
      },
      "changes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PolicyChange"
        }
      }
    }
  },
  "PolicyStaleConflict": {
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
            "minimum": 3
          }
        }
      }
    },
    "description": "그사이 다른 사람이 저장했다 — 지금 판. 화면은 고치던 값을 남기고 새 판과의 차이를 보여 준다"
  },
  "PolicyStateConflict": {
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
              "conflicts",
              "same",
              "impact",
              "ack",
              "decided"
            ]
          },
          "conflicts": {
            "type": "array",
            "items": {
              "$ref": "#/components/schemas/PolicyConflict"
            }
          }
        }
      }
    },
    "description": "conflicts 설정 충돌(막음 목록을 싣는다) · same 바뀐 것 없음 · impact 미리보기가 없거나 안 끝났거나 다른 판 · 다른 본문 · ack 확인 표시 필요 · decided 이미 처리한 제안"
  },
  "PolicySaveConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/PolicyStaleConflict"
      },
      {
        "$ref": "#/components/schemas/PolicyStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "PolicyCreateConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/PolicyStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "PolicyProposalStaleConflict": {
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
  "PolicyDecideConflict": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/PolicyProposalStaleConflict"
      },
      {
        "$ref": "#/components/schemas/PolicyStateConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "PolicyProposal": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "no",
      "rev",
      "k",
      "f",
      "label",
      "baseVer",
      "want",
      "why",
      "state",
      "by",
      "at",
      "doneBy",
      "doneAt"
    ],
    "properties": {
      "id": {
        "type": "integer",
        "minimum": 1
      },
      "no": {
        "type": "string",
        "pattern": "^PP-\\d{3,}$"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "k": {
        "$ref": "#/components/schemas/PolicyRuleKind"
      },
      "f": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "baseVer": {
        "type": "integer",
        "minimum": 3
      },
      "want": {
        "type": "string"
      },
      "why": {
        "type": "string"
      },
      "state": {
        "type": "string",
        "enum": [
          "open",
          "applied",
          "rejected"
        ],
        "description": "open 검토 대기 · applied 반영 · rejected 거절"
      },
      "by": {
        "$ref": "#/components/schemas/Person"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "doneBy": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/Person"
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
      }
    }
  },
  "PolicyProposalList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PolicyProposal"
        }
      }
    }
  },
  "PolicyProposalRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "k",
      "f",
      "want",
      "why"
    ],
    "description": "@neodb/domain checkPolicyProposalBody",
    "properties": {
      "k": {
        "$ref": "#/components/schemas/PolicyRuleKind"
      },
      "f": {
        "type": "string",
        "minLength": 1,
        "description": "그 종류의 칸(@neodb/domain POLICY_RULE_FIELDS) — 속성(attr)은 표준 제외 규칙 이름 패턴(naPattern, POLICY_NA_FIELD)도 받는다: want = 쉼표로 구분한 이름 패턴(* = 아무 글자, T-P3-056 · BH-standardize-035)"
      },
      "want": {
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
  "PolicyDecideRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "state"
    ],
    "properties": {
      "state": {
        "type": "string",
        "enum": [
          "applied",
          "rejected"
        ]
      }
    }
  }
} as const;

/** 연산 설명 — 매개변수 · 성공 응답 · 409 스키마 */
export const RULES_OPS = {
  "rulePolicyGet": {
    "summary": "지금 검수 기준",
    "description": "가장 높은 판. 저장한 적이 없으면 판 3 = 기본값(@neodb/domain defaultPolicyBody). ETag = 판 — 저장할 때 If-Match로 보낸다. 요약 글자 · 설정 충돌 · 끈 규칙 · 값 검사는 화면이 @neodb/rules로 계산한다.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/RulePolicy"
      },
      "headers": {
        "ETag": {
          "description": "지금 판",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "rulePolicySave": {
    "summary": "검수 기준 저장(새 판)",
    "description": "판을 하나 올려 저장한다(앞 판은 그대로 남는다). 서버는 순서대로: 권한 → 본문 검증(400) → If-Match 판(409 CONFLICT_STALE_REVISION) → 설정 충돌 · 바뀐 것 없음 · 영향 미리보기(같은 판 · 같은 본문 지문 · done) · 확인 표시(409 CONFLICT_STATE)를 다시 확인한다. 판 저장과 감사 한 줄(@neodb/domain POLICY_AUDIT_ACTS.save)은 한 트랜잭션. 저장하면 판정 세대 policy가 올라 모든 모델을 다시 판정한다. 이미 있는 사전 · 확정 모델은 바꾸지 않는다.",
    "params": {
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
        "$ref": "#/components/schemas/PolicySaved"
      },
      "headers": {
        "ETag": {
          "description": "새 판",
          "schema": {
            "type": "string"
          }
        }
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/PolicySaveConflict"
    }
  },
  "rulePolicyListVersions": {
    "summary": "변경 이력",
    "description": "최근 판부터. 마지막 줄은 늘 판 3(기본값 — at · by null, what ‘기본 검수 기준’, changes []).",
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
        "$ref": "#/components/schemas/RulePolicyVersionPage"
      }
    }
  },
  "rulePolicyGetVersion": {
    "summary": "한 판의 본문",
    "description": "옛 판을 조회 전용으로 볼 때(BH-rules-046) · 판 사이의 차이를 볼 때(BH-rules-047 — 화면이 rules policyChanges로 계산). 3 = 기본값, 없는 판은 404.",
    "params": {
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 3
        },
        "description": "검수 기준 판"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/RulePolicy"
      }
    }
  },
  "rulePolicyStartImpact": {
    "summary": "저장 전 영향 — 시작",
    "description": "새 기준을 사전 전체(3만 건) · 진행 중 신청 · 모든 모델의 속성과 설명에 돌려 새로 막힘 · 경고 · 통과를 센다. 요청 안에서 세면 API 이벤트 루프를 막으므로 worker 작업으로 하고 202를 준다. changes · conflicts는 본문만 보면 되므로 바로 싣는다(막음 충돌이 있어도 미리보기는 만든다). 화면은 rulePolicyGetImpact를 약 1초마다 읽는다.",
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
      "status": 202,
      "description": "작업을 만들었다",
      "schema": {
        "$ref": "#/components/schemas/PolicyImpact"
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/PolicyCreateConflict"
    }
  },
  "rulePolicyGetImpact": {
    "summary": "저장 전 영향 — 결과",
    "description": "만든 사람만 읽는다(남의 것은 404). 하루 지난 것은 지워질 수 있다(404 → 다시 시작).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "영향 미리보기 id"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/PolicyImpact"
      }
    }
  },
  "rulePolicyListProposals": {
    "summary": "변경 제안 목록",
    "description": "rules.edit가 있으면 검토 대기 전부 + 내가 보낸 것, 없으면 내가 보낸 것만(다른 사람의 제안은 싣지 않는다). 최근 순, 200건까지.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "성공",
      "schema": {
        "$ref": "#/components/schemas/PolicyProposalList"
      }
    }
  },
  "rulePolicyPropose": {
    "summary": "기준 변경 제안",
    "description": "규칙을 고칠 수 없는 사람이 DA에게 바꿔 달라고 보낸다(BH-rules-039 ~ 041). 결재 문서가 아니다 — 규칙은 바뀌지 않고 DA가 이 화면에서 반영 · 거절로 표시한다. 표준 맞추기의 비대상 지정 창 ‘같은 이름 패턴을 표준 제외 규칙에 추가 신청’도 이것으로 보낸다(k attr · f naPattern — BH-standardize-035). 감사 한 줄(POLICY_AUDIT_ACTS.propose)을 같은 트랜잭션에 쓴다.",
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
        "$ref": "#/components/schemas/PolicyProposal"
      }
    },
    "conflict": {
      "$ref": "#/components/schemas/PolicyCreateConflict"
    }
  },
  "rulePolicyDecideProposal": {
    "summary": "제안 반영 완료 · 거절",
    "description": "검토 대기인 제안에 표시만 한다(규칙은 rulePolicySave로 따로 고친다). If-Match = 제안의 rev. 감사 한 줄(POLICY_AUDIT_ACTS.decide)을 같은 트랜잭션에 쓴다.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "제안 id(화면 번호 PP-nnn의 수)"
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
        "$ref": "#/components/schemas/PolicyProposal"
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
      "$ref": "#/components/schemas/PolicyDecideConflict"
    }
  }
} as const;
