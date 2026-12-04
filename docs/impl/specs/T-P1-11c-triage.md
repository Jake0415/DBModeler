역할: security-triage
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/security-triage.md, AGENTS.md, 루트 SECURITY.md(판정 기준), 앞 판정 지시서 docs/impl/specs/T-P0-05-triage.md(발견 02 원문)
작업: F-069 보안 판정 다시 — T-P1-11c가 Playwright trace를 Allure에 연결하면서 외부 뷰어 경로를 막았는지
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널) + 스킬 `$triage-finding`(Codex Security)
검토 대상: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 범위 `origin/main...Jake0415/t-p1-11c`(커밋 e2de2ae · 1a4bd66 · a5c73b6)
기준 문서: docs/impl/03-test-plan.md §6-1(외부 서버 · 외부 전송 없음, 첨부 커밋 안 함) · SECURITY.md · docs/impl/followups.md F-069 행 · 대상 환경은 망 분리(오프라인 설치)와 같은 조건 — 외부 전송 없음이 사람 결정(2026-12-02).

앞 판정(F-069, needs_review): Allure Awesome 3.33.0 보고서의 Playwright trace 열기 버튼이 trace.playwright.dev를 열고 trace Blob을 postMessage로 외부 출처에 넘김. 그때는 Playwright 미연결이라 닿지 않았고, T-P1-11에서 연결되면 활성화.

구현자가 고른 방법: allure-playwright 3.15.0이 이름 'trace' + application/zip 첨부를 application/vnd.allure.playwright-trace로 고정 변환 → Allure Awesome은 그 형식에만 외부 뷰어 열기 버튼을 단다. 그래서 Allure 결과(*-result.json · *-container.json)의 trace 첨부 형식을 application/zip으로 되돌린다(scripts/allure-trace-lib.mjs — trace:test 직후 · test:report 생성 전, 남으면 test:report 실패). 첨부는 일반 파일로 내려받기 → 로컬 `npx playwright show-trace`.
구현자 동적 확인(헤드리스 Chromium, 보고서 열기 → 실패 시험 → trace 첨부 버튼 모두 클릭 → 4초): 고친 보고서 외부 요청 0 · window.open 0 · 외부 팝업 0 · 출처 간 postMessage 0 · 내려받기 2 / 대조(형식만 원래대로) 외부 요청 78 · window.open 4 · 외부 팝업 4 · postMessage 12.

판정할 것:
1. 고친 뒤에도 사람이 보고서에서 trace 첨부를 외부 출처로 보내게 되는 경로가 남는가 — 다른 첨부 형식 · 이름(예 이름이 'trace'가 아닌 zip, 스크린샷 · 영상 · 기타 첨부의 외부 열기), 보고서의 다른 외부 연결(글꼴 · 분석 · CDN · 링크), 형식 바꾸기가 빠지는 결과 파일(중첩 steps · container · 재실행 결과).
2. 형식 바꾸기를 건너뛰고 보고서를 만드는 경로(test:report 외 생성 · Allure CLI 직접 실행 · 다른 스크립트)가 저장소 안에 있는가. 남으면 실패하는 검사가 정말 막는가.
3. 판정: confirmed(고칠 곳 남음) · not_actionable(막힘) · needs_review(사람 결정 필요) 중 하나와 이유. 남은 위험이 ‘사람이 보고서를 다른 도구로 열 때’ 같은 저장소 밖이면 그렇게 적는다.

판정에 쓸 것: 범위의 scripts/allure-trace-lib.mjs · trace-test.mjs · trace-runner.mjs · test-report.mjs · playwright-reporters.mjs · playwright.config.ts, 설치된 Allure 패키지 소스(이 worktree의 node_modules/allure*, 읽기만).
금지: 파일 수정 · 커밋 · 시험 · 빌드 · 스크립트 실행 · PoC · 외부 전송 · fix-finding 호출.
보고: 첫 줄 `confirmed n · not_actionable n · needs_review n`, 발견마다 `[F-069 또는 새 ID TP111C-S01 ~] 판정 · 확신도 · 파일:줄 / 행위자 → 입력 → 통제 → 결과 / 근거 · 반대 근거 / 증명 공백 / 고칠 경계(confirmed만)`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
