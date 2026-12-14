/**
 * org 계약(T-P4-102) — 계약 조각 packages/api-client/contract/fragments/org.openapi.json(T-P4-101)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · x-errors · 매개변수(행위자 헤더 제외 — 문서가 붙인다) · 성공 응답을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다).
 * 조각과 같은지는 test/org/org-contract.test.ts.
 */
export const ORG_SCHEMAS = {
  "Role": {
    "type": "string",
    "enum": [
      "modeler",
      "biz",
      "da",
      "owner",
      "admin",
      "auditor"
    ]
  },
  "OrgInfoBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "dictName"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100,
        "description": "기관명"
      },
      "dictName": {
        "type": "string",
        "minLength": 1,
        "maxLength": 50,
        "description": "기관 사전 이름"
      }
    }
  },
  "OrgInfo": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "dictName",
      "rev",
      "updatedAt",
      "updatedBy"
    ],
    "properties": {
      "name": {
        "type": "string"
      },
      "dictName": {
        "type": "string"
      },
      "rev": {
        "type": "integer",
        "minimum": 0,
        "description": "저장 전 0"
      },
      "updatedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "updatedBy": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "ProjectCreate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "kind",
      "from",
      "to",
      "systems"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 100
      },
      "vendor": {
        "type": "string",
        "maxLength": 100,
        "description": "용역사(비우면 빈 값)"
      },
      "kind": {
        "type": "string",
        "enum": [
          "out",
          "aud"
        ]
      },
      "from": {
        "type": "string",
        "format": "date"
      },
      "to": {
        "type": "string",
        "format": "date"
      },
      "systems": {
        "type": "array",
        "minItems": 1,
        "maxItems": 50,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 30
        },
        "description": "대상 시스템 코드(‘전체’ 아님)"
      }
    }
  },
  "Project": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "vendor",
      "kind",
      "from",
      "to",
      "systems",
      "endedAt",
      "endWhy",
      "accounts",
      "rev"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "vendor": {
        "type": "string"
      },
      "kind": {
        "type": "string",
        "enum": [
          "out",
          "aud"
        ]
      },
      "from": {
        "type": "string",
        "format": "date"
      },
      "to": {
        "type": "string",
        "format": "date"
      },
      "systems": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "endedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date",
        "description": "끝난 날 — null = 진행 중(끝난 사업은 계정 양식에서 고를 수 없다)"
      },
      "endWhy": {
        "type": [
          "string",
          "null"
        ]
      },
      "accounts": {
        "type": "integer",
        "minimum": 0,
        "description": "중지되지 않은 연결 계정 수"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "ProjectPage": {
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
          "$ref": "#/components/schemas/Project"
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
  "ProjectUpdate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "to"
    ],
    "properties": {
      "to": {
        "type": "string",
        "format": "date",
        "description": "새 종료일(시작일 이후)"
      }
    }
  },
  "ProjectUpdateResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "project",
      "usersUpdated"
    ],
    "properties": {
      "project": {
        "$ref": "#/components/schemas/Project"
      },
      "usersUpdated": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 기한을 함께 바꾼 계정 수"
      }
    }
  },
  "PersonRef": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "kind",
      "roles"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "kind": {
        "type": "string",
        "enum": [
          "in",
          "out",
          "aud"
        ]
      },
      "roles": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Role"
        }
      }
    }
  },
  "ProjectClosePlan": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "project",
      "stop",
      "inner",
      "docs",
      "areas",
      "batches",
      "heirs"
    ],
    "properties": {
      "project": {
        "$ref": "#/components/schemas/Project"
      },
      "stop": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PersonRef"
        },
        "description": "중지할 외부 계정(기본 모두 고름)"
      },
      "inner": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PersonRef"
        },
        "description": "사업 연결만 풀 내부 계정 · 나"
      },
      "docs": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "title",
            "req"
          ],
          "properties": {
            "id": {
              "type": "string"
            },
            "title": {
              "type": "string"
            },
            "req": {
              "type": "string"
            }
          }
        }
      },
      "areas": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "name",
            "owner"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "name": {
              "type": "string"
            },
            "owner": {
              "type": "string"
            }
          }
        }
      },
      "batches": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "file",
            "by"
          ],
          "properties": {
            "id": {
              "type": "string",
              "format": "uuid"
            },
            "file": {
              "type": "string"
            },
            "by": {
              "type": "string"
            }
          }
        }
      },
      "heirs": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/PersonRef"
        },
        "description": "인수자 후보(rules isProjectHeir) — 비면 화면 ‘넘겨받을 내부 모델러 · DA가 없습니다’"
      }
    }
  },
  "ProjectClose": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "pick",
      "heir",
      "why"
    ],
    "properties": {
      "pick": {
        "type": "array",
        "minItems": 1,
        "maxItems": 500,
        "uniqueItems": true,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128
        },
        "description": "중지할 계정(close-plan stop 중에서)"
      },
      "heir": {
        "type": [
          "string",
          "null"
        ],
        "description": "인수자 — 인계할 일이 없으면 null 가능"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000,
        "description": "종료 사유(기본값 ‘{사업명} 종료’)"
      }
    }
  },
  "ProjectCloseResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "project",
      "stopped",
      "unlinked",
      "docs",
      "areas",
      "batches",
      "heir"
    ],
    "properties": {
      "project": {
        "$ref": "#/components/schemas/Project"
      },
      "stopped": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "unlinked": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "docs": {
        "type": "integer",
        "minimum": 0
      },
      "areas": {
        "type": "integer",
        "minimum": 0
      },
      "batches": {
        "type": "integer",
        "minimum": 0
      },
      "heir": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "PolicyLoosenValues": {
    "type": "object",
    "additionalProperties": false,
    "minProperties": 1,
    "description": "정책 느슨해짐 칸(domain PolicyLoosenValues)",
    "properties": {
      "finalDict": {
        "type": "boolean"
      },
      "selfAppr": {
        "type": "boolean"
      },
      "finalModel": {
        "type": "object",
        "minProperties": 1,
        "additionalProperties": {
          "type": "boolean"
        },
        "description": "시스템 코드 → 모델 확정 최종 승인"
      }
    }
  },
  "RoleGrantValues": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "roles",
      "systems",
      "areas"
    ],
    "description": "역할 · 담당 전체 값(domain RoleGrantValues)",
    "properties": {
      "roles": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Role"
        }
      },
      "systems": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "areas": {
        "type": "array",
        "items": {
          "type": "string",
          "format": "uuid"
        }
      }
    }
  },
  "ProfileValues": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "org"
    ],
    "properties": {
      "name": {
        "type": "string"
      },
      "org": {
        "type": "string"
      }
    }
  },
  "AdminRequestValues": {
    "oneOf": [
      {
        "$ref": "#/components/schemas/PolicyLoosenValues"
      },
      {
        "$ref": "#/components/schemas/RoleGrantValues"
      },
      {
        "$ref": "#/components/schemas/ProfileValues"
      },
      {
        "$ref": "#/components/schemas/RoleChangeValues"
      }
    ]
  },
  "AdminRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "no",
      "kind",
      "status",
      "title",
      "requester",
      "requesterName",
      "target",
      "targetName",
      "why",
      "impact",
      "before",
      "after",
      "createdAt",
      "until",
      "decidedAt",
      "decidedBy",
      "decidedByName",
      "rejectWhy",
      "rev",
      "canConfirm",
      "deny"
    ],
    "description": "관리 변경 확인 요청(domain AdminRequest) — kind에 따라 before · after 모양: policy_loosen = PolicyLoosenValues · role_grant · role_widen = RoleGrantValues · profile = ProfileValues",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "no": {
        "type": "string",
        "pattern": "^AR-\\d{3,}$"
      },
      "kind": {
        "type": "string",
        "enum": [
          "policy_loosen",
          "role_grant",
          "role_widen",
          "profile",
          "role_change"
        ]
      },
      "status": {
        "type": "string",
        "enum": [
          "wait",
          "ok",
          "no",
          "withdrawn",
          "expired",
          "stale"
        ],
        "description": "화면 이름 domain adminRequestStatusLabel"
      },
      "title": {
        "type": "string"
      },
      "requester": {
        "type": "string"
      },
      "requesterName": {
        "type": "string"
      },
      "target": {
        "type": [
          "string",
          "null"
        ],
        "description": "받는 사람 — 정책은 null"
      },
      "targetName": {
        "type": [
          "string",
          "null"
        ]
      },
      "why": {
        "type": "string"
      },
      "impact": {
        "type": "string",
        "description": "영향 한 줄(목업 impact)"
      },
      "before": {
        "$ref": "#/components/schemas/AdminRequestValues"
      },
      "after": {
        "$ref": "#/components/schemas/AdminRequestValues"
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "until": {
        "type": "string",
        "format": "date-time",
        "description": "자동 취소 시각(신청 + 기한 설정값)"
      },
      "decidedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "decidedBy": {
        "type": [
          "string",
          "null"
        ]
      },
      "decidedByName": {
        "type": [
          "string",
          "null"
        ]
      },
      "rejectWhy": {
        "type": [
          "string",
          "null"
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "canConfirm": {
        "type": "boolean",
        "description": "부른 사람이 지금 확인 · 거절할 수 있는가(rules canConfirmAdminRequest)"
      },
      "deny": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "self_request",
          "self_target",
          "no_perm",
          null
        ],
        "description": "대기 중인데 확인할 수 없는 이유(문구 domain ADMIN_REQUEST_DENY_TEXT) — 끝났거나 확인할 수 있으면 null"
      }
    }
  },
  "AdminRequestPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "waitMine"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/AdminRequest"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      },
      "waitMine": {
        "type": "integer",
        "minimum": 0,
        "description": "내가 확인할 수 있는 대기 수"
      }
    }
  },
  "AdminRequestList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "$ref": "#/components/schemas/AdminRequest"
        }
      }
    }
  },
  "AdminRequestDecision": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "request",
      "applied"
    ],
    "properties": {
      "request": {
        "$ref": "#/components/schemas/AdminRequest"
      },
      "applied": {
        "type": "boolean",
        "description": "true = after를 적용함(확인 — status ok). 거절은 false. 시작 값 바뀜(stale)은 200이 아니라 409 CONFLICT_STATE(detail.reason stale)"
      }
    }
  },
  "AdminRequestRejectBody": {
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
  "ProfileRequestBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "org",
      "why"
    ],
    "properties": {
      "name": {
        "type": "string",
        "minLength": 1,
        "maxLength": 30
      },
      "org": {
        "type": "string",
        "minLength": 1,
        "maxLength": 50
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "ProfileRequestResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "request",
      "confirmers"
    ],
    "properties": {
      "request": {
        "$ref": "#/components/schemas/AdminRequest"
      },
      "confirmers": {
        "type": "integer",
        "minimum": 0,
        "description": "확인할 수 있는 Admin 수(나 빼고) — 0이면 화면 경고"
      }
    }
  },
  "RoleImpactRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "userId",
      "roles",
      "systems"
    ],
    "properties": {
      "userId": {
        "type": [
          "string",
          "null"
        ],
        "description": "null = 새 계정"
      },
      "roles": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Role"
        }
      },
      "systems": {
        "type": "array",
        "minItems": 1,
        "items": {
          "type": "string"
        }
      },
      "areas": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "type": "string",
          "format": "uuid"
        }
      },
      "until": {
        "type": [
          "string",
          "null"
        ],
        "format": "date",
        "description": "저장할 사용 기한(D-137) — 저장과 같은 변경 후 기한으로 첫 기관 담당자를 판단. 없으면 지금 기한"
      }
    }
  },
  "RoleImpact": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "plus",
      "minus",
      "systems",
      "lostDocs",
      "orphanDocs",
      "risky",
      "gate",
      "confirm",
      "activeOwners",
      "confirmers"
    ],
    "properties": {
      "plus": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "늘어나는 일(권한 id — 이름은 rules PERMS n)"
      },
      "minus": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "systems": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "before",
              "after"
            ],
            "properties": {
              "before": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              },
              "after": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "lostDocs": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "처리하던 결재에서 빠지는 문서"
      },
      "orphanDocs": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "그중 다른 처리자가 없는 문서"
      },
      "risky": {
        "type": [
          "string",
          "null"
        ],
        "description": "위험한 겸임(rules riskyCombo) — 있으면 사유 필수"
      },
      "gate": {
        "type": "string",
        "enum": [
          "ok",
          "boot",
          "confirm"
        ],
        "description": "rules highRoleGate — boot = 첫 기관 담당자 바로 지정, confirm = 아래 부분은 기관 담당자 확인 대기"
      },
      "confirm": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "roles",
              "systems",
              "areas"
            ],
            "properties": {
              "roles": {
                "type": "array",
                "items": {
                  "$ref": "#/components/schemas/Role"
                }
              },
              "systems": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              },
              "areas": {
                "type": "array",
                "items": {
                  "type": "string"
                }
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "activeOwners": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 중 기관 담당자 수(중지 · 기한 만료 제외 — rules countsAsActiveOwner)"
      },
      "confirmers": {
        "type": "integer",
        "minimum": 0,
        "description": "이 변경을 확인할 수 있는 사람 수(신청자 · 대상 제외)"
      }
    }
  },
  "PendingAdminRequest": {
    "type": [
      "object",
      "null"
    ],
    "additionalProperties": false,
    "required": [
      "id",
      "no",
      "kind",
      "until"
    ],
    "description": "저장 응답에 더하는 칸 adminRequest — 이번 저장에서 확인 대기로 간 부분의 요청(없으면 null). 대상: approvals ApprovalPolicy(approvalsUpdatePolicy) · catalog System(catalogUpdateSystem) · 앱 문서 UpdateUserResult(iamUpdateUser) · TempPasswordResult(iamCreateUser). 102(BE)가 각 응답에 선택 칸 adminRequest로 싣는다",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "no": {
        "type": "string"
      },
      "kind": {
        "type": "string",
        "enum": [
          "policy_loosen",
          "role_grant",
          "role_widen"
        ]
      },
      "until": {
        "type": "string",
        "format": "date-time"
      }
    },
    "x-adds-to": [
      "approvals.openapi.json#/components/schemas/ApprovalPolicy",
      "catalog.openapi.json#/components/schemas/System",
      "openapi.json#/components/schemas/UpdateUserResult",
      "openapi.json#/components/schemas/TempPasswordResult"
    ]
  },
  "UserPendingRoles": {
    "type": "array",
    "items": {
      "$ref": "#/components/schemas/Role"
    },
    "description": "계정에 더하는 칸 pendingRoles — 확인 대기 중인 높은 역할(rules pendingGrantOf, 결재 판정에는 쓰지 않음). 계정 패널 ‘기관 담당자 확인 대기’ 배지",
    "x-adds-to": [
      "openapi.json#/components/schemas/UserItem"
    ]
  },
  "RoleChangeValues": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "want"
    ],
    "description": "역할 · 시스템 변경 요청(kind role_change)의 after — 바라는 것 하나(T-P4-201 · F-1260 · domain RoleChangeValues). want role = 역할 추가(role), system = 담당 시스템 추가(system), off = 역할 해제. before = 요청 때 역할 · 담당(RoleGrantValues — 바뀌면 stale)",
    "properties": {
      "want": {
        "type": "string",
        "enum": [
          "role",
          "system",
          "off"
        ]
      },
      "role": {
        "type": "string",
        "enum": [
          "owner",
          "da",
          "modeler",
          "admin"
        ],
        "description": "want role일 때만"
      },
      "system": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$",
        "description": "want system일 때만 — 시스템 코드"
      }
    }
  },
  "RoleChangeRequestBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "want",
      "why"
    ],
    "description": "역할 · 시스템 변경 요청 본문(목업 mypage.html 119 ~ 123줄 — 요청 역할 · 사유 *). 검사 = domain parseRoleChangeRequest(사유 공백만 = 400 VALIDATION_REQUIRED_INPUT ‘사유를 입력해야 합니다’) + rules roleChangeDeny(고를 수 없는 값 = 400 VALIDATION_REQUIRED_SELECT field want)",
    "properties": {
      "want": {
        "type": "string",
        "enum": [
          "role",
          "system",
          "off"
        ]
      },
      "role": {
        "type": "string",
        "enum": [
          "owner",
          "da",
          "modeler",
          "admin"
        ]
      },
      "system": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      }
    }
  },
  "RoleChangeOption": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "label"
    ],
    "description": "요청 창 선택지(rules roleChangeOptions — 목업 RQ): key = 역할(owner · da · modeler · admin) · sys:<시스템 코드> · off, label = 목업 글자(‘DA 추가’ · ‘담당 시스템 추가 — {시스템}’ · ‘역할 해제’). 시스템 선택지는 요청한 사람의 조회 범위 안 시스템만(rules visibleSystems — TP4201-04 · D-144 ③)",
    "properties": {
      "key": {
        "type": "string"
      },
      "label": {
        "type": "string"
      }
    }
  },
  "MyRoleRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "pending",
      "options"
    ],
    "description": "내 역할 · 시스템 변경 요청 상태 — pending = 대기 중인 것(사람마다 하나 — 0038 admin_requests_rolechg_open_uq, 없으면 null), options = 지금 고를 수 있는 값(사용 중 시스템 중 조회 범위 안 기준 — rules visibleSystems). 403 화면 · 모델 화면에서 온 주소의 미리 채우기는 rules roleChangePrefill(BH-mypage-021 · 022 — 조회 범위 밖 코드는 넣은 코드 그대로, D-144 ③)",
    "properties": {
      "pending": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/AdminRequest"
          },
          {
            "type": "null"
          }
        ]
      },
      "options": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/RoleChangeOption"
        }
      }
    }
  },
  "ProjectPeriodPlan": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "project",
      "rev",
      "to",
      "usersFollow"
    ],
    "description": "사업 기간 변경 미리보기(F-1365 · 목업 settings.html 778줄) — 종료일을 바꾸면 사용 기한이 함께 바뀔 계정 수. 대상 = rules projectPeriodFollowers(이 사업 · 외주 · 감리 · 사용 기한 = 지금 종료일, 중지 포함 — orgUpdateProject와 같은 조건). 확인 창 문구 = domain projectPeriodConfirmText",
    "properties": {
      "project": {
        "type": "string"
      },
      "rev": {
        "type": "integer",
        "minimum": 1,
        "description": "사업 rev — orgUpdateProject If-Match에 그대로"
      },
      "to": {
        "type": "string",
        "format": "date",
        "description": "지금 종료일"
      },
      "usersFollow": {
        "type": "integer",
        "minimum": 0,
        "description": "함께 바뀔 계정 수(새 종료일이 지금과 같으면 orgUpdateProject는 0명을 바꾼다)"
      }
    }
  },
  "OpsGoal": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "goalPct",
      "slaDays"
    ],
    "x-adds-to": [
      "ApprovalPolicy"
    ],
    "description": "운영 목표(F-1357 · D-132 ① · 목업 settings.html 85 ~ 88줄) — ApprovalPolicy 응답에 더하는 칸. 저장 = appr.org_policies goal_pct · sla_days(0038, 판마다). 정책 판이 없으면(ver 0) domain OPS_GOAL_DEFAULT(90 · 3). 홈 현황 · 통계의 목표선 · ‘기한 넘김’ 기준(rules apprStats slaDays). 결재 기한은 지금 최신 판의 값 하나를 진행 중 문서 모두에 적용한다(문서별 정책 판을 쓰지 않음 — D-144 ⑥ · 목업 app.js 2708줄)",
    "properties": {
      "goalPct": {
        "type": "integer",
        "minimum": 50,
        "maximum": 100,
        "description": "목표 준수율(%)"
      },
      "slaDays": {
        "type": "integer",
        "minimum": 1,
        "maximum": 30,
        "description": "결재 기한(일, 달력 기준)"
      }
    }
  },
  "OpsGoalUpdate": {
    "type": "object",
    "additionalProperties": false,
    "x-adds-to": [
      "ApprovalPolicyUpdate"
    ],
    "description": "운영 목표 저장(approvalsUpdatePolicy 본문에 더하는 선택 칸 — 없으면 그대로). 세지는 · 느슨해지는 쪽이 없어 바로 적용(BH-settings-039). 결재 기한은 저장 즉시 진행 중 문서 모두에 적용한다 — 문서의 신청 시점 · policy_ver와 상관없이 현재 기관 설정 하나로 ‘기한 넘김’을 다시 센다(D-144 ⑥ · 목업 app.js 2708줄). 검사 = domain parseOpsGoal(정수 · 범위 밖 = 400 VALIDATION_FORMAT field goalPct · slaDays, 문구 = opsGoalError — BH-settings-025 ~ 029). 감사 ‘설정 변경 — 운영 목표’(opsGoalAuditWhy — 바뀐 칸만). 사유 why는 계약대로 필수(F-1359 — 바꾸지 않음)",
    "properties": {
      "goalPct": {
        "type": "integer",
        "minimum": 50,
        "maximum": 100
      },
      "slaDays": {
        "type": "integer",
        "minimum": 1,
        "maximum": 30
      }
    }
  }
} as const;

