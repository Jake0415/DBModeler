/**
 * iam-me 계약(T-P4-202) — 계약 조각 packages/api-client/contract/fragments/iam-me.openapi.json(T-P4-201)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · x-errors · 매개변수(행위자 헤더 제외 — 문서가 붙인다) · 성공 응답을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다).
 * 조각과 같은지는 test/iam/iam-me-contract.test.ts.
 */
export const IAM_ME_SCHEMAS = {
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
  "MyAccount": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "company",
      "org",
      "kind",
      "project",
      "until",
      "daysLeft",
      "viewScope",
      "viewScopeException",
      "viewWhy",
      "roles",
      "systems",
      "areas",
      "pwTemp",
      "pendingRoles",
      "canDelegate"
    ],
    "description": "내 계정(R-09 · R-11 · 목업 mypage.html 290 ~ 292줄 — domain MyAccount). 조회 범위 문구 = domain myScopeLine, 기한 경고 = daysLeft ≤ UNTIL_WARN_DAYS(30)",
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "company": {
        "type": "string",
        "description": "회사명(iam.users.company — 관리자가 바꾼다, 목업 mypage.html 39줄 기본 정보 · F-1441)"
      },
      "org": {
        "type": "string",
        "description": "부서"
      },
      "kind": {
        "type": "string",
        "enum": [
          "in",
          "out",
          "aud"
        ]
      },
      "project": {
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
                "type": "string"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "until": {
        "type": [
          "string",
          "null"
        ],
        "format": "date",
        "description": "사용 기한(쓸 수 있는 마지막 날, KST)"
      },
      "daysLeft": {
        "type": [
          "integer",
          "null"
        ],
        "description": "남은 날(domain daysLeftOf — 오늘 0)"
      },
      "viewScope": {
        "type": "string",
        "enum": [
          "org",
          "sys"
        ]
      },
      "viewScopeException": {
        "type": "boolean",
        "description": "소속 기본과 다른 예외 범위"
      },
      "viewWhy": {
        "type": [
          "string",
          "null"
        ]
      },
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
        },
        "description": "시스템 코드 또는 [‘전체’]"
      },
      "areas": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "pwTemp": {
        "type": "boolean"
      },
      "pendingRoles": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "no",
            "title"
          ],
          "properties": {
            "no": {
              "type": "string"
            },
            "title": {
              "type": "string"
            }
          }
        },
        "description": "확인 대기 역할(관리 변경 요청 — rules pendingGrantOf, 결재 판정 밖)"
      },
      "canDelegate": {
        "type": "boolean",
        "description": "rules canDelegate — 결재 위임 행을 보이는가(BH-mypage-023)"
      }
    }
  },
  "MyPermTable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "cols",
      "rows",
      "note"
    ],
    "description": "권한표(읽기 전용 — BH-mypage-014 · rules myPermTable). 설정 › 권한표와 같은 PERMS. cells = cols 순서의 역할 허용, mine = 나(canUser, 대상 없음 — 범위는 설정 › 권한표)",
    "properties": {
      "cols": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "role",
            "label"
          ],
          "properties": {
            "role": {
              "$ref": "#/components/schemas/Role"
            },
            "label": {
              "type": "string"
            }
          }
        }
      },
      "rows": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "g",
            "n",
            "cells",
            "mine"
          ],
          "properties": {
            "id": {
              "type": "string"
            },
            "g": {
              "type": "string"
            },
            "n": {
              "type": "string"
            },
            "cells": {
              "type": "array",
              "items": {
                "type": "boolean"
              }
            },
            "mine": {
              "type": "boolean"
            }
          }
        }
      },
      "note": {
        "type": "string",
        "description": "domain PERM_TABLE_NOTE"
      }
    }
  },
  "MyDelegation": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "to",
      "toName",
      "from",
      "until",
      "state",
      "createdAt",
      "rev"
    ],
    "description": "내 열린 위임 하나(iam.delegations ended_at null — 사람마다 하나). state = domain delegState(기간 안 active ‘위임 중’ · 시작 전 scheduled ‘예약’)",
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "to": {
        "type": "string"
      },
      "toName": {
        "type": "string"
      },
      "from": {
        "type": "string",
        "format": "date"
      },
      "until": {
        "type": "string",
        "format": "date"
      },
      "state": {
        "type": "string",
        "enum": [
          "active",
          "scheduled"
        ]
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "DelegCandidate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "roles"
    ],
    "description": "대리인 후보(rules delegCandidates — 같은 결재 역할 · 내부 · 활성 · 임시 비밀번호 아님 · 나 아님 · 조회 범위가 내 담당 시스템을 덮음(조회 범위 기관 전체면 통과, 담당뿐이면 담당 ⊇ 내 담당 — rules delegAgentFits, D-144 ② 수정)). 화면 ‘이름 · 역할’",
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "roles": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Role"
        }
      }
    }
  },
  "MyDelegationState": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "canDelegate",
      "current",
      "candidates"
    ],
    "description": "결재 위임 행(목업 mypage.html 297 ~ 311줄). canDelegate false면 행을 숨긴다(BH-mypage-023), candidates가 비면 domain DELEG_NO_CANDIDATE 경고(BH-mypage-025)",
    "properties": {
      "canDelegate": {
        "type": "boolean"
      },
      "current": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/MyDelegation"
          },
          {
            "type": "null"
          }
        ]
      },
      "candidates": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DelegCandidate"
        }
      }
    }
  },
  "DelegationBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "to",
      "from",
      "until"
    ],
    "description": "위임 저장 본문 — 검사 = domain parseDelegationBody(빈 칸 · 날짜 꼴 · 종료일 < 시작일 = 400, 문구 DELEG_DENY_TEXT.bad_period — BH-mypage-026)",
    "properties": {
      "to": {
        "type": "string",
        "minLength": 1
      },
      "from": {
        "type": "string",
        "format": "date"
      },
      "until": {
        "type": "string",
        "format": "date"
      }
    }
  },
  "AuditViewScope": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "systems"
    ],
    "x-adds-to": [
      "AuditEventPage"
    ],
    "description": "감사 목록 응답에 더하는 칸 scope(T-P4-201 · F-003 — 감리 보기 띠 · 내보내기 범위 표기, T-P4-206). 판정 = rules auditScopeOf(all = 감리 역할을 빼도 audit.view, auditor = 감리 역할로만), 질의 = rules auditScopeFilter(감리: 기관 관리 기록 kind admin 제외 · 담당 밖 sys_code 제외(기관 전체 null은 보임) · 문서 기록은 승인 완료(done) 문서만 — 반려 · 회수 · 진행 중 제외, D-144 ⑤ · 그 밖은 내려받기 · 공표 · 사전 반영 · 영구 삭제). 권한 없음(none)은 403. systems = 감리의 조회 범위(시스템 코드, 기관 전체면 null), all이면 null",
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "all",
          "auditor"
        ]
      },
      "systems": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "type": "string"
        }
      }
    }
  },
  "MyProfile": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "dispName",
      "phone",
      "mail",
      "rev"
    ],
    "description": "내 연락처 · 표시 이름(목업 mypage.html 41 ~ 43줄). dispName = 저장한 표시 이름(없으면 계정 이름). rev = If-Match(ETag)",
    "properties": {
      "dispName": {
        "type": "string"
      },
      "phone": {
        "type": "string",
        "description": "빈 값이면 아직 없음"
      },
      "mail": {
        "type": "string"
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      }
    }
  },
  "MyProfileBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "dispName",
      "phone",
      "mail"
    ],
    "description": "저장 본문 — 세 칸 모두(목업은 프로필 탭의 칸을 한 번에 검사하고 저장한다). 앞뒤 공백은 서버가 지운다",
    "properties": {
      "dispName": {
        "type": "string",
        "maxLength": 100
      },
      "phone": {
        "type": "string",
        "maxLength": 20
      },
      "mail": {
        "type": "string",
        "maxLength": 254
      }
    }
  },
  "MailCheck": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mail",
      "taken"
    ],
    "description": "이메일 중복 검사 결과 — taken = 다른 사용자가 쓰는 이메일(대소문자 무시)",
    "properties": {
      "mail": {
        "type": "string",
        "description": "검사한 값(앞뒤 공백 지움 · 소문자)"
      },
      "taken": {
        "type": "boolean"
      }
    }
  },
  "MySession": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "device",
      "ip",
      "lastSeen",
      "current"
    ],
    "description": "접속 중인 세션 한 줄(목업 mypage.html 88 ~ 90줄 — 기기 · 브라우저 · IP · 마지막 활동)",
    "properties": {
      "id": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "description": "세션 식별자(토큰 · 토큰 해시가 아님)"
      },
      "device": {
        "type": "string",
        "description": "‘Windows · Chrome’ 꼴(모르면 ‘알 수 없는 기기’)"
      },
      "ip": {
        "type": [
          "string",
          "null"
        ]
      },
      "lastSeen": {
        "type": "string",
        "format": "date-time"
      },
      "current": {
        "type": "boolean",
        "description": "이 요청의 세션(‘이 기기’)"
      }
    }
  },
  "MySessions": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "description": "내 세션 목록 — 최근 활동 순",
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MySession"
        }
      }
    }
  },
  "MyLogin": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "at",
      "ip",
      "result"
    ],
    "description": "로그인 기록 한 줄(목업 mypage.html 92줄 ‘11/18 08:52 · 10.12.3.41 · 성공’)",
    "properties": {
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "ip": {
        "type": [
          "string",
          "null"
        ]
      },
      "result": {
        "type": "string",
        "enum": [
          "ok",
          "failed"
        ]
      }
    }
  },
  "MyLogins": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "description": "최근 로그인 — 최신 순 최대 5건",
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/MyLogin"
        }
      }
    }
  }
} as const;

