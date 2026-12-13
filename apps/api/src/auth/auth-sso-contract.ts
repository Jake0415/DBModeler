/**
 * auth-sso 계약(T-P4-302) — 계약 조각 packages/api-client/contract/fragments/auth-sso.openapi.json(T-P4-301)의 components.schemas 가운데 인증 operation에서 닿는 것(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · x-errors · 매개변수(행위자 헤더 제외 — 문서가 붙인다) · 성공 응답을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다).
 * 메일 설정(org/mail)은 303 몫이라 옮기지 않았다(D-143). 조각과 같은지는 test/auth/auth-sso-contract.test.ts.
 */
export const AUTH_SSO_SCHEMAS = {
  "AuthOptions": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mode",
      "protocol",
      "protocolLabel"
    ],
    "properties": {
      "mode": {
        "type": "string",
        "enum": [
          "local",
          "both",
          "sso"
        ]
      },
      "protocol": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "saml",
          "oidc",
          null
        ]
      },
      "protocolLabel": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "SAML 2.0",
          "OIDC",
          null
        ],
        "description": "버튼 옆 글자(목업 67줄)"
      }
    }
  },
  "AuthPolicy": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mode",
      "sso",
      "breakGlassNets",
      "pwMin",
      "pwDays",
      "lockFails",
      "lockMin",
      "idleMin",
      "warnMin",
      "rev",
      "updatedAt",
      "updatedBy"
    ],
    "properties": {
      "mode": {
        "type": "string",
        "enum": [
          "local",
          "both",
          "sso"
        ]
      },
      "sso": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "protocol",
              "entryUrl",
              "issuer",
              "clientId",
              "spEntityId",
              "certRef",
              "clientSecretRef",
              "idClaim"
            ],
            "description": "SSO 공급자(domain SsoProviderConfig). 화면은 프로토콜 · IdP 주소만 받고 나머지는 설치 때 정하는 값 — null이면 서버가 환경 변수(domain SSO_ENV_KEYS)를 쓴다(rules effectiveSsoProvider)",
            "properties": {
              "protocol": {
                "type": "string",
                "enum": [
                  "saml",
                  "oidc"
                ]
              },
              "entryUrl": {
                "type": "string",
                "maxLength": 500,
                "pattern": "^https://\\S+$",
                "description": "IdP 주소(https) — SAML SSO 엔드포인트 · OIDC 발급자 탐색 기준. 앞뒤 공백을 다듬지 않고 거절 · 스킴은 소문자 https:// 만(대문자 · 섞임 = 400 VALIDATION_FORMAT — DB 제약 auth_policy_url_ck와 같은 규칙, TP4301-R13). domain parseAuthPolicy가 원본을 검사, 저장 값 = 원문(접속할 때만 정규화, D-140)"
              },
              "issuer": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 500,
                "description": "IdP 발급자(SAML IdP entityID · OIDC iss) — 계정 연결 키의 앞부분. 식별자라 정규화 · 다듬기 없이 원본 그대로 저장 · 비교(domain ssoIssuerOk 검사만, rules ssoIssuerMatches 글자 그대로 비교). OIDC는 https 주소, 비우면 IdP 주소 원본"
              },
              "clientId": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 200
              },
              "spEntityId": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 500,
                "description": "우리 쪽 SP entityID(SAML Audience)"
              },
              "certRef": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 300,
                "pattern": "^(file:/[A-Za-z0-9._/-]+|env:[A-Z][A-Z0-9_]{0,63})$",
                "description": "SAML IdP 서명 인증서 — 참조만"
              },
              "clientSecretRef": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 300,
                "pattern": "^(file:/[A-Za-z0-9._/-]+|env:[A-Z][A-Z0-9_]{0,63})$",
                "description": "OIDC 클라이언트 비밀값 — 참조만"
              },
              "idClaim": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 64,
                "description": "첫 로그인 때 계정을 찾는 클레임(값 = 로그인 ID). email · upn 금지(domain SSO_FORBIDDEN_ID_CLAIMS)"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "breakGlassNets": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "pwMin": {
        "type": "integer"
      },
      "pwDays": {
        "type": "integer",
        "minimum": 1,
        "maximum": 365
      },
      "lockFails": {
        "type": "integer"
      },
      "lockMin": {
        "type": "integer"
      },
      "idleMin": {
        "type": "integer"
      },
      "warnMin": {
        "type": "integer"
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
  "AuthPolicyBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "mode",
      "sso"
    ],
    "properties": {
      "mode": {
        "type": "string",
        "enum": [
          "local",
          "both",
          "sso"
        ],
        "description": "ID만 · 겸용(+ SSO 선택) · SSO만(관리자 비상 로그인 허용) — domain AUTH_MODE_LABEL"
      },
      "sso": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "protocol",
              "entryUrl"
            ],
            "description": "저장 본문 — 프로토콜 · IdP 주소만 필수, 나머지는 빼거나 null(환경 변수)",
            "properties": {
              "protocol": {
                "type": "string",
                "enum": [
                  "saml",
                  "oidc"
                ]
              },
              "entryUrl": {
                "type": "string",
                "maxLength": 500,
                "pattern": "^https://\\S+$",
                "description": "IdP 주소(https) — SAML SSO 엔드포인트 · OIDC 발급자 탐색 기준. 앞뒤 공백을 다듬지 않고 거절 · 스킴은 소문자 https:// 만(대문자 · 섞임 = 400 VALIDATION_FORMAT — DB 제약 auth_policy_url_ck와 같은 규칙, TP4301-R13). domain parseAuthPolicy가 원본을 검사, 저장 값 = 원문(접속할 때만 정규화, D-140)"
              },
              "issuer": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 500,
                "description": "IdP 발급자(SAML IdP entityID · OIDC iss) — 계정 연결 키의 앞부분. 식별자라 정규화 · 다듬기 없이 원본 그대로 저장 · 비교(domain ssoIssuerOk 검사만, rules ssoIssuerMatches 글자 그대로 비교). OIDC는 https 주소, 비우면 IdP 주소 원본"
              },
              "clientId": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 200
              },
              "spEntityId": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 500,
                "description": "우리 쪽 SP entityID(SAML Audience)"
              },
              "certRef": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 300,
                "pattern": "^(file:/[A-Za-z0-9._/-]+|env:[A-Z][A-Z0-9_]{0,63})$",
                "description": "SAML IdP 서명 인증서 — 참조만"
              },
              "clientSecretRef": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 300,
                "pattern": "^(file:/[A-Za-z0-9._/-]+|env:[A-Z][A-Z0-9_]{0,63})$",
                "description": "OIDC 클라이언트 비밀값 — 참조만"
              },
              "idClaim": {
                "type": [
                  "string",
                  "null"
                ],
                "maxLength": 64,
                "description": "첫 로그인 때 계정을 찾는 클레임(값 = 로그인 ID). email · upn 금지(domain SSO_FORBIDDEN_ID_CLAIMS)"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "breakGlassNets": {
        "type": "array",
        "maxItems": 20,
        "items": {
          "type": "string",
          "pattern": "^[0-9./]+$"
        },
        "description": "비상 로그인 허용 접속 경로(IPv4 · CIDR). 비우면 제한 없음(설계 §13.6 접속 경로 제한 — 목업에 칸 없음, 설치 때 정함)"
      }
    }
  },
  "BreakGlassBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "password",
      "why"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "password": {
        "type": "string"
      },
      "why": {
        "type": "string",
        "maxLength": 200,
        "description": "비상 로그인 사유(필수 — 앞뒤 공백 뺀 뒤 1 ~ 200자)"
      }
    }
  },
  "BreakGlassResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ok",
      "pwChangeRequired",
      "pwChangeReason"
    ],
    "properties": {
      "ok": {
        "const": true
      },
      "pwChangeRequired": {
        "type": "boolean"
      },
      "pwChangeReason": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "temp",
          "expired",
          null
        ],
        "description": "새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님"
      }
    }
  },
  "LoginAuthFields": {
    "type": "object",
    "additionalProperties": false,
    "x-adds-to": [
      "openapi.json#/components/schemas/LoginResult"
    ],
    "required": [
      "pwChangeReason",
      "pwDays"
    ],
    "description": "T-P4-301 — 로그인 응답에 더하는 칸(302). 기한이 지났으면 pwChangeRequired true · 변경 전용 세션(다른 요청은 403 SESSION_PASSWORD_EXPIRED), 화면은 domain pwExpiredText(pwDays)",
    "properties": {
      "pwChangeReason": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "temp",
          "expired",
          null
        ],
        "description": "새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님"
      },
      "pwDays": {
        "type": "integer",
        "minimum": 1,
        "maximum": 365
      }
    }
  },
  "MeAuthFields": {
    "type": "object",
    "additionalProperties": false,
    "x-adds-to": [
      "openapi.json#/components/schemas/Me"
    ],
    "required": [
      "auth",
      "session",
      "pwChangeReason",
      "pwAgeDays",
      "pwDays"
    ],
    "description": "T-P4-301 — /auth/me에 더하는 칸(302가 앱 문서에 싣는다). pwChangeRequired는 그대로 두고 이유를 더한다",
    "properties": {
      "auth": {
        "type": "string",
        "enum": [
          "local",
          "sso"
        ],
        "description": "계정 인증(마이페이지 보안 — SSO 계정은 비밀번호를 기관 통합 인증에서 바꾼다)"
      },
      "session": {
        "$ref": "#/components/schemas/SessionTiming"
      },
      "pwChangeReason": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "temp",
          "expired",
          null
        ],
        "description": "새 비밀번호 단계로 보내는 이유(rules pwChangeReason) — temp = 임시 비밀번호, expired = 바꾼 지 설정 일수가 지남(화면 문구 domain pwExpiredText(pwDays) — BH-login-029), null = 아님"
      },
      "pwAgeDays": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "description": "비밀번호를 바꾼 지 며칠(rules passwordAge — 모르거나 SSO 계정이면 null)"
      },
      "pwDays": {
        "type": "integer",
        "minimum": 1,
        "maximum": 365,
        "description": "비밀번호 기한 일수(설정값 — 마이페이지 ‘N일마다 바꿉니다’)"
      }
    }
  },
  "SamlAcsForm": {
    "type": "object",
    "required": [
      "SAMLResponse",
      "RelayState"
    ],
    "properties": {
      "SAMLResponse": {
        "type": "string",
        "maxLength": 200000,
        "description": "base64 SAML Response"
      },
      "RelayState": {
        "type": "string",
        "maxLength": 200,
        "description": "시작 때 준 state"
      }
    }
  },
  "SessionTiming": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "idleMin",
      "warnMin",
      "absoluteExpiresAt"
    ],
    "description": "세션 남은 시간 값(BH-_shell-061 — 입력 없이 idleMin - warnMin분이면 남는 알림, idleMin분이면 만료 화면). 화면 문구 domain sessionWarnText · sessionKeepText, 계산 rules sessionRemaining",
    "properties": {
      "idleMin": {
        "type": "integer",
        "minimum": 5,
        "maximum": 480
      },
      "warnMin": {
        "type": "integer",
        "minimum": 1,
        "maximum": 30
      },
      "absoluteExpiresAt": {
        "type": "string",
        "format": "date-time",
        "description": "절대 만료(iam.sessions.expires_at)"
      }
    }
  },
  "SsoStart": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "protocol",
      "method",
      "url",
      "fields"
    ],
    "properties": {
      "protocol": {
        "type": "string",
        "enum": [
          "saml",
          "oidc"
        ]
      },
      "method": {
        "type": "string",
        "enum": [
          "GET",
          "POST"
        ]
      },
      "url": {
        "type": "string",
        "maxLength": 4000,
        "pattern": "^https://"
      },
      "fields": {
        "type": [
          "object",
          "null"
        ],
        "additionalProperties": {
          "type": "string"
        },
        "description": "POST면 폼 칸(SAMLRequest · RelayState), GET이면 null"
      }
    }
  }
} as const;

