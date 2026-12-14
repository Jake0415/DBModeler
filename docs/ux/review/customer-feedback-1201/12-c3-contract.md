# DB 카탈로그 C3(DDL 파일 수집 · 모델로 가져오기 · 삭제한 시스템 보관) — 계약 (2026-12-15)

> 상위: [02-db-catalog-plan.md](02-db-catalog-plan.md) §8 C3 · §7(`dbcat.import`) · §10.1(CAT-8 · CAT-9). 선행: [03-c1-contract.md](03-c1-contract.md)(판 · 원천 · 형식 v1) · [05-c2-contract.md](05-c2-contract.md)(모델 비교 · 제외 규칙).
> 근거 결정: [D-159](../../../impl/decisions/D-159-p5-start.md) ① C3 계약(T-P5-201) · ② `dbcat.import` 권한 · ③ DDL 파서(자체 파서, `packages/rules`) · ④ 예시 DDL은 목업 데모 · followups F-036(보관 화면) · F-041(추적 구분).
> 구현 위치(목업): 공용 함수 `docs/ux/mockups/assets/dbcat.js`(C3 절 — `dbcatDdlParse` · `dbcatImportPlan` · `dbcatImportSave` · `dbcatArchived`), 화면 `db-catalog.html`(탭 ① · ④ · `?archive=1`).
> 상태: 초안(T-P5-201, Opus 5.5 · 처음). 남은 결정 C3-1 ~ C3-6은 **권장안으로 적용**했다(§9). 권한표는 **바꾸지 않았다** — `dbcat.import`(D-159 ②)와 보관 권한(C3-1)은 T-P5-208이 PERMS · `rbac:matrix`로 넣는다.

## 0. 범위
| 넣음(C3) | 뺌 |
|---|---|
| ① DDL 파일 수집 — .sql · .ddl을 형식 v1 판으로(같은 미리보기 · 판 저장) · ② 모델 비교의 **DB에만 있는 테이블**(영역 미배정)을 업무 영역 작업 버전에 가져오기(RV-R01 DDL 가져오기와 같은 경로) · ③ 영구 삭제한 시스템의 카탈로그 **보관 화면**(Admin · 감리 읽기 전용, F-036) · ④ `dbcat.import` 표시 규칙 · ⑤ 오류 코드 · 상태 · 시나리오 S-29 초안 | 모델에 있는 테이블의 **DB에만 있는 컬럼**(예: `EMP_M.DEPT_CD`) 가져오기 — 지금처럼 ALTER 초안 주석 · 모델에서 직접(C3-3) · 접속 수집(C4) · 관리 항목(R6 · R7) · zip 수집(P6, D-159 ⑥) · 보관 카탈로그의 영구 지우기 · 내려받기 · 인덱스 보관(형식 v1에 없음) |

## 1. 권한
| 동작 | 권한 | 범위 | 비고 |
|---|---|---|---|
| DDL 파일 고르기 · 미리보기 · 판 저장 | `dbcat.collect`(변경 없음) | sys(CAT-10) | CSV와 같음 — 흐리게 + 이유 문구도 같음 |
| DB에만 있는 테이블 고르기 · [모델로 가져오기] · 가져오기 | **`dbcat.import`**(T-P5-208이 넣음) | sys | D-159 ②: 대상 영역에 `model.edit`가 있는 역할(모델러 · 업무 담당자). 서버는 **대상 영역 `model.edit`도 함께** 다시 본다 |
| 보관 화면(`?archive=1`) · 보관 원천의 수집 이력 · 판 비교 · 테이블 · 컬럼 | **`dbcat.archive`(안 — C3-1)** | org | admin · auditor. 삭제된 시스템은 담당 배정이 없어 `view` 범위로 볼 수 없다 |

