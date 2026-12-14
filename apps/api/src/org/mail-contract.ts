/**
 * 메일 설정 계약(T-P4-303 · D-143 ③) — 계약 조각 packages/api-client/contract/fragments/auth-sso.openapi.json(T-P4-301)의 /org/mail · /org/mail/test operation 3개와
 * 그 스키마(OrgMail · OrgMailBody · MailTestResult)를 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 행위자 헤더는 문서가 붙인다.
 * 조각과 같은지는 test/org/mail-contract.test.ts.
 */
export const MAIL_SCHEMAS = {
  "OrgMail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "host",
      "port",
      "security",
      "from",
      "user",
      "passwordRef",
      "rev",
      "updatedAt",
      "updatedBy"
    ],
    "properties": {
      "host": {
        "type": [
          "string",
          "null"
        ]
      },
      "port": {
        "type": [
          "integer",
          "null"
        ]
      },
      "security": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "none",
          "starttls",
          "tls",
          null
        ]
      },
      "from": {
        "type": [
          "string",
          "null"
        ]
      },
      "user": {
        "type": [
          "string",
          "null"
        ]
      },
      "passwordRef": {
        "type": [
          "string",
          "null"
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 0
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
  "OrgMailBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "host"
    ],
    "description": "host null = 메일 끄기(다른 칸 무시). 켜면 port · security · from 필수",
    "properties": {
      "host": {
        "type": [
          "string",
          "null"
        ],
        "maxLength": 253
      },
      "port": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 65535
      },
      "security": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "none",
          "starttls",
          "tls",
          null
        ]
      },
      "from": {
        "type": [
          "string",
          "null"
        ],
        "maxLength": 254
      },
      "user": {
        "type": [
          "string",
          "null"
        ],
        "maxLength": 128
      },
      "passwordRef": {
        "type": [
          "string",
          "null"
        ],
        "maxLength": 300,
        "pattern": "^(file:/[A-Za-z0-9._/-]+|env:[A-Z][A-Z0-9_]{0,63})$",
        "description": "SMTP 비밀번호 — 참조만(F-779)"
      }
    }
  },
  "MailTestResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mailId",
      "to"
    ],
    "properties": {
      "mailId": {
        "type": "string",
        "description": "notify.mails id"
      },
      "to": {
        "type": "string"
      }
    }
  }
} as const;

export const MAIL_OPS = {
  "orgGetMail": {
    "path": "/api/v1/org/mail",
    "method": "get",
    "summary": "메일 설정 읽기(설정 › 기관 ‘메일 알림’ — F-779)",
    "description": "권한: settings(목업 settings 89 ~ 92줄 — 기관 탭). org.mail 한 행. 행이 없거나 host가 null이면 메일 끔(앱 알림만, 모든 칸 null · rev 0). 화면은 ‘SMTP 서버’ 한 칸에 domain formatSmtpServer(host, port)로 보이고 저장 때 parseSmtpServer로 나눈다. 비밀번호는 참조 문자열(passwordRef)만 — 값은 어디에도 싣지 않는다. ETag = rev.",
    "perm": "settings",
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
      "description": "메일 설정",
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
  "orgUpdateMail": {
    "path": "/api/v1/org/mail",
    "method": "put",
    "summary": "메일 설정 저장(F-779 SMTP 몫)",
    "description": "권한: settings. 본문 domain parseOrgMail(host null = 끄기 · 호스트 이름 · 포트 1 ~ 65535 · 보안 none/starttls/tls(기본은 domain smtpSecurityFor(포트)) · 발신 주소 형식(소문자로) · 사용자 이름 · 비밀번호 참조(file:/… · env:… — 값이면 400 VALIDATION_FORMAT field passwordRef, password 칸은 받지 않음 — 400 VALIDATION_MALFORMED)). If-Match = 읽은 rev(행 없으면 0). 바뀐 것이 없으면 그대로. 감사 ‘설정 변경 — 메일’(관리, before · after — 참조 문자열은 남겨도 된다, 값은 없다). 저장은 다음 발송부터 쓴다(worker가 보낼 때마다 읽음). 비밀번호 참조 범위는 domain secretRefScope(SSO와 같은 함수 — 비밀 폴더 NEODB_SECRETS_DIR 아래 파일 · env: NEODB_SECRET_ · NEODB_SSO_ 접두어 · SMTP_PASSWORD만, 아니면 400 VALIDATION_FORMAT field passwordRef).",
    "perm": "settings",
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
  "orgTestMail": {
    "path": "/api/v1/org/mail/test",
    "method": "post",
    "summary": "테스트 발송(목업 92줄 [테스트 발송])",
    "description": "권한: settings. 받는 사람 = 요청한 사람의 메일(iam.users.mail — 본문 없음). 저장된 설정으로 notify.mails에 test 한 줄(업무 키 domain mailTestBizKey(사람, Idempotency-Key) = (사용자 · operation orgTestMail · Idempotency-Key, mailTestRef 바탕) — 받는 주소는 키에 넣지 않는다, TP4301-R07)을 넣고 worker 작업 notify.mail_send를 깨운다 — 응답은 넣은 뒤 바로(202, 실제 발송 결과는 기록 행 상태). 화면 토스트 = domain MAIL_TEST_TOAST ‘테스트 메일을 보냈습니다’. 메일이 꺼져 있으면(행 없음 · host null) 409 CONFLICT_STATE(detail.reason mail_off). 감사 없음(설정을 바꾸지 않는다). Idempotency-Key 필수(TP4301-07 — 없으면 400 VALIDATION_REQUIRED_INPUT field Idempotency-Key): 같은 키로 다시 보내면(202 응답 유실 뒤 재시도) 업무 키가 같아 새 줄을 넣지 않고 **처음 넣은 줄**(mailId · to)을 그대로 202로 돌려준다 — 처음 요청 뒤 요청한 사람의 메일 주소가 바뀌어도 새 줄을 넣지 않고 처음 to를 돌려준다(F-1383).",
    "perm": "settings",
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
      "CONFLICT_STATE",
      "VALIDATION_REQUIRED_INPUT"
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
    "okStatus": 202,
    "ok": {
      "description": "보낼 줄에 넣음"
    }
  }
} as const;