export const IAM_ME_OPS = {
  "iamGetMyAccount": {
    "path": "/api/v1/me/account",
    "method": "get",
    "summary": "내 계정 — 소속 · 사업 · 사용 기한 · 조회 범위 · 확인 대기 역할(BH-mypage-012)",
    "description": "자기 자신 대상 — 세션 사용자 한 명. 읽기만.",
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
      "description": "내 계정"
    }
  },
  "iamGetMyPermissions": {
    "path": "/api/v1/me/permissions",
    "method": "get",
    "summary": "권한표 보기(읽기 전용 — BH-mypage-014)",
    "description": "자기 자신 대상 — PERMS 전체 × 역할 열 + 나(rules myPermTable). 권한표 자체는 누구에게나 같은 공개 규칙이라 숨기지 않는다(설정 › 권한표와 같은 데이터).",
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
      "description": "권한표"
    }
  },
  "iamGetMyDelegation": {
    "path": "/api/v1/me/delegation",
    "method": "get",
    "summary": "내 결재 위임 — 열린 위임 · 대리인 후보(BH-mypage-023 ~ 025)",
    "description": "자기 자신 대상. canDelegate = rules canDelegate(DA · 기관 담당자), candidates = rules delegCandidates. 기간이 지난 열린 위임은 worker(iam.delegations_end)가 닫기 전이라도 current에 그대로 싣되 판정(delegActive)은 오늘로 본다. ETag = current.rev.",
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
      "description": "위임 상태"
    }
  },
  "iamSetMyDelegation": {
    "path": "/api/v1/me/delegation",
    "method": "put",
    "summary": "결재 위임 저장 — 바로 적용(BH-mypage-026 ~ 029)",
    "description": "자기 자신 대상. 한 트랜잭션: 사용자 목록을 다시 읽고(lockUsers) rules delegationDeny(나, 본문)로 판정 — not_approver → 403 FORBIDDEN, self · not_candidate · mutual → 409 CONFLICT_STATE(detail.reason · 문구 domain DELEG_DENY_TEXT — mutual = 고른 사람이 지금 나에게 위임 중(기간 겹침은 보지 않음, BH-mypage-028 · D-144 ⑦)). 열린 위임이 있으면 end_kind replaced로 닫고 새 행(created_by = 나)을 넣는다. 감사 ‘결재 위임’(대상 ‘나 → 대리인’ · 사유 ‘시작 ~ 끝’), 대리인에게 공지 알림 domain delegNotice(approvals.html?box=queue). 응답 = 새 상태(토스트 domain delegSavedToast). 저장 막대와 상관없다(BH-mypage-055).",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "FORBIDDEN",
      "CONFLICT_STATE"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "저장함"
    }
  },
  "iamEndMyDelegation": {
    "path": "/api/v1/me/delegation/end",
    "method": "post",
    "summary": "위임 종료(BH-mypage-030)",
    "description": "자기 자신 대상 — 내 열린 위임 하나(쿼리 delegationId + If-Match rev — 화면이 본 것과 다르면 409). end_kind self · ended_by = 나. 감사 ‘결재 위임 끝’, 토스트 domain DELEG_ENDED_TOAST. 그 뒤 대리인의 대리 처리는 실행 순간 거절된다(rules proxyDeny not_delegated — BH-approvals-111).",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "NOT_FOUND",
      "CONFLICT_STATE",
      "CONFLICT_STALE_REVISION"
    ],
    "params": {
      "delegationId": {
        "name": "delegationId",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "화면에 보인 내 위임 id(iamGetMyDelegation current.id) — If-Match(rev)와 함께 본다"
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
      "description": "끝냄"
    }
  },
  "iamGetMyProfile": {
    "path": "/api/v1/me/profile",
    "method": "get",
    "summary": "내 연락처 · 표시 이름(BH-mypage-004 ~ 010)",
    "description": "자기 자신 대상 — 세션 사용자 한 명. 전화번호 · 이메일 · 표시 이름(저장한 값이 없으면 계정 이름) · rev(ETag). 읽기만.",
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
      "description": "내 연락처 · 표시 이름"
    }
  },
  "iamSetMyProfile": {
    "path": "/api/v1/me/profile",
    "method": "put",
    "summary": "내 연락처 · 표시 이름 저장 — 바로 적용(BH-mypage-005 ~ 008 · 058 · 060)",
    "description": "자기 자신 대상(경로 · 본문에 남을 고르는 칸이 없다 — 서비스가 세션 사용자를 DB에서 다시 읽는다). 검사는 목업 mypage.html 174 ~ 179줄 그대로: 표시 이름 빈 값 → 400 VALIDATION_REQUIRED_INPUT(field dispName) · 전화번호 형식 → 400 VALIDATION_FORMAT(field phone) · 이메일 형식 → 400 VALIDATION_FORMAT(field mail) · 다른 사용자가 쓰는 이메일(대소문자 무시) → 409 CONFLICT_DUPLICATE(field mail). 이메일은 소문자로 저장한다. If-Match = rev(다르면 409 CONFLICT_STALE_REVISION). 한 트랜잭션: 저장 + 감사(연락처가 바뀌면 ‘내 연락처 수정’, 표시 이름이 바뀌면 ‘표시 이름 수정’ — 이전 · 이후 값, 비밀 값 없음). 결재 알림 메일은 보낼 때의 계정 메일로 가므로 저장 뒤 새 주소로 간다.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "CONFLICT_DUPLICATE",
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
      "description": "저장함"
    }
  },
  "iamCheckMyMail": {
    "path": "/api/v1/me/profile/mail-check",
    "method": "get",
    "summary": "이메일 중복 검사(BH-mypage-007)",
    "description": "자기 자신 대상 — 이 이메일을 다른 사용자가 쓰는가(대소문자 무시 · 나는 빼고). 저장 전에 화면이 아무것도 저장하지 않고 오류를 보이기 위해 부른다(BH-mypage-058). 형식은 보지 않는다(저장이 다시 검사한다).",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "SERVER_INTERNAL",
      "VALIDATION_REQUIRED_INPUT"
    ],
    "params": {
      "mail": {
        "name": "mail",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 254
        },
        "description": "검사할 이메일"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "검사 결과"
    }
  },
  "iamGetMySessions": {
    "path": "/api/v1/me/sessions",
    "method": "get",
    "summary": "접속 중인 세션(BH-mypage-048)",
    "description": "자기 자신 대상 — 내 열린 세션(iam.sessions, 만료 · 유휴 지난 것 제외) 최근 활동 순. 기기 · 브라우저는 세션을 만들 때의 User-Agent로 서버가 만든 글자, current = 이 요청의 세션(‘이 기기’ — 로그아웃 단추 없음). id는 세션 토큰도 · 토큰 해시도 아닌 별도 식별자다.",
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
      "description": "내 세션 목록"
    }
  },
  "iamEndMySession": {
    "path": "/api/v1/me/sessions/end",
    "method": "post",
    "summary": "세션 로그아웃 — 바로 적용(BH-mypage-049)",
    "description": "자기 자신 대상 — 내 세션 하나(쿼리 sessionId = iamGetMySessions items[].id)를 끝낸다. 세션 행을 지워 그 기기의 다음 요청은 401(SESSION_EXPIRED)이 된다(refresh 토큰은 없다 — 세션 쿠키 하나). 내 세션이 아니거나 이미 끝났으면 404 NOT_FOUND(남의 세션 있음을 드러내지 않는다). 이 기기의 세션도 끝낼 수 있다(화면은 이 기기에 단추를 두지 않는다 — 이 기기는 사용자 메뉴 로그아웃). 감사 ‘세션 로그아웃’(기기 · IP). 응답 = 남은 세션 목록.",
    "perm": "@session",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "NOT_FOUND"
    ],
    "params": {
      "sessionId": {
        "name": "sessionId",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "끝낼 내 세션(iamGetMySessions items[].id)"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "끝냄"
    }
  },
  "iamGetMyLogins": {
    "path": "/api/v1/me/logins",
    "method": "get",
    "summary": "최근 로그인(BH-mypage-050)",
    "description": "자기 자신 대상 — 내 로그인 기록 최근 5건(감사 로그의 로그인 · 로그인 실패 · 계정 잠김 · SSO 로그인 · SSO 로그인 실패 · 비상 로그인 행, 새 표 없음). result ok = 성공, failed = 실패. 비밀번호 · 토큰 값은 싣지 않는다.",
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
      "description": "최근 로그인"
    }
  }
} as const;