**표시 규칙**(15 · 29-rbac와 같은 3단):
| 경우 | 화면 | 서버 |
|---|---|---|
| `dbcat.import` 역할 없음(기관 담당자 · 감리 · DA만 · 그 시스템 편집 권한 없음) | DB에만 있는 테이블 상자는 보이되 **고르기 칸 · [모델로 가져오기] 숨김** + 안내 ‘모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다.’ | 403 `DBCAT_IMPORT_FORBIDDEN` |
| 역할은 있지만 지금 못 함 | **흐리게 + 이유**: 시스템 사용 중지 · 삭제(C1 문구) · ‘최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요’ · ‘가져올 수 있는 업무 영역이 없습니다 — 모두 결재 중이거나 편집 권한이 없습니다’ · 고른 것 없음 ‘가져올 테이블을 고르세요’ | 409(§5) |
| 대상 영역 하나를 편집할 수 없음 | 창의 영역 고르기에서 **흐린 선택지 + 이유**(‘이 업무 영역의 편집 권한이 없습니다’ · 결재 중 문구 — `modelWriteWhy`) | 403 · 409 |
| 보관 권한 없음 | 화면 대신 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ + [DB 카탈로그로]. 머리의 [삭제한 시스템 보관]은 **숨김** | 403 `DBCAT_ARCHIVE_FORBIDDEN` |

- 쓰기 직전(`dbcatImportSave`) 다시 본다: 지금 권한(`liveCan` — `dbcat.import` + 대상 영역 `model.edit`) · 시스템 상태(R-14) · 영역 편집 가능(`modelWriteWhy`) · 계획 서명(§3-4).
- 목업 PERMS에는 아직 `dbcat.import` · `dbcat.archive`가 없다. 공용 함수는 **PERMS에 있으면 그 권한을, 없으면 `model.edit`(가져오기) · admin/auditor 역할(보관)** 로 본다 — 208이 PERMS(제품 · 목업 app.js)에 넣으면 바로 그 권한으로 바뀐다.

## 2. DDL 파일 수집
### 2-1. 입력
- [파일 고르기]에서 `.sql` · `.ddl` 파일(하나 이상)을 고르면 DDL 읽기로 간다. 인코딩 · 100MB 상한(읽기 전) · 권한 · 원천 · 스키마 묶임(R-04) · 비동기 읽기 무효화(V1-04)는 C1 CSV와 같다.
- **CSV와 DDL을 함께 고르면 막는다**(토스트 ‘CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요’) — 한 판은 한 방식.
- 제품의 파서는 **T-P5-101의 자체 DDL 파서(`packages/rules`)를 그대로 쓴다**(D-159 ③ — RV-R01 DDL 가져오기와 같은 함수, 프런트 · 서버 같은 코드). 목업 `dbcatDdlParse`는 같은 범위의 작은 판이며 결과 모양은 CSV 읽기(`dbcatParse`)와 같다: `{ ok, blocks, warns, data: { tables, columns, cons }, counts, kinds, bind, method: 'ddl' }`.

### 2-2. 읽는 문장
| 문장 | 반영 |
|---|---|
| `CREATE [GLOBAL TEMPORARY \| UNLOGGED] TABLE [IF NOT EXISTS] [스키마.]이름 (…)` | 테이블(종류 TABLE · 행 수 없음 · `PARTITION BY`면 분할 Y) · 컬럼(순서 = COLUMN_ID) · 인라인 `NOT NULL` · `DEFAULT` · `PRIMARY KEY` · `UNIQUE` · `REFERENCES` · MySQL 컬럼 `COMMENT` · 표 제약 `[CONSTRAINT 이름] PRIMARY KEY \| UNIQUE \| FOREIGN KEY … REFERENCES … [ON DELETE …]` · MySQL 테이블 `COMMENT=` |
| `ALTER TABLE [ONLY] 이름 ADD [CONSTRAINT 이름] PRIMARY KEY \| UNIQUE \| FOREIGN KEY …` | 제약 |
| `COMMENT ON TABLE \| COLUMN 이름 IS '…'` | 코멘트 |
| `CREATE [UNIQUE \| BITMAP] INDEX` · MySQL 표 안 `KEY` · `INDEX` | 경고만(형식 v1에 인덱스가 없음) |
| `CHECK` 제약 | 경고만(컬럼을 정할 수 없음) |
| 그 밖(뷰 · 시퀀스 · 권한 · 프로시저 …) | 경고 ‘읽지 않은 문장(넣지 않음)’ + 파일 · 줄 번호 |

