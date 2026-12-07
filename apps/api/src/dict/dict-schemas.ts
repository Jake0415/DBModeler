/**
 * 표준 사전 응답 스키마(T-P2-102) — 계약 조각 packages/api-client/contract/fragments/dict.openapi.json components.schemas를 그대로 옮겼다(ApiError 제외 — schemas.ts 공용).
 * 조각과 같은지는 test/dict/dict-contract.test.ts가 operationId · x-perm · 매개변수 · 응답 필수 칸으로 대조한다.
 */
export const DICT_SCHEMAS = {
  "DictKind": {
    "type": "string",
    "enum": [
      "word",
      "domain",
      "term",
      "entity-term",
      "code"
    ],
    "description": "사전 항목 종류 — 엔터티 용어(entity-term)는 도메인이 없다(ST-R06)"
  },
  "DictSrc": {
    "type": "string",
    "enum": [
      "common",
      "org"
    ],
    "description": "출처 — 공통(공통표준 판) · 기관"
  },
  "DictStatus": {
    "type": "string",
    "enum": [
      "active",
      "retired"
    ],
    "description": "상태 — 사용 · 폐기"
  },
  "DictItemRef": {
    "type": "object",
    "required": [
      "id",
      "kind",
      "name",
      "abbr"
    ],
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
        "type": "string",
        "description": "영문약어(도메인은 빈 문자열)"
      }
    }
  },
  "DictSearchItem": {
    "type": "object",
    "required": [
      "id",
      "kind",
      "src",
      "status",
      "name",
      "abbr",
      "domainName",
      "description",
      "ver"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "src": {
        "$ref": "#/components/schemas/DictSrc"
      },
      "status": {
        "$ref": "#/components/schemas/DictStatus"
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string"
      },
      "domainName": {
        "type": [
          "string",
          "null"
        ],
        "description": "용어 · 코드의 도메인 이름(그 밖은 null)"
      },
      "description": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "항목 버전"
      }
    }
  },
  "DictSearchPage": {
    "type": "object",
    "required": [
      "items",
      "total",
      "totalCapped",
      "nextCursor",
      "mode"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictSearchItem"
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "description": "총건수 — 검색어가 있으면 1,000까지만 센다"
      },
      "totalCapped": {
        "type": "boolean",
        "description": "true = 1,000건을 넘음(‘1,000건 이상 — 더 입력하세요’)"
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ],
        "description": "다음 쪽 cursor(빈 검색만 — 이름 · 종류 · id 키셋) — 마지막 쪽이거나 검색어가 있으면 null(D-032)"
      },
      "mode": {
        "type": "string",
        "enum": [
          "all",
          "prefix",
          "contains"
        ],
        "description": "적용한 검색 모드(planSearch) — 화면 안내용"
      }
    }
  },
  "DictRelationList": {
    "type": "object",
    "required": [
      "items",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictItemRef"
        },
        "maxItems": 50,
        "description": "한 쪽(limit건) — 빈 검색은 이름순, 검색어가 있으면 순위순(D-032)"
      },
      "total": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DictSecurity": {
    "type": "object",
    "required": [
      "personal",
      "protectLevel",
      "encrypted",
      "encryptMethod"
    ],
    "description": "도메인 보안 속성(ST-R10)",
    "properties": {
      "personal": {
        "type": "boolean"
      },
      "protectLevel": {
        "type": [
          "string",
          "null"
        ]
      },
      "encrypted": {
        "type": "boolean"
      },
      "encryptMethod": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "DictWordFields": {
    "type": "object",
    "required": [
      "isFormat",
      "domainClass",
      "entityWord",
      "entitySuffix"
    ],
    "properties": {
      "isFormat": {
        "type": "boolean",
        "description": "형식단어"
      },
      "domainClass": {
        "type": [
          "string",
          "null"
        ],
        "description": "도메인 분류 이름"
      },
      "entityWord": {
        "type": "boolean"
      },
      "entitySuffix": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "DictDomainFields": {
    "type": "object",
    "required": [
      "group",
      "domainClass",
      "dataType",
      "length",
      "scale",
      "unit",
      "allowed",
      "storeFmt",
      "showFmt",
      "security"
    ],
    "properties": {
      "group": {
        "type": [
          "string",
          "null"
        ]
      },
      "domainClass": {
        "type": [
          "string",
          "null"
        ]
      },
      "dataType": {
        "type": "string"
      },
      "length": {
        "type": [
          "integer",
          "null"
        ]
      },
      "scale": {
        "type": [
          "integer",
          "null"
        ]
      },
      "unit": {
        "type": "string"
      },
      "allowed": {
        "type": "string",
        "description": "허용값"
      },
      "storeFmt": {
        "type": "string",
        "description": "저장형식"
      },
      "showFmt": {
        "type": "string",
        "description": "표현형식"
      },
      "security": {
        "$ref": "#/components/schemas/DictSecurity"
      }
    }
  },
  "DictTermFields": {
    "type": "object",
    "required": [
      "allowed",
      "storeFmt",
      "showFmt"
    ],
    "properties": {
      "allowed": {
        "type": "string",
        "description": "허용값"
      },
      "storeFmt": {
        "type": "string"
      },
      "showFmt": {
        "type": "string"
      }
    }
  },
  "DictCodeValue": {
    "type": "object",
    "required": [
      "value",
      "meaning",
      "parentValue",
      "sort",
      "validFrom",
      "validTo",
      "status"
    ],
    "properties": {
      "value": {
        "type": "string",
        "description": "코드값(앞자리 0 보존)"
      },
      "meaning": {
        "type": "string"
      },
      "parentValue": {
        "type": [
          "string",
          "null"
        ]
      },
      "sort": {
        "type": "integer"
      },
      "validFrom": {
        "type": [
          "string",
          "null"
        ],
        "format": "date"
      },
      "validTo": {
        "type": [
          "string",
          "null"
        ],
        "format": "date"
      },
      "status": {
        "$ref": "#/components/schemas/DictStatus"
      }
    }
  },
  "DictCodeFields": {
    "type": "object",
    "required": [
      "scope",
      "targetSystem",
      "structure",
      "codeType",
      "orgName",
      "partial",
      "values"
    ],
    "properties": {
      "scope": {
        "type": "string",
        "enum": [
          "common",
          "system"
        ]
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ]
      },
      "structure": {
        "type": "string",
        "enum": [
          "flat",
          "tree"
        ]
      },
      "codeType": {
        "type": "string"
      },
      "orgName": {
        "type": "string",
        "description": "관리 기관"
      },
      "partial": {
        "type": "boolean",
        "description": "원본이 코드값 일부만 실음"
      },
      "values": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictCodeValue"
        }
      }
    }
  },
  "DictRelations": {
    "type": "object",
    "required": [
      "words",
      "terms",
      "domain",
      "codes"
    ],
    "description": "연관 — 단어: 그 단어를 쓰는 용어 · 형식단어면 같은 분류 도메인 / 용어 · 엔터티 용어: 구성 단어(순서) · 도메인 · 연결 코드 / 도메인: 그 도메인의 용어 · 코드 / 코드: 연결 용어 · 도메인",
    "properties": {
      "words": {
        "$ref": "#/components/schemas/DictRelationList"
      },
      "terms": {
        "$ref": "#/components/schemas/DictRelationList"
      },
      "domain": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictItemRef"
          },
          {
            "type": "null"
          }
        ]
      },
      "codes": {
        "$ref": "#/components/schemas/DictRelationList"
      }
    }
  },
  "DictItemDetail": {
    "type": "object",
    "required": [
      "id",
      "kind",
      "src",
      "editionVer",
      "status",
      "ver",
      "name",
      "abbr",
      "eng",
      "description",
      "synonyms",
      "forbidden",
      "enactRound",
      "updatedAt",
      "word",
      "domain",
      "term",
      "code",
      "relations",
      "usages",
      "history",
      "pending"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/DictKind"
      },
      "src": {
        "$ref": "#/components/schemas/DictSrc"
      },
      "editionVer": {
        "type": [
          "string",
          "null"
        ],
        "description": "공통 항목의 판(기관 항목은 null)"
      },
      "status": {
        "$ref": "#/components/schemas/DictStatus"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "항목 버전 — 수정 신청 · 예약의 기대 버전(§13.4)"
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string"
      },
      "eng": {
        "type": "string",
        "description": "영문명"
      },
      "description": {
        "type": "string"
      },
      "synonyms": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "이음동의어"
      },
      "forbidden": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "금칙어"
      },
      "enactRound": {
        "type": "string",
        "description": "제정차수 원문"
      },
      "updatedAt": {
        "type": "string",
        "format": "date-time"
      },
      "word": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictWordFields"
          },
          {
            "type": "null"
          }
        ],
        "description": "kind = word일 때만"
      },
      "domain": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictDomainFields"
          },
          {
            "type": "null"
          }
        ],
        "description": "kind = domain일 때만"
      },
      "term": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictTermFields"
          },
          {
            "type": "null"
          }
        ],
        "description": "kind = term일 때만(엔터티 용어는 null — 도메인 · 허용값이 없다)"
      },
      "code": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictCodeFields"
          },
          {
            "type": "null"
          }
        ],
        "description": "kind = code일 때만"
      },
      "relations": {
        "$ref": "#/components/schemas/DictRelations"
      },
      "usages": {
        "type": "array",
        "items": {
          "type": "object"
        },
        "description": "사용처 — 지금 빈 배열. P2 ④ 모델 속성 색인(attr_idx) 작업이 채운다"
      },
      "history": {
        "type": "array",
        "items": {
          "type": "object"
        },
        "description": "변경 이력 — 지금 빈 배열. T-P2-201(dict.changes)이 채운다"
      },
      "pending": {
        "type": "array",
        "items": {
          "type": "object"
        },
        "description": "진행 중 신청 · 예약 — 지금 빈 배열. T-P2-201(item_reservations · 결재 문서)이 채운다"
      }
    }
  },
  "CommonEdition": {
    "type": "object",
    "required": [
      "ver",
      "round",
      "baseDate",
      "words",
      "terms",
      "entityTerms",
      "domains",
      "codes",
      "sourceHash",
      "loadedAt",
      "current"
    ],
    "properties": {
      "ver": {
        "type": "string",
        "description": "판 — 예 2025.11"
      },
      "round": {
        "type": "integer",
        "description": "제정차수(8 = ‘8차(2025.11)’)"
      },
      "baseDate": {
        "type": "string",
        "format": "date"
      },
      "words": {
        "type": "integer",
        "minimum": 0
      },
      "terms": {
        "type": "integer",
        "minimum": 0
      },
      "entityTerms": {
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
      "sourceHash": {
        "type": "string",
        "description": "원본 SHA-256"
      },
      "loadedAt": {
        "type": "string",
        "format": "date-time"
      },
      "current": {
        "type": "boolean",
        "description": "지금 쓰는 판"
      }
    }
  },
  "CommonEditionList": {
    "type": "object",
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CommonEdition"
        }
      }
    }
  }
} as const;
