/**
 * dbcat 계약(T-P5-203) — 계약 조각 packages/api-client/contract/fragments/dbcat.openapi.json(T-P5-202)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수를 그대로 옮겼다. 조각과 같은지는 test/dbcat/dbcat-contract.test.ts가 대조한다(catalog-contract와 같은 방식).
 */
export const DBCAT_SCHEMAS = {
  "DbcatEnv": {
    "type": "string",
    "enum": [
      "운영",
      "검증",
      "개발"
    ],
    "description": "환경(화면 글) — 원천 id 꼬리 OP · QA · DV(domain DBCAT_ENV_CODES)"
  },
  "DbcatDbms": {
    "type": "string",
    "enum": [
      "Oracle",
      "Tibero",
      "PostgreSQL",
      "MySQL"
    ]
  },
  "DbcatSourceStatus": {
    "type": "string",
    "enum": [
      "사용",
      "중지"
    ],
    "description": "중지 = 수집(판 저장 · 추출 SQL · 파일 올리기) 막음. 저장한 판은 그대로 보임"
  },
  "DbcatExRules": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "tables",
      "cols",
      "views"
    ],
    "properties": {
      "tables": {
        "type": "array",
        "items": {
          "type": "string",
          "pattern": "^[A-Z0-9_$#*]{1,128}$"
        }
      },
      "cols": {
        "type": "array",
        "items": {
          "type": "string",
          "pattern": "^[A-Z0-9_$#]{1,128}$"
        }
      },
      "views": {
        "type": "boolean"
      }
    },
    "description": "비교 제외 규칙(05-c2 §4) — 테이블 패턴(* = 아무 글자, YYYYMMDD = 숫자 8자리, 대소문자 무시) · 시스템 컬럼 · 뷰 · 구체화 뷰 제외. domain dbcatExCheck로 다듬은 값"
  },
  "DbcatGate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ok",
      "reason",
      "why"
    ],
    "properties": {
      "ok": {
        "type": "boolean"
      },
      "reason": {
        "type": [
          "string",
          "null"
        ],
        "enum": [
          "forbidden",
          "sys_missing",
          "sys_deleted",
          "sys_off",
          "redirect",
          "src_stopped",
          null
        ]
      },
      "why": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "description": "쓰기 판정(domain dbcatWriteGate 결과) — 화면은 ok=false면 버튼 흐리게 + why, 서버는 forbidden = 403 FORBIDDEN, 그 밖 = 409 DBCAT_WRITE_LOCKED(detail.reason)"
  },
  "DbcatPerms": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "collect",
      "source",
      "import",
      "archive"
    ],
    "properties": {
      "collect": {
        "$ref": "#/components/schemas/DbcatGate"
      },
      "source": {
        "type": "boolean"
      },
      "import": {
        "$ref": "#/components/schemas/DbcatImportGate"
      },
      "archive": {
        "type": "boolean",
        "description": "dbcat.archive(Admin · 감리) — false면 머리의 [삭제한 시스템 보관] 숨김"
      }
    },
    "description": "이 계정 · 이 시스템의 표시 판정. view 없음은 403(화면 대신 ‘볼 권한 없음’ 안내). collect 없음 = 수집 버튼 흐리게 + 이유(숨김 아님). source 없음(false) = [원천 관리] 숨김 · import = 모델로 가져오기 표시(DbcatImportGate) · archive = [삭제한 시스템 보관] 보임(T-P5-208)"
  },
  "DbcatSysRef": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "name",
      "dbms",
      "off",
      "deleted"
    ],
    "properties": {
      "code": {
        "type": "string",
        "pattern": "^[A-Z][A-Z0-9]{1,9}$"
      },
      "name": {
        "type": "string"
      },
      "dbms": {
        "$ref": "#/components/schemas/DbcatDbms"
      },
      "off": {
        "type": "boolean"
      },
      "deleted": {
        "type": "boolean"
      }
    }
  },
  "DbcatSnapRef": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "seq",
      "collectedAt"
    ],
    "properties": {
      "id": {
        "type": "string"
      },
      "seq": {
        "type": "integer",
        "minimum": 1
      },
      "collectedAt": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "DbcatSource": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "systemCode",
      "env",
      "dbms",
      "schemas",
      "status",
      "method",
      "ex",
      "exIsDefault",
      "snapCount",
      "lastSnap",
      "rev",
      "createdAt",
      "createdBy",
      "updatedAt",
      "updatedBy"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
      },
      "systemCode": {
        "type": "string"
      },
      "env": {
        "$ref": "#/components/schemas/DbcatEnv"
      },
      "dbms": {
        "$ref": "#/components/schemas/DbcatDbms"
      },
      "schemas": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "status": {
        "$ref": "#/components/schemas/DbcatSourceStatus"
      },
      "method": {
        "type": "string",
        "enum": [
          "file"
        ]
      },
      "ex": {
        "$ref": "#/components/schemas/DbcatExRules"
      },
      "exIsDefault": {
        "type": "boolean"
      },
      "snapCount": {
        "type": "integer",
        "minimum": 0
      },
      "lastSnap": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatSnapRef"
          },
          {
            "type": "null"
          }
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "createdBy": {
        "type": [
          "string",
          "null"
        ]
      },
      "updatedAt": {
        "type": "string",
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
  "DbcatSourceList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "sys",
      "items",
      "picked",
      "perms"
    ],
    "properties": {
      "sys": {
        "$ref": "#/components/schemas/DbcatSysRef"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatSource"
        }
      },
      "picked": {
        "type": [
          "string",
          "null"
        ]
      },
      "perms": {
        "$ref": "#/components/schemas/DbcatPerms"
      }
    },
    "description": "picked = 원천 고르기 공용 규칙(domain dbcatPickSource — 판이 있는 운영 사용 → … → 첫 원천)"
  },
  "DbcatSourceCreate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "env",
      "schemas"
    ],
    "properties": {
      "env": {
        "$ref": "#/components/schemas/DbcatEnv"
      },
      "schemas": {
        "type": "array",
        "minItems": 1,
        "maxItems": 50,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128
        }
      }
    },
    "description": "DBMS는 시스템 DBMS로 정해진다(요청에 없음). 스키마는 domain dbcatCheckSchemas로 다듬고 검사(앞뒤 공백 · Oracle/Tibero 대문자 · 시스템 스키마 막음)"
  },
  "DbcatSourceUpdate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "schemas"
    ],
    "properties": {
      "schemas": {
        "type": "array",
        "minItems": 1,
        "maxItems": 50,
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128
        }
      }
    }
  },
  "DbcatExRulesInput": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "tables",
      "cols",
      "views"
    ],
    "properties": {
      "tables": {
        "type": "array",
        "maxItems": 100,
        "items": {
          "type": "string",
          "maxLength": 128
        }
      },
      "cols": {
        "type": "array",
        "maxItems": 100,
        "items": {
          "type": "string",
          "maxLength": 128
        }
      },
      "views": {
        "type": "boolean"
      }
    },
    "description": "다듬기 전 입력 — 서버가 domain dbcatExCheck로 공백 · 대문자 · 중복을 다듬고 글자 규칙을 본다(어긋나면 400 VALIDATION_FORMAT field tables|cols)"
  },
  "DbcatFileMeta": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "name",
      "size",
      "sha256"
    ],
    "properties": {
      "name": {
        "type": "string"
      },
      "size": {
        "type": "integer",
        "minimum": 0
      },
      "sha256": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      }
    }
  },
  "DbcatWarn": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "k",
      "n",
      "sample"
    ],
    "properties": {
      "k": {
        "type": "string"
      },
      "n": {
        "type": [
          "integer",
          "null"
        ]
      },
      "sample": {
        "type": "string"
      }
    },
    "description": "경고 한 종류(domain DbcatWarn) — n = 실제 건수(null = 건수 없는 경고), sample = 앞 5건 + ‘외 n’"
  },
  "DbcatCounts": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "t",
      "c",
      "k"
    ],
    "properties": {
      "t": {
        "type": "integer",
        "minimum": 0
      },
      "c": {
        "type": "integer",
        "minimum": 0
      },
      "k": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DbcatDiff": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "tAdd",
      "tDel",
      "cAdd",
      "cDel",
      "cChg",
      "total"
    ],
    "properties": {
      "tAdd": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "tDel": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "cAdd": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "cDel": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "cChg": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "key",
            "from",
            "to",
            "fields"
          ],
          "properties": {
            "key": {
              "type": "string"
            },
            "from": {
              "type": "string"
            },
            "to": {
              "type": "string"
            },
            "fields": {
              "type": "array",
              "items": {
                "type": "string",
                "enum": [
                  "타입",
                  "길이",
                  "단위",
                  "정밀도",
                  "소수점",
                  "NULL"
                ]
              }
            }
          }
        }
      },
      "total": {
        "type": "integer",
        "minimum": 0
      }
    },
    "description": "domain dbcatDiff — 비교 키 = 스키마 · 테이블 · 컬럼 원래 철자, 변경은 필드별"
  },
  "DbcatKinds": {
    "type": "object",
    "additionalProperties": false,
    "required": [],
    "properties": {
      "tables": {
        "type": "string"
      },
      "columns": {
        "type": "string"
      },
      "cons": {
        "type": "string"
      },
      "ddl": {
        "type": "string",
        "description": "DDL 읽기 — 읽은 파일 이름(‘, ’로 이음)"
      }
    },
    "description": "종류 → 파일 이름(판별된 것만). DDL 미리보기는 ddl 하나"
  },
  "DbcatPreview": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "sourceId",
      "status",
      "fingerprint",
      "files",
      "ok",
      "blocks",
      "warns",
      "counts",
      "kinds",
      "prevSnapshotId",
      "diff",
      "createdAt",
      "createdBy",
      "expiresAt",
      "method"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "sourceId": {
        "type": "string"
      },
      "status": {
        "type": "string",
        "enum": [
          "reading",
          "ready",
          "failed"
        ]
      },
      "fingerprint": {
        "type": "string"
      },
      "files": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatFileMeta"
        }
      },
      "ok": {
        "type": [
          "boolean",
          "null"
        ]
      },
      "blocks": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "warns": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatWarn"
        }
      },
      "counts": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatCounts"
          },
          {
            "type": "null"
          }
        ]
      },
      "kinds": {
        "$ref": "#/components/schemas/DbcatKinds"
      },
      "prevSnapshotId": {
        "type": [
          "string",
          "null"
        ]
      },
      "diff": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatDiff"
          },
          {
            "type": "null"
          }
        ]
      },
      "createdAt": {
        "type": "string",
        "format": "date-time"
      },
      "createdBy": {
        "type": "string"
      },
      "expiresAt": {
        "type": "string",
        "format": "date-time"
      },
      "method": {
        "type": "string",
        "enum": [
          "file",
          "ddl"
        ],
        "description": "읽은 방식 — file = CSV · 엑셀(domain dbcatParse), ddl = .sql · .ddl(@neodb/rules dbcatDdlParse — T-P5-101 파서). 판의 method로 그대로 저장된다"
      }
    },
    "description": "미리보기(저장하지 않은 읽기 결과). CSV만이면 올리기 응답에서 바로 ready, 엑셀(.xlsx)이 있으면 reading → worker가 시트를 행 배열로 바꿔 domain dbcatParseRows(CSV와 같은 막음/경고)로 판정 → ready · failed. ok · counts · diff는 ready 전에는 null. fingerprint = 만든 때의 원천 id · 스키마 지문(domain dbcatFingerprint) — 판 저장 요청에 그대로 보낸다 · method = ddl이면 .sql · .ddl을 @neodb/rules dbcatDdlParse로 읽은 결과(kinds.ddl = 파일 이름, 데이터 모양은 CSV 판과 같고 행 수 · 통계 칸만 빔, 저장하면 판 fmt = ddl — C3 §2-3 · D-167)"
  },
  "DbcatSnapshot": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "sourceId",
      "seq",
      "method",
      "fmt",
      "files",
      "counts",
      "warns",
      "collectedAt",
      "collectedBy",
      "collectedByName"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
      },
      "sourceId": {
        "type": "string"
      },
      "seq": {
        "type": "integer",
        "minimum": 1
      },
      "method": {
        "type": "string",
        "enum": [
          "file",
          "ddl",
          "conn"
        ]
      },
      "fmt": {
        "type": "string",
        "description": "판 형식(domain DBCAT_SNAPSHOT_FMTS · dbcatSnapshotFmt) — 파일 · 접속 판 v1, DDL 판(method ddl) ddl(C3 §2-3). DB snapshots_fmt_ck가 method ddl ⇔ fmt ddl을 지킨다",
        "enum": [
          "v1",
          "ddl"
        ]
      },
      "files": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatFileMeta"
        }
      },
      "counts": {
        "$ref": "#/components/schemas/DbcatCounts"
      },
      "warns": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "collectedAt": {
        "type": "string",
        "format": "date-time"
      },
      "collectedBy": {
        "type": [
          "string",
          "null"
        ]
      },
      "collectedByName": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "description": "판(불변 — 고치기 · 지우기 없음). warns = 저장 때 경고 글(domain dbcatWarnText)"
  },
  "DbcatSnapshotPage": {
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
          "$ref": "#/components/schemas/DbcatSnapshot"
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
  "DbcatSnapshotSave": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "previewId",
      "fingerprint"
    ],
    "properties": {
      "previewId": {
        "type": "string",
        "format": "uuid"
      },
      "fingerprint": {
        "type": "string",
        "minLength": 1,
        "maxLength": 8000
      }
    }
  },
  "DbcatSnapshotSaved": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "snapshot",
      "diff"
    ],
    "properties": {
      "snapshot": {
        "$ref": "#/components/schemas/DbcatSnapshot"
      },
      "diff": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatDiff"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "DbcatTable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "s",
      "t",
      "ty",
      "cm",
      "rows",
      "an",
      "pt"
    ],
    "properties": {
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "ty": {
        "type": "string",
        "enum": [
          "TABLE",
          "VIEW",
          "MVIEW"
        ]
      },
      "cm": {
        "type": "string"
      },
      "rows": {
        "type": [
          "integer",
          "null"
        ]
      },
      "an": {
        "type": "string"
      },
      "pt": {
        "type": "string",
        "enum": [
          "Y",
          "N"
        ]
      }
    }
  },
  "DbcatTableRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "s",
      "t",
      "ty",
      "cm",
      "rows",
      "an",
      "pt",
      "cols",
      "pk"
    ],
    "properties": {
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "ty": {
        "type": "string",
        "enum": [
          "TABLE",
          "VIEW",
          "MVIEW"
        ]
      },
      "cm": {
        "type": "string"
      },
      "rows": {
        "type": [
          "integer",
          "null"
        ]
      },
      "an": {
        "type": "string"
      },
      "pt": {
        "type": "string",
        "enum": [
          "Y",
          "N"
        ]
      },
      "cols": {
        "type": "integer",
        "minimum": 0
      },
      "pk": {
        "type": "boolean"
      }
    },
    "description": "목록 행 — 테이블 칸 + 컬럼 수 · PK 유무"
  },
  "DbcatTablePage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "total",
      "chips"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatTableRow"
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
      },
      "chips": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "all",
          "noPk",
          "noCm",
          "views"
        ],
        "properties": {
          "all": {
            "type": "integer"
          },
          "noPk": {
            "type": "integer"
          },
          "noCm": {
            "type": "integer"
          },
          "views": {
            "type": "integer"
          }
        }
      }
    }
  },
  "DbcatColumn": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "s",
      "t",
      "i",
      "c",
      "dt",
      "len",
      "cu",
      "p",
      "sc",
      "nl",
      "df",
      "cm",
      "typeText",
      "pk"
    ],
    "properties": {
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "i": {
        "type": [
          "integer",
          "null"
        ]
      },
      "c": {
        "type": "string"
      },
      "dt": {
        "type": "string"
      },
      "len": {
        "type": [
          "integer",
          "null"
        ]
      },
      "cu": {
        "type": "string"
      },
      "p": {
        "type": [
          "integer",
          "null"
        ]
      },
      "sc": {
        "type": [
          "integer",
          "null"
        ]
      },
      "nl": {
        "type": "string",
        "enum": [
          "Y",
          "N"
        ]
      },
      "df": {
        "type": "string"
      },
      "cm": {
        "type": "string"
      },
      "typeText": {
        "type": "string"
      },
      "pk": {
        "type": "boolean"
      }
    }
  },
  "DbcatCons": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "s",
      "t",
      "k",
      "ty",
      "c",
      "pos",
      "rs",
      "rt",
      "rc",
      "dr"
    ],
    "properties": {
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "k": {
        "type": "string"
      },
      "ty": {
        "type": "string",
        "enum": [
          "P",
          "U",
          "R",
          "C"
        ]
      },
      "c": {
        "type": "string"
      },
      "pos": {
        "type": "integer",
        "minimum": 1
      },
      "rs": {
        "type": "string"
      },
      "rt": {
        "type": "string"
      },
      "rc": {
        "type": "string"
      },
      "dr": {
        "type": "string"
      }
    }
  },
  "DbcatTableDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "snapshotId",
      "table",
      "columns",
      "cons"
    ],
    "properties": {
      "snapshotId": {
        "type": "string"
      },
      "table": {
        "$ref": "#/components/schemas/DbcatTable"
      },
      "columns": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatColumn"
        }
      },
      "cons": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatCons"
        }
      }
    },
    "description": "테이블 상세(BH-db-catalog-026) — 키 표는 다른 스키마 참조면 ‘스키마.테이블(컬럼)’(V1-10), 제약 이름이 무엇이든(__proto__ 등) 그대로"
  },
  "DbcatMatchRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "area",
      "areaName",
      "t",
      "s",
      "c",
      "kind",
      "mt",
      "dt",
      "items"
    ],
    "properties": {
      "area": {
        "type": [
          "string",
          "null"
        ]
      },
      "areaName": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "s": {
        "type": "string"
      },
      "c": {
        "type": "string"
      },
      "kind": {
        "type": "string",
        "enum": [
          "same",
          "diff",
          "model",
          "db",
          "ex"
        ]
      },
      "mt": {
        "type": "string"
      },
      "dt": {
        "type": "string"
      },
      "items": {
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "타입",
            "길이",
            "정밀도",
            "소수점",
            "NULL",
            "PK",
            "FK"
          ]
        }
      },
      "why": {
        "type": "string"
      }
    }
  },
  "DbcatMatchTable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "area",
      "areaName",
      "t",
      "s",
      "dbt",
      "side",
      "same",
      "total",
      "ex",
      "rate"
    ],
    "properties": {
      "area": {
        "type": [
          "string",
          "null"
        ]
      },
      "areaName": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "s": {
        "type": "string"
      },
      "dbt": {
        "type": "string"
      },
      "side": {
        "type": "string",
        "enum": [
          "both",
          "model",
          "db"
        ]
      },
      "same": {
        "type": "integer"
      },
      "total": {
        "type": "integer"
      },
      "ex": {
        "type": "string"
      },
      "rate": {
        "type": [
          "number",
          "null"
        ]
      }
    }
  },
  "DbcatMatchArea": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "area",
      "name",
      "tables",
      "same",
      "total",
      "rate"
    ],
    "properties": {
      "area": {
        "type": [
          "string",
          "null"
        ]
      },
      "name": {
        "type": "string"
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ]
      },
      "label": {
        "type": "string"
      },
      "tables": {
        "type": "integer"
      },
      "same": {
        "type": "integer"
      },
      "total": {
        "type": "integer"
      },
      "rate": {
        "type": [
          "number",
          "null"
        ]
      }
    }
  },
  "DbcatMatch": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "runId",
      "snapshotId",
      "sourceId",
      "dbms",
      "basis",
      "used",
      "noConf",
      "dup",
      "dbDup",
      "sys",
      "counts",
      "ex",
      "areas",
      "tables",
      "rows"
    ],
    "properties": {
      "runId": {
        "type": "string",
        "format": "uuid"
      },
      "snapshotId": {
        "type": "string"
      },
      "sourceId": {
        "type": "string"
      },
      "dbms": {
        "$ref": "#/components/schemas/DbcatDbms"
      },
      "basis": {
        "type": "string",
        "enum": [
          "conf",
          "work"
        ]
      },
      "used": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatRunRef"
        }
      },
      "noConf": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "dup": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "t",
            "keep",
            "skip"
          ],
          "properties": {
            "t": {
              "type": "string"
            },
            "keep": {
              "type": "string"
            },
            "skip": {
              "type": "string"
            }
          }
        }
      },
      "dbDup": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "sys": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "same",
          "total",
          "rate"
        ],
        "properties": {
          "same": {
            "type": "integer"
          },
          "total": {
            "type": "integer"
          },
          "rate": {
            "type": [
              "number",
              "null"
            ]
          }
        }
      },
      "counts": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "same",
          "diff",
          "model",
          "db",
          "ex"
        ],
        "properties": {
          "same": {
            "type": "integer"
          },
          "diff": {
            "type": "integer"
          },
          "model": {
            "type": "integer"
          },
          "db": {
            "type": "integer"
          },
          "ex": {
            "type": "integer"
          }
        }
      },
      "ex": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "tables",
          "cols",
          "views",
          "rules",
          "isDefault"
        ],
        "properties": {
          "tables": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "cols": {
            "type": "integer"
          },
          "views": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "rules": {
            "$ref": "#/components/schemas/DbcatExRules"
          },
          "isDefault": {
            "type": "boolean"
          }
        }
      },
      "areas": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatMatchArea"
        }
      },
      "tables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatMatchTable"
        }
      },
      "rows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatMatchRow"
        }
      }
    },
    "description": "domain dbcatMatch 결과 — 일치율 = 일치 ÷ (모델 ∪ DB 컬럼, 제외 뺌), DB에만 테이블 = ‘영역 미배정’(시스템 단위만). used[].label = 실제 기준 글(작업본이 열람 제한이면 확정본 — C2X-01)"
  },
  "DbcatConformRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "s",
      "t",
      "c",
      "type",
      "cm",
      "st"
    ],
    "properties": {
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "c": {
        "type": "string"
      },
      "type": {
        "type": "string"
      },
      "cm": {
        "type": "string"
      },
      "st": {
        "type": "string",
        "enum": [
          "ok",
          "dom",
          "term",
          "word",
          "ex"
        ]
      },
      "why": {
        "type": "string"
      },
      "term": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "name",
          "abbr",
          "src",
          "dom"
        ],
        "properties": {
          "name": {
            "type": "string"
          },
          "abbr": {
            "type": "string"
          },
          "src": {
            "type": "string",
            "enum": [
              "common",
              "org"
            ]
          },
          "dom": {
            "type": "string"
          }
        }
      },
      "termType": {
        "type": "string"
      },
      "nomap": {
        "type": "boolean"
      },
      "cmHit": {
        "type": "boolean"
      },
      "miss": {
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "DbcatConform": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "runId",
      "snapshotId",
      "sourceId",
      "dictGen",
      "counts",
      "judged",
      "okCommon",
      "rate",
      "tables",
      "rules",
      "rows"
    ],
    "properties": {
      "runId": {
        "type": "string",
        "format": "uuid"
      },
      "snapshotId": {
        "type": "string"
      },
      "sourceId": {
        "type": "string"
      },
      "dictGen": {
        "type": [
          "string",
          "null"
        ]
      },
      "counts": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "ok",
          "dom",
          "term",
          "word",
          "ex"
        ],
        "properties": {
          "ok": {
            "type": "integer"
          },
          "dom": {
            "type": "integer"
          },
          "term": {
            "type": "integer"
          },
          "word": {
            "type": "integer"
          },
          "ex": {
            "type": "integer"
          }
        }
      },
      "judged": {
        "type": "integer"
      },
      "okCommon": {
        "type": "integer"
      },
      "rate": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "org",
          "common"
        ],
        "properties": {
          "org": {
            "type": [
              "number",
              "null"
            ]
          },
          "common": {
            "type": [
              "number",
              "null"
            ]
          }
        }
      },
      "tables": {
        "type": "array",
        "items": {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "s",
            "t",
            "ok",
            "n",
            "rate"
          ],
          "properties": {
            "s": {
              "type": "string"
            },
            "t": {
              "type": "string"
            },
            "ok": {
              "type": "integer"
            },
            "n": {
              "type": "integer"
            },
            "rate": {
              "type": [
                "number",
                "null"
              ]
            }
          }
        }
      },
      "rules": {
        "$ref": "#/components/schemas/DbcatExRules"
      },
      "rows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatConformRow"
        }
      }
    },
    "description": "domain dbcatConform 결과 — rate.org = 전체 사전 기준(공통 + 기관), rate.common = 그중 공통표준. 분모는 둘 다 judged(제외 뺌). 도메인 물리 타입을 못 구하면 dom + nomap(표준 아님)"
  },
  "DbcatSystemSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "source",
      "snapshot",
      "days",
      "stale",
      "match",
      "conform"
    ],
    "properties": {
      "source": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "id",
              "env",
              "status"
            ],
            "properties": {
              "id": {
                "type": "string"
              },
              "env": {
                "$ref": "#/components/schemas/DbcatEnv"
              },
              "status": {
                "$ref": "#/components/schemas/DbcatSourceStatus"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "snapshot": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatSnapRef"
          },
          {
            "type": "null"
          }
        ]
      },
      "days": {
        "type": [
          "integer",
          "null"
        ]
      },
      "stale": {
        "type": "boolean"
      },
      "match": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "rate",
              "same",
              "total"
            ],
            "properties": {
              "rate": {
                "type": [
                  "number",
                  "null"
                ]
              },
              "same": {
                "type": "integer"
              },
              "total": {
                "type": "integer"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "conform": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "rate",
              "ok",
              "judged"
            ],
            "properties": {
              "rate": {
                "type": [
                  "number",
                  "null"
                ]
              },
              "ok": {
                "type": "integer"
              },
              "judged": {
                "type": "integer"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "description": "시스템 홈 ‘DB 카탈로그’ 칸(05-c2 §7) — dbcatPickSource 원천의 최신 판. 판 없음 = snapshot null(‘수집 없음’), stale = 14일 넘음(‘수집 n일 지남’). match = 확정본 기준 일치율, conform = 전체 사전 기준. dbcat.view가 없으면 화면은 칸을 숨긴다(이 요청은 403)"
  },
  "DbcatAreaSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "sourceId",
      "snapshotId",
      "basis",
      "used",
      "counts",
      "rate",
      "rows"
    ],
    "properties": {
      "sourceId": {
        "type": [
          "string",
          "null"
        ]
      },
      "snapshotId": {
        "type": [
          "string",
          "null"
        ]
      },
      "basis": {
        "type": "string",
        "enum": [
          "conf",
          "work"
        ],
        "description": "요청 기준(없으면 확정본이 있으면 conf, 없으면 work)"
      },
      "used": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatRunRef"
          },
          {
            "type": "null"
          }
        ],
        "description": "이 영역의 실제 비교본 — 판이 없거나 확정본 기준에서 확정본이 없어 빠지면 null"
      },
      "counts": {
        "oneOf": [
          {
            "type": "object",
            "additionalProperties": false,
            "required": [
              "model",
              "db",
              "diff"
            ],
            "properties": {
              "model": {
                "type": "integer"
              },
              "db": {
                "type": "integer"
              },
              "diff": {
                "type": "integer"
              }
            }
          },
          {
            "type": "null"
          }
        ]
      },
      "rate": {
        "type": [
          "number",
          "null"
        ]
      },
      "rows": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatMatchRow"
        }
      }
    },
    "description": "ddl.html ‘DBMS 비교’ 패널(05-c2 §7) — 이 업무 영역을 고른 원천(없으면 dbcatPickSource)의 최신 판과 고른 기준(확정본 · 작업본)으로 비교(이 영역 테이블만). rows = 다른 행 앞 6개. 판이 없으면 snapshotId null(‘수집한 판이 없습니다’)"
  },
  "DbcatOutputCard": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "title",
      "sourceId",
      "snapshotId",
      "rate",
      "summary"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "dbcat-match",
          "dbcat-conform"
        ]
      },
      "title": {
        "type": "string"
      },
      "sourceId": {
        "type": [
          "string",
          "null"
        ]
      },
      "snapshotId": {
        "type": [
          "string",
          "null"
        ]
      },
      "rate": {
        "type": [
          "number",
          "null"
        ]
      },
      "summary": {
        "type": "string"
      }
    }
  },
  "DbcatOutputList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatOutputCard"
        }
      }
    },
    "description": "산출물 2종(05-c2 §7) — ‘모델-DB 일치 검증 결과’ · ‘DB 표준 준수 진단’. 미리보기 · 내려받기는 카탈로그 화면(match/conform export)으로"
  },
  "DbcatPreviewUpload": {
    "type": "object",
    "required": [
      "files"
    ],
    "properties": {
      "files": {
        "type": "array",
        "minItems": 1,
        "maxItems": 10,
        "items": {
          "type": "string",
          "format": "binary"
        },
        "description": "CSV(UTF-8 · CP949, 첫 줄 = 열 이름) · 엑셀(.xlsx — 첫 시트 첫 행 = 열 이름). 종류(테이블 · 컬럼 · 제약)는 열 구성으로 판별(파일 이름 무관)"
      }
    }
  },
  "DbcatRunRef": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "area",
      "name",
      "ver",
      "label",
      "basis",
      "seq"
    ],
    "properties": {
      "area": {
        "type": "string"
      },
      "name": {
        "type": "string"
      },
      "ver": {
        "type": [
          "integer",
          "null"
        ]
      },
      "label": {
        "type": "string"
      },
      "basis": {
        "type": "string",
        "enum": [
          "conf",
          "work"
        ],
        "description": "실제 비교본 — areaView 판정 결과(요청이 작업본이어도 결재 중 열람 제한이면 conf, C2X-01)"
      },
      "seq": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 0,
        "description": "작업본 변경 시퀀스(model 작업본 (ver, seq)의 seq) — basis = work면 값, conf면 null"
      }
    },
    "description": "비교에 실제로 쓴 영역 하나(domain DbcatRunRef) — 재사용 키 dbcatMatchRunKey의 입력. label = 실제 기준 글"
  },
  "DbcatImportGate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "role",
      "why"
    ],
    "properties": {
      "role": {
        "type": "boolean"
      },
      "why": {
        "type": [
          "string",
          "null"
        ]
      }
    },
    "description": "가져오기 표시 판정(C3 §1 3단) — role=false: dbcat.import 역할 없음 → 고르기 칸 · [모델로 가져오기] 숨김 + 안내(domain DBCAT_IMPORT_WHY.role). role=true · why 있음: 담당 밖 시스템 · 사용 중지 · 최신 판 아님 · 가져올 영역 없음 → 흐리게 + why. role=true · why=null: 가져올 수 있음"
  },
  "DbcatImportCand": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "s",
      "t",
      "cm",
      "total",
      "dup"
    ],
    "properties": {
      "key": {
        "type": "string",
        "description": "‘스키마.테이블’(판의 원래 철자) — 가져오기 미리보기 · 실행 tables의 값"
      },
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "cm": {
        "type": "string",
        "description": "테이블 코멘트(없으면 빈 글)"
      },
      "total": {
        "type": "integer",
        "minimum": 0,
        "description": "컬럼 수"
      },
      "dup": {
        "type": "string",
        "description": "빈 글 = 고를 수 있음. 아니면 흐린 줄 이유 ‘같은 이름이 앞 스키마 X에 있어 그 테이블만 가져옵니다’"
      }
    },
    "description": "DB에만 있는 테이블 후보 한 줄(domain DbcatImportCand · dbcatImportCands)"
  },
  "DbcatImportCandidates": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "snapshotId",
      "items"
    ],
    "properties": {
      "snapshotId": {
        "type": "string"
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatImportCand"
        }
      }
    },
    "description": "판의 DB에만 있는 테이블 후보(C3 §3-1) — 같은 시스템 모든 업무 영역 기준(가져오기 판정과 같음). 업무 영역 이름 · id는 싣지 않는다"
  },
  "DbcatImportVerdict": {
    "type": "string",
    "enum": [
      "add",
      "skip",
      "out"
    ],
    "description": "domain DBCAT_IMPORT_VERDICTS — 추가 · 건너뜀(같은 시스템 어느 영역의 작업본 · 확정본에 같은 물리명, 대소문자 무시) · 뺌(뷰 · 구체화 뷰 · 제외 규칙)"
  },
  "DbcatImportPreviewRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "areaId",
      "tables"
    ],
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid",
        "description": "대상 업무 영역 — 판 원천의 시스템 소속 · 사용 중이어야 한다(아니면 422 DBCAT_AREA_MISMATCH)"
      },
      "tables": {
        "type": "array",
        "maxItems": 2000,
        "items": {
          "type": "string",
          "minLength": 3,
          "maxLength": 300
        },
        "description": "고른 테이블 ‘스키마.테이블’(판의 원래 철자). 비면 422 DBCAT_IMPORT_EMPTY"
      }
    }
  },
  "DbcatImportPlanTable": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "key",
      "s",
      "t",
      "cm",
      "cols",
      "verdict",
      "why"
    ],
    "properties": {
      "key": {
        "type": "string"
      },
      "s": {
        "type": "string"
      },
      "t": {
        "type": "string"
      },
      "cm": {
        "type": "string"
      },
      "cols": {
        "type": "integer",
        "minimum": 0
      },
      "verdict": {
        "$ref": "#/components/schemas/DbcatImportVerdict"
      },
      "why": {
        "type": [
          "string",
          "null"
        ],
        "description": "건너뜀 · 뺌 이유 — 같은 물리명이 열람 밖 영역이면 영역 이름 대신 ‘열람 권한 밖의 업무 영역’(domain DBCAT_IMPORT_WHY.hiddenArea)"
      }
    }
  },
  "DbcatImportParent": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "kind",
      "key",
      "id"
    ],
    "properties": {
      "kind": {
        "type": "string",
        "enum": [
          "table",
          "entity"
        ]
      },
      "key": {
        "type": [
          "string",
          "null"
        ],
        "description": "kind table — 함께 가져오는 테이블 ‘스키마.테이블’"
      },
      "id": {
        "type": [
          "string",
          "null"
        ],
        "description": "kind entity — 그 영역의 기존 엔터티 id"
      }
    },
    "description": "domain DbcatImportParent — 테이블 · 관계는 스키마.테이블로 식별(같은 이름이 다른 스키마에 있어도 부모를 잘못 잇지 않게)"
  },
  "DbcatImportPlanRel": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "child",
      "k",
      "parent",
      "ident",
      "mandatory"
    ],
    "properties": {
      "child": {
        "type": "string"
      },
      "k": {
        "type": "string",
        "description": "FK 제약 이름"
      },
      "parent": {
        "$ref": "#/components/schemas/DbcatImportParent"
      },
      "ident": {
        "type": "boolean",
        "description": "식별 = FK 컬럼이 모두 PK"
      },
      "mandatory": {
        "type": "boolean",
        "description": "필수 = FK 컬럼이 모두 필수"
      }
    }
  },
  "DbcatImportCounts": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "add",
      "skip",
      "out",
      "rels",
      "fkOnly"
    ],
    "properties": {
      "add": {
        "type": "integer",
        "minimum": 0
      },
      "skip": {
        "type": "integer",
        "minimum": 0
      },
      "out": {
        "type": "integer",
        "minimum": 0
      },
      "rels": {
        "type": "integer",
        "minimum": 0
      },
      "fkOnly": {
        "type": "integer",
        "minimum": 0,
        "description": "관계 없이 속성에 ‘FK 후보’ 표시만 한 FK"
      }
    }
  },
  "DbcatImportPlan": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "snapshotId",
      "sourceId",
      "systemCode",
      "areaId",
      "areaName",
      "ver",
      "rev",
      "sig",
      "tables",
      "rels",
      "counts"
    ],
    "properties": {
      "snapshotId": {
        "type": "string"
      },
      "sourceId": {
        "type": "string"
      },
      "systemCode": {
        "type": "string",
        "description": "판 원천의 시스템(요청이 아니라 판에서 정함)"
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "areaName": {
        "type": "string"
      },
      "ver": {
        "type": "integer",
        "minimum": 1,
        "description": "대상 영역 작업 중 버전"
      },
      "rev": {
        "type": "integer",
        "minimum": 0,
        "description": "그 버전 저장본 rev — 실행 요청에 그대로"
      },
      "sig": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$",
        "description": "계획 서명(domain dbcatImportSig — 원천 · 판 · 시스템 · 영역 · 버전 · rev · 테이블별 판정 · 관계 부모). 실행 요청에 그대로"
      },
      "tables": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatImportPlanTable"
        }
      },
      "rels": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatImportPlanRel"
        }
      },
      "counts": {
        "$ref": "#/components/schemas/DbcatImportCounts"
      }
    },
    "description": "가져오기 계획(저장하지 않음) — 기존 테이블 · 관계는 바꾸지 않고 추가만(RV-R01 DDL 가져오기와 같은 규칙)"
  },
  "DbcatImportRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "areaId",
      "tables",
      "sig",
      "rev"
    ],
    "properties": {
      "areaId": {
        "type": "string",
        "format": "uuid",
        "description": "대상 업무 영역 — 판 원천의 시스템 소속 · 사용 중이어야 한다(아니면 422 DBCAT_AREA_MISMATCH)"
      },
      "tables": {
        "type": "array",
        "maxItems": 2000,
        "items": {
          "type": "string",
          "minLength": 3,
          "maxLength": 300
        },
        "description": "고른 테이블 ‘스키마.테이블’(판의 원래 철자). 비면 422 DBCAT_IMPORT_EMPTY"
      },
      "sig": {
        "type": "string",
        "pattern": "^[0-9a-f]{64}$"
      },
      "rev": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "DbcatImportResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "importId",
      "areaId",
      "ver",
      "changeBatchId",
      "viewName",
      "counts"
    ],
    "properties": {
      "importId": {
        "type": "string",
        "format": "uuid",
        "description": "model-imports 이력 한 건(kind dbcat) — modelImportsGet · modelImportsUndo로 이어진다"
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "changeBatchId": {
        "type": "string",
        "format": "uuid",
        "description": "model.change_batches(kind import_dbcat) — 가져오기 묶음 id(만든 엔터티 · 속성 · 관계 · 보기에 단다)"
      },
      "viewName": {
        "type": "string",
        "description": "domain dbcatImportViewName — ‘가져온 테이블 (DB 카탈로그 <판>)’"
      },
      "counts": {
        "$ref": "#/components/schemas/DbcatImportCounts"
      }
    }
  },
  "DbcatArchivedSource": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "systemCode",
      "sysName",
      "archivedAt",
      "env",
      "dbms",
      "schemas",
      "snapCount",
      "lastSnap"
    ],
    "properties": {
      "id": {
        "type": "string",
        "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
      },
      "systemCode": {
        "type": "string"
      },
      "sysName": {
        "type": "string",
        "description": "영구 삭제 때 남긴 시스템 이름 사본(dbcat.sources.sys_name_snapshot)"
      },
      "archivedAt": {
        "type": "string",
        "format": "date-time",
        "description": "영구 삭제일(dbcat.sources.archived_at)"
      },
      "env": {
        "$ref": "#/components/schemas/DbcatEnv"
      },
      "dbms": {
        "$ref": "#/components/schemas/DbcatDbms"
      },
      "schemas": {
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "snapCount": {
        "type": "integer",
        "minimum": 0
      },
      "lastSnap": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/DbcatSnapRef"
          },
          {
            "type": "null"
          }
        ]
      }
    },
    "description": "보관 원천 — 시스템 목록에 없는 코드(영구 삭제 끝)의 원천. 고르기 글 = domain dbcatArchiveLabel(‘<시스템 이름>(<코드>) · 환경 · 스키마’)"
  },
  "DbcatArchivedSourceList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/DbcatArchivedSource"
        }
      }
    },
    "description": "없으면 빈 목록 — 화면 ‘보관된 카탈로그가 없습니다’"
  }
} as const;