- 주석(`--` · `/* */`)과 따옴표 안 `;`은 문장을 끊지 않는다. 한 줄에 `/`만 있으면(SQL*Plus) 문장 끝.

### 2-3. 형식 v1로 바꾸는 규칙
- **이름**: 따옴표(`"…"` · `` `…` ``) 이름은 그대로, 따옴표 없는 이름은 DBMS가 접는 대로 — Oracle · Tibero **대문자**, PostgreSQL **소문자**, MySQL 그대로. 이렇게 해야 같은 DB를 CSV로 뽑은 판과 이름이 같다(C1 R-05 원래 철자 보관).
- **스키마 없는 이름**은 원천의 첫 스키마로 본다(경고 ‘스키마 없는 이름 — 원천 첫 스키마 X로 봄’). 원천 스키마 밖 테이블은 빼고 저장(경고), 모두 밖이면 막음.
- **타입**: `NUMBER` · `NUMERIC` · `DECIMAL`(p, s) → DATA_PRECISION · DATA_SCALE(Oracle · Tibero는 `NUMBER`로), 문자형 `(n [BYTE|CHAR])` → DATA_LENGTH · CHAR_USED, 그 밖 인수는 DATA_TYPE 글에 그대로(`TIMESTAMP(6) WITH TIME ZONE`) — C2 비교의 `dbShape` 규칙과 맞물린다.
- **이름 없는 제약**: `<테이블>_PK` · `<테이블>_UK<n>` · `<테이블>_FK<n>`(경고에 목록). FK에 참조 컬럼이 없으면 부모의 PK 컬럼.
- 판: `method: 'ddl'` · `fmt: 'ddl'` · 파일(이름 · 크기 · 해시) — 불변 · 감사 ‘DB 카탈로그 판 저장’(이유에 ‘DDL 파일’). 수집 이력 ‘방식’ 칸 = ‘DDL 파일’. 판 비교 · 모델 비교 · 표준 준수는 CSV 판과 같다(행 수 · 통계 칸만 빈다).

### 2-4. 막음 / 경고
| 구분 | 내용 |
|---|---|
| 막음(파일 · 줄 번호) | 닫히지 않은 따옴표 · 주석 · 괄호가 맞지 않음 · 같은 테이블을 두 번 만듦 · 한 테이블에 같은 컬럼 두 번 · 컬럼 정의 · 타입을 읽을 수 없음 · 제약에 컬럼 목록 · REFERENCES 없음 · CREATE TABLE 문이 없음 · 모든 테이블이 원천 스키마 밖 · 100MB 넘음 · 읽지 못한 파일(인코딩) · CSV와 함께 고름 |
| 경고(저장 가능) | 스키마 없는 이름 · 이름 없는 제약 · 인덱스 · CHECK · 읽지 않은 문장 · 없는 테이블에 대한 ALTER · 대상이 없는 COMMENT · ‘DDL에는 행 수 · 통계가 없습니다’ · PK 없는 테이블 · 참조 테이블이 이 DDL에 없는 FK · 코멘트 없는 테이블 · 원천 스키마 밖 테이블 |

## 3. DB에만 있는 테이블 → 업무 영역
### 3-1. 대상
- 모델 비교(탭 ④) 결과의 **DB에만 있는 테이블** = 모델(어느 업무 영역)에도 없고 제외 규칙 · 뷰에 걸리지 않은 테이블(‘영역 미배정’ 줄). 일치율 영역 표 아래 상자에 표(테이블 · 코멘트 · 컬럼 수)로 보인다.
- **최신 판에서만** 가져온다(C3-2). 판 고르기가 최신이 아니면 흐리게 + 이유.

