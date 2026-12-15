/**
 * home 계약(T-P5-002) — 계약 조각 packages/api-client/contract/fragments/home.openapi.json(T-P5-001)의 components.schemas(ApiError 제외) · operation을 그대로 옮겼다.
 * 조각과 같은지는 test/home/home-contract.test.ts.
 */
export const HOME_SCHEMAS = {
  "HomeDocRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "title",
      "type",
      "step",
      "days",
      "late"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^REQ-\\d{4}-\\d{4,}$"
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
          "rejected",
          "withdrawn"
        ]
      },
      "days": {
        "type": "integer",
        "minimum": 0
      },
      "late": {
        "type": "boolean",
        "description": "기한(slaDays) 넘김 — 진행 중 문서만"
      }
    }
  },
  "HomeQueue": {
    "type": [
      "object",
      "null"
    ],
    "additionalProperties": false,
    "required": [
      "n",
      "late",
      "oldestDays",
      "top",
      "more"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 0
      },
      "late": {
        "type": "integer",
        "minimum": 0,
        "description": "그중 기한 넘김"
      },
      "oldestDays": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "top": {
        "type": "array",
        "maxItems": 5,
        "items": {
          "$ref": "#/components/schemas/HomeDocRow"
        },
        "description": "기한 넘김 먼저, 그 안에서 오래된 순"
      },
      "more": {
        "type": "integer",
        "minimum": 0,
        "description": "‘나머지 N건 결재함에서 보기’"
      }
    }
  },
  "HomeOrgLate": {
    "type": [
      "object",
      "null"
    ],
    "additionalProperties": false,
    "required": [
      "n",
      "top"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 0
      },
      "top": {
        "type": "array",
        "maxItems": 5,
        "items": {
          "$ref": "#/components/schemas/HomeDocRow"
        }
      }
    }
  },
  "HomeMyFix": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "n",
      "first"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 0
      },
      "first": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "HomeAccount": {
    "type": [
      "object",
      "null"
    ],
    "additionalProperties": false,
    "required": [
      "until",
      "daysLeft",
      "openRequests"
    ],
    "properties": {
      "until": {
        "type": "string",
        "format": "date"
      },
      "daysLeft": {
        "type": "integer",
        "minimum": 0,
        "maximum": 14
      },
      "openRequests": {
        "type": "integer",
        "minimum": 0,
        "description": "진행 중 내 신청 수(‘남은 일: 진행 중 신청’)"
      }
    }
  },
  "HomeViewOnly": {
    "type": [
      "object",
      "null"
    ],
    "additionalProperties": false,
    "required": [
      "dictItems",
      "auditor"
    ],
    "properties": {
      "dictItems": {
        "type": "integer",
        "minimum": 0
      },
      "auditor": {
        "type": "boolean",
        "description": "감리만이면 true(‘감리 — 끝난 결재 문서’ · ‘감리 — 감사 로그 · 산출물’)"
      }
    }
  },
  "HomeFlowStage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "step",
      "n",
      "avgDays"
    ],
    "properties": {
      "step": {
        "type": "string",
        "enum": [
          "da",
          "biz",
          "final"
        ]
      },
      "n": {
        "type": "integer",
        "minimum": 0
      },
      "avgDays": {
        "type": [
          "number",
          "null"
        ],
        "minimum": 0,
        "description": "소수 첫째 자리"
      }
    }
  },
  "HomeFlow": {
    "type": [
      "object",
      "null"
    ],
    "additionalProperties": false,
    "required": [
      "stages",
      "done",
      "ended",
      "bottleneck"
    ],
    "properties": {
      "stages": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/HomeFlowStage"
        }
      },
      "done": {
        "type": "integer",
        "minimum": 0
      },
      "ended": {
        "type": "integer",
        "minimum": 0,
        "description": "반려 · 회수"
      },
      "bottleneck": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": false,
        "required": [
          "step",
          "avgDays"
        ],
        "properties": {
          "step": {
            "type": "string",
            "enum": [
              "da",
              "biz",
              "final"
            ]
          },
          "avgDays": {
            "type": "number"
          }
        },
        "description": "domain homeBottleneck"
      }
    }
  },
  "HomeBlock": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "n",
      "texts"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "description": "유형(반려 사유 · 재검사 실패 규칙 · 사전 신청 검사 문제)"
      },
      "n": {
        "type": "integer",
        "minimum": 0,
        "description": "문서 수"
      },
      "texts": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "text",
            "docs",
            "more"
          ],
          "properties": {
            "text": {
              "type": "string"
            },
            "docs": {
              "type": "array",
              "maxItems": 3,
              "items": {
                "type": "string"
              }
            },
            "more": {
              "type": "integer",
              "minimum": 0
            }
          }
        }
      }
    }
  },
  "HomeAreaRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "system",
      "next"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "name": {
        "type": "string"
      },
      "system": {
        "type": "string"
      },
      "next": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "kind",
          "docId",
          "step",
          "days",
          "late"
        ],
        "description": "domain homeAreaNext + 검토 중이면 단계 · 머문 일 · 기한 넘김",
        "properties": {
          "kind": {
            "type": "string",
            "enum": [
              "review",
              "next",
              "start",
              "empty",
              "align",
              "linkWait",
              "submit"
            ]
          },
          "docId": {
            "type": [
              "string",
              "null"
            ]
          },
          "docIds": {
            "type": "array",
            "items": {
              "type": "string"
            },
            "description": "linkWait만 — 진행 중인 연결 신청 중 부른 사람이 볼 수 있는 문서 번호 전부(domain homeAreaNext · 목업 home.html 146줄 a.open). 볼 수 없는 신청만 있으면 빈 목록이고 docId는 null — 그래도 kind는 linkWait(submit으로 떨어지지 않는다, TP5001-05). 문구는 domain homeLinkWaitText"
          },
          "step": {
            "type": [
              "string",
              "null"
            ],
            "enum": [
              "da",
              "biz",
              "final",
              null
            ]
          },
          "days": {
            "type": [
              "integer",
              "null"
            ],
            "minimum": 0
          },
          "late": {
            "type": "boolean"
          }
        }
      }
    }
  },
  "HomeSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "asOf",
      "slaDays",
      "queue",
      "orgLate",
      "myFix",
      "myLive",
      "recheckFail",
      "linkPending",
      "account",
      "viewOnly",
      "flow",
      "stale",
      "blocks",
      "areas"
    ],
    "properties": {
      "asOf": {
        "type": "string",
        "format": "date-time"
      },
      "slaDays": {
        "type": "integer",
        "minimum": 1,
        "maximum": 30
      },
      "queue": {
        "$ref": "#/components/schemas/HomeQueue"
      },
      "orgLate": {
        "$ref": "#/components/schemas/HomeOrgLate"
      },
      "myFix": {
        "$ref": "#/components/schemas/HomeMyFix"
      },
      "myLive": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/HomeDocRow"
        },
        "description": "진행 중 + 보완 필요(rejected · withdrawn) 내 신청 — 보완 필요 먼저"
      },
      "recheckFail": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": false,
        "required": [
          "n",
          "first"
        ],
        "description": "DA만 — 재검사 실패 이력이 있는 진행 중 문서",
        "properties": {
          "n": {
            "type": "integer",
            "minimum": 0
          },
          "first": {
            "type": [
              "string",
              "null"
            ],
            "description": "첫 문서 번호(볼 수 있는 것)"
          }
        }
      },
      "linkPending": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": false,
        "required": [
          "n",
          "first"
        ],
        "description": "모델러만 — 작업 중 영역의 끝나지 않은 연결 신청",
        "properties": {
          "n": {
            "type": "integer",
            "minimum": 0
          },
          "first": {
            "type": [
              "string",
              "null"
            ],
            "description": "첫 문서 번호(볼 수 있는 것)"
          }
        }
      },
      "account": {
        "$ref": "#/components/schemas/HomeAccount"
      },
      "viewOnly": {
        "$ref": "#/components/schemas/HomeViewOnly"
      },
      "flow": {
        "$ref": "#/components/schemas/HomeFlow"
      },
      "stale": {
        "type": [
          "array",
          "null"
        ],
        "maxItems": 5,
        "items": {
          "$ref": "#/components/schemas/HomeDocRow"
        },
        "description": "진행 중 결재 상위 5건(오래된 순) — DA · 기관 담당자 · Admin"
      },
      "blocks": {
        "type": [
          "array",
          "null"
        ],
        "maxItems": 5,
        "items": {
          "$ref": "#/components/schemas/HomeBlock"
        },
        "description": "막힘 사유 유형 상위 5(문서 수 순)"
      },
      "areas": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/HomeAreaRow"
        }
      }
    }
  }
} as const;

