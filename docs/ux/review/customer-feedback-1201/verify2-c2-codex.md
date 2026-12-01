| 항목 | 판정 | 확인 결과 |
|---|---|---|
| C2X-01 | 일부 | 비교 기준 줄에 영역별로 실제 사용한 `v1 확정본 (v2 결재 중)`이 표시된다. 열람 제한으로 확정본을 사용했다는 사유는 여전히 빠진다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:187) · [app.js](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:1591) |
| C2X-02 | 고쳐짐 | 원천 스키마 순서, 스키마명, 테이블명 순으로 짝을 고른다. 같은 스키마에 `T`와 `t`가 있을 때 입력 행 순서를 뒤집어도 짝과 일치율이 같았다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:519) |
| C2X-07 | 고쳐짐 | 이전에 빠졌던 MySQL `INTERVAL`을 포함해 스키마·테이블·컬럼에 백틱이 붙는다. PostgreSQL에서 새로 생긴 인용 오류는 아래에 적었다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:549) |
| C2X-09 | 고쳐짐 | Oracle·Tibero에서 `CLOB`·`LONG RAW`와 문자형 사이의 양방향 변경은 주의 주석만 생성한다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:567) |
| C2X-10 | 고쳐짐 | 유일한 컬럼이 제외 대상인 `REG_DT`여도 모델 전용 테이블의 `CREATE TABLE`에 해당 컬럼과 PK가 들어간다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:557) |
| C2X-12 | 고쳐짐 | 개발 원천이 먼저 등록돼 있어도 DDL 비교 패널은 공용 규칙이 고른 운영 원천을 ID로 찾아 첫 옵션에 둔다. [ddl.html](/D:/project/DBModeler/docs/ux/mockups/ddl.html:162) |
| C2U-01 | 고쳐짐 | 카탈로그의 공통표준 지표에 `표준 n / 판정 n`이 붙고, 산출물 카드에 `전체 사전(공통 + 기관) 기준`이 표시된다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:212) · [outputs.html](/D:/project/DBModeler/docs/ux/mockups/outputs.html:104) |
| C2V-01 | 고쳐짐 | 이전 재현 사례에서 DB의 소문자 `a.t.c`가 유지됐고, 점이 포함된 테이블명 `T.U`는 `"T.U"`로 인용됐다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:552) · [컬럼명 처리](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:563) |
| C2V-02 | 고쳐짐 | PostgreSQL `TEXT` ↔ `VARCHAR` 양방향에서 `ALTER COLUMN … TYPE` 문이 생성됐다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:567) |

### 이번 수정에서 새로 생긴 지적

**[C2V-03] 높음 · PostgreSQL 예약어 컬럼의 ALTER 초안에 인용부호가 빠짐** [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:549)

- **문제** — 예약어 검사를 Oracle·Tibero로 제한하면서 PostgreSQL의 기존 컬럼 `"select"`에 대해 `ALTER TABLE a.t ALTER COLUMN select TYPE VARCHAR(12);`를 생성한다. `SELECT`는 예약어이므로 이 문장은 구문 오류가 난다.
- **근거** — Node에서 목업의 초안 생성 함수로 해당 SQL 출력을 재현했다. C2 계약 §5는 원천 DBMS 문법을 요구한다. [C2 계약 §5](/D:/project/DBModeler/docs/ux/review/customer-feedback-1201/05-c2-contract.md:42) · [PostgreSQL 예약어 표](https://www.postgresql.org/docs/current/sql-keywords-appendix.html)
- **제안** — PostgreSQL 식별자를 원래 철자 그대로 큰따옴표로 감싸고, 이름 안의 큰따옴표는 이스케이프한다.

치명 0 · 높음 1 · 중간 0 · 낮음 0