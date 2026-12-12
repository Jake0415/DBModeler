/**
 * 표준 사전 operation 설명 · 매개변수(T-P2-102) — 계약 조각 dict.openapi.json의 summary · description · parameters를 그대로 옮겼다.
 * 컨트롤러가 @ApiOperation · @ApiQuery · @ApiParam으로 쓴다. 조각과 같은지는 test/dict/dict-contract.test.ts가 대조한다.
 */
export const DICT_OPS = {
  "search": {
    "summary": "사전 통합 검색(SC-10) — 단어 · 도메인 · 용어 · 엔터티 용어 · 코드",
    "description": "정렬 — 빈 검색 = 이름 · 종류 · id 오름차순, 검색어가 있으면 순위(금칙어로 맞음 0 → 이름 · 영문약어 정확 1 → 앞부분 2 → 부분 3) · 이름 길이 · 이름 · id 오름차순(목업 dictionary.html 292 ~ 293줄, D-032). 쪽(page)은 OFFSET — 빈 검색은 1만 건까지, 그 뒤는 앞 응답의 nextCursor(키셋 — 이름 · 종류 · id, 표마다 id가 따로라 종류까지 넣어 전역 유일). 검색어가 있으면 순위를 cursor에 담지 못해 page로만 넘긴다: nextCursor는 늘 null, 총건수 상한(1,000건) 뒤 쪽은 빈 목록, 검색어와 cursor를 함께 주면 400 VALIDATION_FORMAT(field cursor). 2쪽 이상(page ≥ 2)과 cursor를 함께 주면 400 VALIDATION_FORMAT(field cursor — page = 1 · 생략은 cursor와 함께 줄 수 있다), 깨진 cursor는 400 VALIDATION_MALFORMED. total은 검색어가 있으면 1,000건까지만 세고 넘으면 totalCapped = true(화면: ‘1,000건 이상 — 더 입력하세요’), 빈 검색(전체)은 정확한 건수.",
    "params": {
      "q": {
        "name": "q",
        "required": false,
        "description": "검색어 — 앞뒤 공백을 지우고 NFC로 맞춘 뒤 100자까지(넘으면 VALIDATION_FORMAT field q). 비우면 전체. 찾는 열(@neodb/rules planSearch · SEARCH_COLUMNS_RULE, 목업 dictionary.html match1 · match): 이름 · 영문약어(대문자로 비교) · 초성(초성만 입력했을 때) — 색인 3열, 그리고 3글자 이상일 때만 영문명 · 설명 · 이음동의어 · 금칙어(DB 생성 열 search_extra 하나 — 공백을 지워 이은 값, trigram 색인, D-030). 2글자 이하는 이름 · 영문약어 앞부분 일치만(초성 2자는 초성 앞부분 일치). 여러 단어(공백으로 나눔, 앞 5단어까지 — 넘는 단어는 버림(F-302, 화면은 ‘앞 5단어로 찾았습니다’ 안내)) = 붙여 쓴 검색어(‘고객 번호’ → 고객번호)로 맞거나, 단어마다 모두 맞아야 함(AND — 단어 하나는 한 열 안에서). 단어마다 비교는 3글자 이상 단어가 하나라도 있으면 모든 단어를 부분 일치, 모두 2글자 이하면 단어마다 앞부분 일치. 이름 · 약어 · 영문 · 설명 · 이음동의어 · 금칙어 부분 일치는 대소문자를 가리지 않는다.",
        "schema": {
          "type": "string",
          "maxLength": 100
        }
      },
      "kind": {
        "name": "kind",
        "required": false,
        "description": "종류 필터(모르는 값 = VALIDATION_FORMAT field kind)",
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "word",
            "domain",
            "term",
            "entity-term",
            "code"
          ],
          "default": "all"
        }
      },
      "src": {
        "name": "src",
        "required": false,
        "description": "출처 필터 — 공통 · 기관(모르는 값 = VALIDATION_FORMAT field src)",
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "common",
            "org"
          ],
          "default": "all"
        }
      },
      "match": {
        "name": "match",
        "required": false,
        "description": "일치 방식(D-085) — auto(기본) = 붙여 쓴 검색어 2글자 이하 앞부분 · 3글자 이상 부분 일치(목업 dictionary.html isShort, 사전 화면). contains = 길이와 상관없이 이름 · 영문약어(대문자로 비교) 포함 일치만 — 초성 · 영문 · 설명 · 이음동의어 · 금칙어(search_extra)는 보지 않고 금칙어 순위(0)도 없다(목업 model.html 217 사전 탭). name = 길이와 상관없이 이름 포함 일치만(약어 · 초성 · search_extra 없음, 순위 이름 정확 → 앞부분 → 포함 — 목업 model.html 1659 속성 이름 자동완성 · 1660 비슷한 용어, TPG6F24-02). 모르는 값 = VALIDATION_FORMAT field match. 빈 값(match=)은 생략과 다르다 — VALIDATION_FORMAT field match(F-766, 생략만 기본값 auto · @neodb/rules parseSearchFilters) list(T-P4-001 · F-1262 — 공통 행정표준코드 목록 std-common.html) = 목록 표준 L-2 ‘name’ 갈래(목업 app.js listMatch · @neodb/rules listMatchName) — 칸 = 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어, 단어마다 한 칸 안에서(초성만이면 칸의 초성 · 한 단어 2글자 이하면 코드명 · 영문 앞부분 · 그 밖은 포함 — 칸의 띄어쓰기 무시), 여러 단어 AND(붙여 쓴 검색어로도 맞음), 금칙어 순위 없음. 서버 계획은 목록 전체(planSearch mode all · 검색어는 계획의 list.q에 남음)를 읽고, **칸별 일치를 총건수 계산 · 쪽 나누기 전에** 건다(TP4001-01 — 거르지 않은 전체 목록 · 건수를 돌려주면 안 된다. BE T-P4-002의 구현 조건: total · items · page는 모두 거른 뒤의 값) — 총건수 상한 없음(total 정확 · totalCapped false · mode all · nextCursor null, 쪽은 page). 서버가 이 거르기를 구현하기 전에는 받지 않는다 — @neodb/rules parseSearchFilters는 두 번째 인자 { list: true }로 켜야 list를 통과시키고, 켜지 않으면 400 VALIDATION_FORMAT field match. kind=code · src=common이 아니면 400 VALIDATION_FORMAT field match(@neodb/rules parseSearchFilters).",
        "schema": {
          "type": "string",
          "enum": [
            "auto",
            "contains",
            "name",
            "list"
          ],
          "default": "auto"
        }
      },
      "st": {
        "name": "st",
        "required": false,
        "description": "상태 칩(목업 dictionary.html f-pop data-st · F-305, @neodb/rules parseSearchConditions) — pending = 신청 중(진행 중 신청이 걸린 항목 — 검색 항목 pending) · mine = 내 신청 중(pendingMine) · needFix = 보완 필요(내 신청 중 반려 표시가 걸린 항목) · retired = 사용 중지(status retired) · unused = 안 씀(유효인데 모델에서 쓰지 않음 — use 0). 비우면 전체. 모르는 값 = VALIDATION_FORMAT field st",
        "schema": {
          "type": "string",
          "enum": [
            "pending",
            "mine",
            "needFix",
            "retired",
            "unused"
          ]
        }
      },
      "dg": {
        "name": "dg",
        "required": false,
        "description": "도메인 그룹 id(dict.domain_groups.id — 목업 dg) — 그 그룹의 도메인 · 그 도메인을 쓰는 용어 · 코드. 비우면 전체. 꼴이 틀리면 VALIDATION_FORMAT field dg",
        "schema": {
          "type": "string",
          "maxLength": 64,
          "pattern": "^[!-~]+$"
        }
      },
      "fscope": {
        "name": "fscope",
        "required": false,
        "description": "적용 범위(목업 fscope · scopeOk, @neodb/rules scopeFilterMatches) — 시스템 코드 = 그 시스템 전용 + 기관 공통, only-sys = 시스템 전용만. 비우면 전체. 꼴이 틀리면 VALIDATION_FORMAT field fscope",
        "schema": {
          "type": "string",
          "maxLength": 64,
          "pattern": "^[!-~]+$"
        }
      },
      "fcha": {
        "name": "fcha",
        "required": false,
        "description": "제정 차수(목업 fcha · chaN, F-819 · BH-dictionary-219) — 제정차수 원문(enactRound) 앞의 숫자가 n인 항목(@neodb/rules enactRoundNo — 숫자가 없는 항목은 빠진다). 1 이상 정수가 아니면(빈 값 포함) VALIDATION_FORMAT field fcha",
        "schema": {
          "type": "integer",
          "minimum": 1
        }
      },
      "since": {
        "name": "since",
        "required": false,
        "description": "변경일 — 최근 7 · 30일 안에 바뀐 항목(updatedAt — 한국 날짜로 n일 전 0시부터, @neodb/rules dictChangeSince와 같은 셈). 비우면 전체. 그 밖의 값 = VALIDATION_FORMAT field since",
        "schema": {
          "type": "string",
          "enum": [
            "7",
            "30"
          ]
        }
      },
      "flen": {
        "name": "flen",
        "required": false,
        "description": "길이 범위 ‘하한-상한’(양끝 포함 — 목업 0-10 · 11-100 · 101-99999). 도메인 길이(용어 · 코드는 그 도메인의 길이) 기준, 길이 없는 항목은 빠진다. 하한 > 상한 · 꼴이 틀리면 VALIDATION_FORMAT field flen",
        "schema": {
          "type": "string",
          "pattern": "^(0|[1-9][0-9]{0,8})-(0|[1-9][0-9]{0,8})$"
        }
      },
      "fdom": {
        "name": "fdom",
        "required": false,
        "description": "도메인 연결(용어만 남는다 — 목업 fdom) — y = 용어의 도메인이 사전에 있음 · n = 없음. 비우면 전체. 그 밖의 값 = VALIDATION_FORMAT field fdom",
        "schema": {
          "type": "string",
          "enum": [
            "y",
            "n"
          ]
        }
      },
      "disc": {
        "name": "disc",
        "required": false,
        "description": "원본 폐기 항목 포함(목업 fdisc) — 1 = 포함, 0 · 생략 = 뺀다. 그 밖의 값 = VALIDATION_FORMAT field disc",
        "schema": {
          "type": "string",
          "enum": [
            "0",
            "1"
          ]
        }
      },
      "sort": {
        "name": "sort",
        "required": false,
        "description": "정렬 — rank(기본) = 검색 순위(검색어가 없으면 이름 · 종류 · id 순) · recent = 최근 변경 순(updatedAt 내림차순 · id — 목업 빈 검색 ‘최근 변경’ 8건, BH-dictionary-031 · 032: 화면은 sort=recent&src=org&limit=8). recent는 cursor를 쓰지 않는다(page로 — cursor와 함께면 VALIDATION_FORMAT field cursor). 모르는 값 = VALIDATION_FORMAT field sort",
        "schema": {
          "type": "string",
          "enum": [
            "rank",
            "recent"
          ],
          "default": "rank"
        }
      },
      "org": {
        "name": "org",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 100
        },
        "description": "소관기관(T-P4-001 · F-1262, BH-std-common-006 — 목업 std-common.html f-org) — 그 기관 코드만(dict.codes.org_name과 같음, 앞뒤 공백을 지우고 NFC). ‘-’ = 소관기관 표기 없는 코드만(목업 ‘(소관기관 표기 없음)’). 빈 값은 생략과 같다(전체). 100자를 넘으면 400 VALIDATION_FORMAT field org. kind=code · src=common 검색에만 — 다른 조합에 값을 주면 400 VALIDATION_FORMAT field org(@neodb/rules parseCommonCodeFilters)"
      },
      "part": {
        "name": "part",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "p",
            "f"
          ]
        },
        "description": "원문 칩(T-P4-001 · F-1262, BH-std-common-007 — 목업 f-part) — p = 원문이 코드값 일부만 싣는 코드(dict.codes.partial) · f = 전부 싣는 코드. 빈 값은 생략과 같다(전체). 그 밖의 값은 400 VALIDATION_FORMAT field part. kind=code · src=common 검색에만 — 다른 조합에 값을 주면 400 VALIDATION_FORMAT field part(@neodb/rules parseCommonCodeFilters)"
      },
      "page": {
        "name": "page",
        "required": false,
        "description": "쪽(1부터) — (page − 1) × limit + limit ≤ 10,000. 넘으면 VALIDATION_FORMAT field page(cursor로 넘긴다)",
        "schema": {
          "type": "integer",
          "minimum": 1,
          "default": 1
        }
      },
      "limit": {
        "name": "limit",
        "required": false,
        "description": "쪽 크기(밖이면 VALIDATION_FORMAT field limit)",
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 200,
          "default": 50
        }
      },
      "cursor": {
        "name": "cursor",
        "required": false,
        "description": "앞 쪽 응답의 nextCursor(키셋 — 정렬 키 이름 · 종류 · id). 첫 쪽은 비운다. 빈 검색에서만 쓴다(검색어와 함께 주면 400 VALIDATION_FORMAT field cursor — D-032)",
        "schema": {
          "type": "string",
          "maxLength": 1024
        }
      }
    }
  },
  "item": {
    "summary": "사전 항목 상세(PN-11) — 기본 칸 · 연관(단어 ↔ 용어 ↔ 도메인 · 코드)",
    "description": "kind가 종류 5개 밖이면 400 VALIDATION_FORMAT(field kind), 그 종류에 id가 없으면 404 NOT_FOUND. 사용처(usages) · 이력(history) · 진행 중 신청(pending)은 지금 빈 배열 자리 — usages = 모델 속성 색인 작업(P2 ④ attr_idx), history · pending = T-P2-201(변경 내역 · 항목 예약)이 채운다.",
    "params": {
      "kind": {
        "name": "kind",
        "required": true,
        "description": "항목 종류",
        "schema": {
          "type": "string",
          "enum": [
            "word",
            "domain",
            "term",
            "entity-term",
            "code"
          ]
        }
      },
      "id": {
        "name": "id",
        "required": true,
        "description": "항목 id(공통표준 = W-C0001 · T-C00001 · D-C001 · C-S001)",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        }
      }
    }
  },
  "editions": {
    "summary": "공통표준 판 목록 · 건수(SC-18 보기 — 새 판 올리기 dict.common은 P3)",
    "description": "판 이름 내림차순(최신 판이 먼저, current = true).",
    "params": {}
  }
} as const;
