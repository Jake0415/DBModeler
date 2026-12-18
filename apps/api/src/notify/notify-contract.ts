/**
 * notify 계약(T-P3-702) — 계약 조각 packages/api-client/contract/fragments/notify.openapi.json(T-P3-701)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수 · 성공 응답 · x-sse를 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/notify/notify-contract.test.ts.
 */
export const NOTIFY_SCHEMAS = {
  "NotifyKind": {
    "type": "string",
    "enum": [
      "appr",
      "res",
      "cc",
      "cand",
      "job",
      "rev",
      "dict",
      "sys"
    ],
    "description": "domain NOTIFY_KINDS"
  },
  "Notification": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "kind",
      "title",
      "body",
      "href",
      "at",
      "readAt"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^[1-9][0-9]{0,15}$"
      },
      "kind": {
        "$ref": "#/components/schemas/NotifyKind"
      },
      "title": {
        "type": "string"
      },
      "body": {
        "type": "string",
        "description": "글자 그대로(마크업 아님) — 화면은 이스케이프해 보인다"
      },
      "href": {
        "type": "string",
        "pattern": "^/",
        "description": "앱 안 경로"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "readAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      }
    }
  },
  "NotificationPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "unread"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/Notification"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      },
      "unread": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "NotifyReadBody": {
    "oneOf": [
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "ids"
        ],
        "properties": {
          "ids": {
            "type": "array",
            "minItems": 1,
            "maxItems": 200,
            "items": {
              "type": "string",
              "pattern": "^[1-9][0-9]{0,15}$"
            }
          }
        }
      },
      {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "all",
          "upTo"
        ],
        "properties": {
          "all": {
            "type": "boolean",
            "const": true
          },
          "upTo": {
            "type": "string",
            "pattern": "^[1-9][0-9]{0,15}$"
          }
        }
      }
    ],
    "description": "domain NotifyReadBody"
  },
  "NotifyReadResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "unread"
    ],
    "properties": {
      "unread": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "NotifyPrefsBody": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "appOff",
      "mailOff"
    ],
    "properties": {
      "appOff": {
        "type": "array",
        "uniqueItems": true,
        "items": {
          "type": "string",
          "enum": [
            "res",
            "cc",
            "cand",
            "job",
            "rev"
          ]
        },
        "description": "앱 알림을 끈 종류"
      },
      "mailOff": {
        "type": "array",
        "uniqueItems": true,
        "items": {
          "type": "string",
          "enum": [
            "res"
          ]
        },
        "description": "메일을 끈 종류"
      }
    }
  },
  "NotifyPrefs": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "rev",
      "appOff",
      "mailOff"
    ],
    "properties": {
      "rev": {
        "type": "integer",
        "minimum": 0
      },
      "appOff": {
        "type": "array",
        "uniqueItems": true,
        "items": {
          "type": "string",
          "enum": [
            "res",
            "cc",
            "cand",
            "job",
            "rev"
          ]
        }
      },
      "mailOff": {
        "type": "array",
        "uniqueItems": true,
        "items": {
          "type": "string",
          "enum": [
            "res"
          ]
        }
      }
    }
  },
  "SseReady": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "userId",
      "unread",
      "resync"
    ],
    "properties": {
      "userId": {
        "type": "string"
      },
      "unread": {
        "type": "integer",
        "minimum": 0
      },
      "resync": {
        "type": "boolean",
        "description": "true = 놓친 알림을 다 다시 보내지 못했거나 서버가 신호를 놓쳤다. 화면은 이 값과 상관없이 ready마다 다시 읽는다"
      }
    }
  },
  "SseNotification": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "item",
      "unread"
    ],
    "properties": {
      "item": {
        "$ref": "#/components/schemas/Notification"
      },
      "unread": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "SseRead": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "unread"
    ],
    "properties": {
      "unread": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "SseChanged": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "what",
      "id"
    ],
    "properties": {
      "what": {
        "type": "string",
        "enum": [
          "approvals",
          "work",
          "model",
          "dict"
        ]
      },
      "id": {
        "type": "string",
        "description": "approvals = 신청번호, work · model = 업무 영역 id, dict = '*'(식별자 없음 — 사전 항목이 결재로 확정됨. 무엇이 바뀌었는지는 싣지 않고, dict.view가 있는 지금 쓸 수 있는 사람 모두에게 간다. 모델 화면은 표준 연결 판정을 다시 읽는다)"
      }
    }
  },
  "SseBye": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "reconnect"
    ],
    "properties": {
      "code": {
        "type": "string",
        "enum": [
          "SESSION_REVOKED",
          "SESSION_EXPIRED",
          "AUTH_REQUIRED",
          "TOO_MANY",
          "SHUTDOWN"
        ]
      },
      "reconnect": {
        "type": "boolean"
      }
    }
  },
  "ApprovalStats": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "period",
      "type",
      "from",
      "total",
      "totalAll",
      "live",
      "late",
      "done",
      "rejected",
      "withdrawn",
      "items",
      "approvePct",
      "itemRejected",
      "avgMs",
      "ended",
      "slaDays",
      "waiting",
      "oldest",
      "reasons",
      "requesters"
    ],
    "properties": {
      "period": {
        "type": "string",
        "enum": [
          "week",
          "month",
          "all"
        ]
      },
      "type": {
        "type": "string",
        "enum": [
          "",
          "dict",
          "model"
        ]
      },
      "from": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "total": {
        "type": "integer",
        "minimum": 0
      },
      "totalAll": {
        "type": "integer",
        "minimum": 0,
        "description": "같은 유형의 전체 기간 건수"
      },
      "live": {
        "type": "integer",
        "minimum": 0
      },
      "late": {
        "type": "integer",
        "minimum": 0
      },
      "done": {
        "type": "integer",
        "minimum": 0
      },
      "rejected": {
        "type": "integer",
        "minimum": 0
      },
      "withdrawn": {
        "type": "integer",
        "minimum": 0
      },
      "items": {
        "type": "integer",
        "minimum": 0
      },
      "approvePct": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "maximum": 100
      },
      "itemRejected": {
        "type": "integer",
        "minimum": 0
      },
      "avgMs": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "ended": {
        "type": "integer",
        "minimum": 0
      },
      "slaDays": {
        "type": "integer",
        "minimum": 1
      },
      "waiting": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "step",
            "n",
            "late"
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
            "late": {
              "type": "integer",
              "minimum": 0
            }
          }
        }
      },
      "oldest": {
        "type": "array",
        "maxItems": 5,
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "title",
            "days",
            "late"
          ],
          "properties": {
            "id": {
              "type": "string"
            },
            "title": {
              "type": "string"
            },
            "days": {
              "type": "integer",
              "minimum": 0
            },
            "late": {
              "type": "boolean"
            }
          }
        }
      },
      "reasons": {
        "type": "array",
        "maxItems": 5,
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "text",
            "kinds",
            "n"
          ],
          "properties": {
            "text": {
              "type": "string"
            },
            "kinds": {
              "type": "array",
              "minItems": 1,
              "items": {
                "type": "string",
                "enum": [
                  "doc",
                  "item"
                ]
              }
            },
            "n": {
              "type": "integer",
              "minimum": 1
            }
          }
        }
      },
      "requesters": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "id",
            "name",
            "n",
            "live",
            "late",
            "done",
            "rejected",
            "withdrawn",
            "items"
          ],
          "properties": {
            "id": {
              "type": "string"
            },
            "name": {
              "type": "string"
            },
            "n": {
              "type": "integer",
              "minimum": 0
            },
            "live": {
              "type": "integer",
              "minimum": 0
            },
            "late": {
              "type": "integer",
              "minimum": 0
            },
            "done": {
              "type": "integer",
              "minimum": 0
            },
            "rejected": {
              "type": "integer",
              "minimum": 0
            },
            "withdrawn": {
              "type": "integer",
              "minimum": 0
            },
            "items": {
              "type": "integer",
              "minimum": 0
            }
          }
        }
      }
    },
    "description": "@neodb/rules ApprStats"
  }
} as const;

