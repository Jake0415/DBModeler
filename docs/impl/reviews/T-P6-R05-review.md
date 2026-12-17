# T-P6-R05 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, main...f36b72bd)

치명 0 · 높음 3 · 중간 2 · 낮음 0

**[TP6R05-01] 높음 · [ddl.ts:300](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:300)**  
물리 타입 검사에서 첫 괄호 앞의 이름만 매핑과 대조한 뒤, `physTypeText`가 괄호를 포함한 원문 전체를 DDL에 넣습니다. 엑셀의 타입 분리기가 해석하지 못해 원문으로 남긴 값도 바탕 이름만 맞으면 검사 B를 통과하므로, 유효하지 않은 타입이나 타입 뒤의 SQL 구문이 내려받는 DDL에 포함될 수 있습니다. F-1773과 백엔드 설계 §5.5에 맞춰 DBMS별로 타입 전체를 검증하고, 검증된 타입명·인수·수식어로 DDL을 조립하세요. 정상 물리 타입과 잘못된 괄호·후행 문자열의 차단을 함께 시험해야 합니다.

**[TP6R05-02] 높음 · [model-imports.test.ts:825](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/test/integration/model-imports.test.ts:825)**  
D-182의 리버스 점검 시험은 `loadStdMark`를 직접 호출하고, 새 확정 통합 시험은 엑셀 경로를 탑니다. 리버스 점검이 실제로 컬럼 물리명을 판정 함수에 전달하는지 검증하는 단언이 없어, `ddlReverseCheck`에서 두 번째 인자를 빠뜨려도 새 시험이 통과합니다. 같은 논리명과 서로 다른 물리명을 가진 DDL 입력으로 업로드 응답의 `std_unmapped: comb`와 확정 문서의 `s`·`term`을 함께 확인하세요. 근거는 D-182 결정 §2와 시험 계획 §1의 T4입니다.

**[TP6R05-03] 높음 · [03-test-plan.md:111](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/impl/03-test-plan.md:111)**  
G1의 변경 파일별 줄 커버리지 80%를 충족한 실행 증거가 없습니다. 작업자 보고의 단위 시험 측정치는 `std-est.ts` 51%, `ddl-upload.service.ts` 23%, `batch-protocol.ts` 52%이며, 통합 시험을 포함한 측정치는 보고되지 않았습니다. 변경 경로를 포함해 다시 측정하고, 기준에 미달하는 파일에는 빠진 허용·거부·경계 사례를 보강하세요.

**[TP6R05-04] 중간 · [import-build.ts:31](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/import-build.ts:31)**  
판정 맵 키는 NFC 정규화 후 소문자로 만들고, 용어 물리명 비교는 NFC 정규화 없이 대문자로 합니다. 예를 들어 `K_ID`와 `K_ID`는 같은 키를 쓰지만 `K_ID` 용어와의 비교 결과는 다릅니다. 같은 논리명을 가진 두 컬럼을 가져오면 먼저 처리한 컬럼의 판정과 용어 ID를 다른 컬럼도 받을 수 있습니다. 키 생성과 용어 비교에 같은 물리명 정규화 함수를 쓰세요.

**[TP6R05-05] 중간 · [batch-protocol.ts:330](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/model-doc/src/batch-protocol.ts:330)**  
기존 Yjs 문서는 이미 쓰던 `s`·`term` 필드를 사용하고, 기존 가져오기 초안도 확정할 때 판정 맵을 다시 계산합니다. 호환성 문제는 구버전 API에서 신버전 collab으로 넘어오는 요청에 있습니다. 이전 `논리명 → 상태 문자열` 맵은 본문 검사에서 거부되며, 이 검사는 멱등 재생보다 먼저 실행됩니다. 구형 본문도 받아 기존 상태를 적용할 수 있게 하거나, API와 collab의 배포 경계에서 구형 요청을 모두 처리하는 절차를 명시하세요.

`main...f36b72bd`의 15개 파일을 읽기 전용으로 검토했고 `git diff --check`가 통과했습니다. 시험은 직접 실행하지 않았습니다. 작업자 보고상 가져오기 E2E 묶음은 메모리 부족으로 중단됐으며, `std-import-g6b14-a`와 F-1773의 S-18 ⑨는 미실행입니다. 조정자가 처리하기로 한 기대값 변경 2건은 지적 건수에서 제외했습니다.

