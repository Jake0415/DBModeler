`git diff HEAD`의 지정된 5개 파일을 C2 계약 §10과 대조했습니다. 주요 분기는 Node에서 메모리 입력으로 검증했고, 브라우저와 실제 DB에서는 실행하지 않았습니다. 파일은 수정하지 않았습니다. [C2 계약 §10](/D:/project/DBModeler/docs/ux/review/customer-feedback-1201/05-c2-contract.md:81)

### 기존 지적 재판정

| ID | 판정 | 근거 |
|---|---|---|
| C2X-01 | 일부 | 작업본 비교는 `areaView`가 반환한 열람 가능 사본을 사용하고, ALTER 머리에도 해당 기준을 적습니다. 비교 화면은 여전히 `작업본`과 버전 번호만 표시해 확정본으로 대체된 이유를 알 수 없습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:496) · [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:187) |
| C2X-02 | 일부 | 서로 다른 스키마의 컬럼·PK·FK가 분리됐고, 두 스키마의 입력 순서를 뒤집어도 일치율은 50%였습니다. 같은 스키마에 `T`와 `t`가 있으면 짝짓기 순서가 고정되지 않아, 테이블 행 순서만 뒤집었을 때 50%에서 0%로 바뀌었습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:511) |
| C2X-03 | 고쳐짐 | 모델과 짝지어진 뷰·구체화 뷰도 제외 사유가 붙고 일치율 분모에서 빠집니다. 두 객체 유형을 각각 확인했습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:524) |
| C2X-04 | 고쳐짐 | `TIMESTAMP(6)`의 인수를 보존하며, `DOUBLE`·`REAL`은 정밀도와 소수점을 사용합니다. 동일한 `TIMESTAMP(6)`은 일치, 정밀도와 소수점이 다른 `DOUBLE`은 불일치로 확인했습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:473) |
| C2X-05 | 고쳐짐 | 물리 타입 매핑이 없으면 ‘도메인 다름’과 ‘도메인 타입을 알 수 없음’을 표시하며, 표준 분자에서 빠집니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:592) |
| C2X-06 | 고쳐짐 | 두 CSV가 공용 함수를 사용합니다. 계약에 지정된 `=`, `+`, `-`, `@`, 탭, CR로 시작하는 값 모두에 작은따옴표가 붙는 것을 확인했습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:606) · [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:344) |
| C2X-07 | 일부 | 스키마 접두어와 주석 한 줄 처리가 들어갔습니다. MySQL 예약어 검사는 Oracle 목록으로 대체돼 컬럼명 `INTERVAL`을 인용하지 않습니다. 인용 과정에서 실제 DB 대상이 달라지는 문제도 확인했습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:546) · [MySQL 예약어 문서](https://dev.mysql.com/doc/refman/8.4/en/keywords.html) |
| C2X-08 | 고쳐짐 | ALTER는 모델의 타입 문자열을 사용합니다. `DECIMAL(12,4)`가 비교용 별칭 `NUMBER`로 바뀌지 않고 출력됐습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:553) |
| C2X-09 | 일부 | `CLOB`에서 문자형으로 바꿀 때는 주석만 출력하며, 타입 변경과 길이·정밀도·소수점 축소 경고도 추가됐습니다. 반대 방향인 Oracle `VARCHAR2` → `CLOB`은 직접 변경할 수 없는데도 `MODIFY`를 생성합니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:566) · [Oracle ORA-22858](https://docs.oracle.com/en/error-help/db/ora-22858/) |
| C2X-10 | 일부 | `CREATE TABLE`이 생성되면 제외된 컬럼과 그 PK도 포함됩니다. 모든 컬럼이 제외된 모델 전용 테이블은 생성 대상에서 빠집니다. `REG_DT`가 유일한 컬럼이자 PK인 경우 `CREATE TABLE`이 나오지 않았습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:556) |
| C2X-11 | 고쳐짐 | §10의 저장 순서를 확인했습니다. 제외 규칙 검사가 실패하면 쓰지 않고, 스키마 저장이 실패하면 규칙을 쓰지 않습니다. 규칙만 바꾸면 원천 변경 감사도 생기지 않습니다. 두 번째 저장이 실패하면 먼저 저장된 스키마·상태는 반영된 채 남습니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:327) |
| C2X-12 | 일부 | 카탈로그·시스템 홈·산출물은 공용 선택 규칙을 쓰고, 홈·산출물 상세 링크는 `src`·`snap`을 넘깁니다. DDL의 `L.includes(p)`는 별도로 읽은 객체를 참조로 비교해 기본 원천을 재배치하지 못합니다. 개발·운영 순서로 등록했을 때 공용 선택은 운영, DDL 첫 옵션은 개발이었습니다. [ddl.html](/D:/project/DBModeler/docs/ux/mockups/ddl.html:162) · [system.html](/D:/project/DBModeler/docs/ux/mockups/system.html:121) · [outputs.html](/D:/project/DBModeler/docs/ux/mockups/outputs.html:103) |
| C2X-13 | 고쳐짐 | 모델 비교와 표준 준수의 전체·개별 필터 칩 모두 현재 선택 상태로 `aria-pressed`를 렌더링합니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:195) · [표준 준수 필터](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:216) |
| C2U-01 | 일부 | 카탈로그의 두 지표와 시스템 홈의 이름이 바뀌었습니다. 공통표준 옆에는 `n / n`만 표시돼 §6에서 두 지표 모두에 요구한 `표준 n / 판정 n` 표기를 충족하지 못합니다. 산출물의 판 요약에서도 `공통 + 기관` 설명이 빠집니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:212) · [system.html](/D:/project/DBModeler/docs/ux/mockups/system.html:122) · [outputs.html](/D:/project/DBModeler/docs/ux/mockups/outputs.html:104) |
| C2U-02 | 고쳐짐 | 버튼이 ‘모델 변경분 ALTER(버전 사이)’로 바뀌었고, DB 차이를 맞추는 초안은 카탈로그 모델 비교 탭에서 받도록 안내하고 연결합니다. 지표 이름도 ‘이 영역 일치율’로 바뀌었습니다. [ddl.html 안내](/D:/project/DBModeler/docs/ux/mockups/ddl.html:67) · [패널 동작](/D:/project/DBModeler/docs/ux/mockups/ddl.html:166) |