export const HOME_OPS = {
  "homeGetSummary": {
    "path": "/api/v1/home/summary",
    "method": "get",
    "summary": "홈 집계 — 부른 사람 기준(결재 · 신청 · 영역 · 계정)",
    "description": "권한: 로그인만(@session — 자기 자신 대상: 모든 수는 부른 사람이 볼 수 있는 것만 센다). 읽기만(쓰기 · 감사 없음). **열람**: 결재 문서는 rules docVisibility(결재함 box=all과 같은 조건 — 설계 §13.2)로 거른 뒤 센다 · 업무 영역은 조회 범위(rules visibleSystems) 안만. 기한 = 기관 운영 목표 slaDays(domain OPS_GOAL_DEFAULT — 저장 전 3일). 섹션은 역할로 켜고 끈다 — 해당하지 않으면 null(빈 배열 · 0과 다르다: 화면은 null이면 그 행 · 섹션을 그리지 않는다). queue(내 차례 · 대리 포함 — DA · 기관 담당자 · 대리인: BH-home-004 · 010 · 045 · 046) · orgLate(Admin(settings) — 기관 전체 기한 넘김: 006 · 017 · 045) · myFix(반려 · 회수된 내 신청 — 모두: 005 · 022) · myLive(진행 중 + 보완 필요 내 신청 — 보완 필요 먼저: 033) · recheckFail(DA — 재검사 실패 이력이 있는 진행 중 문서: 012) · linkPending(모델러 — 작업 중 영역의 끝나지 않은 연결 신청: 021) · account(사용 기한이 14일 이하로 남은 내 계정 — domain homeAccountDue: 018 · N-04) · viewOnly(역할 없음 · 감리만: 019) · flow · stale · blocks(DA · 기관 담당자 · Admin: 038 ~ 040 · 043 — rules apprStats와 같은 셈) · areas(볼 수 있는 업무 영역의 다음 행동 — domain homeAreaNext: 026). 긴급 배너는 화면이 queue.late → myFix → orgLate 순으로 하나만 고른다(BH-home-004 ~ 006). 표 상위 = domain HOME_TOP(5) · 막힘 사유 문서 번호 = HOME_BLOCK_DOCS(3).",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "홈 집계"
    }
  }
} as const;
