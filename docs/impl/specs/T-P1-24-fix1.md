역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, AGENTS.md, docs/impl/03-test-plan.md §0-7 · §0-8 · §1(T7) · §2(G6) · §4(계정 표 · 초기화)
작업: T-P1-24 수정 1 — 리뷰(Sol medium) 높음 고치기
난이도: L2
모델 · effort: Opus 5.5(claude-opus-5-5) · medium   회차: 수정 1
worktree: 기존 t-p1-24(브랜치 Jake0415/t-p1-24) 그대로 — 새로 만들지 않음. .env · DB는 이미 배정됨.
원 지시서: docs/impl/specs/T-P1-24.md (범위 · 금지 · 자체 검사 · 완료 보고 형식 그대로)

할 일:
- 아래 리뷰의 **높음**을 모두 고친다 — 시험이 행 문장을 실제로 증명하도록(거짓 통과 제거). 기대는 목업 · behaviors 사양 기준.
- **중간은 고치지 않는다**(조정자가 followups로 보냄). 단 높음을 고치며 같은 줄이 자연히 바뀌는 것은 괜찮다.
- 고친 뒤 기대와 구현이 달라 새로 실패하는 시험은 실패로 두고 보고(앱 코드 고치지 않음).
- 자체 검사: 원 지시서대로 + vitest는 `--exclude scripts/test/release-bundle.test.ts`(조정자 지시, 보고에 적음) + 바꾼 시험 파일 `npx playwright test <파일>`.
- 완료 보고: 지적별 처리(고침 · 반박+근거) · 시험 결과(통과 · 실패+원인) · 커밋 해시.

## 리뷰 결과 원문(r124)
치명 0 · 높음 3 · 중간 4 · 낮음 0

`f30a787..6c053ae`의 변경 파일 3개를 사양과 대조했습니다. E2E 10개의 SC 태그는 모두 문자열 리터럴 제목에 있어 정적 수집과 실행 결과 집계가 가능한 형식입니다. 시험은 리뷰 지시대로 실행하지 않았습니다.

**[TP124-01] 높음 · [screens-p1.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p1-24/e2e/behaviors/screens-p1.spec.ts:170)**  
문제 — 감리 안내 띠만 확인합니다. 감리에게 설정·계정 기록이나 담당 시스템 밖 기록이 표시되어도 통과합니다.  
근거 — `BH-audit-003`, `docs/ux/mockups/audit.html:53`  
제안 — DA에게 보이는 계정 기록은 감리 표에서 빠지고, 담당 시스템의 허용 기록은 남는지 확인합니다.

**[TP124-02] 높음 · [screens-p1.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p1-24/e2e/behaviors/screens-p1.spec.ts:121)**  
문제 — 사용자 행을 클릭한 뒤 제목만 확인합니다. 상세 패널에 역할 체크와 담당 시스템이 빠져도 통과합니다.  
근거 — `SC-42`, `BH-settings-085`, `docs/ux/02-flows.md:541`  
제안 — 우측 패널에서 선택한 계정의 ID, 역할 체크 상태, 담당 시스템을 확인합니다.

**[TP124-03] 높음 · [screens-p1.spec.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p1-24/e2e/behaviors/screens-p1.spec.ts:147)**  
문제 — 검색 후 결과 개수와 내려받기 건수를 검사하지 않습니다. 영구 삭제 칩은 빈 결과만 검사하므로 해당 종류의 행을 항상 숨겨도 통과합니다.  
근거 — `BH-audit-010`, `BH-audit-012`, `docs/ux/mockups/audit.html:90`  
제안 — 검색 전후 두 건수와 정확한 `q` 값을 확인하고, 종류 필터에서 일치 행은 남고 비일치 행은 빠지며 칩이 선택되는지 확인합니다.

**[TP124-04] 중간 · [screens-p1.spec.ts](C:/Users/ysh/orca/workspaces/DB
… (truncated)
