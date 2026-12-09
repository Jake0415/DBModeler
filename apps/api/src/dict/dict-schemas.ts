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
      },
      "updatedAt": {
        "type": "string",
        "format": "date-time",
        "description": "변경일(목록 ‘변경일’ 열 — 목업 dictionary.html 95 · 318줄 it.dt, BH-dictionary-058). 상세 updatedAt과 같은 값. 선택 칸(T-P2-G6F15)"
      },
      "use": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 여부(목록 ‘사용 여부’ 열 — 1 이상이면 ‘사용 중 {n}’ 배지, 0이면 ‘안 씀’ — 목업 318줄 usageOf, FB-5). 이 항목을 쓰는 모델 컬럼 수 — 저장된 작업 모델 기준 계산값이고, 호출자가 볼 수 있는 영역(시스템)의 컬럼만 센다(설계 §13.2 — 조회 범위 밖은 세지 않는다). 상태 칸 status(active = 유효 · retired = 사용 중지 — FB-5 이름)와는 다른 값이다. 선택 칸(T-P2-G6F15)"
      },
      "pending": {
        "type": "boolean",
        "description": "진행 중 신청(결재 중 문서 · 예약)이 이 항목에 걸려 있는지(‘신청 중’ 보조 글씨 · 체크 칸 흐림 — 목업 276 · 318줄, BH-dictionary-058 · 061). 문서를 볼 수 없어도 여부는 싣는다(같은 항목을 또 신청할 수 없다는 사실은 알려야 하므로 — BE 결정 TP2201b-01과 같음). 선택 칸(T-P2-G6F15)"
      },
      "pendingDoc": {
        "type": [
          "string",
          "null"
        ],
        "description": "그 진행 중 신청의 신청번호 — 호출자가 그 문서를 볼 수 있을 때만(@neodb/rules canUserSeeDoc), 볼 수 없거나 진행 중 신청이 없으면 null(신청번호 · 신청자를 드러내지 않는다 — 설계 §13.2). 체크 칸 흐림 이유: 번호가 있으면 ‘{신청번호} 진행 중’, null이면 ‘다른 신청이 진행 중’. 선택 칸(T-P2-G6F15)"
      },
      "pendingMine": {
        "type": "boolean",
        "description": "내가 올린 진행 중 신청이 이 항목에 걸려 있는지(‘내 신청’ 배지 — 목업 274 · 318줄 myPend, BH-dictionary-058). 선택 칸(T-P2-G6F15)"
      },
      "forbidHit": {
        "type": [
          "string",
          "null"
        ],
        "description": "검색어가 이 항목의 금칙어와 일치하면 그 금칙어, 아니면 null(검색어 없음 포함) — 화면 문구 ‘‘{금칙어}’ 대신 이 표준을 쓰세요’(빨간 글씨), 일치한 표준은 목록 맨 위(목업 318줄 m.t === 금칙어, BH-dictionary-025 · MD-01). 선택 칸(T-P2-G6F15)"
      },
      "scope": {
        "type": "string",
        "enum": [
          "common",
          "system"
        ],
        "description": "적용 범위 — 코드(kind = code)만 싣는다(dict.codes.scope). system이면 ‘{시스템} 전용’ 배지(목업 318줄, BH-dictionary-058). 단어 · 용어 · 엔터티 용어 · 도메인은 적용 범위 저장 칸이 없어 이 칸이 없다(설계 확인 필요). 선택 칸(T-P2-G6F15)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ],
        "description": "적용 범위가 system일 때 대상 시스템 코드(dict.codes.target_system) — 코드만, common이면 null. 선택 칸(T-P2-G6F15)"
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
        ],
        "description": "적용 범위(BH-dictionary-105 코드 ‘적용 범위’) — common = 기관 공통 · system = 시스템 전용(dict.codes.scope)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ],
        "description": "대상 시스템 코드(BH-dictionary-105 코드 ‘대상 시스템’ — scope = system이면 값, common이면 null — dict.codes.target_system)"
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
  "DictUsage": {
    "type": "object",
    "required": [
      "kind",
      "systemCode",
      "areaId",
      "areaName",
      "ver",
      "state",
      "entityId",
      "entityName",
      "itemId",
      "name",
      "phys"
    ],
    "additionalProperties": false,
    "description": "사전 항목 사용처 한 줄(목업 app.js usageOf · dictionary.html usageHtml ‘위치 › 엔터티 · 컬럼’ — T-P2-G6F11 dict-usage.ts와 같은 모양). 판정 투영(설계 §13.3)에서 읽는 조회용 값",
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "attr",
          "entity"
        ],
        "description": "attr = 모델 속성(컬럼) · entity = 엔터티(테이블)"
      },
      "systemCode": {
        "type": "string",
        "description": "시스템 코드"
      },
      "areaId": {
        "type": "string",
        "format": "uuid",
        "description": "업무 영역 id"
      },
      "areaName": {
        "type": "string",
        "description": "업무 영역 이름"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "모델 버전 — 영역마다 가장 새 버전"
      },
      "state": {
        "type": "string",
        "enum": [
          "edit",
          "review",
          "confirmed"
        ],
        "description": "그 버전의 상태 — edit = 작업본 · review = 결재 중 · confirmed = 확정본(목업 ‘담기 전에 영향(작업본 · 결재 중 · 확정본)’)"
      },
      "entityId": {
        "type": "string",
        "description": "엔터티 id"
      },
      "entityName": {
        "type": "string",
        "description": "엔터티 이름(없으면 빈 문자열)"
      },
      "itemId": {
        "type": "string",
        "description": "속성 id(kind = entity면 엔터티 id)"
      },
      "name": {
        "type": "string",
        "description": "속성 이름(kind = entity면 엔터티 이름)"
      },
      "phys": {
        "type": "string",
        "description": "물리명(컬럼명 · 테이블명 — 없으면 빈 문자열)"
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
          "$ref": "#/components/schemas/DictUsage"
        },
        "maxItems": 50,
        "description": "사용처 — 이 항목을 쓰는 모델 속성 · 엔터티(위치 순: 시스템 · 영역 · 엔터티 · 이름). 영역마다 가장 새 버전만(작업본이 있으면 작업본) · 지운 영역 제외 · 조회 범위(model.view) 밖 시스템의 행은 목록 · 건수에서 뺀다(존재가 드러나지 않게 — 설계 §13.2). 상세에는 50건까지 싣고 볼 수 있는 전체 수는 usageTotal. 쓰는 곳이 없으면 빈 배열(‘저장된 작업 모델에서 쓰지 않습니다(안 씀)’ — 목업 dictionary.html 350줄, BH-dictionary-058 · FB-5). 채움 = T-P2-G6F11"
      },
      "usageTotal": {
        "type": "integer",
        "minimum": 0,
        "description": "호출자가 볼 수 있는 사용처 전체 수(usages는 50건까지 — 넘으면 이 수로 ‘외 n건’). 조회 범위 밖 시스템은 세지 않는다. 검색 항목의 use와 같은 규칙. 선택 칸(T-P2-G6F15 수정 1)"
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
