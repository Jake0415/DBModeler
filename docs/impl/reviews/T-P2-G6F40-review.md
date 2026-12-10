치명 0 · 높음 2 · 중간 0 · 낮음 0

[TPG6F40-01] 높음 · `e2e/fixtures/scenario-db.ts:214`  
문제 — `testsRan`은 `beforeEach`에서만 설정됩니다. 시드 초기화가 성공한 뒤 다른 `beforeAll`이 DB를 변경하고 실패하면, `testsRan=false`, `dbWhole=true` 상태로 복원과 지문 검증을 건너뛰고 잠금을 풉니다.  
근거 — `e2e/behaviors/approvals-g6b10.spec.ts:114`의 준비 훅은 시험 본문 전에 결재 문서를 생성하고 결과를 검증합니다. TP113-03은 파일 종료 시 시드 복원과 지문 확인을 요구합니다.  
제안 — 시작 지문을 확보했다면 시험 본문 실행 여부와 관계없이 복원하고 지문을 확인합니다. 초기화 중단 후 재생성하는 경로도 잠금을 풀기 전에 시드 상태를 확인합니다.

[TPG6F40-02] 높음 · `e2e/fixtures/restart-probe/probe.config.ts:7`  
문제 — 바깥 회귀 시험은 기본 `chromium` 프로젝트와 `trace:test`에 포함됩니다. 안쪽 Playwright 실행은 저장소의 기본 `test-results`를 시작할 때 비우므로, 바깥 관문의 기존 실패 첨부와 collab RPC 비밀 파일을 삭제할 수 있습니다.  
근거 — `playwright.config.ts:45`·`:63`이 바깥 `.spec.ts`를 수집합니다. 안쪽 설정에는 `outputDir`이 없고, `scripts/playwright-reporters.mjs:38`은 같은 디렉터리에 비밀 파일을 둡니다. 가짜 초기화와 별도 잠금 키는 DB 작업을 격리합니다.  
제안 — 안쪽 실행의 `outputDir`과 JSON 보고 경로를 회귀 시험별 임시 디렉터리로 고정합니다.

180초 제한에는 초기화 실측과 잠금 대기 근거가 있으며, 종료 훅의 두 배 제한은 시작 작업 대기와 복원에 배정됩니다. 기존 관문 호출은 기본 옵션을 쓰고 강제 실패 변수 거부도 유지됩니다. 바깥 회귀 시험의 성공은 사양 행을 충족시키지 않으며, 실패는 Playwright 종료 코드와 `meta.json`의 `runnersOk`에 반영됩니다.

결과 `failed` · `3c24fed5`까지 정적 검토 · 시험 미실행