export const DBCAT_OPS = {
  "dbcatListSources": {
    "summary": "시스템의 수집 원천 목록 · 고른 원천 · 이 계정의 표시 판정",
    "description": "BH-db-catalog-001 · 004 · 007 · 010 · 011 · 039. sys.off · deleted = 사용 중지 · 삭제(30일 보관) 시스템 — 설정 권한이 있으면 열리고 쓰기는 perms.collect가 막는다(R-14). 설정 권한이 없어 다른 시스템으로 바뀌어 열린 화면(SYS_REDIRECT)은 화면이 perms.collect를 redirect로 판정한다(domain dbcatWriteGate redirected). 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        },
        "description": "시스템 코드(도메인 SYSTEM_CODE_RE)"
      }
    }
  },
  "dbcatCreateSource": {
    "summary": "수집 원천 만들기",
    "description": "BH-db-catalog-029 · 030 · 032. id = SRC-<시스템>-<OP|QA|DV>, DBMS = 시스템 DBMS(바꾸지 않음). 스키마는 domain dbcatCheckSchemas — 비면 400 VALIDATION_REQUIRED_INPUT(field schemas), 이름 규칙 · 시스템 스키마 · MySQL 대소문자 둘은 400 VALIDATION_FORMAT(field schemas, detail.why). 같은 시스템 · 환경 원천이 있으면 409 CONFLICT_DUPLICATE(field env). 감사 ‘DB 카탈로그 원천 등록’(실패하면 되돌림 — 500 SERVER_AUDIT_FAILED). 권한 dbcat.source — 범위 org(Admin만). 없으면 403 FORBIDDEN(화면은 [원천 관리]를 숨김). 서비스가 저장 직전 권한 · 시스템 상태를 다시 본다(사용 중지 · 삭제 · 대체 시스템 = 409 DBCAT_WRITE_LOCKED).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        },
        "description": "시스템 코드(도메인 SYSTEM_CODE_RE)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatUpdateSource": {
    "summary": "원천 대상 스키마 바꾸기",
    "description": "BH-db-catalog-031. 환경 · DBMS는 바꾸지 않는다. 스키마가 바뀌면 그 원천으로 만든 미리보기는 저장되지 않는다(지문이 달라짐 — 409 DBCAT_PREVIEW_CHANGED). 스키마가 그대로면 감사를 남기지 않는다(C2X-11), 바뀌면 ‘DB 카탈로그 원천 변경’(이전 → 이후). 권한 dbcat.source — 범위 org(Admin만). 없으면 403 FORBIDDEN(화면은 [원천 관리]를 숨김). 서비스가 저장 직전 권한 · 시스템 상태를 다시 본다(사용 중지 · 삭제 · 대체 시스템 = 409 DBCAT_WRITE_LOCKED).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatStopSource": {
    "summary": "원천 수집 중지",
    "description": "BH-db-catalog-011 · 031. 중지해도 저장한 판은 그대로 보인다. 이미 중지면 409 CONFLICT_STATE. 감사 ‘DB 카탈로그 원천 변경’(상태 사용 → 중지). 권한 dbcat.source — 범위 org(Admin만). 없으면 403 FORBIDDEN(화면은 [원천 관리]를 숨김). 서비스가 저장 직전 권한 · 시스템 상태를 다시 본다(사용 중지 · 삭제 · 대체 시스템 = 409 DBCAT_WRITE_LOCKED).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatResumeSource": {
    "summary": "원천 다시 사용",
    "description": "BH-db-catalog-011(원천 관리에서 다시 사용으로). 이미 사용이면 409 CONFLICT_STATE. 감사 ‘DB 카탈로그 원천 변경’(상태 중지 → 사용). 권한 dbcat.source — 범위 org(Admin만). 없으면 403 FORBIDDEN(화면은 [원천 관리]를 숨김). 서비스가 저장 직전 권한 · 시스템 상태를 다시 본다(사용 중지 · 삭제 · 대체 시스템 = 409 DBCAT_WRITE_LOCKED).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatSaveExclusions": {
    "summary": "비교 제외 규칙 저장",
    "description": "BH-db-catalog-048 · 055 · 05-c2 §4 · C2X-11. domain dbcatExCheck로 다듬고 검사(어긋나면 400 VALIDATION_FORMAT field tables | cols). 감사 ‘DB 카탈로그 비교 제외 규칙 변경’(이전 → 이후, domain dbcatExText) — 실패하면 되돌림. 다른 역할은 모델 비교 응답의 ex.rules로 읽기만. 권한 dbcat.source — 범위 org(Admin만). 없으면 403 FORBIDDEN(화면은 [원천 관리]를 숨김). 서비스가 저장 직전 권한 · 시스템 상태를 다시 본다(사용 중지 · 삭제 · 대체 시스템 = 409 DBCAT_WRITE_LOCKED).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      },
      "If-Match": {
        "name": "If-Match",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "읽을 때 받은 원천 rev(ETag). 다르면 409 CONFLICT_STALE_REVISION, 빠지면 400 VALIDATION_REQUIRED_INPUT(field If-Match)"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatGetExtractSql": {
    "summary": "추출 SQL 내려받기",
    "description": "BH-db-catalog-009. domain dbcatSql(원천 DBMS · 스키마, 출력 열 = 형식 v1 별칭, 시스템 스키마 제외) 글을 BOM 없이 내려준다. 파일 이름 = domain dbcatSqlFileName(neodb-catalog-<원천>-<dbms>.sql). 원천 수집 중지 · 시스템 사용 중지/삭제면 409 DBCAT_WRITE_LOCKED. 권한 dbcat.collect — 범위 sys(Admin은 모든 시스템 · 그 시스템 담당 DA · 담당 모델러만, CAT-10). 없으면 403 FORBIDDEN(화면은 숨기지 않고 흐리게 + 이유 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’). 서비스가 쓰기 직전 domain dbcatWriteGate로 다시 판정 — 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION, 시스템 사용 중지 · 삭제 · 대체 시스템 · 원천 수집 중지면 409 DBCAT_WRITE_LOCKED(detail.reason · why).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      }
    }
  },
  "dbcatCreatePreview": {
    "summary": "카탈로그 파일 올리기 → 미리보기",
    "description": "BH-db-catalog-012 · 014 · 015 · 016 · 035. **읽기 전에** Content-Length · 파일 크기 합계가 100MB(domain DBCAT_LIMIT.bytes)를 넘으면 413 DBCAT_FILE_TOO_LARGE(본문을 읽지 않음, R-08). CSV · xlsx가 아닌 파일은 400 DBCAT_FILE_TYPE(field files). 파일은 업로드 검사(quarantine)를 거친다. CSV만이면 domain dbcatDecode(엄격 UTF-8 → CP949) → dbcatParse로 바로 판정해 201(status ready). 엑셀이 있으면 202(status reading) — worker(apps/worker, exceljs)가 첫 시트를 행 배열로 바꿔 dbcatParseRows로 같은 막음/경고를 만든 뒤 ready · failed(조정자 답 2026-12-15 (가)). 막음이 있어도 미리보기는 만든다(ok=false, blocks). 미리보기는 저장하지 않고 원천 지문에 묶인다(R-04) · 만든 사람만 읽는다 · 1시간 뒤 사라진다. 원천 수집 중지 · 시스템 사용 중지/삭제면 409 DBCAT_WRITE_LOCKED. 권한 dbcat.collect — 범위 sys(Admin은 모든 시스템 · 그 시스템 담당 DA · 담당 모델러만, CAT-10). 없으면 403 FORBIDDEN(화면은 숨기지 않고 흐리게 + 이유 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’). 서비스가 쓰기 직전 domain dbcatWriteGate로 다시 판정 — 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION, 시스템 사용 중지 · 삭제 · 대체 시스템 · 원천 수집 중지면 409 DBCAT_WRITE_LOCKED(detail.reason · why). **DDL 파일(C3 · T-P5-208)**: .sql · .ddl이면 @neodb/rules dbcatDdlParse(T-P5-101 parseDdl을 부름 — 프런트 · 서버 같은 함수)로 동기 판정해 201(status ready · method ddl · kinds.ddl). 파일 형식은 domain dbcatUploadKind로 먼저 본다 — CSV · 엑셀과 DDL을 함께 올리면 422 DBCAT_MIXED_FORMAT(읽지 않음, 한 판은 한 방식), 모르는 꼬리는 400 DBCAT_FILE_TYPE. 인코딩 · 100MB · 원천 지문 · 권한은 CSV와 같다. DDL 막는 문제(닫히지 않은 따옴표 · 주석, 괄호 짝, 타입 인수, 같은 테이블 · 컬럼 두 번, 제약 컬럼 목록 · REFERENCES 없음, CREATE TABLE 없음, 모두 원천 스키마 밖)는 blocks에 ‘<파일> <줄>행: 이유’로 — 미리보기는 만든다(ok=false).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatGetPreview": {
    "summary": "미리보기 상태 · 결과",
    "description": "BH-db-catalog-014 · 015 · 016. 엑셀 읽기(reading) 진행을 본다(P3 엑셀 일괄과 같은 모양 — 화면이 1초 간격으로 다시 읽는다). 만든 사람이 아니거나 시간이 지났으면 404 NOT_FOUND. 권한 dbcat.collect — 범위 sys(Admin은 모든 시스템 · 그 시스템 담당 DA · 담당 모델러만, CAT-10). 없으면 403 FORBIDDEN(화면은 숨기지 않고 흐리게 + 이유 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’). 서비스가 쓰기 직전 domain dbcatWriteGate로 다시 판정 — 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION, 시스템 사용 중지 · 삭제 · 대체 시스템 · 원천 수집 중지면 409 DBCAT_WRITE_LOCKED(detail.reason · why).",
    "params": {
      "previewId": {
        "name": "previewId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      }
    }
  },
  "dbcatDiscardPreview": {
    "summary": "미리보기 버리기([취소])",
    "description": "BH-db-catalog-018. 아무것도 저장하지 않는다(감사 없음). 이미 없으면 404 NOT_FOUND. 권한 dbcat.collect — 범위 sys(Admin은 모든 시스템 · 그 시스템 담당 DA · 담당 모델러만, CAT-10). 없으면 403 FORBIDDEN(화면은 숨기지 않고 흐리게 + 이유 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’). 서비스가 쓰기 직전 domain dbcatWriteGate로 다시 판정 — 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION, 시스템 사용 중지 · 삭제 · 대체 시스템 · 원천 수집 중지면 409 DBCAT_WRITE_LOCKED(detail.reason · why).",
    "params": {
      "previewId": {
        "name": "previewId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatSaveSnapshot": {
    "summary": "판으로 저장",
    "description": "BH-db-catalog-017 · 037 · 038. 저장 직전 다시 본다: 미리보기의 원천 · 지문이 지금 원천(domain dbcatFingerprint)과 요청 fingerprint와 모두 같아야 한다 — 다르면 409 DBCAT_PREVIEW_CHANGED(R-04) — 지문이 다르면 detail { preview, current }(미리보기 지문 · 지금 지문), 다른 원천의 미리보기면 미리보기 쪽 원천을 드러내지 않으려 detail { fingerprint }(지금 지문만, F-1713). 미리보기가 reading · failed면 409 DBCAT_PREVIEW_NOT_READY, 막음이 남았으면 422 DBCAT_BLOCKED(detail.blocks). 권한 · 원천 수집 중지 · 시스템 상태는 dbcatWriteGate(403 · 409 DBCAT_WRITE_LOCKED). 새 판 id = CAT-<원천 꼬리>-<seq>(원천을 잠그고 seq + 1), 판 · 판 행을 한 트랜잭션에 넣고 감사 ‘DB 카탈로그 판 저장’(실패하면 되돌림 — 500 SERVER_AUDIT_FAILED). 응답 diff = 이전 판 대비(첫 판이면 null). 판은 불변. 권한 dbcat.collect — 범위 sys(Admin은 모든 시스템 · 그 시스템 담당 DA · 담당 모델러만, CAT-10). 없으면 403 FORBIDDEN(화면은 숨기지 않고 흐리게 + 이유 ‘Admin · 이 시스템 담당 DA · 담당 모델러만 할 수 있습니다’). 서비스가 쓰기 직전 domain dbcatWriteGate로 다시 판정 — 권한이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION, 시스템 사용 중지 · 삭제 · 대체 시스템 · 원천 수집 중지면 409 DBCAT_WRITE_LOCKED(detail.reason · why). DDL 미리보기(method ddl)를 저장하면 판 method = ddl · fmt = ddl(C3 §2-3 · D-167 — 파일 · 접속 판만 v1) · files = 올린 .sql · .ddl(이름 · 크기 · 해시), 감사 ‘DB 카탈로그 판 저장’ 이유에 ‘DDL 파일’. DDL 미리보기에 막는 문제가 남으면 422 DBCAT_DDL_INVALID(detail.blocks — CSV 막음 DBCAT_BLOCKED 대신, T-P5-208).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatListSnapshots": {
    "summary": "수집 이력(판 목록, 최근 순)",
    "description": "BH-db-catalog-019 · 020. 판은 고치기 · 지우기 없음. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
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
    }
  },
  "dbcatDiffSnapshots": {
    "summary": "판 비교(from → 이 판)",
    "description": "BH-db-catalog-022. domain dbcatDiff. from은 같은 원천의 판이어야 한다(아니면 400 VALIDATION_FORMAT field from). 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "from": {
        "name": "from",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "비교할 이전 판 id"
      }
    }
  },
  "dbcatListTables": {
    "summary": "판의 테이블 목록(검색 · 필터)",
    "description": "BH-db-catalog-023 · 024 · 025. q = 테이블명 · 테이블 코멘트 · 컬럼명 · 컬럼 코멘트(대소문자 무시 부분 일치), f = 필터 칩. 정렬 = 스키마 · 테이블 원래 철자. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 200
        }
      },
      "f": {
        "name": "f",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "noPk",
            "noCm",
            "views"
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
    }
  },
  "dbcatGetTable": {
    "summary": "테이블 상세(컬럼 · 키 · FK)",
    "description": "BH-db-catalog-026. 이름은 경로가 아닌 질의로(원래 철자 · 공백 · 점 · __proto__ 그대로). 없으면 404 NOT_FOUND. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "schema": {
        "name": "schema",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string"
        }
      },
      "name": {
        "name": "name",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string"
        }
      }
    }
  },
  "dbcatGetMatch": {
    "summary": "모델-DB 비교(일치율 · 항목)",
    "description": "BH-db-catalog-043 ~ 047 · 05-c2 §3. 모델 = 그 시스템의 사용 중인 업무 영역(model 투영 · 확정본 또는 작업본 — 볼 수 없는 모델이 드러나지 않게 dbcat.view 범위 = model.view 범위). 서버는 같은 입력의 실행이 있으면 다시 쓰고, 없으면 dbcat.match_runs · match_items에 남긴다(runId). 같은 입력 = 재사용 키 domain dbcatMatchRunKey(판 × 요청 기준 × 제외 규칙 rev × 영역마다 areaView가 정한 실제 비교본(확정본 · 작업본) · 버전 · 작업본 변경 시퀀스(seq)) — 같은 버전에서 작업본을 더 고치면 seq가 달라 새로 비교한다(05-c2 §3). 키는 영역 순서를 보존한다 — 같은 물리 테이블이 두 영역에 있으면 앞 영역의 모델로 비교하므로(dup) 순서만 다른 요청은 다른 실행이다(TP5202-08). 키는 match_runs.input_key에 넣고 (snapshot_id, kind, input_hash = 키의 sha256 hex, DB 생성 열) 유일 색인으로 하나만 남긴다(동시에 두 요청이 와도 한 실행 · 영역이 많아 키가 길어도 색인 크기 제한에 걸리지 않음 — TP5202-09). 응답 used[]에 영역마다 실제 비교본 basis · seq가 실린다. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "conf",
            "work"
          ],
          "default": "conf"
        },
        "description": "기준 모델 — 확정본(기본, CAT-11) · 작업본(영역마다 열람 판정 areaView — 결재 중 열람 제한이면 확정본)"
      }
    }
  },
  "dbcatExportMatch": {
    "summary": "모델 비교 결과 CSV 내려받기",
    "description": "BH-db-catalog-049. domain dbcatMatchCsv(엑셀용 BOM · 수식 주입 무력화 C2X-06) · 파일 이름 dbcatFileName(neodb-model-db-match-<판>-<conf|work>.csv). 글 내려받기만이라 보기 권한으로 충분(CAT-14). 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "conf",
            "work"
          ],
          "default": "conf"
        },
        "description": "기준 모델 — 확정본(기본, CAT-11) · 작업본(영역마다 열람 판정 areaView — 결재 중 열람 제한이면 확정본)"
      }
    }
  },
  "dbcatExportAlter": {
    "summary": "ALTER 초안 내려받기",
    "description": "BH-db-catalog-050 · 05-c2 §5 · CAT-14. domain dbcatAlter(opt.now = 서버 시각, isReserved = rules DDL 예약어) — 모델 기준, DROP은 주석만, DB에 실행하지 않음. BOM 없음. 파일 이름 neodb-alter-<판>.sql. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "conf",
            "work"
          ],
          "default": "conf"
        },
        "description": "기준 모델 — 확정본(기본, CAT-11) · 작업본(영역마다 열람 판정 areaView — 결재 중 열람 제한이면 확정본)"
      }
    }
  },
  "dbcatGetConform": {
    "summary": "DB 기준 표준 준수",
    "description": "BH-db-catalog-051 · 052 · 05-c2 §6 · CAT-15. 사전 = dictionary 서비스의 사용 중 표준 용어(영문약어 · 공통/기관 · 그 도메인의 이 시스템 물리 타입) · 단어. 모델이 없는 시스템도 판만으로 진단. 실행은 dbcat.match_runs(kind conform) · conform_items에 남긴다(같은 판 × 사전 세대 × 제외 규칙 rev면 다시 씀). 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      }
    }
  },
  "dbcatExportConform": {
    "summary": "표준 준수 결과 CSV 내려받기",
    "description": "BH-db-catalog-053. domain dbcatConformCsv(BOM · 수식 주입 무력화) · 파일 이름 neodb-db-conform-<판>.csv. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      }
    }
  },
  "dbcatGetSystemSummary": {
    "summary": "시스템 홈 ‘DB 카탈로그’ 칸 숫자",
    "description": "05-c2 §7 system.html. 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        },
        "description": "시스템 코드(도메인 SYSTEM_CODE_RE)"
      }
    }
  },
  "dbcatGetAreaSummary": {
    "summary": "ddl 화면 ‘DBMS 비교’ 패널 — 이 업무 영역 비교 요약",
    "description": "05-c2 §7 ddl.html · C2U-02 · C2X-12. 요청 sourceId · basis = 패널에서 고른 원천 · 기준 모델(바꾸면 다시 부른다). sourceId가 없으면 판이 있는 원천에서 domain dbcatPickSource(판이 있는 운영 사용 → 판이 있는 사용 → 판이 있는 것)로 정한다 — 카탈로그 기본값 · 시스템 홈과 같은 규칙. basis가 없으면 이 영역에 확정본이 있으면 conf, 없으면 work(목업 기본값). 다른 시스템의 원천 · 판이 없는 원천이면 404 NOT_FOUND, 형식이 틀리면 400 VALIDATION_FORMAT. 응답 sourceId · basis = 실제로 쓴 원천 · 요청 기준, used = 이 영역의 실제 비교본(basis · 버전 · 작업본 변경 시퀀스 — 결재 중 열람 제한이면 확정본). 비교 실행은 dbcatGetMatch와 같은 재사용 키(dbcatMatchRunKey)로 다시 쓴다. 영역의 시스템 범위로 판정(범위 밖은 403 FORBIDDEN_SCOPE). 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "areaId": {
        "name": "areaId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "format": "uuid"
        }
      },
      "sourceId": {
        "name": "sourceId",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "비교할 원천(패널의 원천 고르기 — ddl.html C2X-12). 이 영역 시스템의 판이 있는 원천"
      },
      "basis": {
        "name": "basis",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "conf",
            "work"
          ]
        },
        "description": "기준 모델 — 확정본 · 작업본(패널의 기준 고르기). 작업본은 areaView 판정(결재 중 열람 제한이면 확정본)"
      }
    }
  },
  "dbcatListOutputs": {
    "summary": "산출물 2종 카드(outputs.html)",
    "description": "05-c2 §7 outputs.html — ‘모델-DB 일치 검증 결과’ · ‘DB 표준 준수 진단’(전체 사전(공통 + 기관) 기준). 판이 없으면 snapshotId null(카드에 ‘수집한 판이 없습니다’). 권한 dbcat.view — 범위 view(계정의 조회 범위: 내부는 기관 전체, 외주 · 감리는 담당 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 404가 아닌 403 FORBIDDEN_SCOPE. 구조 정보만(데이터 값 없음).",
    "params": {
      "code": {
        "name": "code",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^[A-Z][A-Z0-9]{1,9}$"
        },
        "description": "시스템 코드(도메인 SYSTEM_CODE_RE)"
      }
    }
  },
  "dbcatListImportCandidates": {
    "summary": "판의 DB에만 있는 테이블 후보(가져오기 후보)",
    "description": "T-P5-214 · F-1665 · C3 §3-1(BH-db-catalog-064). 판 전체에서(탭 ④ 기준 모델 선택과 상관없이) 종류 TABLE · 비교 제외 규칙(테이블) 밖 · 같은 시스템 모든 업무 영역(사용 중지 영역 · 결재 중 작업본 · 열람 권한 밖 영역 포함 — 가져오기 미리보기 · 실행 판정과 같은 기준)의 작업본 · 확정본에 같은 물리명(대소문자 무시)이 없는 테이블. 순서 = 원천 스키마 순서(앞이 먼저) → 이름. 같은 물리명이 여러 스키마에 있으면 앞 스키마 하나만 후보이고 나머지는 dup 문구(흐린 줄). 응답에 업무 영역 이름 · id를 싣지 않는다(열람 권한 밖 영역 이름 숨김). 권한 dbcat.view — 범위 view(판 원천 시스템). 없으면 403 FORBIDDEN(화면은 탭 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내), 범위 밖 시스템은 403 FORBIDDEN_SCOPE. 가져오기 역할(dbcat.import)이 없어도 상자는 보인다(C3 §1 — 고르기 칸 · [모델로 가져오기]만 숨김).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      }
    }
  },
  "dbcatImportPreview": {
    "summary": "DB에만 있는 테이블 → 업무 영역 가져오기 미리보기(계획 + 서명)",
    "description": "BH-db-catalog-064 · 065 · 066 · 067. C3 표기 → 실제 코드(D-167): SYS_INACTIVE → DBCAT_WRITE_LOCKED · MODEL_LOCKED → LOCK_HELD(결재 중) · CONFLICT_STATE(작업 버전 아님) — 아래 설명과 x-errors는 실제 코드. 저장하지 않는다. 판정(테이블마다, domain DBCAT_IMPORT_VERDICTS): 추가 · 건너뜀(같은 시스템 어느 영역의 작업본 · 확정본에 같은 물리명 — 대소문자 무시) · 뺌(뷰 · 구체화 뷰 · 제외 규칙). 같은 물리명이 여러 스키마에 있으면 원천 스키마 순서의 앞 하나만 추가(domain dbcatImportCands). 관계: FK가 함께 가져오는 테이블(스키마까지 같음) 또는 그 영역의 기존 엔터티(물리명)를 가리키면 관계, 아니면 속성에 ‘FK 후보’ 표시만(counts.fkOnly). 추가가 0이면 422 DBCAT_IMPORT_EMPTY. 응답의 sig · rev를 실행 요청에 그대로 보낸다. 권한 dbcat.import — 범위 sys(D-164: model.edit와 같은 역할 — 모델러 · 업무 담당자, 담당 시스템 안 모든 업무 영역). 화면 표시(C3 §1 3단 — DbcatPerms.import): 역할이 없으면 고르기 칸 · [모델로 가져오기] 숨김 + 안내, 역할은 있으나 담당 밖 시스템이면 흐리게 + 이유. 서버는 **판 → 원천 → 시스템**에서 범위를 정하고(요청 sys가 판과 다르면 403) 대상 영역 model.edit도 함께 다시 본다 — 없으면 403 DBCAT_IMPORT_FORBIDDEN(detail.why), 요청 시점에 회수됐으면 403 FORBIDDEN_STALE_PERMISSION(‘권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요’). 대상 영역이 판 시스템 소속(사용 중)이 아니면 422 DBCAT_AREA_MISMATCH. 시스템 사용 중지 · 삭제면 409 DBCAT_WRITE_LOCKED(C1과 같은 코드). 최신 판이 아니면 409 DBCAT_SNAPSHOT_NOT_LATEST(C3-2). 대상 영역 작업 버전이 아니면 409 CONFLICT_STATE, 결재 중이면 409 LOCK_HELD(model-imports와 같음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatImportSnapshot": {
    "summary": "DB에만 있는 테이블 → 업무 영역 작업 버전에 가져오기",
    "description": "BH-db-catalog-067 · 068 · 069. C3 표기 → 실제 코드(D-167): SYS_INACTIVE → DBCAT_WRITE_LOCKED · MODEL_LOCKED → LOCK_HELD(결재 중) · CONFLICT_STATE(작업 버전 아님) · AUDIT_FAILED → SERVER_AUDIT_FAILED — 아래 설명과 x-errors는 실제 코드. model-imports 경로를 다시 쓴다(T-P5-101 · 102 — 출처 kind dbcat, C3-5): 쓰기 직전 미리보기와 같은 판정을 다시 해 권한 · 소속 · 시스템 상태 · 영역 편집 가능 · **계획 서명(sig) · 저장본 rev**가 같은지 본다 — 다르면 쓰지 않고 409 DBCAT_IMPORT_STALE(화면은 창을 다시 계산). 같으면 한 트랜잭션에서: 모델 변경(엔터티 · 속성 · 관계 · 보기 ‘가져온 테이블 (DB 카탈로그 <판>)’에 가져오기 묶음 id) · model.change_batches(kind import_dbcat) · ‘가져오기 직전’ 시점(before_import — 이름표 domain importCheckpointLabel('dbcat', ‘DB 카탈로그 <판>’)) · intake.batches 이력 한 건(kind dbcat · status applied · file_name ‘DB 카탈로그 <판>’ · file_key ‘dbcat-snapshot/<판 id>’ · file_sha256 = sig · basis에 판 · 원천 id) · 감사 ‘DB 카탈로그에서 모델로 가져오기’(대상 ‘<영역> (<id>)’, 이유 ‘<판>(<원천>) → <영역> v<n> 작업 중 · 테이블 n · 건너뜀 n · 뺌 n · 관계 n’). 하나라도 실패하면 모두 되돌리고 500(감사 실패 SERVER_AUDIT_FAILED). 그 뒤 이력 · 묶음 취소는 modelImportsListByArea(kind dbcat) · modelImportsUndo. 권한 dbcat.import — 범위 sys(D-164: model.edit와 같은 역할 — 모델러 · 업무 담당자, 담당 시스템 안 모든 업무 영역). 화면 표시(C3 §1 3단 — DbcatPerms.import): 역할이 없으면 고르기 칸 · [모델로 가져오기] 숨김 + 안내, 역할은 있으나 담당 밖 시스템이면 흐리게 + 이유. 서버는 **판 → 원천 → 시스템**에서 범위를 정하고(요청 sys가 판과 다르면 403) 대상 영역 model.edit도 함께 다시 본다 — 없으면 403 DBCAT_IMPORT_FORBIDDEN(detail.why), 요청 시점에 회수됐으면 403 FORBIDDEN_STALE_PERMISSION(‘권한이 바뀌어 이 작업을 할 수 없습니다 — 화면을 새로 고치세요’). 대상 영역이 판 시스템 소속(사용 중)이 아니면 422 DBCAT_AREA_MISMATCH. 시스템 사용 중지 · 삭제면 409 DBCAT_WRITE_LOCKED(C1과 같은 코드). 최신 판이 아니면 409 DBCAT_SNAPSHOT_NOT_LATEST(C3-2). 대상 영역 작업 버전이 아니면 409 CONFLICT_STATE, 결재 중이면 409 LOCK_HELD(model-imports와 같음).",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006). 같은 키에 다른 본문 = 409 CONFLICT_DUPLICATE"
      },
      "X-NeoDB-Actor": {
        "name": "X-NeoDB-Actor",
        "in": "header",
        "required": true,
        "description": "행위자 확인(F-721 · D-077 · @neodb/domain ACTOR_HEADER) — 화면이 알고 있는 계정 id(/auth/me의 id). 공용 클라이언트가 쓰기 요청에 붙인다. 세션 계정과 다르거나 없으면 쓰기 전에 409 SESSION_ACTOR_MISMATCH(detail.reason = mismatch · missing). 설정으로 끄지 않는다",
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 128,
          "pattern": "^[!-~]+$"
        }
      }
    }
  },
  "dbcatListArchivedSources": {
    "summary": "삭제한 시스템 보관 — 원천 목록",
    "description": "BH-db-catalog-070 · 071 · F-036. 권한 dbcat.archive — 범위 org(C3-1 · D-164: Admin · 감리, 보기만). **권한 확인을 원천 조회보다 먼저** 한다 — 없으면 원천이 있는지 없는지도 알리지 않고 403 DBCAT_ARCHIVE_FORBIDDEN(화면은 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ 안내 + [DB 카탈로그로], 머리의 [삭제한 시스템 보관]은 숨김). 대상은 시스템 목록에 없는 코드(영구 삭제 끝 — dbcat.sources.archived_at 있음)의 원천 · 판만: 살아 있는(사용 중지 · 삭제 30일 보관 포함) 시스템의 원천 · 판이면 404 NOT_FOUND(‘보관된 카탈로그가 없습니다’ — 원래 화면에서 본다). 고치기 · 지우기 · 내려받기 없음.",
    "params": {}
  },
  "dbcatListArchivedSnapshots": {
    "summary": "삭제한 시스템 보관 — 수집 이력",
    "description": "BH-db-catalog-070. 모양은 dbcatListSnapshots와 같다. 권한 dbcat.archive — 범위 org(C3-1 · D-164: Admin · 감리, 보기만). **권한 확인을 원천 조회보다 먼저** 한다 — 없으면 원천이 있는지 없는지도 알리지 않고 403 DBCAT_ARCHIVE_FORBIDDEN(화면은 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ 안내 + [DB 카탈로그로], 머리의 [삭제한 시스템 보관]은 숨김). 대상은 시스템 목록에 없는 코드(영구 삭제 끝 — dbcat.sources.archived_at 있음)의 원천 · 판만: 살아 있는(사용 중지 · 삭제 30일 보관 포함) 시스템의 원천 · 판이면 404 NOT_FOUND(‘보관된 카탈로그가 없습니다’ — 원래 화면에서 본다). 고치기 · 지우기 · 내려받기 없음.",
    "params": {
      "sourceId": {
        "name": "sourceId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^SRC-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)$"
        },
        "description": "원천 id(domain dbcatSourceId)"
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
    }
  },
  "dbcatListArchivedTables": {
    "summary": "삭제한 시스템 보관 — 테이블 · 컬럼",
    "description": "BH-db-catalog-070. 모양 · 검색 · 필터 칩은 dbcatListTables와 같다. 권한 dbcat.archive — 범위 org(C3-1 · D-164: Admin · 감리, 보기만). **권한 확인을 원천 조회보다 먼저** 한다 — 없으면 원천이 있는지 없는지도 알리지 않고 403 DBCAT_ARCHIVE_FORBIDDEN(화면은 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ 안내 + [DB 카탈로그로], 머리의 [삭제한 시스템 보관]은 숨김). 대상은 시스템 목록에 없는 코드(영구 삭제 끝 — dbcat.sources.archived_at 있음)의 원천 · 판만: 살아 있는(사용 중지 · 삭제 30일 보관 포함) 시스템의 원천 · 판이면 404 NOT_FOUND(‘보관된 카탈로그가 없습니다’ — 원래 화면에서 본다). 고치기 · 지우기 · 내려받기 없음.",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 200
        }
      },
      "f": {
        "name": "f",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "enum": [
            "all",
            "noPk",
            "noCm",
            "views"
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
    }
  },
  "dbcatGetArchivedTable": {
    "summary": "삭제한 시스템 보관 — 테이블 상세",
    "description": "BH-db-catalog-070. 모양은 dbcatGetTable과 같다. 권한 dbcat.archive — 범위 org(C3-1 · D-164: Admin · 감리, 보기만). **권한 확인을 원천 조회보다 먼저** 한다 — 없으면 원천이 있는지 없는지도 알리지 않고 403 DBCAT_ARCHIVE_FORBIDDEN(화면은 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ 안내 + [DB 카탈로그로], 머리의 [삭제한 시스템 보관]은 숨김). 대상은 시스템 목록에 없는 코드(영구 삭제 끝 — dbcat.sources.archived_at 있음)의 원천 · 판만: 살아 있는(사용 중지 · 삭제 30일 보관 포함) 시스템의 원천 · 판이면 404 NOT_FOUND(‘보관된 카탈로그가 없습니다’ — 원래 화면에서 본다). 고치기 · 지우기 · 내려받기 없음.",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "schema": {
        "name": "schema",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string"
        }
      },
      "name": {
        "name": "name",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string"
        }
      }
    }
  },
  "dbcatDiffArchivedSnapshots": {
    "summary": "삭제한 시스템 보관 — 판 비교",
    "description": "BH-db-catalog-070. 모양은 dbcatDiffSnapshots와 같다(같은 보관 원천의 판끼리만). 권한 dbcat.archive — 범위 org(C3-1 · D-164: Admin · 감리, 보기만). **권한 확인을 원천 조회보다 먼저** 한다 — 없으면 원천이 있는지 없는지도 알리지 않고 403 DBCAT_ARCHIVE_FORBIDDEN(화면은 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ 안내 + [DB 카탈로그로], 머리의 [삭제한 시스템 보관]은 숨김). 대상은 시스템 목록에 없는 코드(영구 삭제 끝 — dbcat.sources.archived_at 있음)의 원천 · 판만: 살아 있는(사용 중지 · 삭제 30일 보관 포함) 시스템의 원천 · 판이면 404 NOT_FOUND(‘보관된 카탈로그가 없습니다’ — 원래 화면에서 본다). 고치기 · 지우기 · 내려받기 없음.",
    "params": {
      "snapshotId": {
        "name": "snapshotId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "pattern": "^CAT-[A-Z][A-Z0-9]{1,9}-(OP|QA|DV)-[1-9][0-9]*$"
        },
        "description": "판 id(domain dbcatSnapshotId)"
      },
      "from": {
        "name": "from",
        "in": "query",
        "required": true,
        "schema": {
          "type": "string"
        },
        "description": "비교할 이전 판 id"
      }
    }
  }
} as const;
