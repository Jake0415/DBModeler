역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-11c 재리뷰 1 — 수정 1(TP111C-01 ~ 03 높음 · S01 보안 confirmed + 함께 고친 04 · 06) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-11c-fix1.md · 리뷰 지시서 T-P1-11c-review.md · 보안 판정 지시서 T-P1-11c-triage.md · docs/impl/03-test-plan.md §4 · §6-1
검토 대상: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 범위 a5c73b6..3dfd185(05c8402 고침 · 3dfd185 G1)
명령: `git diff a5c73b6..3dfd185 --stat` 뒤 필요한 파일만 `git diff a5c73b6..3dfd185 -- <파일>`
추적 ID: TP111C-01 ~ 04 · 06 · S01 · F-078 · F-069 · F-184

구현자 요약:
- 01: trace-lib describe 범위 · 호출 위치(사슬 마지막 이름) · 일대일 대조(파일 · 줄 · 열 · 제목 · describe 사슬, 한 결과는 한 선언만). describe.skip은 결과의 describe 묶음과 대조. Playwright 위치 규칙은 --list JSON 실측값을 시험 고정값으로.
- 02: allureFileKind · traceGate — allure2 JSON(-result · -container · -globals · -check)은 고쳐 쓰고, 그 밖에 Allure가 읽는 파일(설치 소스 readDirectory 읽개 목록)에 trace 형식 글이 있으면 ‘남음’ → test:report 실패. 시험이 설치 소스와 목록을 대조(판 바뀌면 실패).
- 03: 기본 체크아웃이면 e2e-db-prepare-lib judgeCheckout import, 다른 브랜치 · 분리 HEAD 종료 2 · Docker 안 부름.
- S01: 한 파일 보고서의 gzip+base64 묻힌 스크립트를 풀어 Powered by 링크 href · target · rel 제거, 지운 뒤에도 allurereport.org · href:"http…"가 남으면 게시 안 함. 동적 확인: 고친 보고서 외부 팝업 · 요청 · 탐색 0 / 대조 팝업 1 · 요청 1.
- 04: --snapshot 원본 확인 → _tpl_new 복제 → 성공 뒤 DROP → RENAME → IS_TEMPLATE. 초기화 DROP 뒤 실패 시 남은 상태 · 복구 명령.
- 06: 제어 문자 줄이면 빈 줄까지 블록 생략 · 가림 상태 유지.
- G1: 통과 1678 · 실패 0 · 건너뜀 0 · 미실행 0.

조정자 답(지적하지 않음): 처음 리뷰 ‘조정자 답’ 그대로 · TP111C-05 · 07(F-212 · F-213) · 보고서 개요의 GitHub 링크 2개(Allure CI 감지 — F-220 후속) · 묻힌 스크립트의 postMessage 주소 window.open(이번 확인 0 — F-220에 함께).

중점:
1. 각 지적이 정말 고쳐졌는가(해결 · 일부 · 안 됨). 01은 일대일 대조의 새 빈틈(같은 줄 다른 열 · 템플릿 문자열 제목 · test.describe.configure · 동적 제목), 02는 ‘남음’ 판정이 거짓 실패 · 거짓 통과를 내지 않는가, S01은 묻힌 스크립트 풀기 · 다시 싸기가 보고서를 깨뜨리지 않는가 · 판이 바뀌면 실패하는가, 04는 RENAME 중간 실패 · 동시 연결 때 상태.
2. 새 결함 · 범위 밖 파일 없음 · 시험이 모의 객체로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record · e2e:db:reset 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 원래 지적마다 `해결 | 일부 | 안 됨` 한 줄, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP111C-, 08부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