export const ORG_OPS = {
  "orgGetInfo": {
    "path": "/api/v1/org/info",
    "method": "get",
    "summary": "기관 정보 — 기관명 · 기관 사전 이름(F-779)",
    "description": "권한: dict.view(로그인한 모두 — 상단 바 · 사전 화면 · 산출물이 기관명 · 기관 사전 이름을 쓴다). 저장 전이면 rev 0 · 빈 값. ETag = rev.",
    "perm": "dict.view",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "기관 정보",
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
  "orgUpdateInfo": {
    "path": "/api/v1/org/info",
    "method": "put",
    "summary": "기관 정보 저장(F-779 기관 정보 몫 — 설정 › 기관 저장 바)",
    "description": "권한: settings. 본문 domain parseOrgInfo(기관명 100자 · 기관 사전 이름 50자, 둘 다 필수 — 모르는 칸은 400 VALIDATION_MALFORMED). SMTP 서버 · 발신 주소는 T-P4-301이 이 operation에 칸을 더한다. If-Match = 읽은 rev(저장 전 0). 바뀐 것이 없으면 쓰기 · 감사 없이 그대로. 감사 ‘설정 변경 — 기관 정보’(관리, before · after).",
    "perm": "settings",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "저장함",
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
  "orgListProjects": {
    "path": "/api/v1/projects",
    "method": "get",
    "summary": "사업 목록(N-03 — 설정 › 기관 사업 표 · 계정 양식)",
    "description": "권한: settings 또는 users(Admin — 계정 양식이 사업을 고른다). 종료일 내림차순이 아니라 ID 순(목업 표 순서). accounts = 중지되지 않은 연결 계정 수.",
    "perm": [
      "settings",
      "users"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "VALIDATION_FORMAT"
    ],
    "params": {
      "ended": {
        "name": "ended",
        "in": "query",
        "required": false,
        "schema": {
          "type": "boolean",
          "default": true
        },
        "description": "false = 진행 중만(계정 양식의 사업 고르기)"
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
    "okStatus": 200,
    "ok": {
      "description": "사업 한 쪽"
    }
  },
  "orgCreateProject": {
    "path": "/api/v1/projects",
    "method": "post",
    "summary": "사업 등록(목업 pj-add)",
    "description": "권한: settings. 본문 domain parseProjectCreate(사업명 · 시작일 · 종료일(시작일 뒤) 필수 — 문구 ‘사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요’, 대상 시스템 하나 이상 · 있는 시스템만(없으면 400 VALIDATION_FORMAT field systems)). ID = domain projectNo(잠근 뒤 가장 큰 번호 + 1). 감사 ‘사업 등록’(why = ‘외주 · 2027-01-01 ~ 2027-06-30 · 용역사’).",
    "perm": "settings",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_REQUIRED_SELECT",
      "VALIDATION_FORMAT",
      "CONFLICT_DUPLICATE"
    ],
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
    "okStatus": 201,
    "ok": {
      "description": "등록함"
    }
  },
  "orgUpdateProject": {
    "path": "/api/v1/projects/{id}",
    "method": "patch",
    "summary": "사업 기간 변경(목업 UI-10 — 종료일을 바꾸면 기간 연장)",
    "description": "권한: settings. 종료일만 바꾼다(시작일보다 앞이면 400 VALIDATION_FORMAT field to — ‘종료일을 바꾸지 않았습니다. 종료일이 시작일보다 앞섭니다. 시작일 뒤 날짜를 고르세요’). 끝난 사업은 409 CONFLICT_STATE(detail.reason project_ended). 같은 트랜잭션에서 이 사업 계정 중 사용 기한 = 옛 종료일인 외주 · 감리 계정의 기한도 새 종료일로(usersUpdated). 감사 ‘사업 기간 변경’(why = ‘종료 옛 → 새 · 계정 기한 n명 함께’).",
    "perm": "settings",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "VALIDATION_REQUIRED_INPUT",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_FORMAT",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 32
        },
        "description": "사업 ID(PJ-01)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "바꿈"
    }
  },
  "orgGetProjectClosePlan": {
    "path": "/api/v1/projects/{id}/close-plan",
    "method": "get",
    "summary": "사업 종료 창 — 중지할 외부 계정 · 내부 계정 · 인계할 일 · 인수자 후보(목업 openPjEnd)",
    "description": "권한: users(계정 일괄 중지라 사용자 관리 — 서비스가 settings도 다시 본다). 읽기만. stop = 이 사업의 사용 중 외주 · 감리 계정(나 빼고, 기본 모두 고름), inner = 연결만 풀 내부 계정 · 나, docs = 그들이 신청한 진행 중 문서(볼 수 없는 문서도 — 인계 대상이라 번호 · 제목), areas = 그들이 담당한 업무 영역, batches = 끝나지 않은 엑셀 묶음, heirs = rules isProjectHeir를 만족하는 내부 모델러.",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "NOT_FOUND"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 32
        },
        "description": "사업 ID(PJ-01)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "종료 계획"
    }
  },
  "orgCloseProject": {
    "path": "/api/v1/projects/{id}/close",
    "method": "post",
    "summary": "사업 종료 — 인계하고 계정 일괄 중지(N-03 · R-10 · S-12)",
    "description": "권한: users + settings(서비스 재검사). If-Match = 사업 rev. **한 트랜잭션**(재실행 안전 — Idempotency-Key): 사업 · 대상 계정 잠금 → rules projectClosePlan(pick · heir · 진행 중 문서(heirInLine = 인수자가 그 문서 결재선에서 처리할 수 있는가 — canUserAct · DA 이력, CI-14) · 영역 · 묶음)으로 판정 → 진행 중 신청 인수자에게(문서 이력 ‘인계’ · 원래 신청자 보존) → 업무 영역 담당 · 엑셀 묶음 인수자에게 → 고른 계정 중지(stop_why = why) + sess_rev 올림(열린 세션 끝남) → 내부 계정 · 나는 project_id만 null → 사업 ended_at = 오늘 · end_why = why → 감사 ‘사업 종료 — 계정 일괄 중지’(why = 이름들 · 신청 n건 인계 · 영역 n · 엑셀 n → 인수자 · 사유) → 인수자 알림 ‘인계 — {사업}’. 막히면 아무것도 바꾸지 않고 409 CONFLICT_STATE(detail.reason = domain PROJECT_CLOSE_CONFLICTS, heir_in_line이면 detail.docs). 사유 없음 400 VALIDATION_REQUIRED_INPUT(field why).",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION",
      "CONFLICT_DUPLICATE"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 32
        },
        "description": "사업 ID(PJ-01)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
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
    "okStatus": 200,
    "ok": {
      "description": "종료함"
    }
  },
  "orgListAdminRequests": {
    "path": "/api/v1/admin-requests",
    "method": "get",
    "summary": "관리 변경 확인 요청 목록(결재함 › 확인 요청 탭 — BH-approvals-143 ~ 156)",
    "description": "권한: admin.confirm · users · settings 중 하나(서비스가 행마다 다시 판정). 보이는 행 = 내가 확인할 수 있는 대기(rules canConfirmAdminRequest) · 내가 신청한 것 · 나를 받는 사람으로 한 것 · (admin.confirm이면) 끝난 것 모두 — 목업 drawAR. 대기 먼저, 그 안에서 최근 순. 읽을 때 기한이 지난 대기 행은 expired로 보인다(저장은 worker · 처리 요청). canConfirm · deny = 부른 사람 기준(화면 버튼 · 문구 — domain ADMIN_REQUEST_DENY_TEXT). waitMine = 내가 확인할 수 있는 대기 수(결재함 박스 · 홈 할 일 카드).",
    "perm": [
      "admin.confirm",
      "users",
      "settings"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "VALIDATION_FORMAT"
    ],
    "params": {
      "status": {
        "name": "status",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "wait",
            "done",
            "all"
          ],
          "default": "all"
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
    "okStatus": 200,
    "ok": {
      "description": "요청 한 쪽"
    }
  },
  "orgGetAdminRequest": {
    "path": "/api/v1/admin-requests/{id}",
    "method": "get",
    "summary": "관리 변경 확인 요청 하나(상세 — before · after 표 · 영향 · 남은 기한)",
    "description": "권한: 목록과 같다. 볼 수 없는 요청은 404(있는지 알리지 않는다). ETag = rev.",
    "perm": [
      "admin.confirm",
      "users",
      "settings"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "NOT_FOUND"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "관리 변경 확인 요청 id 또는 요청 번호(AR-… — 알림 링크, D-142). 열람 범위는 같다(없거나 볼 수 없으면 404)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "요청",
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
  "orgConfirmAdminRequest": {
    "path": "/api/v1/admin-requests/{id}/confirm",
    "method": "post",
    "summary": "확인하고 적용(BH-approvals-151)",
    "description": "권한: 종류별 — 정책 · 역할 = admin.confirm, 이름 · 부서 = users(rules adminConfirmPerm). 한 트랜잭션: 요청 · 대상(정책 행 · 계정) 잠금 → rules adminConfirmDeny(신청자 · 받는 사람 · 권한 — 403 FORBIDDEN detail.reason) → rules adminRequestNext(confirm, stale = rules adminRequestStale(kind, before, 지금 값, 오늘, after), notApplied — role_change만) → ok면 after 적용(정책 = rules applyPolicyLoosen으로 새 판 · 시스템 final_model, 역할 = user_roles · user_systems · user_areas를 after로, 이름 · 부서 = users.name · org) + 역할이면 대상 sess_rev 올림 → stale이면 적용하지 않고 status stale + 감사 기록(‘적용 안 함 — 값이 바뀜’)을 저장(커밋)한 뒤 409 CONFLICT_STATE(detail { reason: stale, status: stale } — 신청자에게 ‘적용 안 함 — 값이 바뀜’ 알림, 화면은 ‘다른 변경이 먼저 반영돼 적용하지 않았습니다’ · TP4101-01 · D-130 ④). 끝난 요청 · 기한 지남은 409 CONFLICT_STATE(detail { reason: already_decided, status }). **역할 · 시스템 변경 요청(role_change — T-P4-201 · D-144 ④)**: 확인해도 역할을 바꾸지 않는다(after를 적용하지 않음) — 판정 = rules roleChangeConfirmCheck(before, after, 지금 역할 · 담당 · 상태, 오늘): ok = Admin이 요청한 변경을 설정 › 사용자에서 반영함(함께 바뀐 다른 값은 따지지 않음) → status ok(처리함) · not_applied = 아직 반영하지 않음(시작 값 그대로) → 저장하지 않고 409 CONFLICT_STATE(detail { reason: not_applied, status: wait } — ‘요청한 변경을 먼저 반영한 뒤 확인하세요’, 대기 그대로) · stale = 대상 없음 · 중지 · 기한 지남 또는 반영 없이 다른 변경이 먼저 → 위 stale 흐름.",
    "perm": [
      "admin.confirm",
      "users"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "VALIDATION_REQUIRED_INPUT",
      "SERVER_AUDIT_FAILED",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "관리 변경 확인 요청 id"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "확인하고 적용함(status ok, applied true)"
    }
  },
  "orgRejectAdminRequest": {
    "path": "/api/v1/admin-requests/{id}/reject",
    "method": "post",
    "summary": "관리 변경 거절(사유 필수 — 목업 askReason ‘거절 사유’)",
    "description": "권한 · 판정은 확인과 같다(adminRequestNext reject). 사유 없으면 400 VALIDATION_REQUIRED_INPUT(field why — ‘거절 사유을(를) 적어 주세요’), 1000자 초과 400 VALIDATION_FORMAT. 신청자 · 받는 사람에게 ‘{번호} 거절됨’ 알림.",
    "perm": [
      "admin.confirm",
      "users"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "관리 변경 확인 요청 id"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "거절함"
    }
  },
  "orgWithdrawAdminRequest": {
    "path": "/api/v1/admin-requests/{id}/withdraw",
    "method": "post",
    "summary": "확인 요청 취소(신청자만 — 목업 ar-wd)",
    "description": "권한: settings · users(정책 · 역할 요청을 만드는 Admin). 신청자가 아니면 403 FORBIDDEN(detail.reason not_requester — ‘신청한 사람만 요청을 취소할 수 있습니다’). 이름 · 부서 수정은 orgWithdrawMyProfileRequest. 알림 없음(목업 kind wd).",
    "perm": [
      "settings",
      "users"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "VALIDATION_REQUIRED_INPUT",
      "SERVER_AUDIT_FAILED",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "관리 변경 확인 요청 id"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "취소함"
    }
  },
  "orgGetRoleImpact": {
    "path": "/api/v1/role-impact",
    "method": "post",
    "summary": "역할 · 담당 변경 영향 보기 — 저장하면 이렇게 바뀝니다(R-16 · 목업 previewHtml)",
    "description": "권한: users. 읽기만(쓰기 · 감사 없음 — 본문이 길어 POST). userId null = 새 계정. rules roleChangeImpact(늘어나는 · 줄어드는 일 · 담당 시스템 · 처리하던 결재에서 빠지는 문서 · 그중 다른 처리자가 없는 문서 · 위험한 겸임) + rules highRoleGate(gate — ok · boot · confirm, confirm이면 확인 대기로 갈 역할 · 시스템 · 영역) + 사용 중 기관 담당자 수 · 확인할 수 있는 사람 수(confirmers — 0이면 화면이 ‘확인할 기관 담당자가 없습니다’). 없는 사용자 404.",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_FORMAT",
      "NOT_FOUND"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "영향"
    }
  },
  "orgListMyAdminRequests": {
    "path": "/api/v1/me/admin-requests",
    "method": "get",
    "summary": "내 관리 변경 요청 — 내가 신청했거나 나를 받는 사람으로 한 것(최근 50건)",
    "description": "자기 자신 대상 — 세션 사용자가 신청자이거나 받는 사람인 요청만(경로 · 쿼리 없음). 마이페이지 · 계정 패널의 ‘확인 대기’ 표시.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "내 요청"
    }
  },
  "orgGetMyProfileRequest": {
    "path": "/api/v1/me/profile-request",
    "method": "get",
    "summary": "내 이름 · 부서 수정 요청(대기 중인 것 하나 — 없으면 204)",
    "description": "자기 자신 대상 — 세션 사용자의 대기 중 profile 요청(한 사람 하나 — admin_requests_profile_open_uq). ETag = rev.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "대기 중 요청",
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
  "orgCreateMyProfileRequest": {
    "path": "/api/v1/me/profile-request",
    "method": "post",
    "summary": "이름 · 부서 수정 요청(BH-mypage-074 · D-123 ⑦)",
    "description": "자기 자신 대상 — 대상 = 세션 사용자(본문에 사용자 id 없음). 본문 domain parseProfileRequest(이름 30자 · 부서명 50자 · 사유 필수, 바뀐 것이 없으면 400 VALIDATION_FORMAT field name ‘바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요’). kind profile · target = 나 · before = 지금 이름 · 부서. 대기 중 요청이 있으면 409 CONFLICT_STATE(detail.reason pending_exists — ‘처리 중인 요청이 이미 있습니다’). 확인할 Admin(나 말고)이 없어도 만든다 — confirmers 0이면 화면 ‘요청을 남겼지만 처리할 다른 관리자가 없습니다 — 관리자 지정이 필요합니다’(목업 205줄). 감사 ‘이름 · 부서 수정 요청’. Admin들에게 알림.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "CONFLICT_STATE",
      "CONFLICT_DUPLICATE"
    ],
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
    "okStatus": 201,
    "ok": {
      "description": "요청함"
    }
  },
  "orgWithdrawMyProfileRequest": {
    "path": "/api/v1/me/profile-request/withdraw",
    "method": "post",
    "summary": "내 이름 · 부서 수정 요청 취소(목업 pr-cancel)",
    "description": "자기 자신 대상 — 세션 사용자의 대기 중 profile 요청 하나(경로에 id 없음). 화면에 보인 요청의 id(쿼리 requestId) + rev(If-Match)를 함께 본다(F11-05 · TP4101-02 — 새 요청도 rev 1에서 시작하므로 rev만으로는 끝난 요청 A의 화면에서 새 요청 B를 취소할 수 있다). 판정 = rules profileWithdrawCheck(지금 대기 요청, { id, rev }): not_found → 404, request_changed(다른 요청) → 409 CONFLICT_STATE(detail { reason: request_changed } — ‘요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다’), stale_revision → 409 CONFLICT_STALE_REVISION(같은 문구, F11-03). requestId가 없으면 400 VALIDATION_REQUIRED_INPUT(field requestId). 감사 ‘이름 · 부서 수정 요청 취소’.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "VALIDATION_REQUIRED_INPUT",
      "SERVER_AUDIT_FAILED",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "requestId": {
        "name": "requestId",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "화면에 보인 내 이름 · 부서 수정 요청 id(orgGetMyProfileRequest의 id) — If-Match(rev)와 함께 본다(F11-05)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "취소함"
    }
  },
  "orgGetMyRoleRequest": {
    "path": "/api/v1/me/role-request",
    "method": "get",
    "summary": "내 역할 · 시스템 변경 요청 — 대기 중인 것 + 고를 수 있는 값(BH-mypage-015 · 016 · 018)",
    "description": "자기 자신 대상 — 세션 사용자의 대기 중 role_change 요청(없으면 pending null)과 요청 창 선택지(rules roleChangeOptions — 내게 없는 역할 추가 · 담당이 아닌 사용 중 시스템 중 **조회 범위 안**(rules visibleSystems) · 역할 해제). 403 화면의 [역할 변경 요청] · [담당 시스템 추가 요청]은 마이페이지로 와서 이 선택지로 미리 채운다(F-1260 · rules roleChangePrefill(q, options, 사용 중 시스템, 나)). 범위 거부 403의 systemCode는 D-123 ⑤ 그대로(사용자가 넣은 값만 되돌림 — 존재를 알리지 않음). **존재 숨김(TP4201-04 · D-144 ③)**: 조회 범위가 담당 시스템인 사람(외주 · 감리 기본)에게는 범위 밖 시스템을 선택지에 싣지 않고, 미리 채우기는 사용자가 넣은 코드 그대로(key sys:<코드> · label ‘담당 시스템 추가 — {코드}’ — 서버가 이름을 찾아 채우지 않음)라 범위 밖 시스템과 없는 시스템이 같은 모양이다. pending의 제목 · 이름 표시도 조회 범위 안 시스템만 이름, 밖은 코드.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "요청 상태"
    }
  },
  "orgCreateMyRoleRequest": {
    "path": "/api/v1/me/role-request",
    "method": "post",
    "summary": "역할 · 시스템 변경 요청(BH-mypage-018 · F-1260 · D-123 ⑦)",
    "description": "자기 자신 대상 — org.admin_requests에 kind role_change(target = 나 · before = 지금 역할 · 담당 · after = RoleChangeValues · 제목 = domain roleChangeTitle(이름, roleChangeLabel) · until = 신청 시각 + 기한 설정값)로 넣는다. **확인해도 역할을 바로 바꾸지 않는다** — Admin이 설정 › 사용자에서 바꾸고(높은 역할은 role_grant · role_widen 두 사람 확인) 이 요청을 확인(처리함) · 거절한다(adminConfirmPerm role_change = users). 사람마다 대기 하나 — 둘째는 409 CONFLICT_STATE(detail.reason pending_exists — ‘처리 중인 요청이 있습니다 — 취소한 뒤 다시 요청하세요’). 고를 수 없는 값(rules roleChangeDeny(options, 값, 나) not_option)은 400 VALIDATION_REQUIRED_SELECT(field want) — 조회 범위가 담당인 사람의 시스템 요청은 선택지에 없어도 내 담당이 아닌 코드면 받는다(있는 · 없는 시스템이 같은 응답 · 같은 제목 꼴 — 제목의 시스템 이름은 신청자 조회 범위 안일 때만, 밖은 코드 그대로 · D-144 ③). 사용자 관리 권한이 있는 다른 활성 사용자(rules adminConfirmersOf)에게 공지 알림 ‘역할 · 담당 변경 요청 — {이름}: {역할}’(settings.html?user=…) — 0명이어도 요청은 남기고 응답 confirmers 0(화면 경고). 감사 ‘역할 · 담당 변경 요청’.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_REQUIRED_SELECT",
      "VALIDATION_FORMAT",
      "CONFLICT_STATE"
    ],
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
    "okStatus": 201,
    "ok": {
      "description": "요청함"
    }
  },
  "orgWithdrawMyRoleRequest": {
    "path": "/api/v1/me/role-request/withdraw",
    "method": "post",
    "summary": "내 역할 · 시스템 변경 요청 취소(BH-mypage-020)",
    "description": "자기 자신 대상 — 세션 사용자의 대기 중 role_change 요청 하나(경로에 id 없음). 화면에 보인 요청 id(쿼리 requestId) + rev(If-Match) — 판정 = rules profileWithdrawCheck와 같은 함수(not_found → 404, request_changed → 409 CONFLICT_STATE detail { reason: request_changed }, stale_revision → 409 CONFLICT_STALE_REVISION). 감사 ‘역할 · 담당 변경 요청 취소’, 토스트 ‘역할 변경 요청을 취소했습니다’.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "VALIDATION_REQUIRED_INPUT",
      "SERVER_AUDIT_FAILED",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "requestId": {
        "name": "requestId",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "화면에 보인 내 역할 · 시스템 변경 요청 id(orgGetMyRoleRequest pending.id) — If-Match(rev)와 함께 본다(rules profileWithdrawCheck와 같은 판정)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 ETag(rev). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "취소함"
    }
  },
  "orgGetProjectPeriodPlan": {
    "path": "/api/v1/projects/{id}/period-plan",
    "method": "get",
    "summary": "사업 기간 변경 미리보기 — 사용 기한이 함께 바뀔 계정 수(F-1365 · 목업 settings.html 778줄)",
    "description": "권한: settings(orgUpdateProject와 같음). 읽기만. 확인 창 ‘… 이 사업 계정 n명의 사용 기한도 함께 바뀝니다’의 n(close-plan 미리보기와 같은 방식). 끝난 사업도 읽을 수 있다(바꾸기는 409 project_ended). 없는 사업은 404.",
    "perm": "settings",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "NOT_FOUND"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 32
        },
        "description": "사업 ID(PJ-01)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "미리보기"
    }
  }
} as const;
