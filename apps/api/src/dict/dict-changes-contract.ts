/**
 * 사전 신청 미리 검사 · 변경 내역 계약(T-P2-202b, D-036) — 계약 조각 packages/api-client/contract/fragments/dict-changes.openapi.json의
 * components.schemas(ApiError · DictKind 제외 — schemas.ts 공용 · dict 조각 것)와 operation summary · description · 매개변수($ref는 풀어서)를 그대로 옮겼다.
 * 조각과 같은지는 test/dict/dict-changes-contract.test.ts가 대조한다.
 */
export const DICT_CHANGES_SCHEMAS = {
  "DictCheckKind": {
    "type": "string",
    "enum": [
      "word",
      "domain",
      "term",
      "entity-term",
      "code",
      "class"
    ],
    "description": "사전 종류 + 도메인분류(class — 분류 신청 API는 P3, 판정은 같이)"
  },
  "DictCheckItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "kind",
      "name"
    ],
    "description": "@neodb/domain CheckItem — 변경 항목은 바뀐 뒤 값을 싣는다",
    "properties": {
      "key": {
        "type": "string",
        "minLength": 1,
        "maxLength": 64,
        "description": "요청 안 항목 키(결과 짝짓기 — 겹치면 400)"
      },
      "kind": {
        "$ref": "#/components/schemas/DictCheckKind"
      },
      "op": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire",
          "delete"
        ],
        "description": "비우면 id가 없을 때 추가"
      },
      "id": {
        "type": "string",
        "maxLength": 64,
        "description": "변경 · 미사용 · 삭제 대상 항목 ID"
      },
      "name": {
        "type": "string",
        "maxLength": 200,
        "description": "비어 있으면 결과에 ‘이름이 비어 있음’(막음) — 400이 아니다"
      },
      "abbr": {
        "type": "string",
        "maxLength": 200
      },
      "eng": {
        "type": "string",
        "maxLength": 200
      },
      "desc": {
        "type": "string",
        "maxLength": 4000
      },
      "dom": {
        "type": "string",
        "maxLength": 100,
        "description": "용어 · 코드: 도메인 이름"
      },
      "isFormat": {
        "type": "boolean",
        "description": "단어: 형식단어"
      },
      "cls": {
        "type": "string",
        "maxLength": 100,
        "description": "단어: 연결 도메인분류 이름"
      },
      "syn": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "type": "string",
          "maxLength": 100
        }
      },
      "forbid": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "type": "string",
          "maxLength": 100
        }
      },
      "scope": {
        "type": "string",
        "maxLength": 64,
        "description": "도메인: 적용 시스템 코드(비우면 공통)"
      },
      "dg": {
        "type": "string",
        "maxLength": 100,
        "description": "도메인: 도메인 그룹 이름"
      },
      "fw": {
        "type": "string",
        "maxLength": 100,
        "description": "도메인분류: 연결 형식단어"
      },
      "group": {
        "type": "string",
        "maxLength": 64,
        "description": "도메인분류: 도메인 그룹 id"
      },
      "privacyKind": {
        "type": "string",
        "enum": [
          "none",
          "general",
          "unique",
          "sensitive"
        ],
        "description": "도메인: 개인정보 구분(T-P3-801 · D-111) — 변경은 바뀐 뒤 값. 고유식별 · 민감인데 encrypted가 참이 아니면 검수 기준의 등급으로 알린다(f = security, rule = privacy.enc). 없으면 검사하지 않는다"
      },
      "encrypted": {
        "type": "boolean",
        "description": "도메인: 암호화 여부"
      },
      "vals": {
        "type": "array",
        "maxItems": 1000,
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "v",
            "nm"
          ],
          "properties": {
            "v": {
              "type": "string",
              "maxLength": 100
            },
            "nm": {
              "type": "string",
              "maxLength": 200
            },
            "parent": {
              "type": [
                "string",
                "null"
              ],
              "maxLength": 100,
              "description": "상위 코드값"
            }
          }
        }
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
        "description": "코드: 도메인이 없을 때의 자체 규격 타입 — 변경은 바뀐 뒤 값"
      },
      "ownLength": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "maximum": 4000,
        "description": "코드: 자체 규격 길이"
      },
      "dataType": {
        "type": "string",
        "maxLength": 30,
        "description": "도메인: 데이터 타입 — 변경은 바뀐 뒤 값(생략하면 지금 값). 같이 낸 코드의 코드값을 이 규격으로 검사한다"
      },
      "length": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "description": "도메인: 길이(dataType과 같은 쓰임)"
      },
      "allowed": {
        "type": "string",
        "maxLength": 4000,
        "description": "도메인: 허용값(dataType과 같은 쓰임)"
      },
      "codeScope": {
        "type": "string",
        "enum": [
          "common",
          "system"
        ],
        "description": "적용 범위 — 다섯 종류 모두(단어 · 도메인 · 용어 · 엔터티 용어 · 코드, F-693 · F-801). 신규는 비우면 기관 공통. 판정 = @neodb/rules finalDictScope → dictScopeProblems(신청 · 반영 같은 함수): 공통인데 sys가 있거나(F-414) 시스템인데 sys가 없으면 막음"
      },
      "sys": {
        "type": "string",
        "maxLength": 64,
        "description": "대상 시스템 코드 — 다섯 종류 모두(codeScope system이면 필수, common이면 비움 — 어기면 결과에 막음)"
      },
      "chg": {
        "type": "array",
        "maxItems": 50,
        "items": {
          "type": "string",
          "maxLength": 64
        },
        "description": "바뀐 칸(F-409 — 변경 항목만, 신청 값 키: name · abbr · eng · description · synonyms · forbidden · dom · parts · scope · targetSystem · isFormat · group · fw 등). 주면 원본 대비 새 위반만 막음으로 본다(신청 검사와 같은 기준 — 분류(class) 변경도). 비우면 전체 검사. 선택 칸(T-P3-007)"
      }
    }
  },
  "DictCheckRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "minItems": 1,
        "maxItems": 500,
        "items": {
          "$ref": "#/components/schemas/DictCheckItem"
        }
      },
      "docId": {
        "type": "string",
        "maxLength": 64,
        "description": "이 신청 문서의 항목은 결재 중 항목에서 뺀다(내 신청을 고쳐 다시 검사할 때). 볼 수 없는 문서면 무시(정보 노출 없음)"
      }
    }
  },
  "DictCheckProblem": {
    "type": "object",
    "required": [
      "f",
      "msg",
      "lvl"
    ],
    "description": "@neodb/domain CheckProblem — 목업 checkItem 출력과 같은 모양",
    "properties": {
      "f": {
        "type": "string",
        "description": "칸 — name · abbr · dom · syn · fmt · vals · scope · dg · fw · group"
      },
      "msg": {
        "type": "string",
        "description": "목업과 같은 문구(필드 규칙은 끝에 ‘(검수 기준 vN)’). 결재 중 문서의 신청번호는 검사하는 사람이 볼 수 있는 문서(canUserSeeDoc)일 때만 — 볼 수 없으면 ‘같은 이름으로 다른 신청이 진행 중입니다’(번호 · 신청자 · 단계 없음)"
      },
      "lvl": {
        "type": "string",
        "enum": [
          "block",
          "warn"
        ],
        "description": "막음(제출 불가) · 경고(사유와 함께 제출)"
      },
      "rule": {
        "type": "string",
        "description": "규칙 id — 예 word.abbr.max · naming.compose"
      },
      "k": {
        "type": "string"
      },
      "field": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "description": "검수 기준 판"
      }
    }
  },
  "DictCheckResult": {
    "type": "object",
    "required": [
      "policyVer",
      "blocking",
      "results"
    ],
    "properties": {
      "policyVer": {
        "type": "integer",
        "description": "판정에 쓴 검수 기준 판"
      },
      "blocking": {
        "type": "boolean",
        "description": "막는 문제가 하나라도 있는가(@neodb/rules hasBlocking)"
      },
      "results": {
        "type": "array",
        "items": {
          "type": "object",
          "required": [
            "key",
            "problems"
          ],
          "properties": {
            "key": {
              "type": "string"
            },
            "problems": {
              "type": "array",
              "items": {
                "$ref": "#/components/schemas/DictCheckProblem"
              }
            },
            "decomp": {
              "oneOf": [
                {
                  "$ref": "#/components/schemas/DictDecomp"
                },
                {
                  "type": "null"
                }
              ],
              "description": "분해 결과(F-373 — 용어 · 엔터티 약어 자동 채움 MD-06 · 07 · ST-R05). 용어 · 엔터티 용어만, 그 밖은 null(@neodb/rules decompSummary — 같은 묶음 단어 포함, naming.compose와 같은 결합 약어). 선택 칸(T-P3-007)"
            }
          }
        }
      }
    }
  },
  "DictChangeField": {
    "type": "object",
    "required": [
      "field",
      "label",
      "before",
      "after"
    ],
    "properties": {
      "field": {
        "type": "string"
      },
      "label": {
        "type": "string"
      },
      "before": {
        "type": "string",
        "description": "빈 값은 빈 문자열(화면 ‘(빈 값)’)"
      },
      "after": {
        "type": "string"
      }
    }
  },
  "DictChange": {
    "type": "object",
    "required": [
      "at",
      "item",
      "itemId",
      "kind",
      "act",
      "origin",
      "ver",
      "fields",
      "docId",
      "req",
      "reqName",
      "by",
      "byName",
      "pub"
    ],
    "properties": {
      "use": {
        "type": "integer",
        "minimum": 0,
        "description": "모델 사용처 수 — 호출자가 볼 수 있는 시스템만(DictSearchItem.use와 같은 규칙)"
      },
      "at": {
        "type": "string",
        "format": "date-time",
        "description": "반영 시각(문서 done_at)"
      },
      "item": {
        "type": "string",
        "description": "항목 이름(반영 뒤)"
      },
      "itemId": {
        "type": [
          "string",
          "null"
        ],
        "description": "항목 ID(추가는 반영 때 정해진 ID — after.id)"
      },
      "kind": {
        "$ref": "#/components/schemas/ApprovalItemKind"
      },
      "act": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire",
          "delete"
        ]
      },
      "origin": {
        "type": "string",
        "enum": [
          "approved",
          "direct"
        ],
        "description": "반영 구분 — 사용자 변경 승인 · 데이터 보완"
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ],
        "description": "반영 뒤 항목 버전(after.ver, 없으면 추가 1 · 그 밖 기대 버전 + 1)"
      },
      "fields": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictChangeField"
        }
      },
      "docId": {
        "type": "string",
        "description": "신청번호"
      },
      "req": {
        "type": "string",
        "description": "신청자 ID"
      },
      "reqName": {
        "type": [
          "string",
          "null"
        ]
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
      "pub": {
        "type": [
          "integer",
          "null"
        ],
        "description": "실린 공표 차수 — 공표 기록(P3) 전까지 null(미공표)"
      },
      "docVisible": {
        "type": "boolean",
        "description": "(선택 · T-P3-004 · F-437) 호출자가 그 결재 문서(docId)를 열람할 수 있는가(@neodb/rules canUserSeeDoc). false면 신청번호만 보이고 링크하지 않는다(번호는 사전 변경 내역 공개 범위 — F-437 판정 ‘번호만 허용’)"
      }
    }
  },
  "DictChangePage": {
    "type": "object",
    "required": [
      "items",
      "total",
      "base",
      "since"
    ],
    "properties": {
      "publishRows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictChangePublishRow"
        },
        "description": "이 쪽의 공표 행 — items(변경)와 합쳐 시각 순으로 그린다. total · base · 쪽 나누기는 공표 행도 한 줄로 센다(@neodb/db listDictChanges). act=publish면 items는 비고 이것만 온다"
      },
      "page": {
        "type": "integer",
        "minimum": 1,
        "description": "이 응답의 쪽 — 쿼리 pub을 주면 그 공표 행이 있는 쪽(@neodb/db dictChangePublishOffset)"
      },
      "focus": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "round",
              "at",
              "by",
              "changes",
              "inList"
            ],
            "properties": {
              "round": {
                "type": "integer",
                "minimum": 1
              },
              "at": {
                "type": "string",
                "format": "date-time"
              },
              "by": {
                "$ref": "#/components/schemas/Person"
              },
              "changes": {
                "type": "integer",
                "minimum": 0
              },
              "inList": {
                "type": "boolean",
                "description": "공표 행이 지금 조건의 목록에 있는가"
              }
            }
          },
          {
            "type": "null"
          }
        ],
        "description": "쿼리 pub(정수 1 이상 — 새 매개변수, BH-dict-history-021)의 차수. 그런 차수가 없거나 pub이 없으면 null"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictChange"
        }
      },
      "total": {
        "type": "integer",
        "description": "필터(검색어 · 종류)까지 적용한 건수"
      },
      "base": {
        "type": "integer",
        "description": "기간만 적용한 건수"
      },
      "since": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time",
        "description": "기간 시작(null = 제한 없음)"
      }
    }
  },
  "DictDecomp": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "parts",
      "abbr",
      "unknown",
      "sus"
    ],
    "description": "이름 분해 요약(@neodb/rules DecompSummary)",
    "properties": {
      "parts": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "w",
            "abbr",
            "ok"
          ],
          "properties": {
            "w": {
              "type": "string",
              "description": "단어"
            },
            "abbr": {
              "type": "string",
              "description": "단어 약어"
            },
            "ok": {
              "type": "boolean",
              "description": "승인된 단어인가(false = 신청 · 같은 묶음의 단어)"
            }
          }
        }
      },
      "abbr": {
        "type": "string",
        "description": "결합 약어(구분자 = 검수 기준 naming.sep, 엔터티 용어는 분류어 접미 포함 — 모르는 조각은 ?)"
      },
      "unknown": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "사전 · 신청 · 묶음 어디에도 없는 글자 묶음"
      },
      "sus": {
        "type": "boolean",
        "description": "1음절 분해 의심"
      }
    }
  }
} as const;

