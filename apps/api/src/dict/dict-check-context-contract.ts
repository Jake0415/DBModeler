/**
 * 사전 검사 문맥 계약(T-P2-G6F14 · BE 구현 T-P2-G6F11) — 계약 조각 packages/api-client/contract/fragments/dict-check-context.openapi.json의
 * components.schemas(ApiError · DictKind · DictCheckKind 제외 — schemas.ts 공용 · dict · dict-changes 조각 것)와 operation summary · description · 매개변수를 그대로 옮겼다.
 * 조각과 같은지는 test/dict/dict-check-context-contract.test.ts가 대조한다.
 */
export const DICT_CHECK_CONTEXT_SCHEMAS = {
  "DictCheckContext": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "dict",
      "open",
      "policy",
      "classes",
      "groups",
      "types",
      "sysName"
    ],
    "description": "@neodb/rules CheckCtxInput에서 batch · self를 뺀 모양 — 화면이 batch(같이 작성 중인 다른 행) · self(변경 대상 항목 ID)를 채워 checkItem(it, ctx)에 넣는다",
    "properties": {
      "dict": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictCheckDictEntry"
        },
        "description": "사전 항목 — 단어 전부 · 도메인 전부, 반영된(ver > 0) 항목만(사용 · 미사용 · 삭제 보관 모두 — status로 구별). 용어 · 엔터티 용어 · 코드는 넣지 않는다(같은 이름 판정은 POST /dictionary/check · 서버 재검사)"
      },
      "open": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictCheckOpenItem"
        },
        "description": "결재 진행 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목 — 모든 종류(단어만으로 줄이지 않는다). 볼 수 없는 문서는 doc null + 항목은 kind · name · abbr만. 화면은 항목마다 openForKind(open, kind)로 같은 종류만 골라 checkItem에 넘긴다"
      },
      "policy": {
        "$ref": "#/components/schemas/DictCheckPolicy"
      },
      "classes": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictCheckClass"
        },
        "description": "도메인분류 전부(사용 중지 포함 — active로 구별)"
      },
      "groups": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictCheckGroup"
        },
        "description": "도메인 그룹 전부"
      },
      "types": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictCheckType"
        },
        "description": "데이터 타입(축약명) — 공통 + system 쿼리로 준 시스템의 전용 타입. system이 없으면 공통만"
      },
      "sysName": {
        "type": "object",
        "additionalProperties": {
          "type": "string"
        },
        "description": "시스템 코드 → 이름(전용 타입 · 코드 적용 범위 문구). system 쿼리가 있으면 그 시스템만, 없으면 빈 객체"
      },
      "linePreview": {
        "$ref": "#/components/schemas/DictLinePreview"
      }
    }
  },
  "DictCheckDictEntry": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "kind",
      "name",
      "abbr",
      "ver",
      "status"
    ],
    "description": "@neodb/domain CheckDictEntry",
    "properties": {
      "id": {
        "type": "string"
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
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "항목 버전 — 반영된 항목만 내려주므로 1 이상"
      },
      "status": {
        "type": "string",
        "enum": [
          "active",
          "retired",
          "archived"
        ],
        "description": "archived = 삭제 보관(같은 이름 · 약어 판정에서 빠진다)"
      },
      "syn": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "단어: 이음동의어"
      },
      "forbid": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "단어: 금칙어"
      },
      "isFormat": {
        "type": "boolean",
        "description": "단어: 형식단어"
      },
      "cls": {
        "type": "string",
        "description": "단어: 연결 도메인분류 이름"
      },
      "privacyKind": {
        "type": "string",
        "enum": [
          "none",
          "general",
          "unique",
          "sensitive"
        ],
        "description": "도메인: 개인정보 구분(T-P3-804 · D-111) — 화면 모델 검증(@neodb/rules modelCheck opts.privacy)의 입력. 기관 공통 + system 전용 도메인 중 구분이나 암호화가 있는 것만 싣는다 — 남의 시스템 전용은 서버 검증이 보지 않으므로(R-28) 칸이 없다"
      },
      "enc": {
        "type": "string",
        "enum": [
          "none",
          "two",
          "one"
        ],
        "description": "도메인: 암호화(@neodb/domain ENCRYPT_KINDS) — 없음 · 양방향 · 단방향. privacyKind와 함께 싣는다"
      },
      "dataType": {
        "type": "string",
        "description": "도메인: 데이터 타입 — 코드값의 길이 · 허용값 검사(@neodb/domain CheckDictEntry). 없으면 도메인 이름 끝 숫자를 길이로만 본다"
      },
      "length": {
        "type": [
          "integer",
          "null"
        ],
        "description": "도메인: 길이"
      },
      "allowed": {
        "type": "string",
        "description": "도메인: 허용값 원문"
      }
    }
  },
  "DictCheckOpenItem": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/DictCheckOpenVisible"
      },
      {
        "$ref": "#/components/schemas/DictCheckOpenHidden"
      }
    ],
    "description": "@neodb/domain CheckOpenItem — 검사하는 사람이 그 문서를 볼 수 있는지(@neodb/rules canUserSeeDoc)에 따라 두 모양. 신청자 · 단계 등 문서의 다른 정보는 어느 쪽에도 넣지 않는다"
  },
  "DictCheckOpenVisible": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "doc",
      "item"
    ],
    "description": "볼 수 있는 문서의 결재 중 항목 — doc = 신청번호, item = 신청 값",
    "properties": {
      "doc": {
        "type": "string",
        "description": "신청번호"
      },
      "item": {
        "$ref": "#/components/schemas/DictCheckCtxItem"
      }
    }
  },
  "DictCheckOpenHidden": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "doc",
      "item"
    ],
    "description": "볼 수 없는 문서의 결재 중 항목 — doc null(겹침 판정은 그대로, 문구는 번호 없이 ‘같은 이름으로 다른 신청이 진행 중입니다’), item은 허용 목록 칸만",
    "properties": {
      "doc": {
        "type": "null",
        "description": "볼 수 없는 문서 — 신청번호를 싣지 않는다"
      },
      "item": {
        "$ref": "#/components/schemas/DictCheckHiddenItem"
      }
    }
  },
  "DictCheckHiddenItem": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/DictCheckHiddenWord"
      },
      {
        "$ref": "#/components/schemas/DictCheckHiddenOther"
      }
    ],
    "description": "볼 수 없는 문서의 항목 — 판정에 필요한 칸만(허용 목록), 종류별 두 모양: 신규 단어 = kind · name · abbr, 단어가 아닌 종류 = kind · name만(abbr 금지 — 열람할 수 없는 신청의 영문 코드명 · 약어를 드러내지 않는다). 설계 §13.2: 결재 중 문서의 내용은 신청자 · 결재선만 본다. 근거 — packages/rules/src/dict-check.ts 이름 충돌(checkItem: 같은 이름 · 같은 종류 — kind · name) · 분해(decomposeName: 결재 중 신규 단어 — kind · name · abbr). 그 밖의 칸(항목 키 · 신청 설명 · 영문명 · 도메인 · 코드값과 의미 · 적용 범위 · 대상 시스템 · 서버 내부 칸 scopeRaw · chg)은 싣지 않는다. open은 추가 항목뿐이라 op도 싣지 않는다(없으면 추가로 본다)"
  },
  "DictCheckHiddenWord": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "name"
    ],
    "description": "볼 수 없는 문서의 신규 단어 — kind · name · abbr만(분해: decomposeName이 결재 중 신규 단어의 이름 · 약어를 쓴다)",
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "word"
        ]
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string",
        "description": "신규 단어의 약어 — 분해 결과의 약어 조합에 쓴다"
      }
    }
  },
  "DictCheckHiddenOther": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "name"
    ],
    "description": "볼 수 없는 문서의 단어가 아닌 항목(도메인 · 용어 · 엔터티 용어 · 코드 · 도메인분류) — kind · name만(이름 충돌 판정). abbr를 포함해 다른 칸은 싣지 않는다",
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "domain",
          "term",
          "entity-term",
          "code",
          "class"
        ]
      },
      "name": {
        "type": "string"
      }
    }
  },
  "DictCheckCtxItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "name"
    ],
    "description": "@neodb/domain CheckItem(결재 중 항목의 신청 값) — 서버 내부 칸(scopeRaw · chg)은 싣지 않는다",
    "properties": {
      "key": {
        "type": "string",
        "description": "문서 안 항목 키"
      },
      "kind": {
        "$ref": "#/components/schemas/DictCheckKind"
      },
      "op": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire",
          "delete"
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
      },
      "eng": {
        "type": "string"
      },
      "desc": {
        "type": "string"
      },
      "dom": {
        "type": "string",
        "description": "용어 · 코드: 도메인 이름"
      },
      "isFormat": {
        "type": "boolean"
      },
      "cls": {
        "type": "string"
      },
      "syn": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "forbid": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "scope": {
        "type": "string",
        "description": "도메인: 적용 시스템 코드(비우면 공통)"
      },
      "dg": {
        "type": "string",
        "description": "도메인: 도메인 그룹 이름"
      },
      "fw": {
        "type": "string",
        "description": "도메인분류: 연결 형식단어"
      },
      "group": {
        "type": "string",
        "description": "도메인분류: 도메인 그룹 id"
      },
      "vals": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "v",
            "nm"
          ],
          "properties": {
            "v": {
              "type": "string"
            },
            "nm": {
              "type": "string"
            },
            "parent": {
              "type": [
                "string",
                "null"
              ],
              "maxLength": 100,
              "description": "상위 코드값"
            }
          }
        }
      },
      "ownType": {
        "type": [
          "string",
          "null"
        ],
        "description": "코드: 도메인이 없을 때의 자체 규격 타입(@neodb/domain CODE_OWN_TYPES — CheckItem과 같이 글자)"
      },
      "ownLength": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 4000,
        "description": "코드: 자체 규격 길이"
      },
      "codeScope": {
        "type": "string",
        "enum": [
          "common",
          "system"
        ]
      },
      "sys": {
        "type": "string",
        "description": "코드: 대상 시스템"
      }
    }
  },
  "DictCheckClass": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "fw",
      "group",
      "active"
    ],
    "description": "@neodb/domain CheckClass",
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "fw": {
        "type": "string",
        "description": "연결 형식단어"
      },
      "group": {
        "type": "string",
        "description": "도메인 그룹 id"
      },
      "active": {
        "type": "boolean"
      }
    }
  },
  "DictCheckGroup": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "active"
    ],
    "description": "@neodb/domain CheckGroup",
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "active": {
        "type": "boolean"
      }
    }
  },
  "DictCheckType": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ab",
      "n",
      "arg",
      "active",
      "scope"
    ],
    "description": "@neodb/domain CheckType",
    "properties": {
      "ab": {
        "type": "string",
        "description": "축약명(대문자 1 ~ 3자)"
      },
      "n": {
        "type": "string",
        "description": "타입 이름"
      },
      "arg": {
        "type": "string",
        "enum": [
          "",
          "n",
          "p,s",
          "f"
        ],
        "description": "길이 인자 — n 길이 · p,s 정밀도 · 소수점 · f 초 아래 자릿수 · '' 없음"
      },
      "active": {
        "type": "boolean",
        "description": "false = 사용 중지"
      },
      "scope": {
        "type": "string",
        "description": "'공통' 또는 전용 시스템 코드"
      }
    }
  },
  "DictRuleLevel": {
    "type": "string",
    "enum": [
      "block",
      "warn",
      "off"
    ],
    "description": "규칙 등급 — off는 아무 말도 하지 않는다"
  },
  "DictFieldRule": {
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
    "description": "@neodb/domain FieldRule",
    "properties": {
      "lvl": {
        "$ref": "#/components/schemas/DictRuleLevel"
      },
      "max": {
        "type": [
          "integer",
          "null"
        ]
      },
      "min": {
        "type": [
          "integer",
          "null"
        ]
      },
      "chars": {
        "type": [
          "array",
          "null"
        ],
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
        "description": "허용 글자 종류 — null = 제한 없음"
      },
      "special": {
        "oneOf": [
          {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          {
            "type": "string",
            "const": "all"
          }
        ],
        "description": "허용 특수문자 — 'all' = 전체"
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
  "DictCheckPolicy": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "dbms",
      "fields",
      "model",
      "naming"
    ],
    "description": "@neodb/domain CheckPolicy — 검수 기준 저장 표(P4) 전까지 defaultCheckPolicy()",
    "properties": {
      "ver": {
        "type": "integer",
        "description": "검수 기준 판(문구 ‘(검수 기준 vN)’)"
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
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "abbr": {
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "eng": {
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "desc": {
                "$ref": "#/components/schemas/DictFieldRule"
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
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "desc": {
                "$ref": "#/components/schemas/DictFieldRule"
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
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "abbr": {
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "desc": {
                "$ref": "#/components/schemas/DictFieldRule"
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
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "name": {
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "value": {
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "valueName": {
                "$ref": "#/components/schemas/DictFieldRule"
              }
            }
          }
        }
      },
      "model": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "entitySuffix",
          "entitySuffixLvl"
        ],
        "properties": {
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
                  "type": "string"
                },
                "a": {
                  "type": "string"
                }
              }
            }
          },
          "entitySuffixLvl": {
            "$ref": "#/components/schemas/DictRuleLevel"
          },
          "entity": {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "name",
              "phys"
            ],
            "properties": {
              "name": {
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "phys": {
                "$ref": "#/components/schemas/DictFieldRule"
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
                "$ref": "#/components/schemas/DictFieldRule"
              },
              "phys": {
                "$ref": "#/components/schemas/DictFieldRule"
              }
            }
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
          "splitSuspectLvl"
        ],
        "properties": {
          "sep": {
            "type": "string"
          },
          "composeLvl": {
            "$ref": "#/components/schemas/DictRuleLevel"
          },
          "endsWithFormatWordLvl": {
            "$ref": "#/components/schemas/DictRuleLevel"
          },
          "splitSuspectLvl": {
            "$ref": "#/components/schemas/DictRuleLevel"
          },
          "scaleSep": {
            "type": "string",
            "enum": [
              ",",
              "_"
            ],
            "description": "도메인 이름을 만들 때 쓰는 소수점 기호(@neodb/rules domainNameFrom · domainNameOf) — 없으면 쉼표"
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
            "type": "string",
            "enum": [
              "block",
              "warn",
              "off"
            ]
          },
          "minLen": {
            "type": "integer"
          },
          "privacyEnc": {
            "type": "string",
            "enum": [
              "block",
              "warn",
              "off"
            ],
            "description": "고유식별 · 민감정보인데 암호화 없음 — 막음 · 경고 · 끔, 없으면 경고"
          },
          "codeGroup": {
            "type": "string",
            "enum": [
              "block",
              "warn",
              "off"
            ],
            "description": "컬럼의 용어와 코드 그룹의 도메인이 다름 — 막음 · 경고 · 끔, 없으면 경고"
          }
        }
      }
    }
  },
  "DictLinePreview": {
    "type": "object",
    "required": [
      "da",
      "final",
      "finalN"
    ],
    "additionalProperties": false,
    "description": "결재선 미리보기(신청 패널 — 목업 dictionary.html 481줄, BH-dictionary-191 · MD-20 · MD-41) — 수 · 여부만, 사람 이름 · 계정은 싣지 않는다. 화면 문구: ‘DA 승인 · 필수 · 템플릿 · DA 역할 {da}명 중 먼저 처리’, final이 true일 때만 ‘최종 승인 (기관 담당자) · 기관 설정 사용 중 · 기관 담당자 역할 {finalN}명’. 읽는 때의 값이다 — 실제 결재선은 신청할 때 서버가 @neodb/rules lineFor로 다시 정한다(자기 승인이면 최종 단계가 붙을 수 있다). 선택 칸(T-P2-G6F15)",
    "properties": {
      "da": {
        "type": "integer",
        "minimum": 0,
        "description": "사전 신청 DA 단계를 처리할 수 있는 사람 수(appr.da — 쓸 수 있는 계정만)"
      },
      "final": {
        "type": "boolean",
        "description": "사전 신청 최종 승인 단계 사용(기관 결재 정책 finalDict)"
      },
      "finalN": {
        "type": "integer",
        "minimum": 0,
        "description": "최종 승인을 처리할 수 있는 사람 수(appr.final — 쓸 수 있는 계정만). final이 false면 0"
      }
    }
  },
  "ScopeDeniedDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "systemCode"
    ],
    "description": "범위 거부(403 FORBIDDEN_SCOPE)의 detail(F-1260 · D-123 ⑤ · @neodb/domain scopeDeniedDetail) — 요청 경로 · 질의에 사용자가 넣은 시스템 코드를 그대로 되돌릴 때만 싣는다(꼴이 SYSTEM_CODE_RE에 맞을 때). 입력 하나로만 정해지므로 조회 범위 밖 시스템과 없는 시스템에 존재 여부와 상관없이 같은 모양이다 — 이름 · 존재 여부 · 담당자 같은 새 정보는 싣지 않는다. 업무 영역(areaId)으로 거부할 때는 시스템 코드를 싣지 않는다(영역 → 시스템 연결이 새 정보). 화면(403 · 조회 범위 밖)은 이 값으로 범위 문구 · [담당 시스템 추가 요청](mypage.html?req=sys&sys=)을 채운다(BH-error-021 · 022). 되돌리기: 이 칸을 빼면 이전 응답(코드 없음).",
    "properties": {
      "systemCode": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$",
        "description": "요청에 넣은 시스템 코드 그대로"
      }
    }
  }
} as const;

