역할: security-triage
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/security-triage.md, AGENTS.md, 루트 SECURITY.md(판정 기준)
작업: T-P0-05 보안 판정 — 리뷰 보안 높음 2건(01 · 02)
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널) + 스킬 `$triage-finding`(Codex Security)
검토 대상: worktree t-p0-05(브랜치 Jake0415/t-p0-05) · SHA 638b014(범위 92e761f..638b014)
기준 문서: docs/impl/03-test-plan.md §6-1(요약에 비밀번호 · 토큰 · 쿠키 · 개인정보 넣지 않음, 외부 서버 · 외부 전송 없음, 첨부 커밋 안 함) · 지시서 docs/impl/specs/T-P0-05.md 할 일 4 · 5 · SECURITY.md
맥락: 시험 결과 기록 도구(개발 · 관문 전용). 요약 파일(docs/impl/test-runs/*.json · .md)은 **git에 커밋**되어 저장소에 남는다. Allure 보고서(.test-history/reports/<시각>/index.html)는 git 제외 · 로컬에서 사람이 연다. 대상 환경은 망 분리(오프라인 설치)와 같은 조건 — 외부 전송 없음이 사람 결정(2026-12-02).

발견 사항(리뷰어 원문):
[01] 높음 · 보안 · scripts/test-record-lib.mjs:190
- 문제: 커밋용 요약 JSON과 Markdown에 비밀번호와 개인정보가 남을 수 있습니다. `.env`에서 4자 미만의 `TEST_PASSWORD`는 가리기 대상에서 빠지고, 인라인 주석이 붙으면 주석까지 포함한 문자열을 찾습니다. 실패 메시지 첫 줄에 포함된 사용자 홈 경로와 저장소 밖의 실패 파일 경로도 그대로 기록될 수 있습니다.
- 근거: 시험 계획 §6-1의 비밀 값·개인정보 제외 규칙, 지시서 5항, SECURITY.md §3.6.
- 제안: 실제 `.env` 해석과 동일하게 비밀 값을 읽고, 실패 메시지와 파일 경로는 커밋에 필요한 정보만 남기도록 제한합니다. 두 요약 형식에서 누출 여부를 단언하는 회귀 시험을 추가합니다.

[02] 높음 · 보안 · scripts/test-report.mjs:44
- 문제: 정적 보고서에 내장된 Allure JavaScript는 Playwright trace 열기 버튼을 누르면 `trace.playwright.dev`를 열고 trace Blob을 그 외부 출처에 `postMessage`로 전달합니다. 이 경로는 HTML의 `src`와 `href`만 검사하는 현재 검증을 통과합니다. 현재 Vitest 보고서에는 해당 첨부가 없으며, Playwright trace가 연결되면(T-P1-11) 이 경로가 활성화됩니다.
- 근거: 시험 계획 §6-1의 외부 전송 금지와 로컬 첨부 보관 규칙, 지시서 4항, 보고서에 내장된 app-*.js.
- 제안: 외부 뷰어 연결을 제거하고 로컬 첨부 열기 또는 다운로드를 유지합니다. 첨부를 여는 동작까지 포함해 외부 요청과 출처 간 데이터 전달 여부를 검증합니다.

판정에 쓸 것: 638b014의 scripts/test-record-lib.mjs · test-record.mjs · test-report.mjs · .gitignore, 설치된 Allure 패키지 소스(이 worktree의 node_modules/allure*, 읽기만). 02는 ‘사람이 버튼을 눌러야 일어나는 전송’이 SECURITY.md 기준에서 어떤 행위자 · 경계에 해당하는지, 지금(Playwright 미연결) 닿는 경로인지와 T-P1-11 뒤 닿는 경로인지를 나눠 판정한다.
금지: 파일 수정 · 커밋 · 시험 · 빌드 · 스크립트 실행 · PoC · 외부 전송 · fix-finding 호출.
보고: 첫 줄 `confirmed n · not_actionable n · needs_review n`, 발견마다 `[원 ID] 판정 · 확신도 · 파일:줄 / 행위자 → 입력 → 통제 → 결과 / 근거 · 반대 근거 / 증명 공백 / 고칠 경계(confirmed만)`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
