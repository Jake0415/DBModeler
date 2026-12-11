/**
 * model-versions 계약(T-P2-602) — 계약 조각 packages/api-client/contract/fragments/model-versions.openapi.json(T-P2-601 · 601b · 602a · 602a2)의 components.schemas(ApiError 제외 — schemas.ts 공용) ·
 * operation summary · description · 매개변수 · 성공 응답 설명을 그대로 옮겼다(손으로 고치지 않는다 — 조각이 바뀌면 다시 옮긴다). 조각과 같은지는 test/model-versions/model-versions-contract.test.ts가 대조한다.
 */
export const MODEL_VERSIONS_SCHEMAS = {
  "ModelVersionState": {
    "type": "string",
    "enum": [
      "edit",
      "review",
      "confirmed"
    ],
    "description": "@neodb/domain MODEL_VERSION_STATES"
  },
  "ModelFreezeState": {
    "type": "string",
    "enum": [
      "open",
      "frozen",
      "expired"
    ],
    "description": "@neodb/domain MODEL_FREEZE_STATES — 저장하지 않는 파생 값(freezeStateOf)"
  },
  "ModelSnapshotKind": {
    "type": "string",
    "enum": [
      "confirmed",
      "review",
      "ended"
    ],
    "description": "@neodb/domain MODEL_SNAPSHOT_KINDS — 확정본 · 결재 중 제출 사본 · 반려 · 회수된 사본"
  },
  "SnapHashLabel": {
    "type": "string",
    "pattern": "^sha256:[0-9a-f]{64}$",
    "description": "스냅샷 해시 — 'sha256:' + 소문자 16진수 64자(목업 snapHash · @neodb/domain snapHashLabel). DB는 64자만 저장"
  },
  "ModelFreeze": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "state",
      "seq",
      "at",
      "by",
      "expiresAt"
    ],
    "description": "고정 중 정보(D-040 ① ③) — 화면은 ‘확정 신청 처리 중’ 표시에 쓴다. 해시는 내보내지 않는다(커밋 전 값)",
    "properties": {
      "state": {
        "$ref": "#/components/schemas/ModelFreezeState"
      },
      "seq": {
        "type": "integer",
        "minimum": 0
      },
      "at": {
        "type": "string",
        "format": "date-time"
      },
      "by": {
        "type": "string"
      },
      "expiresAt": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "ModelSnapshotMeta": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "areaId",
      "ver",
      "hash",
      "seq",
      "typeRulesVer",
      "namingTemplateId",
      "namingTemplateVer",
      "baseVer",
      "baseHash",
      "origin",
      "by",
      "at"
    ],
    "properties": {
      "id": {
        "type": "string",
        "format": "uuid"
      },
      "areaId": {
        "type": "string",
        "format": "uuid"
      },
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "hash": {
        "$ref": "#/components/schemas/SnapHashLabel"
      },
      "seq": {
        "type": "integer",
        "minimum": 0,
        "description": "고정 순번 — 이 순번까지의 갱신으로 만든 사본"
      },
      "typeRulesVer": {
        "type": "integer",
        "minimum": 0
      },
      "namingTemplateId": {
        "type": [
          "string",
          "null"
        ]
      },
      "namingTemplateVer": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1
      },
      "baseVer": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "비교 기준 — 제출 버전의 직전 확정 버전(model_versions.base_ver), 신청 때 기록(TP2601-04). 첫 버전 · 이전 판은 null"
      },
      "baseHash": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/SnapHashLabel"
          },
          {
            "type": "null"
          }
        ],
        "description": "비교 기준 확정본의 해시(신청 때 기록)"
      },
      "origin": {
        "type": "string",
        "enum": [
          "submit",
          "legacy"
        ],
        "description": "@neodb/domain MODEL_SNAPSHOT_ORIGINS — legacy = 0009 이전 행을 채운 이전 판(본문은 빈 제출본, 화면은 그 자리에서 계산 — 02-flows 368)"
      },
      "checkVer": {
        "type": [
          "integer",
          "null"
        ],
        "minimum": 1,
        "description": "재검사에 쓴 검수 기준 판(CheckPolicy.ver — 0011 model.snapshots.check_ver). submit이면 1 이상, legacy는 null. 승인 재검사(§13.3)가 이 판으로 다시 계산. 602 서버는 늘 채운다(선택 칸 — 0011 이전 응답과 호환)"
      },
      "by": {
        "type": "string"
      },
      "at": {
        "type": "string",
        "format": "date-time"
      }
    }
  },
  "ModelVersionSummary": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "state",
      "baseVer",
      "rev",
      "freeze",
      "snapshot",
      "docId",
      "work"
    ],
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 1
      },
      "state": {
        "$ref": "#/components/schemas/ModelVersionState"
      },
      "baseVer": {
        "type": [
          "integer",
          "null"
        ]
      },
      "rev": {
        "type": "integer",
        "minimum": 1
      },
      "freeze": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ModelFreeze"
          },
          {
            "type": "null"
          }
        ],
        "description": "edit에서 고정 중(또는 만료 해제 전)일 때만"
      },
      "snapshot": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/ModelSnapshotMeta"
          },
          {
            "type": "null"
          }
        ],
        "description": "review · confirmed의 제출 · 확정 사본. review인데 신청자 · 결재선이 아니면 null(§13.2 — 그 사람에게는 마지막 확정본만)"
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "review의 결재 문서 · confirmed의 승인 문서(확정본을 만든 결재 문서) · 그 밖(반려 · 회수 · 이전 판) 사본의 연결 문서. 지금 반환 규칙(구현 visible-doc snapshotDocAccess · snapshotAccess): ① confirmed가 아닌 사본 — 호출자가 볼 수 있는 연결 문서(결재 상세와 같은 열람 판정 — §13.2 문서 열람 · @neodb/rules canUserSeeDoc, F-449) 가운데 가장 최근 것, 없으면 null. ② confirmed — D-063: 확정을 만든 완료 문서(confirmingDocOf — 그 사본의 done 문서가 하나이거나, 여럿이면 마지막 단계 승인 이력으로 하나로 정해질 때)의 id를 **호출자의 결재 문서 열람권과 상관없이** 싣는다(확정본은 model.view 범위로 공개 — id만 드러나고 문서 내용은 approvalsGet이 따로 판정해 못 보면 404). 하나로 정하지 못하면 null. confirmed에도 호출자 열람 필터를 거는 것은 F-741 BE 후속 작업이다 — 그 전까지 화면(DDL 문서 번호 · 링크 등)은 이 값을 그대로 믿지 않고 approvalsGet(200/404) 확인을 유지한다(T-P2-G6F20 R1-02)"
      },
      "work": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/WorkState"
          },
          {
            "type": "null"
          }
        ],
        "description": "작성 상태 기록 — 없으면 null(기록 없음)"
      },
      "docVisible": {
        "type": "boolean",
        "description": "(선택 · T-P3-004 · F-741) 호출자가 docId 결재 문서를 열람할 수 있는가(@neodb/rules canUserSeeDoc — 결재 상세와 같은 판정). docId는 D-063 규칙 그대로 두고 링크 여부만 이 칸으로 — 화면이 문서마다 approvalsGet(200/404)으로 판정하던 것을 대신한다. docId가 null이면 false"
      }
    }
  },
  "ModelVersionList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "latestConfirmed"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ModelVersionSummary"
        },
        "description": "ver 내림차순(영역마다 몇 개 — 쪽 나눔 없음)"
      },
      "latestConfirmed": {
        "type": [
          "integer",
          "null"
        ],
        "description": "마지막 확정 버전(없으면 null)"
      }
    }
  },
  "ModelSubmitRequest": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "expectedRev",
      "expectedSeq",
      "title",
      "why"
    ],
    "description": "결재선은 서버가 lineFor로 계산(approvals approvalsCreate와 같음 — DA → 업무 검토 → 최종, 시스템 설정 · 자기 승인 규칙). 사람이 넣는 것은 참조자 · 제목 · 사유(approvals ApprovalCreate의 cc · title · why와 같은 제약)",
    "properties": {
      "expectedRev": {
        "type": "integer",
        "minimum": 1,
        "description": "버전 행 rev(낙관적 잠금)"
      },
      "expectedSeq": {
        "type": "integer",
        "minimum": 0,
        "description": "화면이 본 작업본 마지막 저장 순번 — 고정 순번이 이보다 크면 그사이 남이 바꾼 것"
      },
      "title": {
        "type": "string",
        "minLength": 1,
        "maxLength": 200
      },
      "why": {
        "type": "string",
        "minLength": 1,
        "maxLength": 1000,
        "description": "사유(앞뒤 공백 제외 1 ~ 1,000자)"
      },
      "cc": {
        "type": "array",
        "items": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "maxItems": 20,
        "description": "참조자 사용자 id(최대 20 — @neodb/domain CC_MAX). 화면은 modelVersionsListCcCandidates(같은 영역)의 후보에서만 고른다. 서버(602)는 같은 규칙(rules ccCandidatesOf — 그 영역 시스템 담당이 아닌 사람 · 나 · 사용 중지 · 없는 사용자 제외)으로 다시 판정해 후보 밖 id가 하나라도 있으면 400 VALIDATION_FORMAT(field cc)로 거부한다(조용히 빼지 않음 — 신청자가 고른 사람이 알림을 못 받는 일이 없게). 중복 id는 하나로 합친다. 비우면 참조자 없음"
      }
    }
  },
  "ModelSubmitResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "docId",
      "snapshotId",
      "snapshotHash",
      "frozenSeq"
    ],
    "properties": {
      "docId": {
        "type": "string",
        "description": "결재 문서 신청번호(appr.documents.id, type = model)"
      },
      "snapshotId": {
        "type": "string",
        "format": "uuid"
      },
      "snapshotHash": {
        "$ref": "#/components/schemas/SnapHashLabel"
      },
      "frozenSeq": {
        "type": "integer",
        "minimum": 0
      }
    }
  },
  "ModelSnapshot": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "meta",
      "kind",
      "docId",
      "body"
    ],
    "properties": {
      "meta": {
        "$ref": "#/components/schemas/ModelSnapshotMeta"
      },
      "kind": {
        "$ref": "#/components/schemas/ModelSnapshotKind"
      },
      "docId": {
        "type": [
          "string",
          "null"
        ],
        "description": "그 사본에 연결된 결재 문서 중 호출자가 열람할 수 있는 가장 최근 문서(at · id 내림차순) — 호출자가 그 결재 문서를 열람할 수 있을 때만 채우고, 열람할 수 있는 문서가 없으면 null(확정본만 이 경우에도 허용, F-449)"
      },
      "body": {
        "type": "object",
        "description": "제출 사본 = model-doc Snapshot(schemaVer · meta · entities · relations · views · memos — 지운 항목 없음)"
      }
    }
  },
  "SnapshotItemChange": {
    "type": "string",
    "enum": [
      "add",
      "change",
      "del",
      "same"
    ],
    "description": "그 사본의 비교 기준(신청 때 기록한 직전 확정본 baseVer · baseHash) 대비 — 안정 id로 짝짓기(목업 compOf · WR-17). 비교 기준이 없으면 모두 add"
  },
  "SnapshotItemRow": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "entityId",
      "entity",
      "table",
      "attrId",
      "attr",
      "column",
      "type",
      "len",
      "scale",
      "desc",
      "change"
    ],
    "description": "결재함 [제출 사본 항목] 탭 한 줄(02-flows 561 — 엔터티 · 테이블 · 속성 · 컬럼 · 타입 · 길이 · 소수점 · 설명). 참조 사본 엔터티는 넣지 않는다",
    "properties": {
      "entityId": {
        "type": "string"
      },
      "entity": {
        "type": "string"
      },
      "table": {
        "type": "string"
      },
      "attrId": {
        "type": "string"
      },
      "attr": {
        "type": "string"
      },
      "column": {
        "type": "string"
      },
      "type": {
        "type": [
          "string",
          "null"
        ],
        "description": "논리 타입 축약(V · N · D …)"
      },
      "len": {
        "type": [
          "integer",
          "null"
        ]
      },
      "scale": {
        "type": [
          "integer",
          "null"
        ]
      },
      "desc": {
        "type": "string"
      },
      "change": {
        "$ref": "#/components/schemas/SnapshotItemChange"
      },
      "was": {
        "type": "object",
        "additionalProperties": false,
        "minProperties": 1,
        "description": "(선택 · T-P2-G6F20 · F-748 · BH-model-468) 바꾸기 전 값 — change = change 행에만 싣는다(add · del · same 행은 칸 없음). 비교 기준(직전 확정본) 짝의 값 가운데 **이 행과 다른 칸만** 담는다 — 목업 approvals.html 588줄(바뀐 칸만 새 값 + 취소선 옛 값 ‘v(N-1) 값’) · 589줄(엔터티명 · 테이블명이 바뀌면 v(N-1) 값). 지원 범위는 이 행의 칸뿐이다 — 엔터티명(entity) · 테이블명(table)과 속성 칸(attr · column · type · len · scale · desc). 행은 속성 단위로 만들어지고 desc는 속성 설명이므로 589줄의 엔터티 설명 변경 전 값은 이 계약으로 지원하지 않는다(후속 계약 항목). 이름(attr)과 물리명(column)을 함께 바꿔도 안정 id로 같은 행이므로(WR-17) 한 행의 was에 둘 다 담긴다(삭제 + 추가로 보이지 않음). 키 이름 · 꼴은 이 행의 같은 이름 칸과 같다. 옛 응답(칸 없음)은 전 값을 모른다는 뜻 — 화면은 새 값만 보인다",
        "properties": {
          "entity": {
            "type": "string"
          },
          "table": {
            "type": "string"
          },
          "attr": {
            "type": "string"
          },
          "column": {
            "type": "string"
          },
          "type": {
            "type": [
              "string",
              "null"
            ],
            "description": "논리 타입 축약(V · N · D …)"
          },
          "len": {
            "type": [
              "integer",
              "null"
            ]
          },
          "scale": {
            "type": [
              "integer",
              "null"
            ]
          },
          "desc": {
            "type": "string"
          }
        }
      },
      "readd": {
        "type": "boolean",
        "description": "(선택 · T-P3-004 · BH-approvals-166) 같은 컬럼명을 지우고 다시 추가 — change = add 행인데 같은 엔터티(안정 id 짝) 기준 쪽에 짝 없는 같은 물리명 컬럼(대소문자 무시)이 있다. 화면 ‘재추가’ 배지(운영 데이터 확인 필요). 칸 없음 = false"
      },
      "tableReadd": {
        "type": "boolean",
        "description": "(선택 · T-P3-004 · BH-approvals-166) 같은 테이블명을 지우고 다시 만듦 — 이 행의 엔터티가 기준 쪽에 짝이 없는데(새 엔터티) 짝 없는 기준 엔터티에 같은 테이블명이 있다. 화면 엔터티 머리 ‘같은 테이블명을 지우고 다시 만듦 — 운영 데이터 확인 필요’. 같은 엔터티의 모든 행이 같은 값. 칸 없음 = false"
      },
      "entityDesc": {
        "type": "string",
        "description": "(선택 · T-P3-004 · F-754) 이 행 엔터티의 정의(설명) — 엔터티 머리 줄(목업 approvals.html 589줄)"
      },
      "entityChange": {
        "$ref": "#/components/schemas/SnapshotItemChange",
        "description": "(선택 · T-P3-004 · F-754) 엔터티 자체의 비교 결과 — add(새 엔터티) · change(엔터티명 · 테이블명 · 정의 중 바뀜) · same · del(기준에만 있음 — 그 엔터티의 del 행)"
      },
      "entityWas": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "entity",
          "table",
          "desc"
        ],
        "description": "(선택 · T-P3-004 · F-754) 엔터티 행 전 값 전체 — entityChange = change일 때만 싣는다(비교 기준 짝 엔터티의 엔터티명 · 테이블명 · 정의). 화면은 바뀐 칸만 골라 ‘엔터티명 · 테이블명 · 정의 바뀜 (v(N-1): …)’로 보인다(목업 589줄)",
        "properties": {
          "entity": {
            "type": "string"
          },
          "table": {
            "type": "string"
          },
          "desc": {
            "type": "string"
          }
        }
      }
    },
    "allOf": [
      {
        "if": {
          "required": [
            "was"
          ]
        },
        "then": {
          "properties": {
            "change": {
              "const": "change"
            }
          }
        }
      }
    ]
  },
  "SnapshotItemPage": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "nextCursor",
      "total",
      "snapshotHash",
      "baseVer",
      "baseHash"
    ],
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/SnapshotItemRow"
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
        "minimum": 0,
        "description": "조건에 맞는 전체 줄 수"
      },
      "snapshotHash": {
        "$ref": "#/components/schemas/SnapHashLabel"
      },
      "baseVer": {
        "type": [
          "integer",
          "null"
        ],
        "description": "비교 기준 — 사본에 기록된 직전 확정 버전(뒤에 확정이 더 생겨도 바뀌지 않는다)"
      },
      "baseHash": {
        "oneOf": [
          {
            "$ref": "#/components/schemas/SnapHashLabel"
          },
          {
            "type": "null"
          }
        ],
        "description": "비교 기준 확정본 해시"
      }
    }
  },
  "ModelCheckItem": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "grp",
      "code",
      "lvl",
      "e",
      "en",
      "ai",
      "a",
      "msg"
    ],
    "description": "모델 검증 항목(@neodb/domain ModelCheckItem — 목업 modelCheck item). code 예: std entPhys · entRule · attrStd · attrGone · attrRule · xtype · privEnc(고유식별 · 민감인데 암호화 없음 — 등급 = 검수 기준 modelInput.privacyEnc) · privDirect(속성 직접 지정의 사유 없음 또는 고유식별 ↔ 민감 — 막음, 예전 꼴의 지정은 경고) · codeDom(용어 — 없으면 컬럼 — 와 연결한 코드 그룹의 도메인이 다름) · codeGone(연결한 코드 그룹이 사전에 없거나 사용 중지 — 두 코드의 등급 = 검수 기준 modelInput.codeGroup) / name entDef · entDefShort · attrDef · attrDefShort · nameDup / struct noPk · noRel · phys · pkNn · fkMiss · fkType · mn · dupCol · dupTable · dupEnt / sync syncPend",
    "properties": {
      "grp": {
        "type": "string",
        "enum": [
          "std",
          "name",
          "struct",
          "sync"
        ]
      },
      "code": {
        "type": "string"
      },
      "lvl": {
        "type": "string",
        "enum": [
          "block",
          "warn"
        ]
      },
      "e": {
        "type": [
          "string",
          "null"
        ],
        "description": "엔터티 id"
      },
      "en": {
        "type": [
          "string",
          "null"
        ],
        "description": "엔터티 이름"
      },
      "ai": {
        "type": [
          "string",
          "null"
        ],
        "description": "속성 id"
      },
      "a": {
        "type": [
          "string",
          "null"
        ],
        "description": "속성 이름"
      },
      "msg": {
        "type": "string"
      },
      "sync": {
        "type": "string",
        "description": "sync 항목의 미동기화 키(E:엔터티 · A:엔터티:속성 · R:관계)"
      },
      "rel": {
        "type": "string",
        "description": "관계 항목(fkMiss · fkType · mn)의 관계 id"
      }
    }
  },
  "ModelCheckBlockedDetail": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "block",
      "warn",
      "items"
    ],
    "description": "422 VALIDATION_MODEL_CHECK detail(@neodb/domain ModelCheckBlockedDetail). stdJudged = 표준 판정을 했는가(false면 std 항목 0건), syncBasis = 동기화 기준(phys 마지막 물리 반영본 · none 기준 없음 — sync 0건)",
    "properties": {
      "block": {
        "type": "integer",
        "minimum": 0
      },
      "warn": {
        "type": "integer",
        "minimum": 0
      },
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/ModelCheckItem"
        }
      },
      "stdJudged": {
        "type": "boolean"
      },
      "syncBasis": {
        "type": "string",
        "enum": [
          "phys",
          "none"
        ]
      }
    }
  },
  "ModelCheckBlockedError": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "detail"
    ],
    "description": "422 VALIDATION_MODEL_CHECK 응답 — ApiError와 같은 꼴이되 detail = ModelCheckBlockedDetail(F-485). 생성기가 allOf를 풀지 않아 칸을 그대로 적는다",
    "properties": {
      "code": {
        "type": "string",
        "const": "VALIDATION_MODEL_CHECK"
      },
      "message": {
        "type": "string",
        "description": "디자인 가이드 §11.2 형식 문구"
      },
      "field": {
        "type": "string"
      },
      "detail": {
        "$ref": "#/components/schemas/ModelCheckBlockedDetail"
      }
    }
  },
  "ModelNextVersionResult": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "ver",
      "baseVer",
      "state",
      "rev",
      "created"
    ],
    "description": "다음 작업 버전(@neodb/domain ModelNextVersionResult) — created = 이번 호출이 행을 만들었는가(false = 이미 열린 다음 버전을 돌려줌: 다른 탭 · 두 번 누름)",
    "properties": {
      "ver": {
        "type": "integer",
        "minimum": 2
      },
      "baseVer": {
        "type": "integer",
        "minimum": 1,
        "description": "시작한 확정 버전(= 경로 ver)"
      },
      "state": {
        "type": "string",
        "enum": [
          "edit",
          "review"
        ],
        "description": "보통 edit. 이미 열린 버전이 결재 중이면 review(조회 전용으로 연다)"
      },
      "rev": {
        "type": "integer",
        "minimum": 1,
        "description": "버전 행 rev(낙관적 잠금 — 확정 신청 expectedRev)"
      },
      "created": {
        "type": "boolean"
      }
    }
  },
  "ModelNextVersionConflict": {
    "description": "409 응답 — 상태 충돌과 키 충돌을 따로 검증한다(TP2602a2-04). CONFLICT_STATE = ModelNextVersionStateConflict(detail { reason: stale | not_confirmed, ver, state } 모두 필수 — stale이면 화면이 detail.ver를 연다), CONFLICT_DUPLICATE = IdempotencyKeyConflict(공용 멱등 인터셉터 — field Idempotency-Key, detail.reason = idempotency_key_reused(같은 키 다른 요청) | idempotency_in_progress(같은 키 첫 요청이 아직 처리 중)) · 행위자 확인 거절(SessionActorMismatchError — SESSION_ACTOR_MISMATCH, F-721)",
    "oneOf": [
      {
        "$ref": "#/components/schemas/ModelNextVersionStateConflict"
      },
      {
        "$ref": "#/components/schemas/IdempotencyKeyConflict"
      },
      {
        "$ref": "#/components/schemas/SessionActorMismatchError"
      }
    ]
  },
  "CcCandidate": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "id",
      "name",
      "roles"
    ],
    "description": "참조자 후보 한 명 — 최소 칸만(이메일 · 상태 · 소속 · 전화 · 담당 시스템은 싣지 않는다)",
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
          "type": "string",
          "enum": [
            "modeler",
            "biz",
            "da",
            "owner",
            "admin",
            "auditor"
          ]
        }
      }
    }
  },
  "CcCandidateList": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "items",
      "defaultIds"
    ],
    "description": "@neodb/domain CcCandidateList — items = 그 영역 시스템 담당 사용자 중 후보(이름순 · 최대 500), defaultIds = 기본 참조자(그 안의 나를 뺀 기관 담당자 한 명 · 없으면 빈 배열 → 화면 ‘없음’)",
    "properties": {
      "items": {
        "type": "array",
        "items": {
          "$ref": "#/components/schemas/CcCandidate"
        },
        "maxItems": 500
      },
      "defaultIds": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "maxItems": 1
      }
    }
  },
  "ModelNextVersionStateConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "detail"
    ],
    "description": "다음 작업 버전 시작 상태 충돌 — rules startNextModelVersion 거부(stale = 기대 버전이 낡음, not_confirmed = 영역 최신 버전이 아직 확정 전). ver · state = 지금 영역의 최신 버전 · 상태",
    "properties": {
      "code": {
        "type": "string",
        "const": "CONFLICT_STATE"
      },
      "message": {
        "type": "string"
      },
      "detail": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "reason",
          "ver",
          "state"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "stale",
              "not_confirmed"
            ]
          },
          "ver": {
            "type": "integer",
            "minimum": 1,
            "description": "지금 영역의 최신 버전"
          },
          "state": {
            "$ref": "#/components/schemas/ModelVersionState"
          }
        }
      },
      "requestId": {
        "type": "string"
      }
    }
  },
  "IdempotencyKeyConflict": {
    "type": "object",
    "additionalProperties": false,
    "required": [
      "code",
      "message",
      "field",
      "detail"
    ],
    "description": "멱등 키 충돌(apps/api 공용 IdempotencyInterceptor) — idempotency_key_reused = 같은 키로 다른 요청(본문 · 경로가 다름), idempotency_in_progress = 같은 키의 첫 요청이 아직 처리 중(끝난 뒤 같은 키로 다시 보내면 첫 응답을 그대로 받는다)",
    "properties": {
      "code": {
        "type": "string",
        "const": "CONFLICT_DUPLICATE"
      },
      "message": {
        "type": "string"
      },
      "field": {
        "type": "string",
        "const": "Idempotency-Key"
      },
      "detail": {
        "type": "object",
        "additionalProperties": false,
        "required": [
          "reason"
        ],
        "properties": {
          "reason": {
            "type": "string",
            "enum": [
              "idempotency_key_reused",
              "idempotency_in_progress"
            ]
          }
        }
      },
      "requestId": {
        "type": "string"
      }
    }
  }
} as const;