- 조정자 판정: 높음 3(TP6R05-01 ~ 03) → 수정 1(opus-5-5 medium, task_736793dbef3a) — E2E 기대값 2건(model-g6b06:466 · req-g6b16-b:259, D-182) 쓰기 범위 허용 + 남은 가져오기 E2E 10파일 실행 포함. 중간 2 → F-1802 · F-1803.

## 재리뷰 1 (gpt-6.2-sol · medium, f36b72bd..e76b1924)

치명 0 · 높음 2 · 중간 0 · 낮음 0

**[TP6R05-RR1-01] 높음 · [packages/rules/src/ddl.ts:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:79)**  
MySQL에서 `type: 'DATETIME', len: 3`으로 가져온 컬럼은 게이트 B를 통과하지만 DDL에는 `DATETIME`으로 출력되어 소수 초 정밀도가 사라집니다. 인수 없는 매핑이 먼저 선택되기 때문입니다. 기존 구현과 목업 `typeStr`은 별도 길이 필드를 다시 붙입니다. 길이가 주어지면 해당 인수를 받는 매핑을 우선하고, `DATETIME`과 길이 `3`을 따로 저장한 경우에도 `DATETIME(3)`이 출력되는지 단언하세요. [목업 `typeStr`](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/assets/app.js:540)