### 3-2. 창 ‘모델로 가져오기’
- 대상 업무 영역: 같은 시스템의 사용 중 영역, **작업 중 버전**에 추가. 편집할 수 없는 영역은 흐린 선택지 + 이유.
- 판정(테이블마다): **추가** · **건너뜀**(같은 시스템 어느 영역의 작업본 · 확정본에 같은 물리명이 있음 — 대소문자 무시, 열람 밖 영역이면 이름 대신 ‘열람 권한 밖의 업무 영역’) · **뺌**(뷰 · 구체화 뷰 · 제외 규칙). 건수(추가 · 건너뜀 · 뺌 · 관계 · 관계 없는 FK 후보).
- 규칙은 RV-R01 DDL 가져오기의 ‘기존 업무 영역에 추가만’과 같다 — 기존 테이블 · 관계는 바꾸지 않는다.

### 3-3. 모델로 바꾸는 규칙
- 엔터티: 물리명 = 테이블 이름(판의 원래 철자), 논리명 = DB 코멘트(없으면 물리명), 분류는 이름 꼬리(`_M` · `_D` · `_R`)로 — DDL 가져오기와 같음.
- 속성: 컬럼 순서대로 물리명 · 논리명(코멘트 → 없으면 물리명) · 타입 · 길이(문자 = 길이, 숫자 = 정밀도) · 소수점 · PK · 필수(NOT NULL 또는 PK). 시스템 컬럼(`REG_DT` 등)도 그대로 가져온다(C3-4).
- 관계: FK가 **함께 가져오는 테이블** 또는 **그 영역의 기존 엔터티**(물리명)를 가리키면 관계(식별 = FK 컬럼이 모두 PK, 선택성 = FK 컬럼이 모두 필수면 필수), 아니면 속성에 ‘FK 후보’ 표시만(모델 검증에서 다시 봄).
- 보기 ‘가져온 테이블 (DB 카탈로그 <판>)’을 만들고, 만든 엔터티 · 속성 · 관계 · 보기에 가져오기 묶음 id를 단다.

### 3-4. 쓰기
- 제품 경로: **model-imports operation 재사용**(T-P5-101 · 102 — 출처 `dbcat`). 미리보기(계획 + 서명) → 실행(서명 · 영역 버전 · 저장본 rev 확인) → 이력 · ‘가져오기 직전’ 시점 · 묶음 취소가 DDL · 엑셀 가져오기와 같다. 목업은 `importStart`/`importDone`을 `kind: 'ddl'` · 파일 ‘DB 카탈로그 <판>’으로 부른다(목업 app.js 이력 라벨이 ddl · excel만 알기 때문 — C3-5).
- 실행 직전 다시 봄: 권한 · 시스템 상태 · 영역 편집 가능 · **계획 서명**(영역 · 버전 · rev · 테이블별 판정 · 관계 종류)이 미리보기 때와 같은지. 다르면 쓰지 않고 ‘그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요’ + 창 다시 계산.
- 감사 ‘DB 카탈로그에서 모델로 가져오기’ — 대상 `<영역> (<id>)`, 이유 `<판>(<원천>) → <영역> v<n> 작업 중 · 테이블 n · 건너뜀 n · 뺌 n · 관계 n`. **감사를 남기지 못하면 되돌린다**.
- 완료: 창이 ‘가져왔습니다 — <영역> v<n> 작업 중’으로 바뀌고 결과 줄 · 다음 순서 · [표준 맞추기](`standardize.html?area=…&from=import&imp=…`, `dbm-import-last` 출처 `dbcat`) · [모델 열기] · [가져오기 이력 · 취소](import.html 이력). 기준 모델이 확정본이면 확정할 때까지 ‘DB에만’으로 남는다는 안내.

