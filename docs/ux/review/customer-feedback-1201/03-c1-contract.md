# DB 카탈로그 C1(파일 수집 + 조회) — 계약 (2026-12-01)

> 상위: [02-db-catalog-plan.md](02-db-catalog-plan.md) §8 C1 · §10.1(사용자 결정 CAT-2 · 4 · 8 · 권한 승인).
> 구현 위치: 공용 함수 `docs/ux/mockups/assets/dbcat.js`, 화면 `docs/ux/mockups/db-catalog.html`, 권한 `assets/app.js` PERMS + `packages/rules/src/perms.ts`.
> 상태: 초안. 남은 결정 CAT-1 · 3 · 5 · 6 · 7은 **권장안으로 적용**했다(§8) — 계약 확인 때 바꿀 수 있다.

## 0. 범위
| 넣음(C1) | 뺌(다음 단계) |
|---|---|
| 수집 원천(시스템 · 환경 · 스키마) 관리 · 추출 SQL 내려받기(4종 DBMS) · CSV 파일 올리기 · 읽기 · 검증 · 미리보기 · 판 저장 · 수집 이력 · 판 비교 · 테이블/컬럼 조회 | 모델-DB 비교 · 일치율 · 준수율(C2), DDL 파일 · 모델로 가져오기(C3), 접속 수집(C4), 관리 항목(R6 · R7) |

- 계획 §6은 원천 관리를 settings.html에 두기로 했으나, C1에서는 **카탈로그 화면 안 [원천 관리] 패널**에 둔다(원천은 파일 방식만이라 접속 정보가 없다). 접속 정보가 생기는 C4에서 settings.html로 옮길지 다시 정한다.

## 1. 권한 (사용자 승인 2026-12-01 — 이번에 넣는 3개)
| id | 이름 | 역할 | 범위 |
|---|---|---|---|
| `dbcat.view` | DB 카탈로그 보기 | modeler · da · owner · admin · auditor | `view`(계정 조회 범위 — 내부는 기관 전체, 외주 · 감리는 담당 시스템) |
| `dbcat.collect` | 추출 SQL 내려받기 · 카탈로그 파일 올리기 · 판 저장 | modeler · da · admin | `sys`(담당 시스템), `adminAll` |
| `dbcat.source` | 수집 원천 관리 | admin | `org` |

- `dbcat.annotate`(R6 · R7) · `dbcat.import`(C3)는 쓰는 화면이 생길 때 넣는다(승인 범위 안). `업무 담당자` 역할은 FB-7 구현 때 `dbcat.view` · `dbcat.annotate`에 더한다.
- 화면 규칙: `dbcat.view`가 없으면 화면 대신 ‘볼 권한 없음’ 안내. `dbcat.collect`가 없으면 [추출 SQL] · [파일 올리기] · [판으로 저장]을 흐리게 + 이유(‘DA · Admin · 이 시스템 담당 모델러만’). `dbcat.source`가 없으면 [원천 관리]를 숨긴다.
- 쓰기 직전 `liveCan`으로 다시 확인(역할이 바뀌었으면 막고 안내).

## 2. 저장 키
| 키 | 모양 |
|---|---|
| `dbm-dbcat-src` | `[{ id, sys, env: '운영'\|'검증'\|'개발', dbms, schemas: [..], st: '사용'\|'중지', by, at }]` — `id` = `SRC-<시스템>-<환경 영문 OP/QA/DV>` |
| `dbm-dbcat-snap` | `[{ id, src, seq, at, by, method: 'file', fmt: 'v1', files: [{ name, size, hash }], counts: { t, c, k }, warns: [..], data: { tables, columns, cons } }]` — `id` = `CAT-<원천 id 꼬리>-<seq>`. **불변**(고치기 · 지우기 없음) |

- `dbms`는 원천을 만들 때 시스템 DBMS에서 정해지고 바꾸지 않는다. 같은 시스템 · 환경의 원천은 하나.

## 3. 파일 형식 v1 (CSV, UTF-8 또는 CP949, 첫 줄 = 열 이름)
| 파일(종류) | 열(순서 무관, 대소문자 무관) | 필수 열 |
|---|---|---|
| 테이블 `tables` | `SCHEMA_NAME, TABLE_NAME, TABLE_TYPE(TABLE·VIEW·MVIEW), COMMENTS, NUM_ROWS, LAST_ANALYZED, PARTITIONED(Y·N)` | SCHEMA_NAME · TABLE_NAME |
| 컬럼 `columns` | `SCHEMA_NAME, TABLE_NAME, COLUMN_ID, COLUMN_NAME, DATA_TYPE, DATA_LENGTH, CHAR_USED(B·C), DATA_PRECISION, DATA_SCALE, NULLABLE(Y·N), DATA_DEFAULT, COMMENTS` | SCHEMA_NAME · TABLE_NAME · COLUMN_NAME · DATA_TYPE |
| 제약 `cons` | `SCHEMA_NAME, TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE(P·U·R·C), COLUMN_NAME, POSITION, R_TABLE_NAME, R_COLUMN_NAME, DELETE_RULE` | SCHEMA_NAME · TABLE_NAME · CONSTRAINT_NAME · CONSTRAINT_TYPE · COLUMN_NAME |