**[TP6R05-RR1-02] 높음 · [packages/rules/src/ddl.ts:38](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:38) · [ddl.ts:83](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:83)**  
TP6R05-01의 DBMS별 인수 검증이 남아 있습니다. Oracle에서 유효한 `NUMBER(4,5)`와 `NUMBER(10,-2)`를 이번 수정이 `GB-COL-TYPE`으로 막습니다. PostgreSQL에서는 고정 매핑 `TIMESTAMP(0)`을 `0~9`로 확장해 문서상 최대 정밀도인 `6`을 넘는 `TIMESTAMP(7)`을 그대로 출력합니다. 고정 매핑은 지정된 값만 허용하고, 가변 인수는 DBMS와 타입별 범위로 검증하세요. [Oracle 숫자 타입](https://docs.oracle.com/en/database/oracle/oracle-database/19/sqlrf/Data-Types.html) · [PostgreSQL 날짜·시간 타입](https://www.postgresql.org/docs/17/datatype-datetime.html)

- **TP6R05-01 미해결.** 잘못된 괄호·후행 문자열·세미콜론·주석을 차단하고 검증된 조각으로 재조립하는 변경은 확인했습니다. `number`에 별도 정밀도 `15`와 소수 `2`를 준 기존 사례도 `NUMBER(15,2)`로 출력됨을 확인했습니다.
- **TP6R05-02 해결.** 통합 시험이 업로드 응답에서 물리명이 다른 컬럼의 `std_unmapped: comb`를 단언하고, 확정 문서에서 두 컬럼의 `s`와 `term`을 모두 비교합니다. [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/test/integration/model-ddl-move.test.ts:157)
- **TP6R05-03 해결, 작업자 보고 기준.** 대상 소스 8개 모두 단위 또는 통합 중 한 층에서 줄 커버리지 80% 이상입니다. 이전 미달 3개는 `std-est.ts` 통합 97.3%, `ddl-upload.service.ts` 통합 95.1%, `batch-protocol.ts` 단위 92.0%입니다.
- **E2E 회귀 확인.** `model-g6b06`과 `req-g6b16-b`는 시험 자료의 물리명만 바꿨고, 기존 태그와 단언을 유지했습니다. 작업자 보고에서 두 파일은 각각 47건과 15건 통과했습니다. 후속 E2E 8개 파일은 메모리 부족으로 중단됐거나 미실행 상태입니다.

`f36b72bd..e76b1924`의 변경분을 검토했고 `git diff --check`가 통과했습니다. DDL 출력과 게이트 판정은 기존 빌드에서 직접 확인했습니다. 통합 시험·E2E·커버리지는 재실행하지 않았습니다.

- 조정자 판정: RR1-01(수정 1 회귀 — DATETIME 길이 사라짐) · RR1-02(TP6R05-01 잔여 — DBMS별 인수 범위) 높음 2 → 수정 2(opus-5-5 medium) + 남은 가져오기 E2E 8파일. 02 · 03 해결.

## 재리뷰 2 (gpt-6.2-sol · medium, e76b1924..6f48b926)

치명 0 · 높음 1 · 중간 1 · 낮음 0

**[TP6R05-RR2-01] 높음 · [packages/rules/src/ddl.ts:66](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:66)**

- 문제 — DBMS 범위 표가 매핑 규칙의 길이 제한을 덮어씁니다. 이전 커밋에서 차단한 MySQL `VARCHAR(16384)`를 이번 커밋은 그대로 출력합니다. 기본 매핑은 16,383자 초과부터 `LONGTEXT`를 사용하며, `utf8mb4`에서는 `VARCHAR(16384)` 선언이 유효하지 않습니다. [NeoDB 타입 매핑 §4](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/27-datatype-abbreviation.md:66) · [MySQL 저장 요구 사항](https://dev.mysql.com/doc/refman/8.0/en/storage-requirements.html)
- 고칠 방향 — MySQL `VARCHAR` 검증에 매핑의 상한도 적용하고, 16,383 허용과 16,384 차단을 회귀 시험으로 확인하세요.

**[TP6R05-RR2-02] 중간 · 후속 · [packages/rules/test/gate-b.test.ts:105](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/test/gate-b.test.ts:105)**

- 문제 — PostgreSQL 경계값 시험에 `TIMESTAMP` 단언은 있지만 `TIME` 입력이 없습니다. `TIME`을 등록한 매핑에서 0·6 허용과 7 차단은 별도 확인에서 정상 동작했습니다.
- 고칠 방향 — `TIME(n)`을 등록한 매핑으로 `TIME(0)`·`TIME(6)` 출력과 `TIME(7)` 차단을 단언하세요.

RR1-01과 RR1-02에서 지적한 동작은 수정됐습니다. 두 커밋의 변환 로직을 메모리에서 실행해 `DATETIME(3)`·`NUMBER(15,2)` 출력, Oracle 정밀도·소수 범위, PostgreSQL 시간 정밀도와 고정 매핑을 확인했습니다.

`s08-ddl-gate-b`의 방언 정규식은 바뀐 물리명에 맞춰 갱신됐습니다. 기존 추적 태그와 단언, 미준수 경고 2건 기대값은 유지됐습니다. 작업자 보고는 9건 통과·실패 0건·건너뜀 0건이며, 재리뷰에서 E2E를 다시 실행하지 않았습니다. `git diff --check`는 통과했습니다.

- 조정자 판정: RR1-01 · RR1-02 해결, s08 시험 자료 변경 정상. 새 높음 RR2-01(MySQL VARCHAR 매핑 상한 16,383이 범위 표에 덮여 VARCHAR(16384) 통과 — 이번 수정이 만든 회귀 → 속도 규칙 1로 막는 실패) → 수정 3(Codex Astra 6.3 · high). RR2-02 중간(TIME(n) 경계 시험 없음) → F-1812.

## 재리뷰 3 (gpt-6.3-astra · high, 6f48b926..1dcd4882)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6R05-RR2-01 해결** — `packages/rules/src/ddl.ts:66`에서 매핑과 DBMS의 상한 중 작은 값을 적용합니다. MySQL `VARCHAR(16383)` 허용과 `VARCHAR(16384)` 차단을 괄호·별도 길이 모두 확인했습니다.

**회귀 없음** — `DATETIME(3)`, `NUMBER(15,2)`, Oracle NUMBER 정밀도·소수 범위, PostgreSQL TIMESTAMP 0~6, 고정 매핑의 지정 값 제한이 유지됩니다.

`6f48b926..1dcd4882` 변경분만 검토했습니다. 메모리에서 직접 실행한 경계값 검증 92건 통과·실패 0건·건너뜀 0건이며 `git diff --check`도 통과했습니다. Vitest·E2E는 재실행하지 않았습니다. 파일 변경은 없습니다.

- 조정자 판정: 통과 — RR2-01 해결, 회귀 없음. 수정 3 뒤 원인 점검: 사양 · 계약 문제 아님(DBMS별 타입 인수 검증 규칙이 매핑 상한 · DBMS 범위 · 고정 매핑 세 겹이라 수정마다 서로 덮어씀 — 수정 3에서 더 좁은 쪽 적용으로 하나로 정리). 병합.