export const DICT_CHANGES_OPS = {
  "dictionaryCheckItems": {
    "summary": "사전 신청 미리 검사 — 바구니 · 직접 등록 표 · 신청 폼 행들을 서버 사전 기준으로 검사(막음 · 경고)",
    "description": "화면(204)이 행을 고칠 때 · 제출 전에 부른다. 서버가 DB에서 검사 ctx를 채우고(@neodb/rules CheckCtxInput — 단어 전부 · 요청 항목 이름과 같은 이름의 항목 · 도메인 전부 · 도메인분류 · 그룹 · 데이터 타입 · 결재 진행 중(da · biz · final) 사전 문서의 반려되지 않은 항목(docId 문서는 뺀다) · 검수 기준(저장 표 P4 전까지 defaultCheckPolicy())) checkItems로 판정한다: 항목마다 나머지 요청 항목이 바구니(ctx.batch), 변경 · 미사용 · 삭제 항목은 자기 자신(id)을 비교에서 뺀다(ctx.self). 읽기만 한다 — 문서 · 예약 · 감사 기록을 만들지 않고 Idempotency-Key도 받지 않는다(같은 요청은 같은 답). 신청(approvalsCreate)과 최종 반영(203)은 같은 규칙으로 서버에서 다시 검사한다 — 이 응답은 화면 안내용이고 막는 판정의 근거가 아니다. 기존 검색 API(dictionarySearchItems)로 대신하지 않는 이유: 쪽 단위 앞부분 · 부분 일치 검색이라 분해(모든 단어 — 가장 긴 단어부터)와 약어 겹침 · 금칙어 · 이음동의어 판정에 필요한 단어 전부를 한 번에 주지 못하고, 결재 중 신규 항목(appr — 신청자 · 결재선만 열람)은 검색에 나오지 않는다. 결재 중 문서 정보는 열람 판정을 거친다(TP2201b-01 — 202 pendingForItem과 같은 기준): 서버는 결재 중 항목마다 canUserSeeDoc(검사하는 사람, 문서)을 보고, 볼 수 있는 문서만 신청번호를 ctx.open[].doc에 넣는다 — 문구 ‘REQ-…에서 같은 이름을 신청 중’. 볼 수 없는 문서는 doc null — 겹침 판정(막음)은 그대로이고 문구는 번호 없이 ‘같은 이름으로 다른 신청이 진행 중입니다’, 신청자 · 단계 등 그 문서에서 나온 다른 정보도 응답에 넣지 않는다. 신청 권한(dict.request)이 없는 계정은 403 — 화면은 신청 진입점 자체를 숨긴다(29-rbac-r2 F-40).",
    "params": {}
  },
  "dictionaryListChanges": {
    "summary": "표준 사전 변경 내역(SC-16) — 반영된 추가 · 변경 · 사용 중지 · 삭제, 최근 순",
    "description": "원천 = appr.doc_items(status applied · before/after) + appr.documents(type dict · step done · done_at · req · id) — 새 표 없음(dict.changes는 P3). 한 줄 = 반영된 항목 하나. 정렬은 목업과 같이 최근 순 고정(반영 시각 · 신청번호 · 항목 순서 내림차순) — 정렬 매개변수 없음. 처리자(by) = 그 문서의 마지막 승인자(직접 반영이면 수행자). 반영 구분(origin): approved = 사용자 변경 승인(결재를 거친 신청 — 직접 등록 표 · 바구니 · 엑셀 모두), direct = 데이터 보완(결재 없이 바로 반영한 변경 — key가 dict-direct:로 시작하는 자기 결재 즉시 끝낸 문서, @neodb/domain DICT_DIRECT_KEY_PREFIX 설명의 기록 방식). 칸별 전후(fields)는 before/after에서 @neodb/rules dictChangeFields로(추가는 빈 목록). 공표(T-P3-201): pub 칸 = 실린 차수(null = 미공표), per=pub = 아직 공표하지 않은 변경만, 공표 행은 publishRows(items와 합쳐 시각 순 — pos), act=publish면 publishRows만. 쿼리 pub=<차수>면 그 공표 행이 있는 쪽을 준다(page · focus). 쪽 넘김은 05-api-contract §1 커서 규칙의 예외(TP2201b-02 · 조정자 판정): 목업 dict-history.html이 쪽 번호 방식이라 page · limit — 최대 page × limit 10,000건, 넘으면 400 VALIDATION_FORMAT(field page — 기간 · 검색으로 좁히라는 안내, @neodb/rules parseDictChangeQuery). 커서 방식은 P6. total = 필터(검색어 · 종류)까지 적용한 건수, base = 기간만 적용한 건수(목업 ‘base건 중 R건’). 신청번호를 눌러 여는 결재 문서 상세는 approvalsGet 열람 판정(canUserSeeDoc)을 따로 따른다. 내려받기(CSV · 감사 기록) · 영구 삭제 로그는 이 operation 밖(P3). 권한 dict.view(PERMS 역할 * · 범위 org — 로그인한 모든 계정, 조회만 계정 포함) — 403은 임시 비밀번호 변경 전용 세션뿐(dict 조각과 같음).",
    "params": {
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 100
        },
        "description": "검색어(100자까지) — 목록 표준 L-2(목업 listMatch, TP2201b-03): NFC · 전각 영숫자 · 전각 공백 → 반각 · 소문자 · 연속 공백 하나로 맞춘 뒤 공백으로 나눈 낱말마다 한 칸 안에서 부분 일치(칸의 공백을 지운 값도), 모든 낱말 AND. 낱말이 둘 이상이면 붙여 쓴 낱말(‘고객 번호’ → 고객번호)이 한 칸에 맞아도 일치. 칸 = 표시 이름(반영 뒤 — 이름이 바뀐 행은 새 이름) · 신청 때 이름 · 영문약어 · 항목 ID · 신청번호 · 처리자 ID · 처리자 이름. % _ 는 글자 그대로"
      },
      "act": {
        "name": "act",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "add",
            "change",
            "retire",
            "publish"
          ],
          "default": "all"
        },
        "description": "변경 종류 칩 — 전체 · 추가 · 변경 · 사용 중지 · 공표(삭제는 전체에만 — 목업 칩과 같음)"
      },
      "per": {
        "name": "per",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "7",
            "30",
            "pub",
            "all"
          ],
          "default": "30"
        },
        "description": "기간 — 최근 7일 · 최근 30일(기본) · 직전 공표 이후 · 전체 기간. N일 = 한국 날짜로 N일 전 0시부터(@neodb/rules dictChangeSince)"
      },
      "pub": {
        "name": "pub",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "공표 차수 — 그 공표 행이 있는 쪽을 준다(page 대신). 응답 focus에 그 차수의 정보"
      },
      "page": {
        "name": "page",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "default": 1
        },
        "description": "쪽(1부터) — (page − 1) × limit + limit ≤ 10,000"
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
    }
  }
} as const;
