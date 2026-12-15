/**
 * iam-users 계약(T-P5-002) — 계약 조각 packages/api-client/contract/fragments/iam-users.openapi.json(T-P5-001)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · x-errors · 매개변수(행위자 헤더 제외 — 문서가 붙인다) · 성공 응답을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다).
 * x-adds-to 칸(UserStopInfo · RiskyWhy · RoleRequestDone · CandidateMine · DictBatchOverlap · OpsGoalFields · 질의 매개변수)은 가리킨 스키마 · 핸들러에 옮긴다.
 * 조각과 같은지는 test/iam/iam-users-contract.test.ts.
 */
export const IAM_USERS_SCHEMAS = {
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
  "UserHistory": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "docs",
      "batches",
      "audits",
      "cands"
    ],
    "description": "삭제를 막는 이력 수(@neodb/domain UserHistory · USER_DELETE_HISTORY_KINDS — 목업 settings.html 556줄 historyOf). docs = 신청자이거나 결재 이력(appr.doc_history who)에 있는 결재 문서 · batches = 올린 엑셀 묶음(intake.dict_batches by) · audits = 그 사람이 남긴 감사 기록 중 업무 이력(domain isUserDeleteAuditAct — 로그인 · 비밀번호 · 잠금 · 계정 · 연락처 · 사용자 등록 · 세션 사건은 세지 않음) · cands = 발생 위치를 남긴 후보",
    "properties": {
      "docs": {
        "type": "integer",
        "minimum": 0
      },
      "batches": {
        "type": "integer",
        "minimum": 0
      },
      "audits": {
        "type": "integer",
        "minimum": 0
      },
      "cands": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "UserDeleteCheck": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "deletable",
      "reason",
      "history",
      "hint"
    ],
    "properties": {
      "deletable": {
        "type": "boolean"
      },
      "reason": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "has_history",
          "last_admin",
          "self",
          null
        ]
      },
      "history": {
        "$ref": "#/components/schemas/UserHistory"
      },
      "hint": {
        "type": "string",
        "description": "@neodb/domain userDeleteHint"
      }
    }
  },
  "UserDeleteRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "confirmId"
    ],
    "properties": {
      "confirmId": {
        "type": "string",
        "minLength": 1,
        "maxLength": 20,
        "description": "경로 id와 같아야 한다(대소문자 무시)"
      }
    }
  },
  "UserDeleteResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "reserved"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "reserved": {
        "type": "boolean",
        "const": true,
        "description": "ID 예약(iam.reserved_ids)을 남김"
      }
    }
  },
  "UserAuthChangeRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "auth",
      "why"
    ],
    "properties": {
      "auth": {
        "type": "string",
        "enum": [
          "local",
          "sso"
        ]
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      }
    }
  },
  "UserAuthChangeResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "changed",
      "id",
      "auth",
      "tempPassword",
      "tempPasswordUntil",
      "sessionsEnded"
    ],
    "properties": {
      "changed": {
        "type": "boolean"
      },
      "id": {
        "type": "string"
      },
      "auth": {
        "type": "string",
        "enum": [
          "local",
          "sso"
        ]
      },
      "tempPassword": {
        "type": [
          "string",
          "null"
        ],
        "description": "SSO → ID · 비밀번호일 때만 — 이 응답에 한 번(12자)"
      },
      "tempPasswordUntil": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "sessionsEnded": {
        "type": "boolean",
        "description": "그 사람의 열린 세션을 끝냈는가(바뀌었으면 true)"
      }
    }
  },
  "UserSystemOption": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "name",
      "state",
      "purgeAt"
    ],
    "properties": {
      "code": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$"
      },
      "name": {
        "type": "string"
      },
      "state": {
        "type": "string",
        "enum": [
          "active",
          "stopped",
          "deleted"
        ]
      },
      "purgeAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time",
        "description": "deleted일 때 영구 삭제 예정 시각"
      }
    }
  },
  "UserSystemOptions": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/UserSystemOption"
        }
      }
    }
  },
  "ApprovalGap": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "name",
      "steps"
    ],
    "properties": {
      "code": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "steps": {
        "type": "array",
        "minItems": 1,
        "items": {
          "type": "string",
          "enum": [
            "da",
            "biz",
            "final"
          ]
        }
      }
    }
  },
  "ApprovalGaps": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "gaps"
    ],
    "properties": {
      "gaps": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ApprovalGap"
        }
      }
    }
  },
  "UserStopInfo": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "stopWhy",
      "stoppedAt",
      "stoppedBy"
    ],
    "x-adds-to": [
      "openapi.json#/components/schemas/UserItem"
    ],
    "description": "계정에 더하는 칸(F-1507 · BH-settings-118 · 137) — iamStopUser가 StopUserRequest.why(필수 · 앞뒤 공백 정리 · 1 ~ 200자, 넘으면 400 VALIDATION_FORMAT field why)를 iam.users.stop_why에, 때 · 한 사람을 stopped_at · stopped_by에 저장하고 iamResumeUser가 셋을 비운다. 감사 ‘계정 사용 중지’ why = 사유(지금과 같음). 화면 상태 칸 = @neodb/domain userStopNote(stopWhy). 0042 이전 중지 행은 셋 다 null",
    "properties": {
      "stopWhy": {
        "type": [
          "string",
          "null"
        ],
        "maxLength": 200
      },
      "stoppedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "stoppedBy": {
        "type": [
          "string",
          "null"
        ]
      }
    }
  },
  "RiskyWhy": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "riskyWhy": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      }
    },
    "x-adds-to": [
      "openapi.json#/components/schemas/CreateUserRequest",
      "openapi.json#/components/schemas/UpdateUserRequest"
    ],
    "description": "등록 · 수정 본문에 더하는 선택 칸(F-1496 · D-155) — 저장 뒤 역할에 rules riskyCombo 문구가 있고 저장 전과 다르면(@neodb/domain riskyWhyNeeded) 필수: 없으면 400 VALIDATION_REQUIRED_INPUT(field riskyWhy — ‘위험한 겸임 사유를 입력하세요’), 200자 넘으면 400 VALIDATION_FORMAT. 저장하면 감사 행(사용자 등록 · 역할 변경)의 why 끝에 ‘ · 위험한 겸임: {riskyCombo} — {riskyWhy}’를 붙이고 after.riskyWhy에도 남긴다. 높은 역할이 두 사람 확인으로 가면 확인 요청(admin_requests.why)에도 함께 실린다. 필요 없을 때 보내면 무시하지 않고 그대로 감사에 남긴다"
  },
  "RoleRequestDone": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "roleRequestDone"
    ],
    "x-adds-to": [
      "openapi.json#/components/schemas/UpdateUserResult"
    ],
    "description": "수정 응답에 더하는 칸(BH-settings-123) — 이 저장으로 그 사람의 대기 중 역할 변경 요청(admin_requests kind role_change)이 채워지면(rules roleChangeConfirmCheck === ok) 같은 트랜잭션에서 요청을 ok(decided_by = 저장한 사람)로 닫고 본인에게 알림(제목 @neodb/domain roleChangeDoneTitle(저장 뒤 역할)) — 닫은 요청 번호(AR-…), 없으면 null. 채워지지 않았으면 요청은 그대로 대기",
    "properties": {
      "roleRequestDone": {
        "type": [
          "string",
          "null"
        ],
        "pattern": "^AR-\\d{3,}$"
      }
    }
  },
  "RoleChangeRejectBody": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "why": {
        "type": "string",
        "maxLength": 1000
      }
    },
    "description": "역할 변경 요청(admin_requests kind role_change) 거절 본문(BH-settings-122 — 목업 754줄은 사유 칸 없이 [거절]) — why 선택(없거나 빈 글이면 빈 글로 저장). 다른 종류의 거절 본문은 org AdminRequestRejectBody(why 필수) 그대로"
  },
  "AdminRequestRejectByKind": {
    "type": "object",
    "x-adds-to": [
      "org.openapi.json#/paths/~1api~1v1~1admin-requests~1{id}~1reject/post"
    ],
    "x-body-by-kind": {
      "role_change": "#/components/schemas/RoleChangeRejectBody",
      "default": "org.openapi.json#/components/schemas/AdminRequestRejectBody"
    },
    "description": "거절 규칙 보강(BH-settings-122 · TP5001-03) — 거절 본문은 요청 종류별: kind role_change = RoleChangeRejectBody(why 선택), 그 밖 = org AdminRequestRejectBody(why 필수 1 ~ 1000자 — 없거나 빈 글이면 지금처럼 400 VALIDATION_REQUIRED_INPUT(field why)). 본문만으로는 종류를 모르므로 서버가 요청 행 kind로 고른다 — 이미 있는 operation의 본문 스키마(org AdminRequestRejectBody)는 바꾸지 않고, 앱 문서는 두 스키마의 anyOf로 받은 뒤 서비스가 종류별로 다시 검사한다. role_change 처리 권한은 users(rules adminConfirmPerm — Admin이 아니면 403, 화면 문구 domain ROLE_CHANGE_ADMIN_DENY). 거절하면 본인에게 알림(제목 domain roleChangeRejectedTitle(roleChangeLabel)) · 감사 act ‘역할 요청 거절’(domain ROLE_CHANGE_REJECT_AUDIT_ACT) · target 이름 · why 요청 라벨. 화면 토스트 domain roleChangeRejectToast(이름)"
  },
  "CandidateMine": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mine"
    ],
    "x-adds-to": [
      "openapi.json#/components/schemas/Candidate"
    ],
    "description": "후보 목록 행에 더하는 칸(F-1531) — 부른 사람이 그 후보를 등록했거나(createdBy) 발생 위치(places) 하나 이상을 남겼으면 true. 홈 ‘내 후보’가 상세를 하나씩 부르지 않게 목록 질의에서 함께 계산한다(EXISTS — 상세 places와 같은 기준)",
    "properties": {
      "mine": {
        "type": "boolean"
      }
    }
  },
  "DictBatchOverlap": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "overlap"
    ],
    "x-adds-to": [
      "dict-batch.openapi.json#/paths/~1api~1v1~1dict-batches~1{id}~1submit/post"
    ],
    "description": "신청 409 DICT_BATCH_CHANGED detail에 더하는 칸(BH-excel-import-124 · F-1273 · D-159 ⑮) — 검증 뒤 다른 신청이 같은 항목을 예약해 신청 때 재판정이 결재 대기(waitSame · waitDiff)로 바꾼 행(@neodb/domain dictBatchOverlapRows — 앞 DICT_BATCH_OVERLAP_MAX건 · 행 번호 · 항목 이름, 볼 수 없는 문서 번호는 싣지 않음). 비어 있지 않으면 화면은 domain dictBatchOverlapToast를 띄우고 결과 검토에서 그 행을 연다. 재현: 두 계정이 같은 항목을 고친 묶음 · 바구니 신청을 차례로(시드 불필요 — 시험은 API로)",
    "properties": {
      "overlap": {
        "type": "array",
        "maxItems": 20,
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "n",
            "name"
          ],
          "properties": {
            "n": {
              "type": "integer",
              "minimum": 1
            },
            "name": {
              "type": "string"
            }
          }
        }
      }
    }
  },
  "OpsGoalFields": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "fields"
    ],
    "x-adds-to": [
      "openapi.json#/paths/~1api~1v1~1approval-policy/put"
    ],
    "description": "결재 정책 저장 400 VALIDATION_FORMAT detail에 더하는 칸(BH-settings-029) — 운영 목표 칸(goalPct · slaDays) 중 범위 밖 · 정수 아님인 칸 전부(@neodb/domain opsGoalBadFields와 같은 판정). 하나라도 있으면 아무것도 저장하지 않는다. field = 첫 칸(화면이 그 탭을 열고 포커스), 화면 문구 domain opsGoalSaveBlocked(fields 길이)",
    "properties": {
      "fields": {
        "type": "array",
        "minItems": 1,
        "items": {
          "type": "string",
          "enum": [
            "goalPct",
            "slaDays"
          ]
        }
      }
    }
  }
} as const;

