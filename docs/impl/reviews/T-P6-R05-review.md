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
