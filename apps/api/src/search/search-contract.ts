/**
 * search 계약(T-P3-014a) — 계약 조각 packages/api-client/contract/fragments/search.openapi.json(T-P3-011)의 components.schemas(공용 오류 · x-adds-to 칸 제외) ·
 * operation summary · description · 매개변수 · 성공 응답 설명을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/model-versions/model-p3-contract.test.ts가 대조한다.
 */
export const SEARCH_SCHEMAS = {
  "GlobalSearchDocHit": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "title",
      "type",
      "step"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "title": {
        "type": "string"
      },
      "type": {
        "type": "string",
        "enum": [
          "dict",
          "model"
        ]
      },
      "step": {
        "type": "string",
        "enum": [
          "da",
          "biz",
          "final",
          "done",
          "rejected",
          "withdrawn"
        ]
      }
    }
  },
  "GlobalSearchModelHit": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "areaId",
      "areaName",
      "systemCode",
      "ver",
      "entityId",
      "entityName",
      "entityPhys",
      "attrId",
      "attrName",
      "attrPhys"
    ],
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "areaName": {
        "type": "string"
      },
      "systemCode": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "entityId": {
        "type": "string"
      },
      "entityName": {
        "type": "string"
      },
      "entityPhys": {
        "type": "string"
      },
      "attrId": {
        "type": [
          "string",
          "null"
        ],
        "description": "null = 엔터티 줄"
      },
      "attrName": {
        "type": [
          "string",
          "null"
        ]
      },
      "attrPhys": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "GlobalSearchDocPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor"
    ],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "$ref": "#/components/schemas/GlobalSearchDocHit"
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
  "GlobalSearchModelPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor"
    ],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "$ref": "#/components/schemas/GlobalSearchModelHit"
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
  "GlobalSearchResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "docs",
      "models"
    ],
    "properties": {
      "docs": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/GlobalSearchDocPage"
          },
          {
            "type": "null"
          }
        ]
      },
      "models": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/GlobalSearchModelPage"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  }
} as const;

export const SEARCH_OPS = {
  "searchGlobal": {
    "path": "/api/v1/search",
    "method": "get",
    "summary": "전체 검색 — 결재 문서 · 모델",
    "description": "검색어 q(앞뒤 공백을 뺀 1 ~ 100자) — 2글자 이하는 앞부분 일치, 3글자 이상은 포함, 대소문자 무시(rules globalSearchLike의 ILIKE). 결재 문서 = 문서 번호 · 제목 일치, **이 사람이 볼 수 있는 문서만**(rules docVisibility를 WHERE로 — 설계 §13.2, 수를 세거나 있는지 알리지 않는다), 최근 순(created_at · id 내림차순). 모델 = 엔터티 · 속성의 이름 · 물리명 일치(판정 투영 entity_idx · attr_idx — trigram 색인), **볼 수 있는 영역만**(model.view + 조회 범위, 지운 영역 제외)에서 영역마다 버전 하나(rules searchVersionOf — 가장 높은 버전, 결재 중인데 그 문서를 볼 수 없으면 마지막 확정본, 없으면 그 영역은 빠진다. 감춘 영역이 있다는 것도 알리지 않는다). 참조 사본 · 지운 항목은 투영에 없다. 순서 = 영역 이름 · 영역 id · 엔터티 이름 · 엔터티 id · 엔터티 줄 먼저 · 속성 이름 · 속성 id. group을 안 고르면 두 묶음을 한 번에(결재 문서 5 · 모델 8 — 창 한 화면), 고르면 그 묶음만이고 limit(1 ~ 50) · cursor로 다음 쪽(고르지 않은 묶음은 null). cursor는 앞 응답의 nextCursor(뜻을 풀지 않는다). limit은 group 없이도 되지만 cursor는 group이 있어야 한다. 열람 범위 필터(볼 수 있는 문서 · 영역 · 버전)는 쪽 제한 · nextCursor 계산 **전에** 적용한다 — 숨은 결과가 있어도 개수 · 커서로 드러나지 않는다. 판정 투영이 아직 지어지지 않은 버전은 결과에 없을 수 있다.",
    "params": {
      "q": {
        "name": "q",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100
        }
      },
      "group": {
        "name": "group",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "doc",
            "model"
          ]
        }
      },
      "limit": {
        "name": "limit",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50
        }
      },
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 500
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "결과"
    }
  }
} as const;