## 4. 삭제한 시스템 카탈로그 보관 (F-036 · CAT-9)
- 대상: **시스템 목록에 없는 코드**(영구 삭제 끝)의 원천 · 판. 사용 중지 · 삭제(30일 보관) 시스템은 지금처럼 원래 화면(설정 권한이 있을 때 쓰기 막힘)으로 본다.
- 들어가기: 카탈로그 머리 [삭제한 시스템 보관](Admin · 감리만 보임) → `db-catalog.html?archive=1`.
- 화면: 제목 ‘DB 카탈로그 보관’ · 배지 ‘삭제한 시스템 보관 · 읽기 전용’ · 원천 고르기 ‘<시스템 이름>(<코드>) · 환경 · 스키마’ · 안내 띠(영구 삭제일 · 읽기 전용 · ‘이 원천이 남아 있어 그 시스템 코드는 다시 쓸 수 없습니다(CAT-9)’) · 탭 **수집 이력 · 테이블 · 컬럼만**(판 비교 · 테이블 상세 그대로). 수집 · 원천 관리 · 모델 비교 · 표준 준수 없음(모델이 없다). 보관 원천이 없으면 ‘보관된 카탈로그가 없습니다’.
- 저장: 영구 삭제 때 원천에 **시스템 이름 · 영구 삭제일 사본**(`arch: { name, at }`)을 남긴다 — 시스템 행이 사라져도 이름을 보이기 위해. 제품은 `dbcat.sources`에 `sys_name_snapshot` · `archived_at` 열(208 마이그레이션, C3-6). 목업 시드 = ‘구 민원관리(LEGACY)’ 원천 · DDL 판 1개.

## 5. 오류 코드 · 상태 (안 — T-P5-208이 OpenAPI로 확정)
| 경우 | 코드 | HTTP | 화면 |
|---|---|---|---|
| DDL 파일 막는 문제 | `DBCAT_DDL_INVALID`(본문에 파일 · 줄 · 이유 목록) | 422 | 미리보기 ‘저장할 수 없습니다 — 막는 문제 n건’ |
| CSV와 DDL 함께 | `DBCAT_MIXED_FORMAT` | 422 | 토스트, 읽지 않음 |
| 가져오기 권한 없음 | `DBCAT_IMPORT_FORBIDDEN` | 403 | 숨김(§1) · 쓰기 직전이면 ‘권한이 바뀌어 …’ |
| 대상 영역 편집 불가(결재 · 확정 · 보관 · 권한) | `MODEL_LOCKED` / `FORBIDDEN`(기존) | 409 / 403 | ‘그 업무 영역은 지금 편집할 수 없습니다(<이유>) — 가져오지 않았습니다’ |
| 최신 판이 아님 | `DBCAT_SNAPSHOT_NOT_LATEST` | 409 | 흐리게 + 이유 |
| 계획 서명 · rev가 바뀜 | `DBCAT_IMPORT_STALE` | 409 | ‘그사이 모델이나 판이 바뀌어 …’ + 다시 계산 |
| 가져올 테이블 0 | `DBCAT_IMPORT_EMPTY` | 422 | [가져오기] 흐림 |
| 시스템 사용 중지 · 삭제 | `SYS_INACTIVE`(C1과 같은 코드) | 409 | C1 문구 |
| 감사 실패 | `AUDIT_FAILED`(기존) | 500 | ‘감사 기록에 실패해 가져오기를 되돌렸습니다’ |
| 보관 권한 없음 | `DBCAT_ARCHIVE_FORBIDDEN` | 403 | 안내 화면 |
| 보관 주소로 살아 있는 시스템의 원천 | `NOT_FOUND` | 404 | ‘보관된 카탈로그가 없습니다’ |

API(안): `POST /api/dbcat/sources/{id}/preview`(파일 — `.sql`·`.ddl`이면 DDL 읽기, C1 미리보기와 같은 응답 + `method`) · `POST /api/dbcat/snapshots/{id}/import-preview` `{ area, tables[] }` → 계획 · 서명 · `POST /api/dbcat/snapshots/{id}/import` `{ area, tables[], sig, rev }` → 201 `{ importId, ents, rels, skip, out }`(model-imports 이력 한 건) · `GET /api/dbcat/archive/sources` · `GET /api/dbcat/archive/sources/{id}/snapshots` · `…/snapshots/{sid}/tables`.