- 파일 종류는 **열 구성으로 판별**한다(파일 이름 무관). 형식 버전은 열 구성으로 판별 — v1. 모르는 열은 무시하고 경고 1줄.
- 세 종류가 다 있어야 저장할 수 있다. 같은 종류 파일이 둘이면 막는다.
- 엑셀(.xlsx) · zip은 실제 제품에서 받는다(CAT-1). 목업은 CSV만 실제로 읽고, .xlsx · .zip을 고르면 “목업은 CSV만 읽습니다” 안내.
- 상한(CAT-5): 파일 합계 100MB · 컬럼 50만 행. 넘으면 막는다.

## 4. 검증 — 막음 / 경고
| 구분 | 내용 |
|---|---|
| 막음 | 종류를 알 수 없는 파일 · 필수 열 없음 · 같은 종류 둘 · 세 종류 중 빠짐 · 상한 초과 · 데이터 행 0 · 원천 스키마 밖 행만 있음 |
| 경고(저장 가능) | 원천 스키마 밖 행(빼고 저장) · 같은 행 중복(하나만) · 테이블 목록에 없는 테이블의 컬럼 · 제약(빼고 저장) · PK 없는 테이블 · 참조 테이블이 없는 FK · 코멘트 없는 테이블 · 모르는 열 |

- 경고는 종류별로 묶어 건수와 앞 5건을 보여 준다.

## 5. 공용 함수 (`assets/dbcat.js`, 모두 `window.`)
| 함수 | 하는 일 · 반환 |
|---|---|
| `dbcatSources(sys?)` | 원천 목록(시스템 주면 그 시스템만) |
| `dbcatSourceSave(src)` | 추가 · 수정(환경 · DBMS는 처음만) → `{ ok, src }` 또는 `{ ok: false, why }`. 감사 `DB 카탈로그 원천 등록 · 변경` |
| `dbcatSnaps(srcId)` | 그 원천의 판 목록(최신 먼저) |
| `dbcatSql(src)` | 추출 SQL 글(그 원천 DBMS · 스키마가 들어감, 출력 열 = 형식 v1 별칭) |
| `dbcatParse(files, src)` | `files = [{ name, size, text }]` → `{ ok, blocks: [..], warns: [{ k, n, sample }], counts, data, kinds }` — 저장하지 않는다 |
| `dbcatSave(src, parsed, files)` | 판 저장 → `{ ok, snap, diff }` 또는 `{ ok: false, why }`. 감사가 실패하면 저장을 되돌린다. 감사 `DB 카탈로그 판 저장` |
| `dbcatDiff(a, b)` | 판 a → b: `{ tAdd: [..], tDel: [..], cAdd: [..], cDel: [..], cChg: [{ key, from, to }], total }` — 비교 키 = 스키마 · 테이블 · 컬럼 대문자. 변경 = 타입 · 길이(단위) · 정밀도 · 소수점 · NULL |
| `dbcatTypeText(col)` | 표시용 타입 글(`VARCHAR2(100 BYTE)`, `NUMBER(15,2)`) |

## 6. 화면 `db-catalog.html` (SC-50 ‘DB 카탈로그’, 메뉴: 모델 › 시스템 홈 [DB 카탈로그])
- 머리: 시스템 이름 · DBMS 배지 · 원천 고르기(환경) · [원천 관리](Admin).
- 탭 ① **수집**: 순서 안내 3단계(추출 SQL 내려받기 → DBA 실행 · CSV 3개 저장 → 올리기) · [파일 고르기](여러 개) · 미리보기(테이블 · 컬럼 · 제약 수, 막음 · 경고 목록, 이전 판 대비 변경 요약) · [판으로 저장] · [취소]. 원천이 없으면 “수집 원천이 없습니다” + Admin에게 [원천 관리].
- 탭 ② **수집 이력**: 판 목록(판 · 수집 시각 · 수집자 · 방식 · 파일 · 테이블/컬럼/제약 수 · 경고 수) · 두 판 골라 [비교] → 변경 목록(테이블 추가/삭제 · 컬럼 추가/삭제/변경).
- 탭 ③ **테이블 · 컬럼**: 판 고르기(기본 최신) · 검색(테이블 · 컬럼 · 코멘트) · 필터 칩(PK 없음 · 코멘트 없음 · 뷰) · 테이블 목록(테이블 · 종류 · 코멘트 · 컬럼 수 · 행 수 · PK) → 오른쪽 패널(컬럼 · 키 · FK).
- 탭 이하 다음 단계 안내 한 줄: “모델과 비교(일치율) · DB 기준 표준 준수는 다음 단계에서 열립니다.”
- 주소 상태: `system` · `src` · `tab` · `snap` · `q` · `sel`.

## 7. 시드
- RQMS 운영(`SRC-RQMS-OP`, 스키마 RQMS) — 판 2개(11/05 · 11/17 — 목업 오늘 11/19 이전, 테이블 추가 · 컬럼 타입 변경 차이가 보이게).
- ERP 운영(`SRC-ERP-OP`, 스키마 ERP) — 판 없음(빈 상태 확인용).

## 8. 권장안으로 적용한 결정
| ID | 적용 |
|---|---|
| CAT-1 | CSV 3개(+ 실제 제품은 엑셀 · zip) |
| CAT-3 | Tibero 추출 SQL = Oracle과 같은 딕셔너리 뷰 |
| CAT-5 | 판은 지우지 않음 · 100MB · 컬럼 50만 행 |
| CAT-6 | `NUM_ROWS`(통계 추정치) · `LAST_ANALYZED`는 선택 열, `COUNT(*)` 안 함 |
| CAT-7 | 시스템 홈 머리의 [DB 카탈로그] 버튼 · 상단 메뉴 ‘모델’ 묶음 |