export const IAM_USERS_OPS = {
  "iamGetUserDeleteCheck": {
    "path": "/api/v1/users/{id}/delete-check",
    "method": "get",
    "summary": "계정 삭제 가능 여부 · 이력 수(BH-settings-130)",
    "description": "권한: users. 계정 패널 ‘계정 관리’ 영역이 다른 사람의 계정을 열 때 부른다(읽기만 — 쓰기 · 감사 없음). history = 삭제를 막는 이력 수(UserHistory), deletable = 이력이 없고 마지막 Admin이 아니고 자기 자신이 아님, reason = 막는 이유(has_history · last_admin · self, 없으면 null — 이력이 먼저), hint = 화면 안내 글(@neodb/domain userDeleteHint — 이력이 있으면 ‘이력이 있어 삭제할 수 없습니다(…) — 퇴사·전출은 사용 중지하세요. …’, 없으면 ‘이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.’). 마지막 Admin = 이 사람을 빼면 사용 중(중지 · 기한 지남 제외) Admin이 0명. 없는 사용자 404.",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "NOT_FOUND"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "description": "로그인 ID(소문자)",
        "schema": {
          "type": "string",
          "pattern": "^[a-z][a-z0-9._-]{3,19}$"
        }
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "삭제 판정"
    }
  },
  "iamDeleteUser": {
    "path": "/api/v1/users/{id}/delete",
    "method": "post",
    "summary": "계정 삭제 — 이력 없는 계정만, 되돌릴 수 없음(BH-settings-138 ~ 140)",
    "description": "권한: users. **데이터를 지우는 동작**이다(설계 §13 · D-159 — 이력 없는 계정만). 한 트랜잭션: ① 대상 행 잠금(FOR UPDATE) → 없으면 404 ② 자기 자신이면 403 FORBIDDEN_SELF_ROLE_CHANGE ③ 이력(iamGetUserDeleteCheck와 같은 셈 — 잠근 뒤 다시 센다)이 있으면 409 CONFLICT_STATE(detail { reason: has_history, history: UserHistory }, message = @neodb/domain userDeleteBlocked) ④ 이 사람이 마지막 사용 중 Admin이면 409 CONFLICT_STATE(detail.reason last_admin, message = domain USER_DELETE_LAST_ADMIN — 기관 단위 잠금 뒤 판정해 둘이 동시에 서로를 지우지 못한다) ⑤ **지우는 것**: iam.users 행 — 외래 키 CASCADE로 iam.user_roles · iam.user_systems · iam.sessions(열린 세션이 바로 끝남) · iam.user_areas · iam.sso_links · notify 받은 알림 · 알림 설정이 함께 지워진다. catalog.areas.owner는 null이 된다(ON DELETE SET NULL). 대기 중인 관리 변경 확인 요청 중 이 사람이 신청자이거나 받는 사람인 것은 stale로 닫고(지우지 않음), 이 사람이 위임한 · 위임받은 위임은 끝냄으로 바꾼다(지우지 않음). ⑥ **남기는 것**: iam.reserved_ids에 ID(다시 쓸 수 없게 영구 예약 — 등록 · 수정에서 그 ID 거절), 감사 행 하나(@neodb/domain userDeleteAuditRow — act ‘사용자 삭제’ · target ‘이름 (ID)’ · why ‘이력 없는 계정’ · kind admin · before = id · 이름 · 역할 · 담당 시스템 · 소속 · 인증 방식 · 메일, 비밀번호 해시 · 세션은 넣지 않음, after null). 감사 기록(audit.events)은 지우지 않는다(추가만 — 이 사람이 남긴 계정 사건 행도 그대로). 본문 confirmId = 경로 id(대소문자 무시 — 잘못 누름 방지, domain parseUserDelete): 없으면 400 VALIDATION_REQUIRED_INPUT, 다르면 400 VALIDATION_FORMAT(field confirmId). 응답 200 = 지운 계정 id · 이름(화면 토스트 domain userDeletedToast).",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "SERVER_AUDIT_FAILED",
      "FORBIDDEN_SELF_ROLE_CHANGE",
      "NOT_FOUND",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "VALIDATION_MALFORMED",
      "CONFLICT_STATE"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "description": "로그인 ID(소문자)",
        "schema": {
          "type": "string",
          "pattern": "^[a-z][a-z0-9._-]{3,19}$"
        }
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "지움 — ID는 예약됐다"
    }
  },
  "iamChangeUserAuth": {
    "path": "/api/v1/users/{id}/auth",
    "method": "post",
    "summary": "사용자 인증 방식 바꾸기 — ID · 비밀번호 ↔ SSO(F-1515 · BH-settings-079)",
    "description": "권한: users. **보안 동작** — 판정 = @neodb/domain userAuthChangeDeny(자기 자신 403 FORBIDDEN_SELF_ROLE_CHANGE · 같은 값 200 changed false(쓰기 · 감사 없음) · ID만 모드에서 SSO로 409 CONFLICT_STATE reason sso_off · SSO만 모드에서 이 변경 뒤 비상 로그인 Admin(rules breakGlassAdmins — 사용 중 · 기한 안 · 임시 비밀번호 아님 · 잠기지 않은 ID · 비밀번호 Admin)이 0명이면 409 CONFLICT_STATE reason no_break_glass_admin, message = domain USER_AUTH_CHANGE_TEXT). 비상 로그인 수는 인증 정책 행(iam.auth_policy)을 잠근 같은 트랜잭션에서 센다(정책 저장과 엇갈리지 않게). 한 트랜잭션: ID · 비밀번호 → SSO = pw_hash · pw_temp · pw_temp_until을 비운다(비밀번호로 더는 로그인 못 함). SSO → ID · 비밀번호 = iam.sso_links에서 그 사람의 연결을 지우고 임시 비밀번호(12자 · 24시간 — 등록과 같은 규칙)를 만들어 **이 응답에만 한 번** 싣는다(Cache-Control: no-store, 저장은 해시만). 둘 다 sess_rev + 1(그 사람의 열린 세션이 모두 끝난다) · 잠금 · 실패 수는 0으로. 감사 행 하나(@neodb/domain userAuthAuditRow — act ‘인증 방식 변경’ · target ‘이름 (ID)’ · why = 사유 · kind admin · before { auth } · after { auth }, 비밀번호 값은 넣지 않음). 사유 why 필수 1 ~ 200자(domain parseUserAuthChange — 없으면 400 VALIDATION_REQUIRED_INPUT field why), auth는 local · sso(아니면 400 VALIDATION_REQUIRED_SELECT field auth). 두 사람 확인 대상은 아니다(역할 · 담당을 바꾸지 않는다). 등록 · 수정(iamCreateUser · iamUpdateUser)은 여전히 인증 방식을 받지 않는다.",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL",
      "SESSION_ORIGIN_MISMATCH",
      "SESSION_ACTOR_MISMATCH",
      "FORBIDDEN_STALE_PERMISSION",
      "SERVER_AUDIT_FAILED",
      "FORBIDDEN_SELF_ROLE_CHANGE",
      "NOT_FOUND",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_REQUIRED_SELECT",
      "VALIDATION_FORMAT",
      "VALIDATION_MALFORMED",
      "CONFLICT_STATE"
    ],
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "description": "로그인 ID(소문자)",
        "schema": {
          "type": "string",
          "pattern": "^[a-z][a-z0-9._-]{3,19}$"
        }
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "바꿈(같은 값이면 changed false) — 임시 비밀번호는 SSO → ID · 비밀번호일 때만 이 응답에 한 번"
    }
  },
  "iamListUserSystemOptions": {
    "path": "/api/v1/user-system-options",
    "method": "get",
    "summary": "담당 시스템 고르기 목록 — 사용 중지 · 삭제 보관 시스템 포함(BH-settings-128 · 149)",
    "description": "권한: users. 설정 › 사용자 담당 시스템 양식 · 계정 패널 안내용(읽기만). catalog.systems 전체(영구 삭제된 것 제외) — state = deleted(deleted_at 있음 — 30일 보관 중, purgeAt = 영구 삭제 예정 시각) · stopped(off) · active, 이름 가나다 순. 옵션 꼬리표는 @neodb/domain userSysTag(‘ (삭제됨 · n일 뒤 영구 삭제)’ · ‘ (사용 중지)’), 사용 중지한 시스템을 담당하는 계정 안내는 domain stoppedSysNote. 조회 범위로 거르지 않는다(Admin의 사용자 관리 — catalogListSystems는 조회 범위 안 사용 중 시스템만이라 여기 쓰지 않는다).",
    "perm": "users",
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "시스템 목록"
    }
  },
  "iamGetApprovalGaps": {
    "path": "/api/v1/approval-gaps",
    "method": "get",
    "summary": "결재 담당자가 없는 시스템(BH-settings-129)",
    "description": "권한: users · settings 중 하나. 계정 저장 · 사용 중지 · 삭제 · 인증 방식 변경 뒤 화면이 부른다(읽기만). 업무 영역이 있는 사용 중 시스템마다 rules lineGaps(type model · 그 시스템의 업무 영역 하나 · 신청자 '_none' — 목업 settings.html 733줄 warnGaps)가 비지 않으면 한 줄: 시스템 코드 · 이름 · 빈 단계(da · biz · final). 화면 오류 알림 = @neodb/domain apprGapText(gaps)(공백이 없으면 알리지 않음).",
    "perm": [
      "users",
      "settings"
    ],
    "errors": [
      "AUTH_REQUIRED",
      "SESSION_EXPIRED",
      "SESSION_REVOKED",
      "SESSION_PASSWORD_CHANGE_REQUIRED",
      "SESSION_PASSWORD_EXPIRED",
      "FORBIDDEN",
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "공백 목록(없으면 빈 배열)"
    }
  }
} as const;