export const NOTIFY_OPS = {
  "notifyList": {
    "path": "/api/v1/notifications",
    "method": "get",
    "summary": "내 알림 목록 · 안 읽음 수(PN-52 · BH-_shell-030 ~ 033)",
    "description": "세션 사용자의 알림을 최신순(id 내림차순)으로. unread는 칩 · 쪽과 상관없이 내 안 읽은 알림 전체 수(종 아이콘 점 · ‘N 안 읽음’). 열람 판정: 줄마다 @neodb/rules canSeeNotifyTarget(보낼 때와 같은 함수 — doc은 canUserSeeDoc, area는 model.view, own · org는 계정이 유효하면)로 **지금** 권한을 다시 본다 — 볼 수 없게 된 알림은 목록 · 개수 · SSE에서 모두 빠진다(설계 §13.2, 지우지는 않는다). 30일(domain NOTIFY_LIMITS.keepDays)이 지난 알림도 뺀다. 커서 = 앞 쪽 마지막 알림 id, 열람 판정으로 빠진 줄이 있어도 한 쪽을 limit까지 채운다. @session 근거: 자기 자신 대상 — where user_id = 세션 사용자 하나, 쿼리는 칩 · 쪽 나눔뿐이고 다른 사용자나 자원의 id를 받지 않는다.",
    "params": {
      "chip": {
        "name": "chip",
        "in": "query",
        "required": false,
        "description": "패널 칩 — appr(결재)은 결재 차례와 내 신청 결과(res)를 함께(domain notifyChipKinds). all은 거르지 않음",
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "appr",
            "cand",
            "job",
            "cc",
            "sys"
          ],
          "default": "all"
        }
      },
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string"
        },
        "description": "앞 페이지 응답의 nextCursor. 첫 페이지는 비운다"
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
    "ok": {
      "status": 200,
      "description": "알림 한 쪽"
    }
  },
  "notifyMarkRead": {
    "path": "/api/v1/notifications/read",
    "method": "post",
    "summary": "알림 읽음 — 고른 것 · 모두(BH-_shell-034 · 035)",
    "description": "항목을 누르면 ids 하나, [모두 읽음]은 all + upTo(화면이 본 가장 새 알림 id) — 누르는 사이 새로 온 알림은 안 읽음으로 남는다. 칩으로 거르고 있어도 [모두 읽음]은 내 알림 전부(목업 app.js n-allread). 본문 검사 = domain checkNotifyReadBody. 이미 읽은 것은 읽은 시각을 바꾸지 않는다(멱등 — If-Match · Idempotency-Key 없음). 내 것이 아니거나 없는 id는 조용히 건너뛴다(있는지 드러내지 않음). 응답 = 처리 뒤 안 읽음 수. 바뀐 것이 있으면 같은 사람의 모든 SSE 연결에 read 이벤트(다른 탭의 종 숫자). 감사 없음. @session 근거: 자기 자신 대상 — where user_id = 세션 사용자, 본문 id는 자기 알림만 고르는 값.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "처리함"
    }
  },
  "notifyGetPrefs": {
    "path": "/api/v1/notify-prefs",
    "method": "get",
    "summary": "내 알림 설정 읽기(SC-51 알림 설정 · BH-_shell-038)",
    "description": "끈 것만 준다 — 저장한 적이 없으면 { rev: 0, appOff: [], mailOff: [] }(모두 받음). 표의 줄 · 글자 · ‘필수’는 domain NOTIFY_PREF_SPECS. @session 근거: 자기 자신 대상 — 세션 사용자의 설정 한 줄, 경로 · 쿼리 · 본문 없음.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "내 설정",
      "headers": {
        "ETag": {
          "description": "rev(저장한 적이 없으면 \"0\")",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "notifySetPrefs": {
    "path": "/api/v1/notify-prefs",
    "method": "put",
    "summary": "내 알림 설정 저장(SC-51 알림 설정 [저장])",
    "description": "통째로 바꾼다. 본문 검사 = domain checkNotifyPrefsBody — 결재 요청(appr) · 공지(sys)는 끌 수 없어 400. 저장하면 그 뒤에 만들어지는 알림부터 적용(이미 온 알림은 그대로). 메일 값은 저장만 한다(메일 발송은 관리 단계). 감사 없음. @session 근거: 자기 자신 대상 — 세션 사용자의 설정 한 줄만.",
    "params": {
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 rev(ETag). 저장한 적이 없으면 \"0\". 다르면 409 CONFLICT_STALE_REVISION"
      }
    },
    "ok": {
      "status": 200,
      "description": "저장함",
      "headers": {
        "ETag": {
          "description": "rev(저장한 적이 없으면 \"0\")",
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "approvalsGetStats": {
    "path": "/api/v1/approval-stats",
    "method": "get",
    "summary": "결재함 집계(MD-37 · DX-21 · BH-approvals-137 ~ 142)",
    "description": "계산 = @neodb/rules apprStats(카드 다섯 · 어디서 기다리나 · 상태 분포 · 반려 사유 상위 5 · 요청자별). 권한: DA(appr.da) · 기관 담당자(appr.final) · Admin(settings) 가운데 하나 — 목업 approvals.html 193줄 canStats(감리 · 모델러 · 업무 담당자 403). 열람: **호출자가 볼 수 있는 문서만 센다**(설계 §13.2 — rules docVisibility를 WHERE로, 목록 box=all과 같은 조건). 그래서 Admin은 자기가 신청했거나 처리한 문서만 잡힌다(PERMS 변경 없이 — 넓히려면 조정자 결정). 이력은 apprLiveHist로 되돌린 결정을 뺀다. 기한 = domain APPR_SLA_DAYS(3일 — 기관 운영 목표 설정이 생기면 그 값). 문서 0건도 200(모두 0 — 화면이 ‘(기간)에 들어온 문서가 없습니다’).",
    "params": {
      "period": {
        "name": "period",
        "in": "query",
        "required": false,
        "description": "이번 주(월요일부터) · 이번 달 · 전체 — 신청일 기준, 기관 시각(KST)",
        "schema": {
          "type": "string",
          "enum": [
            "week",
            "month",
            "all"
          ],
          "default": "month"
        }
      },
      "type": {
        "name": "type",
        "in": "query",
        "required": false,
        "description": "없으면 전체",
        "schema": {
          "type": "string",
          "enum": [
            "dict",
            "model"
          ]
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "집계"
    }
  },
  "eventsSubscribe": {
    "path": "/api/v1/events",
    "method": "get",
    "summary": "실시간 이벤트(SSE) — 알림 · 다시 읽기 신호",
    "description": "설계 §6의 실시간 통로 하나(공동 편집은 WebSocket). 값은 domain SSE_EVENTS · SSE_LIMITS · SSE_BYE, 모양은 x-sse.\n\n**응답** Content-Type text/event-stream; charset=utf-8 · Cache-Control no-cache, no-transform · X-Accel-Buffering: no(nginx가 모아 보내지 않게). 첫 줄 retry: 3000. data는 한 줄 JSON.\n\n**이벤트** ready(붙자마자, 그리고 서버 LISTEN 복구 때 다시 — 세션 사용자 id · 안 읽음 수 · 목록을 다시 읽어야 하는가) · notification(id: 알림 id) · read(다른 탭에서 읽음) · changed(결재함 · 작성 상태 · 모델 잠금이 바뀜 — 내용 없이 다시 읽으라는 신호, 같은 대상은 1초로 묶음) · bye(끊기 직전). 모르는 이벤트 이름은 화면이 무시한다.\n\n**전파** worker가 알림을 넣은 트랜잭션이 커밋되면 pg_notify neodb_notify{userId, id}(@neodb/db writeNotifications) → api 프로세스마다 LISTEN(전용 연결 하나) → 그 사람의 연결에만. 신호는 믿지 않고 그 행을 DB에서 다시 읽는다. LISTEN 연결(neodb_notify와 changed를 만드는 채널 모두)이 끊겼다 붙으면 모든 연결에 ready(resync: true)를 다시 보낸다.\n\n**열람** 보내기 직전에 canSeeNotifyTarget(알림) · canUserSeeDoc(changed approvals) · model.view(changed work · model)로 다시 판정하고, 볼 수 없으면 보내지 않는다(그런 변경이 있었다는 신호도 없다).\n\n**재연결** 화면은 **ready를 받을 때마다**(처음 · 다시 붙음 · 서버 LISTEN 복구, resync 값과 상관없이) 알림 목록 · 안 읽음 수와 함께 changed 대상 — 결재함(approvals) · 작성 상태(work) · 모델 잠금(model) · 사전(dict — 모델 화면의 표준 연결 판정) — 가운데 화면에 떠 있는 것을 모두 다시 조회한다(domain SSE_REFETCH · x-sse.refetchOnReady). changed는 다시 보내지 않으므로(id가 없다) 끊긴 사이의 변경은 이 조회로만 따라잡는다. 빈틈이 없도록 서버는 이 연결을 받는 사람 목록에 올린 **뒤에** ready를 보낸다(먼저 온 이벤트는 ready 다음에). 알림은 여기에 더해: Last-Event-ID가 있으면 ready 다음에 그보다 큰 id의 내 알림을 오래된 것부터 최대 200건 다시 보내고, 더 있으면 보내지 않고 ready.resync = true. 알림 id는 커밋 순서와 다를 수 있으므로 화면은 다시 붙을 때마다 목록(GET /notifications)을 다시 읽고 id로 겹침을 없앤다 — 다시 보내기는 빠른 표시용이다.\n\n**하트비트** 25초마다 주석 줄(: hb). 세션의 유휴 시간을 늘리지 않는다(SSE 연결 · 하트비트는 활동이 아니다 — 30분 입력 없음이면 그대로 만료).\n\n**세션** 붙을 때 세션 검사(실패면 스트림을 열지 않고 401 · 403 JSON — EventSource는 200이 아니면 다시 붙지 않는다. 비밀번호 변경 전용 세션은 403). 붙어 있는 동안 ① 회수(로그아웃 · 중지 · 기한 만료 · 권한 변경 · 비밀번호 초기화 — iam_sess_rev 신호) ② 60초마다 + 이벤트를 보내기 직전 세션 재확인. 끝났으면 bye{code: SESSION_REVOKED | SESSION_EXPIRED | AUTH_REQUIRED(로그아웃), reconnect: false}를 보내고 바로 닫는다 — 그 뒤에는 아무것도 보내지 않는다. 화면은 bye를 받으면 EventSource.close() 뒤 로그인 화면 흐름(같은 세션을 쓰는 다른 탭의 새 로그인과 겹치면 ready.userId가 화면의 계정과 다를 때 새로 고침).\n\n**여러 탭** 탭마다 연결 하나(브라우저 HTTP/1.1 한도 때문에 화면은 탭 사이에 나눠 써도 된다). 한 사람 10개(프로세스마다)를 넘으면 가장 오래된 연결에 bye TOO_MANY를 보내고 닫는다 — 그 탭은 다시 붙지 않고 화면을 다시 볼 때 목록을 읽는다.\n\n**서버 종료** bye SHUTDOWN(reconnect: true) 뒤 닫는다 — 3초 뒤 다시 붙는다.\n\n@session 근거: 자기 자신 대상 — 세션 사용자에게 온 것만 보내고, 헤더 Last-Event-ID는 자기 알림에서 어디부터 다시 받을지 정하는 값(다른 사용자나 자원을 고르지 못한다). 쿼리 · 경로 값 없음.",
    "params": {
      "Last-Event-ID": {
        "name": "Last-Event-ID",
        "in": "header",
        "required": false,
        "description": "EventSource가 다시 붙을 때 스스로 보낸다 — 마지막으로 받은 알림 id. 모양이 틀리면 없는 것으로 본다",
        "schema": {
          "type": "string",
          "maxLength": 20
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "열린 스트림",
      "content": {
        "text/event-stream": {
          "schema": {
            "type": "string",
            "description": "x-sse 이벤트"
          },
          "example": "retry: 3000\n\nevent: ready\ndata: {\"userId\":\"tda\",\"unread\":1,\"resync\":false}\n\n"
        }
      }
    },
    "sse": {
      "events": {
        "ready": {
          "schema": "#/components/schemas/SseReady",
          "id": false,
          "example": {
            "userId": "tda",
            "unread": 1,
            "resync": false
          }
        },
        "notification": {
          "schema": "#/components/schemas/SseNotification",
          "id": true,
          "example": {
            "item": {
              "id": "128",
              "kind": "appr",
              "title": "REQ-2026-0011 모델 확정 — DA 승인 차례",
              "body": "박설계 · 리스크 v2",
              "href": "/approvals?doc=REQ-2026-0011",
              "at": "2026-12-11T01:20:00.000Z",
              "readAt": null
            },
            "unread": 2
          }
        },
        "read": {
          "schema": "#/components/schemas/SseRead",
          "id": false,
          "example": {
            "unread": 0
          }
        },
        "changed": {
          "schema": "#/components/schemas/SseChanged",
          "id": false,
          "example": {
            "what": "approvals",
            "id": "REQ-2026-0011"
          }
        },
        "bye": {
          "schema": "#/components/schemas/SseBye",
          "id": false,
          "example": {
            "code": "SESSION_REVOKED",
            "reconnect": false
          }
        }
      },
      "refetchOnReady": [
        "notifications",
        "approvals",
        "work",
        "model",
        "dict"
      ],
      "bye": {
        "SESSION_REVOKED": {
          "reconnect": false
        },
        "SESSION_EXPIRED": {
          "reconnect": false
        },
        "AUTH_REQUIRED": {
          "reconnect": false
        },
        "TOO_MANY": {
          "reconnect": false
        },
        "SHUTDOWN": {
          "reconnect": true
        }
      },
      "limits": {
        "heartbeatSec": 25,
        "retryMs": 3000,
        "sessionCheckSec": 60,
        "maxPerUser": 10,
        "replayMax": 200
      }
    }
  }
} as const;