## 6. 목업 상태 · 동작 목록
| 상태 | 주소 | 계정(expected-roles) |
|---|---|---|
| MS-db-catalog-10 DDL 파일 미리보기(C3) | `db-catalog.html?system=RQMS&demo=ddl` | tmulti |
| MS-db-catalog-11 모델로 가져오기 창(C3) | `db-catalog.html?system=RQMS&tab=match&imp=RQMS.CD_M` | tmulti |
| MS-db-catalog-12 기관 담당자 — 가져오기 숨김(C3) | `db-catalog.html?system=RQMS&tab=match&as=hyun` | town |
| MS-db-catalog-13 삭제한 시스템 보관(Admin, C3) | `db-catalog.html?archive=1&as=lee` | tadm · taud |
| MS-db-catalog-14 보관 — 볼 권한 없음(모델러, C3) | `db-catalog.html?archive=1` | tmulti |

- `demo=ddl` · `imp=`는 **목업 상태용 주소**다 — 제품은 [파일 고르기] · 상자의 고르기로 같은 상태가 된다(D-159 ④와 같이 예시 DDL은 목업 데모).
- 동작 목록 `docs/impl/trace/behaviors/db-catalog.json`: 새 행 **BH-db-catalog-056 ~ 072**(17행 — e2e 14 · unit 2 · exempt 1). 바뀐 문구 3행: 028(수집 방식 ‘파일 수집(CSV · DDL)’) · 033(안내 줄 — C4만 남음) · 046(DB에만 행 사유).

## 7. 시나리오 S-29 초안 (01-task-list §2 형식 — 조정자가 옮김)
| ID | 시나리오 | 계정 | 단계 |
|---|---|---|---|
| S-29 | **DB 카탈로그 C3 — DDL 수집 · 모델로 가져오기 · 보관**: 담당 모델러가 DDL 파일(.sql) 올리기 → 미리보기(이름 없는 제약 · 인덱스 · 읽지 않은 문장 경고) → 판 저장(방식 ‘DDL 파일’ · 감사) → 이전 판과 비교 → 모델 비교의 ‘DB에만 있는 테이블’ 고르기 → [모델로 가져오기] 창(대상 영역 · 추가 · 건너뜀 · 뺌 · 관계) → 가져오기(작업 버전에 엔터티 · 관계 · ‘가져온 테이블’ 보기 · 가져오기 이력 · 감사) → [표준 맞추기]로 이어짐 → 가져오기 이력에서 묶음 취소 → 같은 테이블 다시 가져오기는 ‘건너뜀’ 없이 다시 추가됨 · 업무 담당자(tbiz)는 할당 영역에만 가져옴 · Admin · 감리가 [삭제한 시스템 보관]에서 영구 삭제한 시스템의 판 · 테이블을 읽기 전용으로 봄 / 거부: 깨진 DDL(닫히지 않은 따옴표 · 같은 테이블 두 번)은 줄 번호와 함께 막힘 · CSV와 DDL 함께 고르면 막힘 · 기관 담당자(town) · 감리(taud)는 가져오기 칸 숨김 · import API 403 · 결재 중 영역은 흐린 선택지 · 409 · 최신 판이 아니면 흐림 · 409 · 미리보기 뒤 영역이 바뀌면 409 STALE · 보관 화면은 모델러(tmod)에게 안내 화면 · archive API 403 | tmod · tbiz · tadm · taud · town | P5 |