/** 조각 components.parameters(ActorId 제외 — schemas.ts ACTOR_ID_PARAM) — x-adds-to 질의 매개변수(관리 요청 목록 · 감사 목록 · 내보내기) */
export const IAM_USERS_PARAMS = {
  "AdminRequestTarget": {
    "name": "target",
    "in": "query",
    "required": false,
    "description": "받는 사람 ID 정확 일치(BH-settings-121 — 계정 패널 역할 변경 요청 띠: kind=role_change&target={id}&status=wait). 보이는 행 규칙은 그대로(거른 뒤 적용)",
    "schema": {
      "type": "string",
      "maxLength": 20
    },
    "x-adds-to": [
      "org.openapi.json#/paths/~1api~1v1~1admin-requests/get"
    ]
  },
  "AdminRequestKind": {
    "name": "kind",
    "in": "query",
    "required": false,
    "description": "요청 종류 정확 일치(domain ADMIN_REQUEST_KINDS)",
    "schema": {
      "type": "string",
      "enum": [
        "policy_loosen",
        "role_grant",
        "role_widen",
        "profile",
        "role_change"
      ]
    },
    "x-adds-to": [
      "org.openapi.json#/paths/~1api~1v1~1admin-requests/get"
    ]
  },
  "AuditAct": {
    "name": "act",
    "in": "query",
    "required": false,
    "description": "감사 내용(act) 정확 일치(F-1529 — 화면이 10페이지까지 따라가며 찾던 것을 대신한다). q · kind · period와 함께 AND. 보는 사람 범위(rules auditScopeFilter)는 그대로",
    "schema": {
      "type": "string",
      "minLength": 1,
      "maxLength": 200
    },
    "x-adds-to": [
      "openapi.json#/paths/~1api~1v1~1audit~1events/get",
      "openapi.json#/paths/~1api~1v1~1audit~1events~1export/get"
    ]
  },
  "AuditTarget": {
    "name": "target",
    "in": "query",
    "required": false,
    "description": "감사 대상(target) 정확 일치(F-1529). 대소문자 · 공백을 바꾸지 않고 그대로 비교",
    "schema": {
      "type": "string",
      "minLength": 1,
      "maxLength": 500
    },
    "x-adds-to": [
      "openapi.json#/paths/~1api~1v1~1audit~1events/get",
      "openapi.json#/paths/~1api~1v1~1audit~1events~1export/get"
    ]
  }
} as const;
