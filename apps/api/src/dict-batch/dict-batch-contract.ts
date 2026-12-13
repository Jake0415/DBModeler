/**
 * dict-batch 계약(T-P3-103) — 계약 조각 packages/api-client/contract/fragments/dict-batch.openapi.json(T-P3-101)의 components.schemas(ApiError 제외 — schemas.ts 공용, HeaderColumn 제외 — model-imports 조각과 설명만 다른 같은 모양) ·
 * operation summary · description · 매개변수($ref는 풀어서, 행위자 헤더는 문서가 붙인다)를 그대로 옮겼다. 조각과 같은지는 test/dict-batch/dict-batch-contract.test.ts가 대조한다.
 */
export const DICT_BATCH_SCHEMAS = {
  "DictBatchKind": {
    "type": "string",
    "enum": [
      "word",
      "domain",
      "term",
      "code"
    ],
    "description": "domain DICT_BATCH_KINDS — 단어 · 도메인 · 용어 · 코드값(엔터티 용어는 대상 아님)"
  },
  "DictBatchMode": {
    "type": "string",
    "enum": [
      "roundtrip",
      "init"
    ],
    "description": "roundtrip = 편집용 파일 → 차이 비교(기본) · init = 초기 적재(기관 사전이 빈 상태 — 신규만)"
  },
  "DictBatchStatus": {
    "type": "string",
    "enum": [
      "reading",
      "ready",
      "failed",
      "submitted",
      "discarded"
    ],
    "description": "저장 상태(domain DICT_BATCH_STATUSES)"
  },
  "DictBatchState": {
    "type": "string",
    "enum": [
      "검증 중",
      "임시 저장",
      "취소",
      "신청됨",
      "반영됨",
      "보완"
    ],
    "description": "화면 상태 — domain dictBatchState(마지막 연결 문서가 이긴다, 목업 batchState). 보완 = 반려·회수 — 보완 필요"
  },
  "DictRowState": {
    "type": "string",
    "enum": [
      "new",
      "chg",
      "same",
      "waitSame",
      "waitDiff",
      "conflict",
      "pick",
      "pre",
      "err",
      "missing"
    ],
    "description": "행 분류(domain DICT_ROW_STATES · 라벨 · 색은 DICT_ROW_STATE_META)"
  },
  "DictRowChoice": {
    "type": "string",
    "enum": [
      "keep",
      "file",
      "unuse"
    ],
    "description": "conflict: keep(현재 값 유지, 기본) · file(파일 값으로 변경 신청) / missing: unuse(미사용 신청 — unuseWhy 필요)"
  },
  "DictBatchCounts": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "new",
      "chg",
      "same",
      "waitSame",
      "waitDiff",
      "conflict",
      "pick",
      "pre",
      "err",
      "missing"
    ],
    "properties": {
      "new": {
        "type": "integer",
        "minimum": 0
      },
      "chg": {
        "type": "integer",
        "minimum": 0
      },
      "same": {
        "type": "integer",
        "minimum": 0
      },
      "waitSame": {
        "type": "integer",
        "minimum": 0
      },
      "waitDiff": {
        "type": "integer",
        "minimum": 0
      },
      "conflict": {
        "type": "integer",
        "minimum": 0
      },
      "pick": {
        "type": "integer",
        "minimum": 0
      },
      "pre": {
        "type": "integer",
        "minimum": 0
      },
      "err": {
        "type": "integer",
        "minimum": 0
      },
      "missing": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DictBatchDocSub": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "new",
      "chg",
      "pick",
      "conflict",
      "unuse",
      "hold",
      "ex"
    ],
    "properties": {
      "new": {
        "type": "integer",
        "minimum": 0
      },
      "chg": {
        "type": "integer",
        "minimum": 0
      },
      "pick": {
        "type": "integer",
        "minimum": 0
      },
      "conflict": {
        "type": "integer",
        "minimum": 0
      },
      "unuse": {
        "type": "integer",
        "minimum": 0
      },
      "hold": {
        "type": "integer",
        "minimum": 0
      },
      "ex": {
        "type": "integer",
        "minimum": 0
      }
    },
    "description": "domain DictBatchDocSub · rules dictBatchDocSub — 결과 화면 · 결재 문서 · 알림이 같은 값"
  },
  "DictBatchDoc": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "step",
      "title",
      "part",
      "n",
      "sub"
    ],
    "description": "이 묶음에서 만든 결재 문서(appr.documents.batch_id) — 오래된 것부터",
    "properties": {
      "id": {
        "type": "string"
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
      },
      "title": {
        "type": "string"
      },
      "part": {
        "type": "integer",
        "minimum": 0
      },
      "n": {
        "type": "integer",
        "minimum": 0,
        "description": "신청 행 수(제목의 n건) — 결재 항목 수는 doc_items(코드값은 코드 그룹 수)"
      },
      "sub": {
        "$ref": "#/components/schemas/DictBatchDocSub"
      }
    }
  },
  "DictBatchUpload": {
    "type": "object",
    "required": [
      "file",
      "kind"
    ],
    "additionalProperties": false,
    "properties": {
      "file": {
        "type": "string",
        "format": "binary",
        "description": ".xlsx · .xls · .csv(UTF-8 · CP949 자동 판별), 20971520바이트(20MB) 이하"
      },
      "kind": {
        "$ref": "#/components/schemas/DictBatchKind"
      },
      "mode": {
        "$ref": "#/components/schemas/DictBatchMode"
      },
      "baselineId": {
        "type": "string",
        "pattern": "^BL-\\d{8}-\\d{4}(-[0-9a-z]{1,8})?$",
        "description": "편집용 파일의 기준본 ID(숨김 열 _bl과 같음 — 비우면 파일 안 값을 서명 확인 뒤 쓴다)"
      }
    }
  },
  "DictBatch": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "no",
      "kind",
      "mode",
      "status",
      "state",
      "by",
      "byName",
      "createdAt",
      "updatedAt",
      "expiresAt",
      "submittedAt",
      "rowsTotal",
      "rowsDone",
      "progress",
      "counts",
      "holdLeft",
      "errorCode",
      "errorMsg",
      "rev",
      "fixRev",
      "lastStep",
      "fileName",
      "fileSha256",
      "fileBytes",
      "fileType",
      "encoding",
      "baselineId",
      "checkVer",
      "dictRev",
      "parentId",
      "holdNext",
      "basketN",
      "roundTripAt",
      "docs"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "no": {
        "type": "string",
        "pattern": "^UP-\\d{4}-\\d{4,}$"
      },
      "kind": {
        "$ref": "#/components/schemas/DictBatchKind"
      },
      "mode": {
        "$ref": "#/components/schemas/DictBatchMode"
      },
      "status": {
        "$ref": "#/components/schemas/DictBatchStatus"
      },
      "state": {
        "$ref": "#/components/schemas/DictBatchState"
      },
      "by": {
        "type": "string"
      },
      "byName": {
        "type": "string"
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "updatedAt": {
        "type": "string",
        "format": "date-time"
      },
      "expiresAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "submittedAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "rowsTotal": {
        "type": "integer",
        "minimum": 0,
        "maximum": 100000
      },
      "rowsDone": {
        "type": "integer",
        "minimum": 0
      },
      "progress": {
        "type": "integer",
        "minimum": 0,
        "maximum": 100,
        "description": "domain dictBatchProgress(rowsDone, rowsTotal)"
      },
      "counts": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictBatchCounts"
          },
          {
            "type": "null"
          }
        ]
      },
      "holdLeft": {
        "type": "integer",
        "minimum": 0,
        "description": "domain dictBatchHoldLeft — ‘보류 n 남음’"
      },
      "errorCode": {
        "type": [
          "string",
          "null"
        ],
        "description": "failed 이유 — IMPORT_ISSUE_CODES(FILE_* · HEADER_MISSING · CSV_ENCODING_BROKEN · FILE_TOO_MANY_ROWS)"
      },
      "errorMsg": {
        "type": [
          "string",
          "null"
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "fixRev": {
        "type": "integer",
        "minimum": 0
      },
      "lastStep": {
        "type": "integer",
        "minimum": 1,
        "maximum": 6
      },
      "fileName": {
        "type": "string"
      },
      "fileSha256": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      },
      "fileBytes": {
        "type": "integer",
        "minimum": 0
      },
      "fileType": {
        "type": "string",
        "enum": [
          "xlsx",
          "xls",
          "csv"
        ]
      },
      "encoding": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "utf8",
          "utf8bom",
          "cp949",
          null
        ]
      },
      "baselineId": {
        "type": [
          "string",
          "null"
        ]
      },
      "checkVer": {
        "type": "integer",
        "minimum": 0
      },
      "dictRev": {
        "type": "integer",
        "minimum": 0
      },
      "parentId": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid",
        "description": "보류 행 다시 검증으로 만든 묶음이면 원래 묶음"
      },
      "holdNext": {
        "type": [
          "string",
          "null"
        ],
        "format": "uuid"
      },
      "basketN": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "roundTripAt": {
        "type": [
          "string",
          "null"
        ],
        "format": "date-time"
      },
      "docs": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictBatchDoc"
        }
      },
      "stale": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictBatchStale"
          },
          {
            "type": "null"
          }
        ],
        "description": "선택 칸(T-P3-045 · BH-uploads-011) — 목록(dictBatchesList) 항목에만 싣는다. 재검증 필요(검증 뒤 검수 기준 · 사전이 바뀜), 상세 stale과 같은 판정 · 아니면 null"
      },
      "holdResult": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "ready",
          "waiting"
        ],
        "properties": {
          "ready": {
            "type": "integer",
            "minimum": 0
          },
          "waiting": {
            "type": "integer",
            "minimum": 0
          }
        },
        "description": "선택 칸(T-P3-045 · BH-uploads-027) — 보류 행 다시 검증(dictBatchesRevalidate holds = true)의 202에만 싣는다. ready = 지금 신청할 수 있는 보류 행 수, waiting = 아직 앞선 신청을 기다리는 행 수"
      },
      "baseline": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictBaseline"
          },
          {
            "type": "null"
          }
        ],
        "description": "이 묶음이 고정한 기준본(baselineId의 기록 — 배너 ‘기준본 {id} — 이 묶음이 고정한 편집용 파일 기준입니다({scopeLabel})’). 초기 적재 · 기준본 없음은 null. 선택 칸(T-P4-001 · F-1271)"
      },
      "outOfScope": {
        "type": "integer",
        "minimum": 0,
        "description": "기준본 범위 밖 행 수(applyScope — BH-excel-import-052 · 목업 excel-import 498줄): 좁힌 기준본(baseline.narrowed)에서 항목 ID가 기준본 항목(dict_baseline_items)에 없는 파일 행(@neodb/domain isOutsideBaseline — 항목 ID 없는 새 행은 늘 범위 안). 이 행들은 비교 · 신청에서 뺀다 — 행 목록(dictBatchesListRows) · 집계(counts) · 신청(plan · submit)에 없고, 보정본 파일(files/fixed)에만 상태 ‘기준본 범위 밖 — 비교·신청 안 함’으로 남는다. ‘파일에서 빠짐’(missing) 판정은 기준본 항목 안에서만. 화면 안내 ‘기준본 {id} 범위({scopeLabel}) 밖 n행은 비교·신청에서 뺐습니다’(@neodb/domain dictBaselineOutNote) — 0이면 안내 없음. 선택 칸(T-P4-001 · F-1271)"
      }
    }
  },
  "HeaderMap": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "columns",
      "missing",
      "req",
      "legacy"
    ],
    "properties": {
      "columns": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/HeaderColumn"
        }
      },
      "missing": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "req": {
        "type": "string",
        "pattern": "^\\d+/\\d+$"
      },
      "legacy": {
        "type": "boolean"
      }
    }
  },
  "DictBatchStale": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "what",
      "msg"
    ],
    "properties": {
      "what": {
        "type": "string",
        "enum": [
          "policy",
          "dict"
        ]
      },
      "msg": {
        "type": "string"
      }
    },
    "description": "domain dictBatchStale — 검증 뒤 검수 기준 · 사전이 바뀜(다시 검증 배너)"
  },
  "DictBatchDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "batch",
      "headerMap",
      "stale"
    ],
    "properties": {
      "batch": {
        "$ref": "#/components/schemas/DictBatch"
      },
      "headerMap": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/HeaderMap"
          },
          {
            "type": "null"
          }
        ]
      },
      "stale": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictBatchStale"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "DictBatchPage": {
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
          "$ref": "#/components/schemas/DictBatch"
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
  "DictRowValues": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string"
      },
      "eng": {
        "type": "string"
      },
      "dom": {
        "type": "string"
      },
      "dg": {
        "type": "string"
      },
      "type": {
        "type": "string"
      },
      "len": {
        "type": "string"
      },
      "scale": {
        "type": "string"
      },
      "desc": {
        "type": "string"
      },
      "grp": {
        "type": "string"
      },
      "v": {
        "type": "string"
      },
      "nm": {
        "type": "string"
      },
      "ord": {
        "type": "string"
      }
    },
    "description": "domain DICT_ROW_FIELDS — 종류마다 쓰는 칸만(용어 abbr · 도메인 name은 계산 값)"
  },
  "DictBatchThree": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "field",
      "base",
      "cur",
      "file"
    ],
    "properties": {
      "field": {
        "type": "string",
        "enum": [
          "name",
          "abbr",
          "eng",
          "dom",
          "dg",
          "type",
          "len",
          "scale",
          "desc",
          "grp",
          "v",
          "nm",
          "ord"
        ]
      },
      "base": {
        "type": "string"
      },
      "cur": {
        "type": "string"
      },
      "file": {
        "type": "string"
      }
    }
  },
  "DictBatchRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "n",
      "r",
      "itemId",
      "itemVer",
      "values",
      "st",
      "rule",
      "bad",
      "why",
      "probs",
      "doc",
      "warn",
      "word",
      "old",
      "three",
      "cands",
      "pick",
      "choice",
      "unuseWhy",
      "fixed"
    ],
    "properties": {
      "dupOf": {
        "type": [
          "string",
          "null"
        ],
        "description": "X-NAMEDUP이 사전의 같은 이름 항목 때문이면 그 항목 ID — 행 상세 [기존 항목({dupOf}) 변경으로](BH-excel-import-088 · F-1324 · rules DictRowJudgement.dupOf). 파일 안 겹침 · 그 밖은 null. 선택 칸(옛 응답에 없음)"
      },
      "n": {
        "type": "integer",
        "minimum": 1
      },
      "r": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1
      },
      "itemId": {
        "type": [
          "string",
          "null"
        ]
      },
      "itemVer": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1
      },
      "values": {
        "$ref": "#/components/schemas/DictRowValues"
      },
      "st": {
        "$ref": "#/components/schemas/DictRowState"
      },
      "rule": {
        "type": [
          "string",
          "null"
        ],
        "description": "규칙 ID(domain DICT_BATCH_RULES — 라벨 · 고치는 법)"
      },
      "bad": {
        "type": [
          "string",
          "null"
        ]
      },
      "why": {
        "type": "string"
      },
      "probs": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "type": "string"
        }
      },
      "doc": {
        "type": [
          "string",
          "null"
        ]
      },
      "warn": {
        "type": [
          "string",
          "null"
        ]
      },
      "word": {
        "type": [
          "string",
          "null"
        ]
      },
      "old": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictRowValues"
          },
          {
            "type": "null"
          }
        ]
      },
      "three": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "$ref": "#/components/schemas/DictBatchThree"
        }
      },
      "cands": {
        "type": [
          "array",
          "null"
        ],
        "items": {
          "type": "string"
        }
      },
      "pick": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "choice": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictRowChoice"
          },
          {
            "type": "null"
          }
        ]
      },
      "unuseWhy": {
        "type": [
          "string",
          "null"
        ]
      },
      "fixed": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictRowValues"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "DictBatchRowPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "total"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictBatchRow"
        }
      },
      "nextCursor": {
        "type": [
          "string",
          "null"
        ]
      },
      "total": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DictBatchRecheckBlocked": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "reason",
      "count",
      "items",
      "rows",
      "rowCount"
    ],
    "description": "409 CONFLICT_STATE detail — 결재 재검사에서 막힐 항목(BH-excel-import-123 · domain DictBatchRecheckBlocked)",
    "properties": {
      "reason": {
        "type": "string",
        "const": "recheck_blocked"
      },
      "count": {
        "type": "integer",
        "minimum": 1
      },
      "items": {
        "type": "array",
        "maxItems": 200,
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "name",
            "problems"
          ],
          "properties": {
            "name": {
              "type": "string"
            },
            "problems": {
              "type": "array",
              "minItems": 1,
              "items": {
                "type": "string"
              }
            }
          }
        },
        "description": "앞 200건(전체 수는 count)"
      },
      "rows": {
        "type": "array",
        "maxItems": 200,
        "items": {
          "type": "integer",
          "minimum": 1
        },
        "description": "앞 200건(전체 수는 rowCount)"
      },
      "rowCount": {
        "type": "integer",
        "minimum": 0,
        "description": "오류로 돌린 행 수(전체) — 토스트는 rows 길이가 아니라 이 값으로 센다(TP4101-07)"
      }
    }
  },
  "DictReadiness": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "words",
      "wordsOrg",
      "terms",
      "termsOrg",
      "pendAdds"
    ],
    "description": "사전 준비도(BH-import-excel-089 · domain DictReadiness)",
    "properties": {
      "words": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 중 단어(공통표준 + 기관)"
      },
      "wordsOrg": {
        "type": "integer",
        "minimum": 0,
        "description": "그중 기관"
      },
      "terms": {
        "type": "integer",
        "minimum": 0,
        "description": "사용 중 용어(공통표준 + 기관)"
      },
      "termsOrg": {
        "type": "integer",
        "minimum": 0
      },
      "pendAdds": {
        "type": "integer",
        "minimum": 0,
        "description": "결재 진행 중(da · biz · final) 사전 문서 중 단어 · 용어 추가 항목이 있는 문서 수 — 부른 사람이 볼 수 있는 문서만(rules canUserSeeDoc)"
      }
    }
  },
  "DictBatchMapping": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "overrides"
    ],
    "properties": {
      "overrides": {
        "type": "object",
        "additionalProperties": {
          "type": [
            "string",
            "null"
          ]
        },
        "description": "열 번호(0부터) → 키 | null(가져오지 않음) | \"@desc+\"(설명에 덧붙이기 — domain DICT_BATCH_DESC_APPEND · rules DESC_APPEND_KEY, BH-excel-import-033 · F-1315 · T-P4-101). @desc+ 열은 값이 있으면 설명(desc) 끝에 ‘머리글: 값’ 한 줄로 열 순서대로 덧붙인다(빈 칸은 건너뜀 · 설명이 비었으면 덧붙인 줄만 — rules pickRow). 설명 칸이 없는 코드값 묶음에 쓰면 400 VALIDATION_FORMAT(field overrides). 매핑을 바꾸면 행을 다시 읽어 판정한다(덧붙인 설명도 검수 기준 설명 규칙을 받는다)",
        "examples": [
          {
            "4": "@desc+",
            "5": null
          }
        ]
      }
    }
  },
  "DictBatchEdit": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "n"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 1
      },
      "values": {
        "$ref": "#/components/schemas/DictRowValues"
      },
      "pick": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0
      },
      "choice": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DictRowChoice"
          },
          {
            "type": "null"
          }
        ]
      },
      "unuseWhy": {
        "type": "string",
        "maxLength": 1000
      },
      "itemId": {
        "type": [
          "string",
          "null"
        ],
        "minLength": 1,
        "maxLength": 64,
        "description": "짝지을 사전 항목 ID(T-P4-101 · F-1324). null = ID 지우고 새 항목으로(BH-excel-import-087 — X-DUPID 행, 다시 판정), 문자열 = 기존 항목 변경으로(BH-excel-import-088 — X-NAMEDUP 행의 dupOf만 받는다 · 다른 ID는 400 VALIDATION_FORMAT field itemId). 서버는 그 항목의 지금 값 · 버전을 cur로 짝지어 rules classifyDictRow로 다시 판정한다(사전과 같으면 same — 신청에서 제외). 없으면 ID를 바꾸지 않는다"
      }
    }
  },
  "DictBatchFixes": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "source",
      "edits"
    ],
    "properties": {
      "source": {
        "type": "string",
        "enum": [
          "cell",
          "suggest",
          "auto",
          "replace",
          "pick",
          "choice",
          "undo"
        ],
        "description": "칸 입력 · 수정 제안 · 자동 수정 · 찾아 바꾸기 · 후보 선택 · 충돌/빠짐 선택 · 되돌리기 — 모두 같은 재판정(rules classifyDictRow)"
      },
      "preview": {
        "type": "boolean",
        "default": false,
        "description": "true = 저장하지 않고 판정만(자동 수정 · 찾아 바꾸기 미리보기의 서버 검증)"
      },
      "edits": {
        "type": "array",
        "minItems": 1,
        "maxItems": 1000,
        "items": {
          "$ref": "#/components/schemas/DictBatchEdit"
        }
      }
    }
  },
  "DictBatchSkip": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "n",
      "why"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 1
      },
      "why": {
        "type": "string"
      }
    }
  },
  "DictBatchFixResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "rev",
      "fixRev",
      "counts",
      "rows",
      "skipped"
    ],
    "properties": {
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "fixRev": {
        "type": "integer",
        "minimum": 0
      },
      "counts": {
        "$ref": "#/components/schemas/DictBatchCounts"
      },
      "rows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictBatchRow"
        }
      },
      "skipped": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictBatchSkip"
        }
      }
    }
  },
  "DictBatchItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "kind",
      "op",
      "name",
      "rows"
    ],
    "description": "rules dictBatchItems — 결재 항목(바구니로 보내기 · 신청이 같은 항목). 한 문서 안에서 단어 · 도메인 · 용어는 행 하나 = 항목 하나(key r<행>), 코드값은 코드 그룹 하나 = 항목 하나(key code:<코드 이름> · vals · rows = 그 그룹의 파일 행들).",
    "properties": {
      "key": {
        "type": "string"
      },
      "kind": {
        "$ref": "#/components/schemas/DictBatchKind"
      },
      "op": {
        "type": "string",
        "enum": [
          "add",
          "change",
          "retire"
        ]
      },
      "id": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "변경 · 미사용의 기대 버전 = 판정 때 현재 사전 버전(rules 판정 curVer — 파일 숨김 열의 기준본 버전이 아님, TP3101-03). 코드 그룹은 그 코드의 현재 버전"
      },
      "name": {
        "type": "string"
      },
      "abbr": {
        "type": "string"
      },
      "eng": {
        "type": "string"
      },
      "dom": {
        "type": "string"
      },
      "desc": {
        "type": "string"
      },
      "why": {
        "type": "string"
      },
      "parts": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 30,
        "description": "용어: 판정에 쓴 분해(단어 이름 순서 — 고른 분해 후보 MD-09 또는 기본 분해). 결재 항목 parts로 실어 결재 재검사(rules checkItem)가 같은 분해로 판정한다(TP3101-02)"
      },
      "vals": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "v",
            "nm",
            "ord"
          ],
          "properties": {
            "v": {
              "type": "string"
            },
            "nm": {
              "type": "string"
            },
            "ord": {
              "type": "integer"
            }
          }
        }
      },
      "rows": {
        "type": "array",
        "items": {
          "type": "integer",
          "minimum": 1
        }
      }
    }
  },
  "DictBatchPlan": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "sub",
      "items",
      "blocks",
      "token"
    ],
    "description": "신청 계획(rules dictBatchPlan) — 6단계 · 바구니로 보내기. 신청하면 이 items가 결재 문서 하나의 항목이 된다(코드값은 코드 그룹 하나 = 항목 하나 — 화면 ‘결재 항목 n건’ = items 길이, 목업 957). sub의 숫자는 행 단위",
    "properties": {
      "sub": {
        "$ref": "#/components/schemas/DictBatchDocSub"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictBatchItem"
        }
      },
      "blocks": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "신청을 막는 이유(목업 blk — 비면 신청 가능, 사유 · 경고 확인은 화면)"
      },
      "token": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      }
    }
  },
  "DictBatchSubmit": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "token",
      "why",
      "ackWarn"
    ],
    "properties": {
      "token": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$",
        "description": "GET …/plan의 token — 다르면 409 DICT_BATCH_CHANGED"
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000
      },
      "cc": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "ackWarn": {
        "type": "boolean",
        "description": "경고 행을 확인함(경고 행이 있으면 true여야)"
      }
    }
  },
  "DictBatchSubmitResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "batch",
      "docs"
    ],
    "properties": {
      "batch": {
        "$ref": "#/components/schemas/DictBatch"
      },
      "docs": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DictBatchDoc"
        }
      }
    }
  },
  "DictBatchChangedDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "what",
      "rows"
    ],
    "properties": {
      "what": {
        "type": "string",
        "enum": [
          "policy",
          "dict",
          "fix"
        ]
      },
      "from": {
        "type": "integer"
      },
      "to": {
        "type": "integer"
      },
      "rows": {
        "type": "array",
        "items": {
          "type": "integer",
          "minimum": 1
        },
        "description": "다시 확인할 행 순번(달라진 행만)"
      }
    }
  },
  "DictBatchRevalidate": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "holds": {
        "type": "boolean",
        "default": false,
        "description": "true = 보류 행만 새 묶음으로(이어서 — parentId)"
      }
    }
  },
  "DictBatchBasket": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "n"
    ],
    "properties": {
      "n": {
        "type": "integer",
        "minimum": 0,
        "description": "바구니에 담은 항목 수"
      }
    }
  },
  "DictExportRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "scope"
    ],
    "properties": {
      "kind": {
        "$ref": "#/components/schemas/DictBatchKind"
      },
      "scope": {
        "type": "string",
        "enum": [
          "filter",
          "org",
          "blank"
        ],
        "description": "filter = 사전 목록 필터 그대로 · org = 기관 사전 전체 · blank = 빈 양식(기준본 없음)"
      },
      "q": {
        "type": "string",
        "maxLength": 100
      },
      "filters": {
        "type": "object",
        "additionalProperties": true
      }
    }
  },
  "DictBaseline": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "kind",
      "at",
      "by",
      "byName",
      "itemsN",
      "scopeLabel",
      "narrowed"
    ],
    "description": "기준본 한 건(편집용 내려받기 기록 intake.dict_baselines — @neodb/domain DictBaseline). 2단계 기준본 배너 ‘기준본 {id} — {at} {byName}이 내려받은 편집용 파일 기준입니다({scopeLabel} · {itemsN}건)’(BH-excel-import-003)",
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^BL-\\d{8}-\\d{4}(-[0-9a-z]{1,8})?$"
      },
      "kind": {
        "$ref": "#/components/schemas/DictBatchKind"
      },
      "at": {
        "type": "string",
        "format": "date-time",
        "description": "내려받은 시각"
      },
      "by": {
        "type": "string",
        "description": "내려받은 사람 id"
      },
      "byName": {
        "type": "string"
      },
      "itemsN": {
        "type": "integer",
        "minimum": 0,
        "description": "내려받은 항목 수"
      },
      "scopeLabel": {
        "type": "string",
        "description": "범위 이름(@neodb/domain dictBaselineScopeLabel — ‘용어 · 검색 결과(요구사항)’ · ‘용어 · 필터(조건 n개)’ · ‘용어 · 기관 사전 전체’)"
      },
      "narrowed": {
        "type": "boolean",
        "description": "다운로드에 **실제 적용된** 조건으로 좁혀 내려받음(@neodb/domain dictBaselineNarrowed · TP4001-03) — 적용된 검색어(scope org · filter 모두 — 편집용 내려받기는 scope와 상관없이 q를 건다)나 항목 ID 거르기(반영본)가 있을 때만 true. 일반 편집용 내려받기가 적용하지 않는 filters 키는 좁힌 범위가 아니다. 기준본 기록은 domain dictBaselineScopeRecord(applied — 실제 적용 조건)로 남기고, applied가 없는 예전 기록은 당시 다운로드 동작으로 해석한다(dictBaselineApplied — q는 적용 · filters는 ids만). true면 이 기준본으로 올린 묶음의 범위 밖 행을 비교 · 신청에서 뺀다(DictBatch.outOfScope)"
      }
    }
  }
} as const;