## 8. 추적표 — C1 ~ C3와 C4 구분 (F-041)
- `requirements.json`은 `trace:extract`가 만든다(이 작업은 손대지 않음). 구분이 필요한 곳:
  1. **RV-R05**(note ‘C1 · C2 · C3 = P5, C4 접속 수집 = W3 이후’): 한 행에 C1 ~ C4가 함께 있다 — `trace:extract` 뒤 **C3 행(BH-db-catalog-056 ~ 072 · MS-db-catalog-10 ~ 14)** 을 208 ~ 210 · 212에 배정하고, RV-R05는 C1 ~ C3 몫만 P5로, **C4(접속 수집 · 비밀 보관 · 연결 시험 · 일정 · 변경 알림 · 드라이버 반입)는 W3 이후 별도 행**(새 요구 ID 또는 RV-R05 `exempt` 일부 — ‘W3 이후 — 02-db-catalog-plan §8 C4’)으로 나눈다.
  2. **BH-db-catalog-028**(원천 관리 ‘접속 수집 다음 단계’) · **033**(안내 ‘접속 수집 … C4’): 문구만 C4를 말하고 동작은 C1 ~ C3 — C4 기능 행으로 세지 않는다.
  3. **02-db-catalog-plan §8 표** · 01-task-list 197줄(P5 W2 ‘DB 카탈로그 C1 ~ C3’): C4는 P5 관문(G6)에서 판정하지 않는다는 표시가 필요하다.
  4. 03-test-plan §7(카탈로그 시험) · T11 카탈로그 시간 측정: 파일 · DDL 수집만 — 접속 수집 측정은 C4로.

## 9. 권장안으로 적용한 결정
| ID | 결정 | 적용 |
|---|---|---|
| C3-1 | 보관 화면 권한 | **새 권한 `dbcat.archive`(admin · auditor, scope org)** — 삭제된 시스템은 담당이 없어 `dbcat.view`(view 범위)로는 감리가 볼 수 없다. 208이 PERMS · `rbac:matrix` · 결정 기록(D-159 ②와 함께) |
| C3-2 | 가져오기 판 | 최신 판만(옛 판의 구조로 모델을 늘리지 않게) |
| C3-3 | DB에만 있는 **컬럼** | 이번 범위에서 뺌 — ALTER 초안 주석 · 모델에서 직접 추가. 필요하면 followups |
| C3-4 | 시스템 컬럼(`REG_DT` 등) | 그대로 가져옴 — 시스템 컬럼 세트(D-159 ⑧) 적용은 모델 화면 규칙을 따른다 |
| C3-5 | 가져오기 이력의 출처 | 제품 = 출처 `dbcat`(model-imports enum에 더함 — 208), 목업 = `ddl` + 파일 ‘DB 카탈로그 <판>’ |
| C3-6 | 보관 원천의 시스템 이름 | 영구 삭제 때 원천에 시스템 이름 · 날짜 사본(`arch`), 제품은 `sys_name_snapshot` · `archived_at`(208 마이그레이션) |

## 10. 이어받을 것
- **T-P5-208(계약)**: PERMS `dbcat.import`(D-159 ②) · `dbcat.archive`(C3-1) + 목업 app.js PERMS 같은 행 · `rbac:matrix` 차이 · 결정 기록, OpenAPI(§5) · model-imports 출처 `dbcat` · 보관 열 마이그레이션 · DDL 파서는 101 것을 `dbcat`에서 부르는 계약(형식 v1 변환 §2-3 포함 — 순수 함수 단위 시험 BH-db-catalog-059 · 062).
- **T-P5-209(BE)**: DDL 미리보기 · 판 저장(method ddl) · import-preview/import(서명 · rev · 재검사 · 감사 실패 되돌림 · 이력) · 보관 조회(삭제된 시스템만, 404 규칙).
- **T-P5-210(FE)**: 탭 ① DDL 안내 · 미리보기 배지 · CSV/DDL 섞기 막음, 탭 ④ DB에만 있는 테이블 상자 · 창 · 완료 화면, 머리 [삭제한 시스템 보관] · 보관 화면, 표시 규칙(§1) — BH-db-catalog-056 ~ 072 · MS-db-catalog-10 ~ 14.
- **T-P5-212(역할 시나리오)**: S-29(§7) — 시험 계정 ERP 원천 · 판 준비(API)와 삭제한 시스템 보관 준비(영구 삭제는 시험 DB에서만).
- 목업 상태 시험 생성(`npm run e2e:states:gen`)의 `scripts/states-gen.mjs` 화면 판별 표(db-catalog 9개 → 14개)와 `e2e/states/mockup-states.spec.ts` 다시 생성은 이 작업 범위 밖이다(scripts · e2e) — 조정자가 `trace:extract`와 함께.