export const AUTH_SSO_OPS = {
  "authGetOptions": {
    "path": "/api/v1/auth/options",
    "method": "get",
    "summary": "로그인 화면 인증 방식(로그인 전)",
    "description": "권한: 공개(@public — 로그인 전 흐름). 로그인 화면이 ID · 비밀번호 폼 · ‘또는’ 구분선 · [사내 SSO로 로그인 {프로토콜}] · SSO만 안내 · [SSO 장애 · 관리자 비상 로그인]을 고르는 값(목업 login.html 65 ~ 68줄, BH-login-019 · 020). 모드 · 프로토콜 이름만 싣는다 — IdP 주소 · 발급자 · 클라이언트 id는 싣지 않는다(@neodb/rules authOptionsOf). iam.auth_policy 행이 없으면 ID만(local).",
    "perm": "@public",
    "errors": [
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "인증 방식"
    }
  },
  "authSsoStart": {
    "path": "/api/v1/auth/sso/start",
    "method": "get",
    "summary": "SSO 로그인 시작 — IdP로 보낼 주소(BH-login-022)",
    "description": "권한: 공개(@public). [사내 SSO로 로그인]을 누르면 화면이 이것을 읽고 받은 주소로 이동한다(method GET = location, POST = fields를 담은 폼 자동 제출). 서버는 같은 요청에서 **흐름 행**(iam.sso_flows — state의 SHA-256 · OIDC nonce의 SHA-256 · SAML AuthnRequest ID · OIDC PKCE 검증값 · 돌아갈 화면 · 만료 = 지금 + domain SSO_FLOW_TTL_SEC 600초)을 만들고, 이 브라우저에 **흐름 쿠키**(neodb_sso — httpOnly · Secure · SameSite=None(SAML HTTP-POST 돌아오기는 IdP 사이트에서 오는 POST라 Lax 쿠키가 실리지 않음) · Path=/api/v1/auth/sso · Max-Age 600)를 심고 그 해시를 bind_hash로 둔다(로그인 CSRF 막기 — rules ssoFlowCheck). state · nonce는 domain SSO_STATE_BYTES 32바이트 무작위(base64url). 공급자 설정 = rules effectiveSsoProvider(iam.auth_policy + 비운 칸은 환경 변수 SSO_ENV_KEYS) — 모자라면 500 SERVER_INTERNAL(설정 문제는 로그에만, 화면은 일반 오류). ID만 모드면 409 CONFLICT_STATE(detail.reason sso_off — rules ssoGate). returnTo(선택) = 로그인 뒤 돌아갈 같은 출처 경로(domain isSafeReturnPath — 아니면 400 VALIDATION_FORMAT field returnTo). 감사 없음(시작은 아직 아무도 아니다). 응답 헤더 domain SSO_START_HEADERS(Cache-Control: no-store — state · nonce가 담긴 IdP 주소를 캐시에 남기지 않음). 흐름 행 보관(TP4301-06): DB 제약 — OIDC는 nonce_hash 필수 · pkce_verifier는 소비 전 필수, 수명 expires_at ≤ created_at + 600초(SSO_FLOW_TTL_SEC). 돌아오기에서 소비하면 같은 트랜잭션에서 consumed_at을 채우고 pkce_verifier를 지운다(null). 소비했거나 만료된 행은 정리 작업이 expires_at이 지나면 지운다(행이 남아 있는 동안은 replay · expired 판정에 쓴다).",
    "perm": "@public",
    "errors": [
      "CONFLICT_STATE",
      "VALIDATION_FORMAT",
      "SERVER_INTERNAL"
    ],
    "params": {
      "returnTo": {
        "name": "returnTo",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 300
        },
        "description": "돌아갈 화면(같은 출처 경로, 예 /model?area=rq). 비우면 /"
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "IdP로 보낼 요청",
      "headers": {
        "Set-Cookie": {
          "description": "흐름 쿠키 neodb_sso(httpOnly · Secure · SameSite=None · Path=/api/v1/auth/sso · Max-Age=600)",
          "schema": {
            "type": "string"
          }
        },
        "Cache-Control": {
          "description": "domain SSO_START_HEADERS",
          "schema": {
            "type": "string",
            "const": "no-store"
          }
        }
      }
    }
  },
  "authSsoSamlAcs": {
    "path": "/api/v1/auth/sso/saml/acs",
    "method": "post",
    "summary": "SAML 돌아오기(ACS — IdP HTTP-POST)",
    "description": "권한: 공개(@public) — IdP가 브라우저로 보낸 폼 POST(SAMLResponse · RelayState). **행위자 헤더 확인(C14) · Origin 검사 제외**(domain ACTOR_EXEMPT_OPERATIONS — IdP 사이트에서 오는 요청이라 둘 다 있을 수 없다. 대신 아래 검증). 순서: ① RelayState의 SHA-256로 흐름 행을 잠그고 rules ssoFlowCheck(흐름 쿠키 해시) — state · expired · replay ② 서명(IdP 인증서 — 응답 또는 단언 서명 필수, 서명 안 된 단언 거절) · 발급자 = 설정 issuer · Audience = 우리 SP entityID · InResponseTo = 흐름 request_id · NotBefore/NotOnOrAfter(시계 차 허용 60초) · Destination ③ 단언 ID 재생 막기(iam.sso_seen (issuer, assertion_id) 넣기 — 겹치면 replay) ④ 불변 식별자 = NameID(persistent) — 없으면 no_subject ⑤ 계정 = rules ssoLinkDecision(iam.sso_links (issuer, subject), 없으면 연결 클레임 idClaim 값 = 로그인 ID인 계정 — **이메일로 찾지 않는다**) — link면 같은 트랜잭션에서 연결 행을 넣는다 ⑥ rules ssoAccountState(중지 · 기한 지남 — 로컬 잠금은 막지 않음) ⑦ 흐름 consumed_at · 흐름 쿠키 지움 · 세션 만들기(로그인과 같은 세션 · sess_rev · 세션 ID 교체) · 연결 last_login_at · 감사 ‘SSO 로그인’. 실패는 모두 감사 ‘SSO 로그인 실패’(사유 = domain SSO_FAIL_REASONS 값 + 오류 ID)를 남기고 로그인 화면으로 보낸다(domain ssoFailPath — 중지 · 기한 지남은 그 문구, 나머지는 실패 배너 + 오류 ID, 원인은 화면에 보이지 않음). ID만 모드로 바뀌었으면 mode_off. 응답은 **이동 쪽 HTML(200 text/html)** — `<meta http-equiv=\"refresh\" content=\"0;url=…\">`만 담고 스크립트가 없다(CSP 그대로), 이동할 곳 = 성공이면 흐름 returnTo, 실패면 /login?fail=…&err=…. 302 · 303을 쓰지 않는 까닭: 계약 검사 C8(2xx 필수)과 같은 모양으로 두 프로토콜을 맞춘다. 돌아오기 응답(TP4301-05): 본문은 domain ssoReturnHtml로만 만든다 — 이동할 곳을 **출력 직전**에 다시 확인(같은 출처 경로 isSafeReturnPath 또는 ssoFailPath 모양, 아니면 /)하고 HTML **속성 인코딩**(& \" ' < >)을 한다. 헤더는 domain SSO_RETURN_HEADERS 그대로(Content-Type text/html; charset=utf-8 · Cache-Control: no-store · Referrer-Policy: no-referrer — code · state · SAMLResponse가 담긴 주소를 Referer로 넘기지 않음). 첫 연결(D-136 ②): 연결 클레임으로 찾은 계정이 **인증 방식 SSO**일 때만 연결한다 — local(ID · 비밀번호) 계정은 실패 원인 local_account(관리자가 iam.sso_links에 연결 행을 미리 넣은 경우만 그 연결로 로그인). 재생 막기 기록 보관(TP4301-06): iam.sso_seen.expires_at = 단언 유효 기간 끝(Assertion Conditions NotOnOrAfter · SubjectConfirmationData NotOnOrAfter 중 늦은 것) + 시계 차 60초 — 그 시각이 지나기 전에는 지우지 않는다(정리 작업은 expires_at이 지난 행만 지운다). SP entityID(Audience)는 필수 설정이다(rules effectiveSsoProvider).",
    "perm": "@public",
    "errors": [
      "SERVER_INTERNAL"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "이동 쪽(성공 · 실패 모두)",
      "headers": {
        "Set-Cookie": {
          "description": "성공이면 세션 쿠키, 흐름 쿠키 지움",
          "schema": {
            "type": "string"
          }
        },
        "Cache-Control": {
          "description": "domain SSO_RETURN_HEADERS",
          "schema": {
            "type": "string",
            "const": "no-store"
          }
        },
        "Referrer-Policy": {
          "description": "domain SSO_RETURN_HEADERS",
          "schema": {
            "type": "string",
            "const": "no-referrer"
          }
        }
      }
    }
  },
  "authSsoOidcCallback": {
    "path": "/api/v1/auth/sso/oidc/callback",
    "method": "get",
    "summary": "OIDC 돌아오기(인가 코드)",
    "description": "권한: 공개(@public). 순서: ① state의 SHA-256로 흐름 행 잠금 · rules ssoFlowCheck(흐름 쿠키) ② error 쿼리가 있으면 idp_error ③ 코드 교환(PKCE 검증값 · 클라이언트 비밀값 = 참조에서 읽음) ④ id_token 검증 — 서명(JWKS) · iss = 설정 issuer · aud = client_id(azp) · exp · iat · **nonce = 흐름 nonce(SHA-256 비교)** ⑤ 불변 식별자 = sub ⑥ ~ ⑦ SAML 돌아오기와 같다(rules ssoLinkDecision · ssoAccountState · 세션 · 감사 · domain ssoFailPath). 응답은 이동 쪽 HTML(200 text/html — SAML과 같은 모양). 연결 클레임(idClaim)은 id_token 또는 userinfo에서 읽는다 — email · upn 클레임은 쓰지 않는다(domain SSO_FORBIDDEN_ID_CLAIMS). 돌아오기 응답(TP4301-05): 본문은 domain ssoReturnHtml로만 만든다 — 이동할 곳을 **출력 직전**에 다시 확인(같은 출처 경로 isSafeReturnPath 또는 ssoFailPath 모양, 아니면 /)하고 HTML **속성 인코딩**(& \" ' < >)을 한다. 헤더는 domain SSO_RETURN_HEADERS 그대로(Content-Type text/html; charset=utf-8 · Cache-Control: no-store · Referrer-Policy: no-referrer — code · state · SAMLResponse가 담긴 주소를 Referer로 넘기지 않음). 첫 연결(D-136 ②): 연결 클레임으로 찾은 계정이 **인증 방식 SSO**일 때만 연결한다 — local(ID · 비밀번호) 계정은 실패 원인 local_account(관리자가 iam.sso_links에 연결 행을 미리 넣은 경우만 그 연결로 로그인). UserInfo를 쓰면 UserInfo sub가 **검증된 ID 토큰 sub**와 정확히 같아야 한다(OpenID Connect Core §5.3.2 — domain oidcUserInfoSubOk, 아니면 실패 원인 subject_mismatch). 돌아오기 주소(redirect_uri) = NEODB_PUBLIC_URL + /api/v1/auth/sso/oidc/callback(domain oidcCallbackUrl).",
    "perm": "@public",
    "errors": [
      "SERVER_INTERNAL"
    ],
    "params": {
      "code": {
        "name": "code",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 2000
        }
      },
      "state": {
        "name": "state",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 200
        }
      },
      "error": {
        "name": "error",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 200
        }
      },
      "error_description": {
        "name": "error_description",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 1000
        }
      }
    },
    "okStatus": 200,
    "ok": {
      "description": "이동 쪽(성공 · 실패 모두)",
      "headers": {
        "Cache-Control": {
          "description": "domain SSO_RETURN_HEADERS",
          "schema": {
            "type": "string",
            "const": "no-store"
          }
        },
        "Referrer-Policy": {
          "description": "domain SSO_RETURN_HEADERS",
          "schema": {
            "type": "string",
            "const": "no-referrer"
          }
        }
      }
    }
  },
  "authBreakGlass": {
    "path": "/api/v1/auth/break-glass",
    "method": "post",
    "summary": "관리자 비상 로그인(SSO만 모드 — BH-login-024 ~ 027)",
    "description": "권한: 공개(@public — 로그인 전 흐름). **행위자 헤더 확인(C14) 제외**(로그인과 같음 — domain ACTOR_EXEMPT_OPERATIONS). Origin 검사는 로그인과 같이 한다. 본문 domain parseBreakGlass(id · password · why — 사유가 비면 400 VALIDATION_REQUIRED_INPUT field why ‘비상 로그인 사유를 입력하세요’, 200자 초과는 VALIDATION_FORMAT). 순서는 일반 로그인(authLogin)과 같다 — **비밀번호를 먼저 확인**하고(틀리면 401 AUTH_INVALID_CREDENTIALS · 실패 횟수 · 잠김 그대로), 맞은 뒤에 잠김 · 중지 · 기한 지남 · 임시 비밀번호 기한을 본다(ux/14 80줄). 그다음 rules passwordLoginGate(모드, { breakGlass: true, eligible: rules breakGlassCheck(계정, 허용 접속 경로, 접속 주소, 지금, 오늘) }) — SSO만이 아니면 409 CONFLICT_STATE(detail.reason break_glass_off), 자격이 없으면(아래 자격 — Admin 아님 · 중지 · 잠김 · 사용 기한 지남 · SSO 계정 · 임시 비밀번호 · 허용 접속 경로 밖) 403 AUTH_SSO_ONLY(목업 91줄 — 이유는 감사 ‘비상 로그인 거절’에만). 성공 = 세션 만들기(로그인과 같음) + **같은 트랜잭션**에서 감사 ‘관리자 비상 로그인’(대상 ‘이름 (id)’, 사유 = why — domain BREAK_GLASS_AUDIT_ACT) + outbox auth.break_glass(domain breakGlassOutbox — 업무 키 = 감사 행 id, 알림 토픽이 아닌 outbox 토픽 — worker 처리기는 303) → worker가 그 사람 말고 사용 중인 Admin 전원에게 앱 알림(domain breakGlassNotice: sys · ‘관리자 비상 로그인 — {이름}’ · /audit · 본문 = 사유). 감사를 못 남기면 로그인도 하지 않는다(500 SERVER_AUDIT_FAILED). 응답은 로그인과 같은 모양(BreakGlassResult) — 비밀번호 기한 지남이면 변경 전용 세션(pwChangeReason expired. 임시 비밀번호 계정은 자격이 없다). 자격(D-136 ① — rules breakGlassCheck(계정, 허용 접속 경로, 접속 주소, 지금, 오늘)): **지정 관리자 = local 인증 Admin**(목업 settings 569줄 판정과 같음 — SSO만 모드에서 Admin 계정을 ID · 비밀번호로 남기는 것이 지정, 지정 목록 화면은 없음). 중지 · 잠김(관리자 잠금 · 실패 잠금 시간 안) · 사용 기한 지남 · 임시 비밀번호(변경 전용)는 자격 없음. 허용 접속 경로(break_glass_nets)는 **빈 목록 = 제한 없음**(설정 — 운영 기본값 내부망만은 P6, F-1375). **2단계 인증 없음**(제품에 없음 — 사유 필수 · 감사 · 다른 Admin 경보로 대신, F-1375).",
    "perm": "@public",
    "errors": [
      "AUTH_INVALID_CREDENTIALS",
      "AUTH_ACCOUNT_LOCKED",
      "AUTH_ACCOUNT_STOPPED",
      "AUTH_ACCOUNT_EXPIRED",
      "AUTH_TEMP_PASSWORD_EXPIRED",
      "AUTH_SSO_ONLY",
      "SESSION_ORIGIN_MISMATCH",
      "CONFLICT_STATE",
      "VALIDATION_MALFORMED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "SERVER_INTERNAL",
      "SERVER_AUDIT_FAILED"
    ],
    "params": {},
    "okStatus": 200,
    "ok": {
      "description": "로그인함",
      "headers": {
        "Set-Cookie": {
          "description": "세션 쿠키",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "authGetPolicy": {
    "path": "/api/v1/auth/policy",
    "method": "get",
    "summary": "인증 방식 읽기(설정 › 사용자 인증 막대)",
    "description": "권한: users(Admin — 목업 settings 558줄 canEdit = admin). iam.auth_policy 한 행 + 설정값(비밀번호 9자 · 기한 일수 · 5회 · 10분 · 유휴 · 알림 분 — domain AUTH_POLICY_DEFAULTS, 기한 일수는 행 값 또는 환경 변수 NEODB_PW_DAYS). 행이 없으면 ID만 · rev 0. 비밀값 칸은 참조 문자열만 돌려준다(값을 읽어 싣지 않는다). ETag = rev.",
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
      "description": "인증 방식",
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
  "authUpdatePolicy": {
    "path": "/api/v1/auth/policy",
    "method": "put",
    "summary": "인증 방식 저장([인증 설정 저장] — 목업 settings 568 ~ 569줄)",
    "description": "권한: users. 본문 domain parseAuthPolicy — SSO를 쓰는 모드는 프로토콜 · IdP 주소(https) 필수(400 VALIDATION_REQUIRED_INPUT field sso.entryUrl ‘SSO를 쓰려면 IdP 주소를 입력하세요’), 인증서 · 클라이언트 비밀값은 참조(file:/… · env:…)만(값이면 400 VALIDATION_FORMAT), 연결 클레임에 email · upn 금지, ID만이면 SSO 칸은 버린다(null로 저장). If-Match = 읽은 rev(행 없으면 0). **SSO만으로 바꿀 때는 저장 트랜잭션 안에서** rules canUseSsoOnly(사용 중 · Admin · ID · 비밀번호 계정이 하나 이상 — 사용자 행을 잠그고 다시 읽는다, ux/14 104줄) — 없으면 아무것도 바꾸지 않고 409 CONFLICT_STATE(detail.reason no_break_glass_admin — domain AUTH_POLICY_CONFLICT_TEXT). 바뀐 것이 없으면 쓰기 · 감사 없이 그대로. 감사 ‘인증 방식 변경’(관리, 대상 ‘인증’, 사유 = rules authPolicyAuditWhy — ‘이전 → 이후 · 프로토콜’, before · after = 모드 · 프로토콜 · IdP 주소 · 참조 칸). 응답 = 저장한 인증 방식. 모드를 바꿔도 열린 세션은 끊지 않는다(다음 로그인부터). 비상 로그인 Admin 재검사(rules canUseSsoOnly(사용자, 지금, 오늘) — D-136 ①): local 인증 Admin 중 사용 기한 지남 · 임시 비밀번호 · 잠김 · 중지가 아닌 사람만 센다. SSO 설정 완전성(TP4301-03 — rules ssoPolicySaveCheck(본문, 환경 변수)): both · sso로 저장할 때 effectiveSsoProvider가 ok가 아니면(SAML: 발급자 · IdP 주소 · 인증서 참조 · spEntityId / OIDC: 발급자 · 클라이언트 ID · 비밀값 참조 · 돌아오기 주소 NEODB_PUBLIC_URL) 아무것도 바꾸지 않고 409 CONFLICT_STATE(detail.reason sso_config_incomplete). 참조 칸은 domain secretRefScope 범위 안이어야 한다(비밀 폴더 NEODB_SECRETS_DIR 아래 파일 · env: NEODB_SECRET_ · NEODB_SSO_ 접두어 · SMTP_PASSWORD — 아니면 400 VALIDATION_FORMAT).",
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
      "VALIDATION_MALFORMED",
      "SERVER_AUDIT_FAILED",
      "VALIDATION_REQUIRED_INPUT",
      "VALIDATION_FORMAT",
      "CONFLICT_STALE_REVISION",
      "CONFLICT_STATE"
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
  }
} as const;