export const MODEL_VERSIONS_OPS = {
  "modelVersionsList": {
    "path": "/api/v1/areas/{areaId}/versions",
    "method": "get",
    "summary": "업무 영역의 모델 버전 목록 — 상태 · 고정 · 제출/확정 사본 해시",
    "description": "권한: model.view + 그 영역 열람 범위(범위 밖 403 FORBIDDEN_SCOPE). 열람 범위(§13.2 324): review 버전의 snapshot · docId는 신청자 · 그 문서 결재선(rules canUserSeeDoc)에게만 채우고, 그 밖의 사람에게는 null — 그 사람의 영역 화면은 마지막 확정본(latestConfirmed)을 본다(목업 areaView). 고정 정보(freeze)는 누구에게나(‘확정 신청 처리 중’ 표시).",
    "params": {
      "areaId": {
        "name": "areaId",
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
      "description": "성공"
    }
  },
  "modelVersionsSubmit": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/submit",
    "method": "post",
    "summary": "모델 확정 신청(PN-38) — 고정 → 검증 → 커밋",
    "description": "설계 §13.1 · D-040. 트랜잭션 주인 = modeling(§13.5). ① API가 collab 내부 RPC freeze(areaId, ver, key = Idempotency-Key)로 고정 — collab이 새 쓰기를 거부하고 대기 갱신을 내구 저장한 뒤 { seq, at, hash }를 돌려주고, API가 model_versions 고정 칸(frozen_* · freeze_key · freeze_expires_at = at + MODEL_FREEZE_TTL_SEC 기본 600초)을 기록 + NOTIFY model_version_state(frozen). ② 고정 순번까지의 문서로 model-doc toSnapshot → @neodb/rules snapshotHash로 해시를 다시 계산해 고정 해시와 맞춰 보고(다르면 500 · 고정 해제), 모델 검증 재검사(막음 0건이어야 — 아니면 422 VALIDATION_MODEL_CHECK, detail = { block, warn, items }, 고정 해제 unfreeze(check_failed)). ③ 한 트랜잭션에서 신청마다 새 model.snapshots 행(같은 내용이면 해시는 같아도 그 신청의 고정 순번 · 타입 규칙 판 · 명명 템플릿 판 · 비교 기준 base_ver · base_hash를 가진다 — TP2601-03) · appr.documents(type = model, snapshot_id · snapshot_hash, 결재선 = lineFor 스냅샷) · 버전 state = review · snapshot_id + 고정 칸 비움 · 감사 · 알림 outbox를 커밋하고 NOTIFY(review). 커밋 실패면 unfreeze(commit_failed). 같은 Idempotency-Key 재시도는 같은 결과(201 같은 본문, 0006). 같은 키 다른 본문 · 처리 중이면 409 CONFLICT_DUPLICATE(field Idempotency-Key). 다른 키로 이미 고정 중이면 409 CONFLICT_FROZEN, 버전이 edit가 아니면(결재 중 · 확정됨) 409 CONFLICT_STATE, expectedRev가 다르거나 고정 순번이 expectedSeq보다 크면(그사이 남의 저장) 409 CONFLICT_STALE_REVISION(detail.frozenSeq — 고정은 풀고 돌려준다), collab에 닿지 못하면 503 SERVER_UNAVAILABLE. 권한: model.submit(모델러) + 그 시스템 담당(범위 밖 403 FORBIDDEN_SCOPE). 회수는 이 경로가 아니라 approvals POST /api/v1/approvals/{id}/withdraw(approvalsWithdraw — x-perm에 model.submit 포함)를 쓴다 — 회수 · 반려되면 버전은 edit로(snapshot_id 비움, 문서는 계속 스냅샷을 가리킴). 재검사(T-P2-602a) = @neodb/rules modelCheck(고정 순번 스냅샷의 살아 있는 항목, { policy: 검수 기준 v{check_ver}(신청 때 판 — 새 스냅샷 행의 check_ver로 고정, 승인 재검사 §13.3이 같은 판으로 다시 계산), judge: 그 시점 사전으로 stdJudge → stdJudgeMap, phys: 마지막 [물리에 반영] 물리 모델(model-doc에 기준이 생기기 전에는 null — sync 0건 · syncBasis none), editing: false }). 422 detail = ModelCheckBlockedDetail { block, warn, items(grp std · name · struct · sync — 순서는 목업 modelCheck와 같음), stdJudged, syncBasis } — 막음 0건이어도 stdJudged가 false면(사전을 읽지 못함) 신청을 막고 503으로 돌려준다(표준 판정 없이 통과시키지 않음). collab 내부 RPC 전송은 @neodb/domain collab-rpc.ts(POST {COLLAB_RPC_URL}/internal/v1/freeze · unfreeze, 비밀 헤더 · X-Request-Id, freeze 10초 넘으면 503 SERVER_UNAVAILABLE).",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006) — collab 고정 키(freeze_key)로도 쓴다"
      }
    },
    "ok": {
      "status": 201,
      "description": "신청됨 — 버전 review · 결재 문서 생성"
    }
  },
  "modelVersionsGetSnapshot": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/snapshot",
    "method": "get",
    "summary": "확정본 · 제출 사본 읽기(§5.5 · 6.1 getModelData) — ?snapshotId= · ?hash=로 특정 사본",
    "description": "사본 고르기(TP2601-R1-02 — 신청마다 새 행이라 같은 ver · hash에 사본이 여럿일 수 있다): ① snapshotId가 있으면 그 사본 한 행(그 버전 것이 아니면 404). snapshotId와 hash가 둘 다 오면 그 사본의 해시가 hash와 같아야 하고, 다르면 404. ② hash만 오면 그 버전 · 그 해시 사본 중 열람할 수 있는 것에서 선택 순서 결재 중 > 확정 > 가장 최근(at · id 내림차순) — 결재 중 = 진행 중(da · biz · final) 문서가 가리키는 사본, 확정 = 그 버전이 confirmed이고 model_versions.snapshot_id인 사본, 나머지(반려 · 회수 사본 · 이전 판) = kind ended. 열람할 수 있는 것이 없으면 404. ③ 둘 다 없으면 그 버전의 지금 스냅샷(review = 제출 사본, confirmed = 확정본 — model_versions.snapshot_id), edit 버전은 404(작업본은 WS /collab). 열람 판정(F-449 · TP2601-R2-01): 확정본(kind confirmed) 사본은 그 영역 모델 열람(model.view + 조회 범위)으로 허용 — 연결 결재 문서 열람 여부와 무관. 결재 중 · 반려 · 회수 사본은 연결 결재 문서 열람으로 판정(그 사본에 연결된 결재 문서 — appr.documents.snapshot_id = 그 사본, rules canUserSeeDoc — 못 보면 404). 한 사본에 문서가 여럿이면(0009 연결 규칙) 열람 판정 · docId 모두 호출자가 열람할 수 있는 문서 중 가장 최근(at · id 내림차순)으로 정하고, 없으면 확정본은 docId 없이(null) 허용 · 그 밖은 404. 응답 meta.id = 고른 사본 id, docId = 그렇게 고른 문서 — 호출자가 그 결재 문서를 열람할 수 있을 때만 채우고 아니면 null(볼 수 없는 문서 id를 내보내지 않는다). 권한: model.view + 열람 범위(범위 밖 403 FORBIDDEN_SCOPE). §13.2 324: 결재 중 제출 사본(kind = review)과 반려 · 회수 사본(ended)은 그 결재 문서를 볼 수 있는 사람만 — 열람 판정은 rules canUserSeeDoc과 같다(TP2601b-01 · R1-01): 결재 중 문서 = 신청자 · 결재선, 끝난 문서(반려 · 회수 · 완료) = 신청자 · 결재선 · 참조자(cc) · 조회 범위 안 appr.viewall 권한자. 정지 · 기간 만료 계정은 누구도 아님. 결재선(rules onLine) = ① 결재 중이면 지금 단계를 처리할 수 있는 사람 ② appr.da 권한자(결재선 기록과 무관) ③ appr.final 권한자(결재선에 final이 있거나 결재선 기록이 없을 때) — 기록이 없으면 기본 결재선 da · final로 본다 ④ appr.biz 권한자(결재선에 biz가 있을 때) ⑤ 그 문서를 이미 처리한 사람(이력). 권한 판정은 모두 그 문서 기준 rules canUser(조회 범위 포함). 볼 수 없으면 404 NOT_FOUND(문서 존재를 숨김 — APPR_HIDDEN_ERROR · approvalsGet과 같음, TP2601-05) — 화면은 마지막 확정본으로 돌린다. 403은 문서와 상관없는 공통 거절(권한 없음 FORBIDDEN · 범위 밖 영역 FORBIDDEN_SCOPE)만. 확정본은 조회 범위 안 누구나. 확정본 대비 비교 수(PN-38 #cf-diff · T-P2-602a2): 서버 operation은 따로 두지 않는다 — 화면(603)이 기준 확정본 사본(ver = 작업 버전의 baseVer)을 이 경로로 받고 지금 문서와 함께 @neodb/rules modelDiffCount · modelDiffText로 센다(목업 docDiffCount — 안정 id 짝짓기 · 지운 항목 · 참조 엔터티 제외). 결재 문서의 ‘vN-1 대비 변경’은 602가 신청 때 같은 함수로 세어 신청 시점 기록(appr.documents.submit_meta.diffCount)에 고정한다.",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      },
      "snapshotId": {
        "name": "snapshotId",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "format": "uuid"
        },
        "description": "특정 사본 한 행(model.snapshots.id — 결재 문서 · 산출물 기록이 가리키는 값). 가장 먼저 쓴다"
      },
      "hash": {
        "name": "hash",
        "in": "query",
        "required": false,
        "schema": {
          "$ref": "#/components/schemas/SnapHashLabel"
        },
        "description": "사본 해시 — 'sha256:' + 64자(결재 문서 · DDL 머리 주석의 값). 같은 해시 사본이 여럿이면 설명의 선택 순서"
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "approvalsListSnapshotItems": {
    "path": "/api/v1/approvals/{docId}/snapshot/items",
    "method": "get",
    "summary": "결재함 [제출 사본 항목] 탭 — 엔터티 · 속성 줄 목록(찾기 · 변경분만 · 쪽 나눔)",
    "description": "02-flows §5.5 561. 모델 문서(type = model)의 snapshot_id 한 행(문서의 snapshot_id 한 행 — 해시로 고르지 않으므로 같은 해시 사본이 여럿이어도 정해진다, TP2601-R1-02)을 엔터티 · 속성 한 줄씩(엔터티 이름 → 속성 순서) 펼친다. 참조 사본 엔터티는 뺀다. change = 그 사본에 신청 때 기록한 비교 기준(제출 버전의 직전 확정본 — snapshots.base_ver · base_hash) 대비(TP2601-04 — 영역의 최신 확정본이 아니다: 확정 직후 자기 자신이나 뒤 버전과 비교하지 않는다), changed = true면 add · change · del만. 이전 판(origin = legacy) 사본은 줄이 없다. 열람: 열람 판정은 rules canUserSeeDoc과 같다(TP2601b-01 · R1-01): 결재 중 문서 = 신청자 · 결재선, 끝난 문서(반려 · 회수 · 완료) = 신청자 · 결재선 · 참조자(cc) · 조회 범위 안 appr.viewall 권한자. 정지 · 기간 만료 계정은 누구도 아님. 결재선(rules onLine) = ① 결재 중이면 지금 단계를 처리할 수 있는 사람 ② appr.da 권한자(결재선 기록과 무관) ③ appr.final 권한자(결재선에 final이 있거나 결재선 기록이 없을 때) — 기록이 없으면 기본 결재선 da · final로 본다 ④ appr.biz 권한자(결재선에 biz가 있을 때) ⑤ 그 문서를 이미 처리한 사람(이력). 권한 판정은 모두 그 문서 기준 rules canUser(조회 범위 포함) — 볼 수 없거나 사전 문서면 404 NOT_FOUND(APPR_HIDDEN_ERROR — 존재를 숨김, TP2601-05). 확정본 사본이어도 열람 판정은 경로의 그 결재 문서(canUserSeeDoc)로 한다 — 문서와 무관하게 확정본을 보려면 modelVersionsGetSnapshot(F-449). 403은 권한 없음 · 범위 밖 영역만. 권한: model.view.",
    "params": {
      "docId": {
        "name": "docId",
        "in": "path",
        "required": true,
        "schema": {
          "type": "string",
          "minLength": 1,
          "maxLength": 64
        },
        "description": "결재 문서 신청번호(appr.documents.id)"
      },
      "q": {
        "name": "q",
        "in": "query",
        "required": false,
        "schema": {
          "type": "string",
          "maxLength": 100
        },
        "description": "찾기 — 엔터티 · 테이블 · 속성 · 컬럼 이름 부분 일치(대소문자 무시)"
      },
      "changed": {
        "name": "changed",
        "in": "query",
        "required": false,
        "schema": {
          "type": "boolean",
          "default": false
        },
        "description": "변경분만"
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
          "maximum": 500,
          "default": 200
        }
      }
    },
    "ok": {
      "status": 200,
      "description": "성공"
    }
  },
  "modelVersionsStartNext": {
    "path": "/api/v1/areas/{areaId}/versions/{ver}/next",
    "method": "post",
    "summary": "다음 작업 버전 시작 — [v<n+1> 작업 시작](BH-model-060 ~ 062)",
    "description": "확정본(경로 ver = 화면이 본 확정 버전)에서 다음 작업 버전을 연다(목업 app.js startNextVersion 721 ~ 729줄 · model.html nextBtn 2853 ~ 2862줄 · CX9-04). 판정 = @neodb/rules startNextModelVersion(영역의 최신 버전 행, ver) — 만들 때는 nextModelVersion 그대로(ver + 1 · state edit · base_ver = ver). ① 최신이 그 확정본이면 새 행(model.model_versions — 부분 고유 색인이 영역마다 확정 안 된 버전을 하나로 막는다) → 201 created true. ② 이미 열린 다음 버전(base_ver = ver, edit 또는 review)이 있으면 새 행 없이 그것을 돌려준다 → 200 created false. 최종 승인(605 confirm)은 확정만 하고 다음 버전 행을 만들지 않는다(D-070 1 — D-045 5번을 바꿈) — 이 경우는 다른 탭 · 두 번 누름 · 동시 요청이다. 화면은 created false면 ‘이미 v<m> 작업 버전이 시작돼 있습니다 — 그 버전을 엽니다’. ③ 기대 버전이 낡음(그사이 더 확정됨 · 다른 기준의 작업 버전) → 409 CONFLICT_STATE detail { reason: stale, ver: 최신, state } — 화면이 그 버전을 연다. ④ 아직 확정 전(작업 · 결재 중) → 409 CONFLICT_STATE detail { reason: not_confirmed }. 내용: 새 버전은 확정 스냅샷(model_versions.snapshot_id — 지운 항목 없음)에서 새 Y.Doc으로 시작한다(설계 165 · 306줄, 목업 setModelData(ver + 1, { rev: 0, moves: [] })) — 문서 만들기는 602c(collab) 몫이며 이 operation은 행만 만들고 collab이 첫 열기 때 채운다(내부 RPC가 필요하면 collab-rpc.ts 경로 표에 더한다). 권한: model.edit + 그 시스템 담당(범위 밖 403 FORBIDDEN_SCOPE) — 조회 전용 역할은 버튼 자체가 없다(BH-model-061), 화면을 연 뒤 역할이 바뀌었으면 403 FORBIDDEN_STALE_PERMISSION(BH-model-062). 같은 Idempotency-Key 재시도는 같은 응답(0006), 같은 키 다른 요청 409 CONFLICT_DUPLICATE(detail.reason idempotency_key_reused), 같은 키 첫 요청이 처리 중이면 409 CONFLICT_DUPLICATE(idempotency_in_progress) — 409 스키마는 상태 충돌(ModelNextVersionStateConflict — ver · state 필수)과 키 충돌(IdempotencyKeyConflict)로 나뉜다. 구현: 602(BE).",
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
      "ver": {
        "name": "ver",
        "in": "path",
        "required": true,
        "schema": {
          "type": "integer",
          "minimum": 1
        },
        "description": "model.model_versions.ver"
      },
      "Idempotency-Key": {
        "name": "Idempotency-Key",
        "in": "header",
        "required": true,
        "schema": {
          "type": "string",
          "maxLength": 128
        },
        "description": "같은 제출 재시도를 한 번만 처리하는 키(0006) — collab 고정 키(freeze_key)로도 쓴다"
      }
    },
    "ok": {
      "status": 200,
      "description": "이미 열린 다음 버전 — 새 행 없이 그것을 돌려준다(멱등)"
    }
  },
  "modelVersionsListCcCandidates": {
    "path": "/api/v1/areas/{areaId}/cc-candidates",
    "method": "get",
    "summary": "확정 신청 참조자 후보(PN-38 #cf-ccl · #cf-cc-add — BH-model-353 · 354)",
    "description": "모델러가 확정 신청에서 참조자를 고르는 후보(model.html 1495 ~ 1502줄). 사용자 목록 iamListUsers(GET /api/v1/users)는 users 권한(Admin 전용)이라 모델러가 부를 수 없어 범위를 좁힌 조회를 둔다. 공개 범위(TP2602a2-05): 후보는 **그 영역의 시스템을 담당하는 사용자만**(@neodb/rules inScope — 담당 시스템에 그 시스템 코드 또는 ‘전체’)이다. 다른 영역 전용 계정은 id · 이름 · 역할도 싣지 않는다(요청 경로 영역의 FORBIDDEN_SCOPE 판정과 별개로 후보 자체를 거른다). 후보 = @neodb/rules ccCandidatesOf(사용자, 나, 영역 시스템 코드) — 범위로 먼저 거른 뒤 나 · 사용 중지 제외(잠김은 포함 — 로그인 잠금일 뿐) → 이름순(같으면 id순) → 앞 500명(@neodb/domain CC_CANDIDATES_MAX — 검색어는 두지 않는다: 목업이 고르기 목록 하나) → 기본값 = 그 안의 첫 기관 담당자(owner) 한 명(목업 ccList — 없으면 빈 배열). 칸은 id · name · roles만(최소 공개 — 이메일 · 전화 · 상태 · 담당 시스템 없음). 고를 사람이 없으면 items 빈 배열(화면 [참조자 추가] 흐리게). 신청 본문 cc는 서버가 같은 규칙으로 다시 판정한다(ModelSubmitRequest.cc — 후보 밖 400). 사전 신청(approvalsCreate)의 cc 후보가 필요해지면 같은 응답 꼴로 approvals 쪽에 둔다. 권한: model.submit + 그 영역 시스템 담당(범위 밖 403 FORBIDDEN_SCOPE). 구현: 602(BE).",
    "params": {
      "areaId": {
        "name": "areaId",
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
      "description": "후보 · 기본값"
    }
  }
} as const;
