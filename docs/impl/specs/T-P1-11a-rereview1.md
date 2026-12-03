역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-11a 재리뷰 1 — 수정 1(TP111A-01 ~ 04)이 막는 지적을 해소했는지
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 리뷰 지시서 docs/impl/specs/T-P1-11a-review.md · 수정 지시서 docs/impl/specs/T-P1-11a-fix1.md · 원래 지시서 docs/impl/specs/T-P1-11a.md
검토 대상: worktree t-p1-11a(브랜치 Jake0415/t-p1-11a) · 범위 c02b108..613f76a(d0132f2 수정 · 613f76a G1)
명령: `git diff c02b108..613f76a --stat` 뒤 `git diff c02b108..613f76a -- scripts`
추적 ID: 없음

조정자 답(지적하지 않음): 리뷰 지시서의 조정자 답 그대로 + TP111A-05 · 06은 F-181(중간 — 이번에 다시 올리지 않음). npm 단계 종료 코드 2를 1로 바꾸는 것(2 = 거부 전용)은 받아들임.

볼 것(수정 지시서 1 ~ 4 기준):
1. TP111A-01 — GIT_* 환경 제거 · realpath 기준 기본 체크아웃 · refs/heads/main 판정에 빈틈이 없는가(대소문자 다른 GIT_ 변수 · 심볼릭 링크 · 분리된 HEAD · 스크립트가 체크아웃 밖에서 불림).
2. TP111A-02 — 확인이 어떤 docker exec SQL · npm 단계보다 먼저인가, pg-connection-string을 실제 pg와 같은 판으로 쓰는가(다른 판이면 규칙이 달라질 수 있음), 게시 포트를 모르거나 확인 불가면 거부하는가, 오류 문구에 비밀번호가 없는가.
3. TP111A-03 — 가림이 seed 출력의 실제 형식(packages/db/src/scripts/seed.ts:29 근처 문구)을 확실히 잡는가(줄바꿈 · 색 코드 · stderr 쪽 출력 포함), 가림 실패 시 새는 경로가 없는가.
4. TP111A-04 — 변환 검증이 첫 DB 변경 전인가, 백업 새 파일(wx) · 다시 읽기 · 실행 중 .env 변경 감지가 맞는가.
5. 수정이 새로 만든 문제(기존 동작 회귀 · 범위 밖 파일 · G1 요약의 비밀 값 · 홈 경로).
금지: 파일 수정 · 커밋 · npm install · e2e · e2e:db:prepare 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID는 TP111A-07부터 이어서). TP111A-01 ~ 04 각각 `해소 · 미해소(이유)` 한 줄. outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