### 이번 수정에서 새로 생긴 치명·높음 문제

| ID | 심각도 | 문제와 근거 | 제안 |
|---|---|---|---|
| C2V-01 | 치명 | 새 식별자 인용 로직이 기존 DB 객체의 이름을 바꿔 출력합니다. PostgreSQL에서 DB의 `a.t.c`를 모델 `T.C`와 비교한 뒤 `a."T"`의 `"C"`를 변경하는 SQL을 생성했습니다. 점이 포함된 테이블명 `T.U`도 `U`로 잘렸습니다. 해당 이름의 다른 객체가 있으면 그 객체에 변경이 적용될 수 있습니다. C2 §5·§10 C2X-07. [대상 이름 구성](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:524) · [SQL 생성](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:549) | 기존 객체를 변경할 때 수집 판의 스키마·테이블·컬럼 이름을 각각 그대로 인용합니다. |
| C2V-02 | 높음 | 새 실행문 생략 분기가 PostgreSQL `TEXT`를 LOB로 취급합니다. DB `TEXT`와 모델 `VARCHAR`의 차이는 비교 결과에 나오지만, 초안은 직접 변환이 불가능하다는 주석만 출력합니다. PostgreSQL은 두 문자형 사이의 직접 변경을 지원합니다. C2 §5·§10 C2X-09. [LOB 분기](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:567) · [PostgreSQL ALTER TABLE 문서](https://www.postgresql.org/docs/15/sql-altertable.html) | 직접 변환을 생략하는 조건을 DBMS와 타입 조합별로 판정합니다. |

치명 1 · 높음 1 · 중간 0 · 낮음 0