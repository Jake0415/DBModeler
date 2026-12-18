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
        "type": "string",
        "description": "사전 항목 ID. 승인 전 새 이름(내 신청 중 st=mine의 추가 신청 — ver 0)은 사전 항목이 아니라 ‘add:{문서번호}:{항목 key}’(F-1043)"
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
      "eng": {
        "type": "string",
        "description": "영문명(목록 ‘영문명·설명’ 열 — 목업 dictionary.html 95 · 318줄 it.eng, BH-dictionary-213 · F-814). 선택 칸(T-P3-007)"
      },
      "domainName": {
        "type": [
          "string",
          "null"
        ],
        "description": "용어 · 코드의 도메인 이름(그 밖은 null)"
      },
      "domainFormat": {
        "type": "string",
        "description": "도메인 행의 형식 — ‘{그룹} · 타입(길이)’(목록 ‘도메인 / 형식’ 열, BH-dictionary-043). 도메인 행에만 있다. 선택 칸(T-P3-048)"
      },
      "description": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 0,
        "description": "항목 버전. 0 = 승인 전(내 신청 중 st=mine의 추가 신청 — F-1043)"
      },
      "enactRound": {
        "type": "string",
        "description": "제정차수 원문(목업 cha — 기관 제정 차수 배지 · 필터 fcha, BH-dictionary-001 · 219 · F-819). 원문 그대로(숫자는 @neodb/rules enactRoundNo). 선택 칸(T-P3-007)"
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
        "description": "적용 범위 — 다섯 종류 모두(단어 · 용어 · 엔터티 용어 · 도메인 — 0022, 코드 — dict.codes.scope · D-073 · F-693). common = 기관 공통 · system = 시스템 전용(‘{시스템} 전용’ 배지 — 목업 318줄, BH-dictionary-058 · 069). 선택 칸(T-P2-G6F15 · T-P3-007)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ],
        "description": "적용 범위가 system일 때 대상 시스템 코드, common이면 null(다섯 종류 모두 — target_system). 선택 칸(T-P2-G6F15 · T-P3-007)"
      },
      "codeValueCount": {
        "type": "integer",
        "minimum": 0,
        "description": "코드값 수(목업 std-common.html 230줄 vals.length — 사용 중지 코드값 포함 전체) — 공통 행정표준코드 행(kind=code · src=common)에만. 선택 칸(T-P4-001 · F-1262, BH-std-common-004)"
      },
      "partial": {
        "type": "boolean",
        "description": "원문이 코드값 일부만 실음(‘원문 일부’ 배지 — dict.codes.partial) — 공통 행정표준코드 행에만. 선택 칸(T-P4-001)"
      },
      "orgName": {
        "type": [
          "string",
          "null"
        ],
        "description": "소관기관(dict.codes.org_name) — 표기 없으면 null(화면 ‘—’) · 공통 행정표준코드 행에만. 선택 칸(T-P4-001)"
      },
      "linkedTermCount": {
        "type": "integer",
        "minimum": 0,
        "description": "연결 용어 수 — 이 코드를 쓰는 용어(사용 중지 제외) 수(목업 c.terms.length) · 공통 행정표준코드 행에만. 선택 칸(T-P4-001)"
      },
      "supplemented": {
        "type": "boolean",
        "description": "보완 담음 — 호출자가 고르는 중인(제출 · 버림 전) 공통표준 묶음에 이 코드의 코드값 보완(commonBatchesSetSupplement)이 있음(목업 supp[c.id] ‘보완 담음’ 배지). 다른 사람의 묶음은 보지 않는다 · 공통 행정표준코드 행에만. ‘신청 중’ 표시는 기존 pending 칸. 선택 칸(T-P4-001)"
      },
      "life": {
        "$ref": "#/components/schemas/DictLife",
        "description": "생애 — archived(삭제 보관)는 검색어가 있을 때만 목록에 나온다(BH-dictionary-033)"
      },
      "sig": {
        "type": "object",
        "required": [
          "term",
          "h"
        ],
        "additionalProperties": false,
        "properties": {
          "term": {
            "type": "string",
            "minLength": 1
          },
          "words": {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "dom": {
            "type": "string",
            "minLength": 1
          },
          "cls": {
            "type": "string",
            "minLength": 1
          },
          "grp": {
            "type": "string",
            "minLength": 1
          },
          "h": {
            "type": "string",
            "minLength": 1
          }
        },
        "description": "참조 서명(T-P6-302b · D-188 · F-696, model-doc TermSig 모양) — 용어 · 단어(wordIds 순서) · 도메인 · 분류 · 그룹 id + 판 해시 h(@neodb/rules termSigHash). 화면이 용어를 연결할 때(사전 끌어 놓기 · 자동완성 확정) 속성 sig로 그대로 기록한다. 선택 칸 — kind=term 행에만(채우는 구현은 T-P6-302c)"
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
      },
      "commonCodeSummary": {
        "$ref": "#/components/schemas/CommonCodeSummary",
        "description": "목록 머리 집계(T-P4-001 · F-1262, BH-std-common-006 ~ 008) — kind=code · src=common 응답에만(다른 검색에는 없음). 모집단 = **호출자가 열람할 수 있는** 공통 행정표준코드 전체(TP4001-02 — 열람할 수 없는 시스템의 시스템 전용 코드는 사전 목록 · 상세와 같은 기준으로 빼고 센다. 숨긴 코드는 codes · partial · full · linkedTerms · orgs 어디에도 들어가지 않는다 — @neodb/rules commonCodeSummary(codes, { hideSystems })). 그 결과를 검색어 · 소관기관 · 원문 조건과 상관없이 집계하므로 같은 열람 범위면 늘 같은 값(소관기관 고르기 건수 · 원문 칩 건수 · ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’ · 조건이 있으면 ‘{codes}종 중 {total}종’). 선택 칸"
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
      },
      "privacyKind": {
        "type": "string",
        "enum": [
          "none",
          "general",
          "unique",
          "sensitive"
        ],
        "description": "개인정보 구분(T-P3-801 · D-111, @neodb/domain PRIVACY_KINDS) — 없음 · 일반 개인정보 · 고유식별정보 · 민감정보. 칸이 없으면 옛 칸으로 읽는다(domainSecurityOf)"
      },
      "privacyBasis": {
        "type": [
          "string",
          "null"
        ],
        "description": "법정 근거 메모"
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
      "ownType": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "CHAR",
          "VARCHAR",
          "NUMERIC",
          null
        ],
        "description": "코드의 자체 규격(MD-30 · 0033) — 도메인을 고르지 않은 코드만. 타입 · 길이는 함께 있거나 함께 null. CHAR 길이 꼭 맞게 · VARCHAR 길이까지 · NUMERIC 숫자만"
      },
      "ownLength": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 4000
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
    "description": "연관 — 단어: 그 단어를 쓰는 용어 · 형식단어면 같은 분류 도메인 / 용어 · 엔터티 용어: 구성 단어(순서) · 도메인 · 연결 코드 / 도메인: 그 도메인의 용어 · 코드 / 코드: 연결 용어 · 도메인 · domains(선택 칸 — F-306): 형식단어의 같은 분류 도메인 전부(여럿일 수 있어 domain 하나로는 못 싣는다 — 단어 상세는 domain = null, 이 목록에 싣는다)",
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
      },
      "domains": {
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
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "결재 문서 번호 — state = review일 때 그 버전을 올린 진행 중 모델 결재 문서 번호(호출자가 볼 수 있는 문서 중 가장 최근, model-versions 사본 docId와 같은 규칙). 작업본 · 확정본 행은 null. 결재 중 사본을 볼 수 없는 사람(신청자 · 결재선 밖)에게는 그 행 자체가 없어 번호도 나오지 않는다(설계 §13.2). 삭제 영향 창 ‘결재 중’ 줄(목업 app.js 688 · BH-dictionary-216). 선택 칸(T-P3-040 · F-1069)"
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
      "life": {
        "$ref": "#/components/schemas/DictLife"
      },
      "relatedTotal": {
        "type": "integer",
        "minimum": 0,
        "description": "연관 탭 건수"
      },
      "deleteDoc": {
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
        "description": "삭제 보관이면 삭제가 반영된 문서"
      },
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
      "scope": {
        "type": "string",
        "enum": [
          "common",
          "system"
        ],
        "description": "적용 범위(다섯 종류 모두 — BH-dictionary-069 · 105 · 118, D-073 · F-693). common = 기관 공통 · system = 시스템 전용. 코드는 code.scope와 같은 값. 변경 신청 after.scope · targetSystem의 원본(@neodb/rules finalDictScope). 선택 칸(T-P3-007)"
      },
      "targetSystem": {
        "type": [
          "string",
          "null"
        ],
        "description": "대상 시스템 코드 — scope = system이면 값, common이면 null(코드는 code.targetSystem과 같은 값). 선택 칸(T-P3-007)"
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
      "usageSplit": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "work",
          "review",
          "confirmed"
        ],
        "description": "삭제 담기 영향 나눔(목업 dictionary.html 502 · app.js 689 termImpact — ‘작업본 n곳 · 결재 중 n건 · 확정본 n버전’, F-802). usageTotal과 같은 조회 범위(model.view 밖 시스템은 세지 않는다). 선택 칸(T-P3-007)",
        "properties": {
          "work": {
            "type": "integer",
            "minimum": 0,
            "description": "작업본(편집 중 버전)에서 이 항목을 쓰는 사용 컬럼 수 — 컬럼(속성)마다 한 곳, 같은 영역의 두 컬럼 = 2(영역 수가 아님, 목업 app.js 686 ~ 689 termImpact · F-802). 엔터티 용어는 엔터티마다 한 곳. 계산 = @neodb/rules dictUsageSplit"
          },
          "review": {
            "type": "integer",
            "minimum": 0,
            "description": "이 항목을 쓰는 모델을 담은 결재 중 모델 문서 수"
          },
          "confirmed": {
            "type": "integer",
            "minimum": 0,
            "description": "이 항목을 쓰는 확정본 모델 버전 수(영역 · 버전마다 하나)"
          }
        }
      },
      "history": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictHistoryEntry"
        },
        "description": "변경 이력 — 이 항목에 반영된 사전 문서 항목(최신 먼저 50건, F-823 · F-401). 처리 사유 why(D-091 덧붙임 24)"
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
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "이 판을 반영한 결재 문서(T-P3-601) — 처음 적재한 판 · 볼 수 없는 문서는 null"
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
  },
  "DictHistoryEntry": {
    "type": "object",
    "required": [
      "docId",
      "title",
      "op",
      "ver",
      "at",
      "by",
      "byName",
      "why",
      "before",
      "after"
    ],
    "description": "사전 상세 이력 한 줄(F-823 · F-401 — 원천 appr.doc_items status applied · appr.documents.done_at). 끝난 변경만이라 열람 필터가 없다(결재 중 내용은 pending)",
    "properties": {
      "docId": {
        "type": "string",
        "description": "신청번호"
      },
      "title": {
        "type": "string",
        "description": "문서 제목"
      },
      "op": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire",
          "delete"
        ],
        "description": "반영 동작"
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ],
        "description": "반영 때 항목 버전(신청 기대 버전 — 없으면 after.ver)"
      },
      "at": {
        "type": "string",
        "format": "date-time",
        "description": "반영 시각(문서 done_at)"
      },
      "by": {
        "type": [
          "string",
          "null"
        ],
        "description": "처리자 ID(마지막 승인)"
      },
      "byName": {
        "type": [
          "string",
          "null"
        ]
      },
      "why": {
        "type": [
          "string",
          "null"
        ],
        "description": "처리 사유 — 처리자(마지막 승인) 행의 사유, 비었으면 null(목업 dictionary.html 377 ‘· 사유: …’, D-091 덧붙임 24)"
      },
      "before": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": true,
        "description": "반영 전 값(사전 상세와 같은 camelCase 칸). 칸 값의 빈 문자열(\"\")과 null은 다르다 — 빈 문자열 = 값을 비운 칸, null = 값 없음(NULL 열), 칸이 없음 = 그 칸은 바뀌지 않음. 추가는 null"
      },
      "after": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": true,
        "description": "반영 뒤 값(신청 값 — before와 같은 규칙: 빈 문자열 ≠ null ≠ 칸 없음). 내부 표시 칸은 뺀다"
      },
      "origin": {
        "type": "string",
        "enum": [
          "approved",
          "direct"
        ],
        "description": "반영 구분 — 사용자 변경 승인 · 데이터 보완(변경 내역 DictChange.origin과 같음). 선택 칸"
      },
      "pub": {
        "type": [
          "integer",
          "null"
        ],
        "description": "실린 공표 차수 — 공표 기록(P3) 전까지 null. 선택 칸"
      },
      "docVisible": {
        "type": "boolean",
        "description": "(선택 · T-P3-004 · F-437) 호출자가 그 결재 문서(docId)를 열람할 수 있는가(@neodb/rules canUserSeeDoc). false면 신청번호만 보이고 링크하지 않는다"
      }
    }
  },
  "CommonCodeSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "codes",
      "partial",
      "full",
      "linkedTerms",
      "orgs"
    ],
    "description": "공통 행정표준코드 목록 머리 집계(@neodb/domain CommonCodeSummary · @neodb/rules commonCodeSummary — 호출자의 열람 범위를 적용한 전체 기준, 검색 조건과 무관)",
    "properties": {
      "codes": {
        "type": "integer",
        "minimum": 0,
        "description": "공통 행정표준코드 수"
      },
      "partial": {
        "type": "integer",
        "minimum": 0,
        "description": "원문 일부 코드 수(원문 칩 ‘원문 일부’)"
      },
      "full": {
        "type": "integer",
        "minimum": 0,
        "description": "원문 전체 코드 수(원문 칩 ‘원문 전체’)"
      },
      "linkedTerms": {
        "type": "integer",
        "minimum": 0,
        "description": "연결 용어 수 합"
      },
      "orgs": {
        "type": "array",
        "description": "소관기관별 건수 — 기관 이름 가나다 순, 표기 없음(org null — 질의 org ‘-’)은 맨 끝",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "org",
            "count"
          ],
          "properties": {
            "org": {
              "type": [
                "string",
                "null"
              ]
            },
            "count": {
              "type": "integer",
              "minimum": 1
            }
          }
        }
      }
    }
  }
} as const;
