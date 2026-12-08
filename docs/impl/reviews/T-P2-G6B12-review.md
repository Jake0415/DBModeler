치명 0 · 높음 8 · 중간 0 · 낮음 0

[TPG6B12-01] 높음 · `e2e/behaviors/system-g6b12.spec.ts:18`  
문제: `resetScenarioBeforeAll()`이 시험 시작과 종료에 DB 초기화 스크립트를 호출해 대상 DB를 삭제하고 다시 만든다.  
근거: `T-P2-G6B12.md:32`는 E2E에서 DB 직접 쓰기를 금지한다. `scenario-db.ts:100,143,164`와 `e2e-db-reset-lib.mjs:151,153`에서 호출과 SQL을 확인했다.  
제안: 초기화는 지시서의 시험 전 환경 준비 단계에서 수행하고, 시험의 데이터 준비와 변경은 화면·API로 처리한다.

[TPG6B12-02] 높음 · `e2e/behaviors/system-g6b12.spec.ts:200`  
문제: `BH-system-011`은 생성된 영역의 ID와 v1 작업 상태를 확인하지만, 엔터티나 관계가 자동으로 생겨도 통과한다.  
근거: `system.json:150`, `requirements.json:50807`, `system.html:141`은 빈 업무 영역 생성을 요구한다.  
제안: 이동한 모델 화면이나 모델 조회 API에서 새 영역이 비어 있는지 단언한다.

[TPG6B12-03] 높음 · `e2e/behaviors/system-g6b12.spec.ts:302`  
문제: `BH-system-076`은 빈 영역의 ‘작업 전’ 배지만 확인한다. 작성 상태와 결재 상태를 한 배지로 표시하는 동작, 검토 문서 번호, 시작·완료일이 모두 빠져도 통과한다.  
근거: `system.json:1066`, `requirements.json:52051`, `system.html:144–146`.  
제안: 작성과 결재 상태가 다른 영역을 준비해 배지 문구와 검토 문서 번호, 시작·완료일을 각각 확인한다.

[TPG6B12-04] 높음 · `e2e/behaviors/system-g6b12.spec.ts:336`  
문제: `BH-system-021`은 링크·행 클릭과 메뉴 버튼을 확인하지만, 글자를 끌어 선택할 때 화면이 이동해도 잡지 못한다.  
근거: `system.json:292`, `requirements.json:50999`, `system.html:346`은 텍스트 선택 중 이동을 막도록 한다.  
제안: 행의 텍스트가 실제로 선택됐는지 확인하고 시스템 홈 URL에 머무르는지 단언한다.

[TPG6B12-05] 높음 · `e2e/behaviors/system-g6b12.spec.ts:367`  
문제: `BH-system-077`은 모두 같은 상태인 데이터로 칩을 눌러 DOM 행 수를 센다. 조건과 일치하는 행까지 숨겨도 건수 문구와 DOM 행 수가 맞으면 통과한다. 반대로 목업처럼 불일치 행을 숨기면 `doing`의 DOM 행 수 0 단언은 실패한다.  
근거: `system.json:1081`, `requirements.json:52071`, `system.html:152–153`.  
제안: 서로 다른 상태의 영역을 준비해 칩 클릭과 `?ws=` 진입 후 보이는 행의 ID와 표시 건수를 확인한다.

[TPG6B12-06] 높음 · `e2e/behaviors/system-g6b12.spec.ts:387`  
문제: `BH-system-053`은 보관함 요소가 DOM에 없어야 통과한다. 현행 목업은 빈 보관함도 표시해 추적 행의 ‘숨김’ 기대와 충돌한다.  
근거: `system.json:741`과 `system.html:45,274,280–286`.  
제안: 현행 목업을 기준으로 빈 보관함 표시를 검증하고, `BH-system-053`과 `072`의 충돌은 조정자에게 배정 재검토로 남긴다.

[TPG6B12-07] 높음 · `e2e/behaviors/system-g6b12.spec.ts:397`  
문제: `BH-system-023`은 모델러에게 ‘영역 정보 수정’만 허용한다고 기대하고, `025`는 `/사용 중지|삭제/`로 요청 메뉴까지 막는다. `act=off`에서 요청 창이 열려도 실패한다. 목업은 모델러에게 Admin 요청 메뉴와 요청 창을 제공한다.  
근거: `system.json:319,345`, `requirements.json:51036,51072`, `system.html:175–184,344–345`.  
제안: Admin 전용 직접 실행과 모델러의 요청을 구분해 단언하고, 후속 단계에 속하는 분기는 배정 재검토로 명시한다.

[TPG6B12-08] 높음 · `e2e/behaviors/system-g6b12.spec.ts:547`  
문제: `BH-system-031`은 저장 뒤 새로고침을 확인하지 않고, 감사 이벤트 전체에서 새 설명 문자열만 찾는다. 변경 전 값이 기록되지 않아도 통과한다.  
근거: `system.json:431`, `requirements.json:51188`, `system.html:191,250`, `assets/app.js:299–302`.  
제안: 새로고침 후 변경 내용과 알림을 확인하고, 해당 영역의 감사 이벤트에서 설명의 변경 전·후 값을 각각 단언한다.

outcome `failed` · `815df0d...2b07541` 정적 리뷰. 지정된 73개 행 중 35개에 태그가 있고, 미태그 38개(`008`, `033–050`, `054–065`, `067–073`)는 `T-P2-405.md:10`의 후속 범위에 해당한다. 범위 밖 파일 변경과 명시적 시험 건너뜀은 발견하지 않았다. Playwright는 실행하지 않았다.