export const DICT_CHECK_CONTEXT_OPS = {
  "dictionaryGetCheckContext": {
    "summary": "사전 검사 문맥 — 화면이 입력 중 신청 검사(checkItem)를 직접 돌리는 데 쓰는 사전 · 결재 중 항목 · 검수 기준 · 분류 · 타입",
    "description": "화면(G6F03 사전 신청 바구니 · G6F04 직접 등록 표)이 @neodb/rules checkItem을 목업처럼 입력 중에 돌릴 수 있게, 서버가 검사 ctx(CheckCtxInput)를 채워 그대로 내려준다. 본문 = CheckCtxInput에서 batch · self를 뺀 모양(둘은 화면이 채운다 — batch = 같이 작성 중인 다른 행, self = 변경 · 미사용 · 삭제 대상 항목 ID). dict = 단어 전부 · 도메인 전부, 반영된(ver > 0) 항목만(사용 · 미사용 · 삭제 보관 모두 — status). 용어 · 엔터티 용어 · 코드 같은 이름 판정에 쓰는 항목은 싣지 않는다 — 이름이 정해진 뒤 POST /dictionary/check(dictionaryCheckItems)와 신청 · 반영 때 서버 재검사가 판정한다. open = 결재 진행 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목 — 모든 종류(단어 · 용어 · 엔터티 용어 · 도메인 · 코드, 사전 문서에 실린 도메인분류 포함)를 싣는다. 이 GET은 검사할 이름을 받지 않으므로, 이름이 없을 때 결재 중 항목을 kind = 'word'로만 줄이는 기존 빌더(dict-check.ctx.ts loadCheckEnv — POST /dictionary/check용)의 조건을 쓰지 않는다: 종류 제한 없이 읽어야 화면이 용어 · 도메인 · 코드의 ‘신청 중’ 충돌을 보여 줄 수 있다. 화면은 open을 그대로 checkItem에 넘기지 않는다 — 검사 항목과 같은 종류만 골라 넘긴다(@neodb/rules openForKind(open, kind): 같은 종류, 용어 · 엔터티 용어면 그 뒤에 신규 단어 — F-362). checkItem은 충돌을 ‘같은 이름 · 같은 종류’로 보지만 신청번호는 같은 이름의 첫 항목에서 고르므로, 고르지 않으면 같은 이름의 다른 종류 문서 번호(또는 번호 없는 문구)가 나온다. 문서 정보는 열람 판정을 거친다(canUserSeeDoc — dictionaryCheckItems · 202 pendingForItem과 같은 기준): 볼 수 있는 문서만 doc에 신청번호, 볼 수 없는 문서는 doc null이고 신청자 · 단계 등 그 문서의 다른 정보도 싣지 않는다. 볼 수 없는 문서의 항목은 판정에 필요한 kind · name · abbr(신규 단어의 약어 — 분해)만 싣는다 — abbr는 신규 단어(kind word)에만, 단어가 아닌 종류는 kind · name만(허용 목록 — 설계 §13.2: 결재 중 문서의 내용은 신청자 · 결재선만 본다). 항목 키 · 신청 설명 · 코드값과 의미 · 대상 시스템 · 도메인 등 신청 원문은 싣지 않는다. 볼 수 있는 문서의 항목도 서버 내부 칸(scopeRaw · chg)은 싣지 않는다. policy = 검수 기준(저장 표 P4 전까지 defaultCheckPolicy()) · classes · groups = 도메인분류 · 도메인 그룹 전부 · types = 공통 타입 + system 쿼리의 전용 타입 · sysName = system 쿼리의 시스템 하나(없으면 빈 객체). 이 응답은 화면 안내용이고 막는 판정의 근거가 아니다 — 신청(approvalsCreate) · 최종 반영은 서버가 같은 규칙으로 다시 검사한다. 읽기만 한다(문서 · 감사 기록 없음). ETag: 서버는 응답 본문(정규화한 JSON)의 해시를 약한 ETag(W/\"…\")로 준다 — 사전 · 결재 중 항목 · 열람 가능 여부 · 타입이 바뀌면 값이 바뀐다. 화면은 다시 받을 때 If-None-Match에 직전 ETag를 넣고, 같으면 304(본문 없음)로 받아 가진 문맥을 그대로 쓴다. 사람마다(열람 판정) 본문이 다를 수 있어 Cache-Control: private, no-cache. 권한 dict.request(POST /dictionary/check와 같음) — 없으면 403 FORBIDDEN, 화면은 신청 진입점 자체를 숨긴다. system이 형식에 맞지 않으면 400 VALIDATION_FORMAT, 계정의 범위 밖이거나 없는 시스템이면 403 FORBIDDEN_SCOPE(없는 코드와 범위 밖을 구별하지 않는다 — 존재 여부를 드러내지 않게). T-P2-G6F15: linePreview(선택 칸) = 신청자가 읽는 결재선 미리보기 — DA 결재자 수 · 최종 승인 단계 사용 여부 · 최종 승인자 수(수 · 여부만, 요청을 늘리지 않으려 이 응답에 싣는다). 값이 바뀌면 ETag도 바뀐다.",
    "params": {
      "system": {
        "name": "system",
        "in": "query",
        "required": false,
        "description": "시스템 코드 — 전용 데이터 타입 · 코드 적용 범위(sysName) 판정용. 없으면 공통 타입만 · sysName 빈 객체. 계정의 범위 밖이거나 없는 시스템이면 403 FORBIDDEN_SCOPE",
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        }
      }
    },
    "ok": "검사 문맥",
    "notModified": "바뀌지 않음 — If-None-Match가 지금 ETag와 같다. 본문 없음, 화면은 가진 문맥을 그대로 쓴다",
    "headers": {
      "ETag": {
        "description": "본문 해시(약한 ETag W/\"…\") — 다음 요청의 If-None-Match",
        "schema": {
          "type": "string"
        }
      },
      "Cache-Control": {
        "description": "private, no-cache — 사람마다 본문이 다를 수 있어(열람 판정) 공유 캐시 금지 · 쓰기 전에 ETag로 다시 확인",
        "schema": {
          "type": "string"
        }
      }
    }
  }
} as const;
