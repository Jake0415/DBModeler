# DB 카탈로그 C1 1차 리뷰 — Claude (데이터 정확성 · 계약 일치 중심, 2026-12-01, 읽기 전용)

범위: `git diff b5a591f..fb29eef` — dbcat.js 전체 · db-catalog.html · app.js PERMS/canUser · perms.ts · matrix.test.ts · 15-rbac · rbac-matrix, 계약 03 · 플랜 02 대조. 브라우저 미사용. node `vm`에 localStorage · pushAudit 대역을 넣어 dbcat.js를 직접 실행해 재현.

정상 확인: 판 · 원천 저장의 감사 실패 되돌림, 시드 두 판 비교(테이블 +1 · WINCON_AMT NUMBER(12) → (15)), PERMS 목업 = 패키지 = 15-rbac = rbac-matrix, 다른 시스템의 src · snap 주소 차단, 파일 이름 · 코멘트 · 컬럼명 이스케이프(hx · toastSafe).

| ID | 중요도 | 파일:줄 | 내용 | 재현 | 고칠 방법 |
|---|---|---|---|---|---|
| CL-01 | 치명 | dbcat.js:182-189 · 205-210 | CSV 파서가 닫히지 않은 따옴표 · 칸 중간 `"` · 머리와 칸 수가 다른 행을 막지 않아 행이 사라지거나 값이 밀린 채 저장 | `RQMS,A,TABLE,"bad comment` 뒤 B · C 행 → ok:true, 테이블 1개(B · C 사라짐). `5" disk`도 ok:true | 파일 끝에 따옴표가 열려 있으면 막음, 칸 중간 `"`는 글자(RFC 4180), 칸 수 다른 행은 행 번호로 막음. 계약 §4 막음에 ‘CSV 형식 오류’ |
| CL-02 | 치명 | dbcat.js:205 · 214-223 | 필수 열은 머리만 보고 값은 안 봄 — 이름 빈 테이블 · 컬럼 · 제약이 저장되고, 비었거나 모르는 CONSTRAINT_TYPE은 'C'로 바뀜 | 테이블 행 `RQMS`(이름 없음) → 이름 `""` 테이블 저장. 제약 `RQMS,A,,,` → `{k:"",ty:"C",c:""}` | 필수 값 빈 행은 빼고 경고, 전부 빠지면 막음. 제약 종류가 P · U · R · C(+F→R) 아니면 빼고 경고 |
| CL-03 | 높음 | dbcat.js:225-228 | ‘데이터 행 0’ 막음을 고아 · 스키마 밖 행을 빼기 전에만 봄 — 다 빠져 컬럼 0이어도 저장 | 테이블 A, 컬럼 Z.X, 제약 Z.PK → ok:true, counts {t:1,c:0,k:0} | 거른 뒤 컬럼 0이면 막음, 크게 빠지면(50%↑) 경고 |
| CL-04 | 높음 | dbcat.js:209 · 계약 §4 | 제약 파일 데이터 0행이면 막음 — PK · FK 없는 레거시 DB(플랜 §5.2 진단 대상)는 저장 불가 | constraints.csv 머리만 → ok:false | 제약 파일은 머리만 있어도 받고 ‘제약 0건’ 경고(계약 변경 — 확인 필요) |
| CL-05 | 높음 | dbcat.js:91-123 | PostgreSQL 추출 SQL이 information_schema만 사용 — 소유자 · 권한 있는 객체만 보여, 조회 전용 계정이면 제약이 비거나 테이블이 빠짐 | 코드 확인(문서 기준, 실 DB 미실행) | pg_catalog(pg_class · pg_attribute · format_type · pg_constraint · pg_description)로. 플랜 §2.3 문구도 |
| CL-06 | 중간 | dbcat.js:119-121 | PostgreSQL 제약 조인이 스키마 + 이름만 — 이름 같은 FK가 두 테이블에 있으면 곱해짐 | 코드 확인 | pg_constraint(conrelid) 또는 table_name 조건 추가 |
| CL-07 | 중간 | dbcat.js:69 · 130 · 136 · 145 | 스키마를 대문자로 저장하고 MySQL SQL에 그대로 — 소문자 DB 0행. 이름 규칙이 `-` · 숫자 시작 거부 | `rqms_db`(MySQL) → `IN ('RQMS_DB')` | 원본 대소문자 보관 + 비교 키만 대문자, MySQL은 LOWER 비교, 이름 규칙 DBMS별 |
| CL-08 | 중간 | db-catalog.html:235 | 추출 SQL에 UTF-8 BOM — psql · mysql · SQL*Plus 첫 문장 오류 가능 | 코드 확인 | BOM 없이 |
| CL-09 | 중간 | dbcat.js:216 | 키 같고 값 다른 행을 ‘중복’으로 보고 첫 행만 남김 | X VARCHAR2 · X NUMBER → VARCHAR2만 저장 | 행 전체 같으면 중복 경고, 값 다르면 ‘같은 키 다른 값’ 막음 |
| CL-10 | 중간 | dbcat.js:217 · 233 | 경고 건수를 sample 글 쪼개 셈 — ‘스키마 밖 1건 — 3행’처럼 틀림 | 스키마 밖 3행 → ‘1건’ | 건수 따로 셈 |
| CL-11 | 중간 | db-catalog.html:61 · app.js:79 · perms.ts | dbcat.collect DA 범위 = 담당 시스템인데 이유 문구는 ‘DA · Admin · 이 시스템 담당 모델러만’ — 담당 밖 DA가 이유를 모름. CAT-4 해석 확인 필요 | 코드 확인 | 문구 ‘이 시스템 담당 DA · 모델러와 Admin만’ 또는 DA 전체(권한표 변경 — 사람 확인) |
| CL-12 | 낮음 | dbcat.js:151-157 | Oracle 구체화 뷰가 ALL_OBJECTS에 TABLE · MATERIALIZED VIEW 두 행 → MV가 TABLE로 저장될 수 있음 | 코드 확인 | NOT EXISTS(ALL_MVIEWS) 또는 UNION |
| CL-13 | 낮음 | dbcat.js:96-97 · 153 | 출력 값이 v1과 다름 — Oracle PARTITIONED YES/NO, PostgreSQL MVIEW 없음 · 파티션 자식 따로 · reltuples -1 | 코드 확인 | SQL에서 v1 값으로 맞춤, relkind · relispartition |
| CL-14 | 낮음 | dbcat.js:256 · 265 | 판 비교가 표시 글 기준 — NUMBER ↔ NUMBER(*,0), FLOAT(63) ↔ (126) 변경 못 잡음 | total:0 | dt · len · cu · p · sc · nl 직접 비교 |
| CL-15 | 낮음 | dbcat.js:19 | COLUMN_NAME · DATA_TYPE 둘 다 빠진 컬럼 파일을 테이블 파일로 판별 → 이유가 틀림 | `SCHEMA_NAME,TABLE_NAME,COL,TYPE` → ‘컬럼 파일이 없습니다’ | 테이블 판별을 좁힘 |
| CL-16 | 낮음 | dbcat.js:262-264 | 판 비교에서 배열 includes 반복 — 50만 컬럼이면 멈춤, 점 든 이름에서 틀림 | 코드 확인 | Set · s/t 필드로 키 |
| CL-17 | 낮음 | db-catalog.html:63 | 사용 중지 · 삭제 시스템도 열리고 수집 · 저장 가능(UX4-02와 다름) | 코드 확인 | off 시스템이면 수집 흐리게 + 이유 |
| CL-18 | 낮음 | 계약 §2 · §3 ↔ 플랜 §1 · §2.1 | 플랜의 DBMS 버전 · 문자셋, ‘형식 버전 표기’, ‘열 빠짐’ 경고가 계약 · 구현에 없음, 바꾼 결정 기록 없음 | 문서 대조 | 계약 §8에 결정으로 적거나 선택 칸 추가 · 선택 열 빠짐 경고 |

치명 2 · 높음 3 · 중간 6 · 낮음 7