export const DICT_BATCH_OPS = {
  "dictBatchesUpload": {
    "summary": "사전 엑셀 올리기 — 묶음을 만들고 검증을 시작한다(202)",
    "description": "권한: dict.view — 조회 전용 역할도 올려 오류를 확인하고 가이드를 내려받는다(목업 excel-import.html 조회 전용 배너). 고치기 · 신청은 dict.request. 파일: .xlsx · .xls · .csv(400 VALIDATION_FILE_TYPE), 20971520바이트(20MB)를 넘으면 413 VALIDATION_FILE_TOO_LARGE(업로드 단계 — 목업 585줄 문구). 데이터 행(머리글 제외 — F-418)이 100000을 넘거나 압축 해제 104857600 · 셀 2000000 · 처리 시간 300000ms를 넘으면 읽는 중에 묶음을 failed로(errorCode FILE_TOO_MANY_ROWS · FILE_UNZIP_TOO_LARGE · FILE_TOO_MANY_CELLS · FILE_READ_TIMEOUT), 필수 열이 없으면 HEADER_MISSING, CSV 글자가 깨지면 CSV_ENCODING_BROKEN. 서버가 sha256을 계산해 uploads/<yyyy>/<mm>/<sha256>.<확장자>(불변 키)에 저장하고 업로드 번호(UP-yyyy-nnnn — intake.dict_batch_no_seq)를 매긴다. 검증(worker T-P3-102): 스트리밍 읽기 → 공용 헤더 매핑(rules mapHeaders · domain DICT_BATCH_HEADER_SPECS) → 짝짓기(항목 ID — 행 서명이 맞을 때만, 아니면 이름+약어) → rules classifyDictRows(결재 재검사와 같은 checkItem) → dict_batch_rows COPY → 진행률(rows_done)만 묶음 한 행에 갱신 → 끝나면 counts · token · status ready(임시 저장, 30일). 진행률은 GET /api/v1/dict-batches/{id}를 1000ms마다 본다(SSE는 T-P3-701 뒤). 멱등(0006): 요청 지문 = domain dictBatchUploadFingerprintBody(서버가 계산한 파일 해시 + kind · mode · baselineId) — 같은 키 + 같은 지문은 같은 묶음(202 재생), 다른 파일은 409 CONFLICT_DUPLICATE.",
    "params": {
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    },
    "ok": {
      "status": 202,
      "description": "묶음을 만들었고 검증하는 중",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatch"
          },
          "example": {
            "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
            "no": "UP-2026-0007",
            "kind": "term",
            "mode": "roundtrip",
            "status": "reading",
            "state": "검증 중",
            "by": "tmod",
            "byName": "김모델",
            "createdAt": "2026-11-16T00:12:00Z",
            "updatedAt": "2026-11-16T00:19:00Z",
            "expiresAt": "2026-12-16T00:19:00Z",
            "submittedAt": null,
            "rowsTotal": 128,
            "rowsDone": 40,
            "progress": 31,
            "counts": null,
            "holdLeft": 0,
            "errorCode": null,
            "errorMsg": null,
            "rev": 1,
            "fixRev": 0,
            "lastStep": 4,
            "fileName": "요구사항_용어_1차.xlsx",
            "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "fileBytes": 48213,
            "fileType": "xlsx",
            "encoding": null,
            "baselineId": "BL-20261116-0905",
            "checkVer": 3,
            "dictRev": 120,
            "parentId": null,
            "holdNext": null,
            "basketN": null,
            "roundTripAt": null,
            "docs": []
          }
        }
      }
    }
  },
  "dictBatchesList": {
    "summary": "업로드 이력(SC-15) — 최근 것부터",
    "description": "권한: dict.view. who = me(기본 — 자기가 올린 것) · all(excel.viewall 필요 — 없으면 403 FORBIDDEN). 행마다 화면 상태(state — 연결 문서에서 계산) · 집계 · 보류 남음 · 연결 신청번호(docs). 키셋 커서(created_at, id).",
    "params": {
      "who": {
        "name": "who",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "me",
            "all"
          ],
          "default": "me"
        }
      },
      "kind": {
        "name": "kind",
        "in": "query",
        "required": false,
        "schema": {
          "$ref": "#/components/schemas/DictBatchKind"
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
      "description": "업로드 묶음 쪽",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatchPage"
          },
          "example": {
            "items": [
              {
                "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
                "no": "UP-2026-0007",
                "kind": "term",
                "mode": "roundtrip",
                "status": "submitted",
                "state": "신청됨",
                "by": "tmod",
                "byName": "김모델",
                "createdAt": "2026-11-16T00:12:00Z",
                "updatedAt": "2026-11-16T00:19:00Z",
                "expiresAt": "2026-12-16T00:19:00Z",
                "submittedAt": "2026-11-16T00:20:00Z",
                "rowsTotal": 128,
                "rowsDone": 128,
                "progress": 100,
                "counts": {
                  "new": 112,
                  "chg": 4,
                  "same": 4,
                  "waitSame": 0,
                  "waitDiff": 0,
                  "conflict": 0,
                  "pick": 4,
                  "pre": 0,
                  "err": 4,
                  "missing": 0
                },
                "holdLeft": 0,
                "errorCode": null,
                "errorMsg": null,
                "rev": 3,
                "fixRev": 1,
                "lastStep": 6,
                "fileName": "요구사항_용어_1차.xlsx",
                "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                "fileBytes": 48213,
                "fileType": "xlsx",
                "encoding": null,
                "baselineId": "BL-20261116-0905",
                "checkVer": 3,
                "dictRev": 120,
                "parentId": null,
                "holdNext": null,
                "basketN": null,
                "roundTripAt": null,
                "docs": [
                  {
                    "id": "REQ-2026-0016",
                    "step": "da",
                    "title": "엑셀 일괄 — 용어 120건 (요구사항_용어_1차.xlsx)",
                    "part": 0,
                    "n": 120,
                    "sub": {
                      "new": 112,
                      "chg": 4,
                      "pick": 4,
                      "conflict": 0,
                      "unuse": 0,
                      "hold": 0,
                      "ex": 8
                    }
                  }
                ]
              }
            ],
            "nextCursor": null
          }
        }
      }
    }
  },
  "dictBatchesGet": {
    "summary": "묶음 하나 — 진행률 폴링 · 이어서 작업 · 열 매핑 · 다시 검증 필요 여부",
    "description": "권한: dict.view. 볼 수 있는 묶음 = 자기가 올린 것, 다른 사람 것은 excel.viewall(DA) — 못 보는 묶음은 404 NOT_FOUND(있는지 알리지 않음). stale = 검증 뒤 검수 기준 판 · 사전 세대가 바뀜(domain dictBatchStale — 다시 검증 배너). 이어서 작업: status ready면 lastStep으로 돌아간다. ETag = rev.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "묶음",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatchDetail"
          },
          "example": {
            "batch": {
              "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
              "no": "UP-2026-0007",
              "kind": "term",
              "mode": "roundtrip",
              "status": "ready",
              "state": "임시 저장",
              "by": "tmod",
              "byName": "김모델",
              "createdAt": "2026-11-16T00:12:00Z",
              "updatedAt": "2026-11-16T00:19:00Z",
              "expiresAt": "2026-12-16T00:19:00Z",
              "submittedAt": null,
              "rowsTotal": 128,
              "rowsDone": 128,
              "progress": 100,
              "counts": {
                "new": 112,
                "chg": 4,
                "same": 4,
                "waitSame": 0,
                "waitDiff": 0,
                "conflict": 0,
                "pick": 4,
                "pre": 0,
                "err": 4,
                "missing": 0
              },
              "holdLeft": 0,
              "errorCode": null,
              "errorMsg": null,
              "rev": 3,
              "fixRev": 1,
              "lastStep": 5,
              "fileName": "요구사항_용어_1차.xlsx",
              "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
              "fileBytes": 48213,
              "fileType": "xlsx",
              "encoding": null,
              "baselineId": "BL-20261116-0905",
              "checkVer": 3,
              "dictRev": 120,
              "parentId": null,
              "holdNext": null,
              "basketN": null,
              "roundTripAt": null,
              "docs": []
            },
            "headerMap": {
              "columns": [
                {
                  "index": 0,
                  "header": "용어명",
                  "key": "name",
                  "status": "auto"
                },
                {
                  "index": 1,
                  "header": "표준도메인",
                  "key": "dom",
                  "status": "auto"
                },
                {
                  "index": 2,
                  "header": "담당자",
                  "key": null,
                  "status": "ignored"
                }
              ],
              "missing": [],
              "req": "2/2",
              "legacy": false
            },
            "stale": null
          }
        }
      }
    }
  },
  "dictBatchesListRows": {
    "summary": "결과 행 쪽 — 분류 필터 · 키셋(가상화 표)",
    "description": "권한: dict.view. 볼 수 있는 묶음 = 자기가 올린 것, 다른 사람 것은 excel.viewall(DA) — 못 보는 묶음은 404 NOT_FOUND(있는지 알리지 않음). st = 분류 필터(여러 개), q = 이름 · 약어 · 코드값 포함 검색(찾아 바꾸기 ‘보이는 행’). 키셋 커서 = 마지막 순번 n(domain encodeRowsCursor) — 10만 행도 OFFSET 없이. limit 기본 200 · 최대 1000. total = 필터에 맞는 행 수. 읽는 중(reading)이면 이미 적재된 행까지.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "st": {
        "name": "st",
        "in": "query",
        "required": false,
        "style": "form",
        "explode": true,
        "schema": {
          "type": "array",
          "items": {
            "$ref": "#/components/schemas/DictRowState"
          }
        }
      },
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 100
        }
      },
      "cursor": {
        "name": "cursor",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "pattern": "^\\d{1,9}$"
        },
        "description": "앞 쪽 응답의 nextCursor(마지막 순번 n). 첫 쪽은 비운다"
      },
      "limit": {
        "name": "limit",
        "in": "query",
        "required": false,
        "schema": {
          "type": "integer",
          "minimum": 1,
          "maximum": 1000,
          "default": 200
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "행 쪽",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatchRowPage"
          },
          "example": {
            "items": [
              {
                "n": 1,
                "r": 2,
                "itemId": null,
                "itemVer": null,
                "values": {
                  "name": "산출물승인일자",
                  "abbr": "DLVRBL_APRV_YMD",
                  "dom": "연월일C8",
                  "desc": "발주처가 산출물을 승인한 날짜"
                },
                "st": "new",
                "rule": null,
                "bad": null,
                "why": "신규",
                "probs": null,
                "doc": null,
                "warn": null,
                "word": null,
                "old": null,
                "three": null,
                "cands": null,
                "pick": null,
                "choice": null,
                "unuseWhy": null,
                "fixed": null
              },
              {
                "n": 3,
                "r": 4,
                "itemId": "T-0425",
                "itemVer": 2,
                "values": {
                  "name": "산출물제출자명",
                  "abbr": "DLVRBL_SBMTR_NM",
                  "dom": "명V100",
                  "desc": "산출물을 제출한 사람의 이름"
                },
                "st": "chg",
                "rule": null,
                "bad": null,
                "why": "변경",
                "probs": null,
                "doc": null,
                "warn": null,
                "word": null,
                "old": {
                  "desc": "제출자 이름"
                },
                "three": null,
                "cands": null,
                "pick": null,
                "choice": null,
                "unuseWhy": null,
                "fixed": null
              },
              {
                "n": 9,
                "r": 10,
                "itemId": null,
                "itemVer": null,
                "values": {
                  "name": "검사결과의견내용",
                  "dom": "내용V1000",
                  "desc": "검사 결과에 대한 의견"
                },
                "st": "pick",
                "rule": null,
                "bad": null,
                "why": "분해 후보 2개(MD-09)",
                "probs": null,
                "doc": null,
                "warn": null,
                "word": null,
                "old": null,
                "three": null,
                "cands": [
                  "검사+결과+의견+내용 · INSP_RSLT_OPNN_CN",
                  "검+사결과+의견+내용 · GM_SRSLT_OPNN_CN"
                ],
                "pick": null,
                "choice": null,
                "unuseWhy": null,
                "fixed": null
              },
              {
                "n": 11,
                "r": 12,
                "itemId": null,
                "itemVer": null,
                "values": {
                  "name": "프로젝트종료일자",
                  "abbr": "PRJ_END_YMD",
                  "dom": "연월일C9",
                  "desc": "프로젝트 종료 날짜"
                },
                "st": "err",
                "rule": "D-NOTFOUND",
                "bad": "dom",
                "why": "도메인 '연월일C9'이 사전에 없음",
                "probs": null,
                "doc": null,
                "warn": null,
                "word": null,
                "old": null,
                "three": null,
                "cands": null,
                "pick": null,
                "choice": null,
                "unuseWhy": null,
                "fixed": null
              },
              {
                "n": 8,
                "r": 9,
                "itemId": "T-0201",
                "itemVer": 3,
                "values": {
                  "name": "수주금액",
                  "abbr": "WINCON_AMT",
                  "dom": "금액N15",
                  "desc": "계약 수주 금액"
                },
                "st": "conflict",
                "rule": null,
                "bad": null,
                "why": "내려받은 뒤 설명 변경(V3 → V4)",
                "probs": null,
                "doc": null,
                "warn": null,
                "word": null,
                "old": null,
                "three": [
                  {
                    "field": "desc",
                    "base": "수주한 금액",
                    "cur": "계약 수주 금액(부가세 포함)",
                    "file": "계약 수주 금액"
                  }
                ],
                "cands": null,
                "pick": null,
                "choice": null,
                "unuseWhy": null,
                "fixed": null
              }
            ],
            "nextCursor": "11",
            "total": 128
          }
        }
      }
    }
  },
  "dictBatchesUpdateMapping": {
    "summary": "열 매핑 고치기(3단계) — 다시 읽는다(202)",
    "description": "권한: dict.view(자기 묶음만 — 남의 묶음은 excel.viewall(보기)이 있어도 다른 쓰기처럼 404 NOT_FOUND(있는지 알리지 않음), T-P3-055). overrides = 열 번호 → 키 | null(가져오지 않음) | \"@desc+\"(설명에 덧붙이기 — 그 열 값을 설명 끝에 ‘머리글: 값’으로, BH-excel-import-033 · F-1315)(rules mapHeaders overrides — 명세에 없는 키는 400 VALIDATION_FORMAT field overrides). @desc+는 설명 칸이 있는 양식(단어 · 용어 · 도메인)만 — 코드값 묶음에 쓰면 400 VALIDATION_FORMAT field overrides. 필수 열이 여전히 없으면 묶음 failed(HEADER_MISSING). 상태가 ready · failed가 아니면 409 CONFLICT_STATE. rev가 다르면 409 CONFLICT_STALE_REVISION.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    },
    "ok": {
      "status": 202,
      "description": "다시 읽는 중",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatch"
          },
          "example": {
            "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
            "no": "UP-2026-0007",
            "kind": "term",
            "mode": "roundtrip",
            "status": "reading",
            "state": "검증 중",
            "by": "tmod",
            "byName": "김모델",
            "createdAt": "2026-11-16T00:12:00Z",
            "updatedAt": "2026-11-16T00:19:00Z",
            "expiresAt": "2026-12-16T00:19:00Z",
            "submittedAt": null,
            "rowsTotal": 128,
            "rowsDone": 40,
            "progress": 31,
            "counts": null,
            "holdLeft": 0,
            "errorCode": null,
            "errorMsg": null,
            "rev": 1,
            "fixRev": 0,
            "lastStep": 4,
            "fileName": "요구사항_용어_1차.xlsx",
            "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "fileBytes": 48213,
            "fileType": "xlsx",
            "encoding": null,
            "baselineId": "BL-20261116-0905",
            "checkVer": 3,
            "dictRev": 120,
            "parentId": null,
            "holdNext": null,
            "basketN": null,
            "roundTripAt": null,
            "docs": []
          }
        }
      }
    }
  },
  "dictBatchesFix": {
    "summary": "보정 저장 · 자동 수정 · 찾아 바꾸기 · 후보 선택 · 충돌/빠짐 선택(같은 재판정)",
    "description": "권한: dict.request(자기 묶음 — 남의 묶음은 고칠 수 없다, 404). 모든 고치기는 같은 재판정(rules classifyDictRow — 결재 재검사 checkItem · 용어는 다시 분해, 07 E3). preview = true면 저장 없이 판정만 돌려준다(자동 수정 · 찾아 바꾸기 미리보기의 서버 검증). 건너뛴 행(skipped): 결재 대기 · 충돌 · 빠짐 행의 값 · 계산 칸 · 짝짓기 키(ID가 있는 행의 이름 · 사전에 있는 코드값) · 바꾼 뒤 규칙에 맞지 않는 칸(목업 FR_SKIP). 저장하면 fixed(파일 값)를 남기고 fix_rev + 1 · rev + 1 · counts 갱신 · 임시 저장 만료 30일 연장. 상태가 ready가 아니면 409 CONFLICT_STATE.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    },
    "ok": {
      "status": 200,
      "description": "다시 판정한 행",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatchFixResult"
          },
          "example": {
            "rev": 4,
            "fixRev": 2,
            "counts": {
              "new": 113,
              "chg": 4,
              "same": 4,
              "waitSame": 0,
              "waitDiff": 0,
              "conflict": 0,
              "pick": 4,
              "pre": 0,
              "err": 3,
              "missing": 0
            },
            "rows": [
              {
                "n": 11,
                "r": 12,
                "itemId": null,
                "itemVer": null,
                "values": {
                  "name": "프로젝트종료일자",
                  "abbr": "PRJ_END_YMD",
                  "dom": "연월일C8",
                  "desc": "프로젝트 종료 날짜"
                },
                "st": "new",
                "rule": null,
                "bad": null,
                "why": "신규",
                "probs": null,
                "doc": null,
                "warn": null,
                "word": null,
                "old": null,
                "three": null,
                "cands": null,
                "pick": null,
                "choice": null,
                "unuseWhy": null,
                "fixed": {
                  "dom": "연월일C9"
                }
              }
            ],
            "skipped": []
          }
        }
      }
    }
  },
  "dictBatchesGetPlan": {
    "summary": "신청 계획(6단계) · 바구니로 보내기 항목",
    "description": "권한: dict.view(볼 수 있는 묶음 = 자기가 올린 것, 다른 사람 것은 excel.viewall(DA) — 못 보는 묶음은 404 NOT_FOUND(있는지 알리지 않음)). rules dictBatchPlan · dictBatchDocSub · dictBatchItems. blocks = 신청을 막는 이유(검증 뒤 기준 바뀜 · 사용 중지 사유 없음 · 신청할 행 없음 — 목업 blk). token = 지금 입력 지문(domain dictBatchTokenBody의 sha256) — 신청 때 그대로 보낸다. 바구니로 보내기(MD-38 · DX-16)는 화면이 items를 바구니에 담고 POST …/basket으로 건수만 남긴다.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "신청 계획",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatchPlan"
          },
          "example": {
            "sub": {
              "new": 112,
              "chg": 4,
              "pick": 4,
              "conflict": 0,
              "unuse": 0,
              "hold": 0,
              "ex": 8
            },
            "items": [
              {
                "key": "r2",
                "kind": "term",
                "op": "add",
                "name": "산출물승인일자",
                "abbr": "DLVRBL_APRV_YMD",
                "dom": "연월일C8",
                "desc": "발주처가 산출물을 승인한 날짜",
                "parts": [
                  "산출물",
                  "승인",
                  "일자"
                ],
                "rows": [
                  2
                ]
              },
              {
                "key": "r4",
                "kind": "term",
                "op": "change",
                "id": "T-0425",
                "ver": 2,
                "name": "산출물제출자명",
                "abbr": "DLVRBL_SBMTR_NM",
                "dom": "명V100",
                "desc": "산출물을 제출한 사람의 이름",
                "rows": [
                  4
                ]
              }
            ],
            "blocks": [],
            "token": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
          }
        }
      }
    }
  },
  "dictBatchesSubmit": {
    "summary": "엑셀 일괄 신청 — 결재 문서(엑셀 일괄 종류)를 만든다",
    "description": "권한: dict.request(자기 묶음). 한 트랜잭션(설계 §13.4 · approval 소유): 토큰 다시 계산 → 다르면 409 DICT_BATCH_CHANGED(detail.what · rows — 달라진 행만 다시 확인, 07 E2) → 신청 행을 rules classifyDictRow로 다시 판정 → 항목 예약(dict.item_reservations) → appr.documents(type dict, batch_id · batch_part 0, key = domain apprDocKey({ type: 'dict', batch: no, part: 0 }), title = domain dictBatchDocTitle(kind, 신청 행 수, no(묶음 번호 — 파일 이름이 아님, F-1294), 결재 항목 수)) + doc_items(= rules dictBatchItems — 계획의 items와 같은 항목, parts · ver 포함) → 보류 행을 dict_batch_holds에(wait_doc = 판정 waitDoc — 볼 수 없는 문서도 문서 ID) → 묶음 status submitted. 묶음마다 문서 하나(batch_part 0 — 코드 그룹마다 문서를 나누지 않는다). 그 문서 안에서 단어 · 도메인 · 용어는 행 하나 = 결재 항목 하나, 코드값은 코드 그룹 하나 = 결재 항목 하나(목업 excel-import 957 · 07 §4). 변경 · 미사용 항목의 ver = 판정 때 현재 사전 버전(기준본 버전이 아님 — 병합 결과를 결재 버전 검사가 받는다). 같은 항목 ID에 다른 문서의 수정 예약이 있는 행은 판정에서 보류(waitDiff)라 신청에 들어가지 않는다. 경고 행이 있는데 ackWarn이 아니면 400 VALIDATION_REQUIRED_INPUT(field ackWarn), 사유 없으면 field why. 신청할 행이 없거나 상태가 ready가 아니면 409 CONFLICT_STATE. 같은 묶음 진행 중 문서가 있으면 409 CONFLICT_DUPLICATE(documents_key_open_uq). 반려 · 회수 뒤에는 같은 묶음을 고쳐 다시 신청 → 새 신청번호(MD-21). **결재 재검사에서 막힐 항목(BH-excel-import-123 · T-P4-101)**: 신청 행을 판정한 뒤 문서를 만들기 전에 결재 재검사와 같은 검사(rules checkItem — 신청 목록 전체, 결재자가 돌리는 것과 같음)로 막히는 항목이 있으면 신청하지 않는다 — 그 항목의 행을 오류(rule = rules dictBatchRuleOf(첫 문제) · bad · why = 첫 문제 + 외 n건 · probs)로 저장하고 집계 · 묶음 rev를 올린 뒤(이 저장은 커밋된다) 409 CONFLICT_STATE(detail = domain DictBatchRecheckBlocked { reason: recheck_blocked, count(막힐 항목 전체 수), items: [{ name, problems }] · rows: [n] — 각 앞 domain DICT_BATCH_RECHECK_MAX건, rowCount(오류로 돌린 행 전체 수) }). 화면은 5단계 오류 필터로 열고 토스트 domain dictBatchRecheckToast(detail — 건수 = count · 행 수 = rowCount, 잘린 items · rows 길이로 세지 않는다 — TP4101-07).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    },
    "ok": {
      "status": 201,
      "description": "신청함",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatchSubmitResult"
          },
          "example": {
            "batch": {
              "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
              "no": "UP-2026-0007",
              "kind": "term",
              "mode": "roundtrip",
              "status": "submitted",
              "state": "신청됨",
              "by": "tmod",
              "byName": "김모델",
              "createdAt": "2026-11-16T00:12:00Z",
              "updatedAt": "2026-11-16T00:19:00Z",
              "expiresAt": "2026-12-16T00:19:00Z",
              "submittedAt": "2026-11-16T00:20:00Z",
              "rowsTotal": 128,
              "rowsDone": 128,
              "progress": 100,
              "counts": {
                "new": 112,
                "chg": 4,
                "same": 4,
                "waitSame": 0,
                "waitDiff": 0,
                "conflict": 0,
                "pick": 4,
                "pre": 0,
                "err": 4,
                "missing": 0
              },
              "holdLeft": 0,
              "errorCode": null,
              "errorMsg": null,
              "rev": 4,
              "fixRev": 1,
              "lastStep": 6,
              "fileName": "요구사항_용어_1차.xlsx",
              "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
              "fileBytes": 48213,
              "fileType": "xlsx",
              "encoding": null,
              "baselineId": "BL-20261116-0905",
              "checkVer": 3,
              "dictRev": 120,
              "parentId": null,
              "holdNext": null,
              "basketN": null,
              "roundTripAt": null,
              "docs": [
                {
                  "id": "REQ-2026-0016",
                  "step": "da",
                  "title": "엑셀 일괄 — 용어 120건 (요구사항_용어_1차.xlsx)",
                  "part": 0,
                  "n": 120,
                  "sub": {
                    "new": 112,
                    "chg": 4,
                    "pick": 4,
                    "conflict": 0,
                    "unuse": 0,
                    "hold": 0,
                    "ex": 8
                  }
                }
              ]
            },
            "docs": [
              {
                "id": "REQ-2026-0016",
                "step": "da",
                "title": "엑셀 일괄 — 용어 120건 (요구사항_용어_1차.xlsx)",
                "part": 0,
                "n": 120,
                "sub": {
                  "new": 112,
                  "chg": 4,
                  "pick": 4,
                  "conflict": 0,
                  "unuse": 0,
                  "hold": 0,
                  "ex": 8
                }
              }
            ]
          }
        }
      }
    }
  },
  "dictBatchesRevalidate": {
    "summary": "다시 검증 — 현재 기준으로(고친 값 유지) · 보류 행만 새 묶음으로(이어서)",
    "description": "권한: dict.request(자기 묶음). holds = false: 같은 묶음을 현재 사전 · 검수 기준으로 다시 판정(고친 값 유지 — 목업 revalidate) → 202 묶음(reading). holds = true: 보류 행(dict_batch_holds 중 풀리지 않은 것)을 새 묶음(parentId = 이 묶음)으로 옮겨 검증하고 이 묶음 holdNext를 채운다 → 202 새 묶음. 앞선 신청이 끝나면 worker가 wait_doc으로 찾아 알림을 보낸다(07 E2). 보류 행이 없으면 409 CONFLICT_STATE. 보류 행이 모두 아직 앞선 신청을 기다리면 새 묶음을 만들지 않고 409 CONFLICT_STATE(detail { holds: 보류 행 수, ready: 0 }).",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006)"
      }
    },
    "ok": {
      "status": 202,
      "description": "검증하는 중",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatch"
          },
          "example": {
            "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
            "no": "UP-2026-0007",
            "kind": "term",
            "mode": "roundtrip",
            "status": "reading",
            "state": "검증 중",
            "by": "tmod",
            "byName": "김모델",
            "createdAt": "2026-11-16T00:12:00Z",
            "updatedAt": "2026-11-16T00:19:00Z",
            "expiresAt": "2026-12-16T00:19:00Z",
            "submittedAt": null,
            "rowsTotal": 128,
            "rowsDone": 40,
            "progress": 31,
            "counts": null,
            "holdLeft": 0,
            "errorCode": null,
            "errorMsg": null,
            "rev": 1,
            "fixRev": 0,
            "lastStep": 4,
            "fileName": "요구사항_용어_1차.xlsx",
            "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "fileBytes": 48213,
            "fileType": "xlsx",
            "encoding": null,
            "baselineId": "BL-20261116-0905",
            "checkVer": 3,
            "dictRev": 120,
            "parentId": null,
            "holdNext": null,
            "basketN": null,
            "roundTripAt": null,
            "docs": []
          }
        }
      }
    }
  },
  "dictBatchesMarkBasket": {
    "summary": "바구니로 보낸 건수 기록(MD-38)",
    "description": "권한: dict.request(자기 묶음). 화면이 GET …/plan의 items를 바구니에 담은 뒤 건수를 남긴다(업로드 이력 표시 — 목업 to-basket). rev + 1.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    },
    "ok": {
      "status": 200,
      "description": "기록함",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatch"
          },
          "example": {
            "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
            "no": "UP-2026-0007",
            "kind": "term",
            "mode": "roundtrip",
            "status": "ready",
            "state": "임시 저장",
            "by": "tmod",
            "byName": "김모델",
            "createdAt": "2026-11-16T00:12:00Z",
            "updatedAt": "2026-11-16T00:19:00Z",
            "expiresAt": "2026-12-16T00:19:00Z",
            "submittedAt": null,
            "rowsTotal": 128,
            "rowsDone": 128,
            "progress": 100,
            "counts": {
              "new": 112,
              "chg": 4,
              "same": 4,
              "waitSame": 0,
              "waitDiff": 0,
              "conflict": 0,
              "pick": 4,
              "pre": 0,
              "err": 4,
              "missing": 0
            },
            "holdLeft": 0,
            "errorCode": null,
            "errorMsg": null,
            "rev": 4,
            "fixRev": 1,
            "lastStep": 5,
            "fileName": "요구사항_용어_1차.xlsx",
            "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "fileBytes": 48213,
            "fileType": "xlsx",
            "encoding": null,
            "baselineId": "BL-20261116-0905",
            "checkVer": 3,
            "dictRev": 120,
            "parentId": null,
            "holdNext": null,
            "basketN": 116,
            "roundTripAt": null,
            "docs": []
          }
        }
      }
    }
  },
  "dictBatchesDiscard": {
    "summary": "묶음 취소(이력에 ‘취소’로 남는다 — 지우지 않음)",
    "description": "권한: dict.view(자기 묶음 — 올린 사람만). 신청됨(진행 중 문서가 있음)이면 409 CONFLICT_STATE — 결재함에서 회수한다. status discarded · rev + 1.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 묶음 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION"
      }
    },
    "ok": {
      "status": 200,
      "description": "취소함",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBatch"
          },
          "example": {
            "id": "5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19",
            "no": "UP-2026-0007",
            "kind": "term",
            "mode": "roundtrip",
            "status": "discarded",
            "state": "취소",
            "by": "tmod",
            "byName": "김모델",
            "createdAt": "2026-11-16T00:12:00Z",
            "updatedAt": "2026-11-16T00:19:00Z",
            "expiresAt": "2026-12-16T00:19:00Z",
            "submittedAt": null,
            "rowsTotal": 128,
            "rowsDone": 128,
            "progress": 100,
            "counts": {
              "new": 112,
              "chg": 4,
              "same": 4,
              "waitSame": 0,
              "waitDiff": 0,
              "conflict": 0,
              "pick": 4,
              "pre": 0,
              "err": 4,
              "missing": 0
            },
            "holdLeft": 0,
            "errorCode": null,
            "errorMsg": null,
            "rev": 4,
            "fixRev": 1,
            "lastStep": 5,
            "fileName": "요구사항_용어_1차.xlsx",
            "fileSha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            "fileBytes": 48213,
            "fileType": "xlsx",
            "encoding": null,
            "baselineId": "BL-20261116-0905",
            "checkVer": 3,
            "dictRev": 120,
            "parentId": null,
            "holdNext": null,
            "basketN": null,
            "roundTripAt": null,
            "docs": []
          }
        }
      }
    }
  },
  "dictBatchesDownload": {
    "summary": "파일 — 원본 · 보정본 · 오류 가이드 · 반영본",
    "description": "권한: dict.view(볼 수 있는 묶음 = 자기가 올린 것, 다른 사람 것은 excel.viewall(DA) — 못 보는 묶음은 404 NOT_FOUND(있는지 알리지 않음)). variant: original = 올린 원본(불변 키) · fixed = 보정본(고친 값 + ‘변경점’ 시트, 숨김 열 갱신 — 07 E4) · guide = 오류 · 수정 가이드(domain dictBatchGuideRows — 원본 행 번호 · 오류 칸 · 규칙 · 고치는 법, MD-38) · applied = 반영본(반영된 새 버전 · ID가 들어간 편집용 엑셀 — 연결 문서가 done이 아니면 409 CONFLICT_STATE). 내려받기 감사는 worker · api가 남긴다.",
    "params": {
      "id": {
        "name": "id",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "variant": {
        "name": "variant",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "enum": [
            "original",
            "fixed",
            "guide",
            "applied"
          ]
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "파일",
      "headers": {
        "Content-Disposition": {
          "schema": {
            "type": "string"
          },
          "description": "attachment; filename*=UTF-8''요구사항_용어_1차_오류가이드.xlsx"
        }
      },
      "content": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
          "schema": {
            "type": "string",
            "format": "binary"
          }
        },
        "text/csv; charset=utf-8": {
          "schema": {
            "type": "string"
          }
        }
      }
    }
  },
  "dictExportsCreate": {
    "summary": "편집용 내려받기 — 기준본을 기록하고 편집용 엑셀을 돌려준다",
    "description": "권한: dict.view. 07 E1: 시트 안내 · 종류 · 목록, 각 행에 숨김 · 보호 열(항목 ID · 버전 · 기준본 · 행 서명 — domain DICT_BATCH_HIDDEN_KEYS · dictRowSigBody의 HMAC), 계산 칸 잠금, 진행 중 신청은 승인된 값 + ‘진행 중 신청 REQ-…’ 열. 기관 사전만(공통은 참고 시트). scope filter · org면 intake.dict_baselines + dict_baseline_items(항목 ID · 버전)에 기록하고 X-Baseline-Id 헤더 · 파일 이름에 기준 시각(KDA표준사전_용어_20261118-0930_기준.xlsx), blank(빈 양식)는 기록 없음.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "편집용 엑셀",
      "headers": {
        "Content-Disposition": {
          "schema": {
            "type": "string"
          },
          "description": "attachment; filename*=UTF-8''KDA표준사전_용어_20261118-0930_기준.xlsx"
        },
        "X-Baseline-Id": {
          "schema": {
            "type": "string",
            "pattern": "^BL-\\d{8}-\\d{4}(-[0-9a-z]{1,8})?$"
          },
          "description": "기록한 기준본 ID(blank면 없음)"
        }
      },
      "content": {
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
          "schema": {
            "type": "string",
            "format": "binary"
          }
        }
      }
    }
  },
  "dictReadinessGet": {
    "summary": "사전 준비도 — 엑셀 정의서 가져오기 ① 띠(T-P4-101 · F-1324, BH-import-excel-089)",
    "description": "권한: dict.view. 사용 중 단어 · 용어 수(공통표준 + 기관, 그중 기관)와 결재 진행 중인 단어 · 용어 추가 문서 수. pendAdds는 부른 사람이 볼 수 있는 문서만 센다(rules canUserSeeDoc — 열람 범위 밖 문서는 수에도 넣지 않는다). 수치만 — 경고 · 권유는 ③에서(목업 import-excel.html 219줄). 읽기만 — 감사 기록 없음.",
    "params": {},
    "ok": {
      "status": 200,
      "description": "사전 준비도",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictReadiness"
          },
          "example": {
            "words": 3296,
            "wordsOrg": 12,
            "terms": 13216,
            "termsOrg": 40,
            "pendAdds": 2
          }
        }
      }
    }
  },
  "dictBaselinesGetLatest": {
    "summary": "올리기 전 기준본 — 내가 내려받은 편집용 파일 기록 중 가장 최근 하나(T-P4-001 · F-1272, BH-excel-import-003)",
    "description": "권한: dict.view. 엑셀 가져오기 1 ~ 2단계(묶음을 만들기 전)의 기준본 배너. intake.dict_baselines에서 내가 내려받은 기록(by = 호출자 — 다른 사람의 기준본은 보지 않는다) 중 kind가 같은 가장 최근(at 내림차순 · id 내림차순) 하나. 기록이 없으면 204(본문 없음 — 화면은 ‘편집용 파일을 먼저 내려받으세요’ 안내). 묶음을 만든 뒤에는 DictBatch.baseline(이 묶음이 고정한 기준본)을 본다. 빈 양식(scope blank)은 기록이 없어 여기 나오지 않는다. 읽기만 — 감사 기록 없음.",
    "params": {
      "kind": {
        "name": "kind",
        "in": "query",
        "required": true,
        "schema": {
          "$ref": "#/components/schemas/DictBatchKind"
        },
        "description": "가져올 종류(1단계 종류 카드) — 없거나 모르는 값은 400 VALIDATION_FORMAT field kind"
      }
    },
    "ok": {
      "status": 200,
      "description": "가장 최근 기준본",
      "content": {
        "application/json": {
          "schema": {
            "$ref": "#/components/schemas/DictBaseline"
          },
          "example": {
            "id": "BL-20261116-0905",
            "kind": "term",
            "at": "2026-11-16T00:05:00Z",
            "by": "kim",
            "byName": "김데이터",
            "itemsN": 13,
            "scopeLabel": "용어 · 검색 결과(요구사항)",
            "narrowed": true
          }
        }
      }
    },
    "noContent": {
      "status": 204,
      "description": "내가 내려받은 이 종류의 기준본이 없음"
    }
  }
} as const;
