역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-28 리뷰 — 처음(605fe73..f45c4fa)
난이도: L1
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P1-28.md(할 일 1 ~ 5) · followups F-273 · F-276 · F-277 · F-278 · F-279 · D-027 · D-029 · 목업 docs/ux/mockups/audit.html · assets/app.js(audOnly) · docs/impl/trace/behaviors/audit.json · uir 행
검토 대상: worktree t-p1-28 · 범위 605fe73..f45c4fa
명령: `git diff 605fe73..f45c4fa`

볼 것: ① 뒤 단계 BH fixme 4개가 지워졌고 남은 test.fixme · test.skip이 없는가, P1 행(BH-error-008 등) 시험이 같이 지워지지 않았는가 ② F-273 · 276 · 277 · 278 각각이 지적한 빈틈을 실제로 막는가(거짓 통과 가능성) ③ serial 제거 뒤 시험 사이 상태 의존이 없는가.
조정자 답(지적하지 않음): F-273에서 P1 데이터의 모델 종류 행이 0건이라 빈 목록 분기로 확인되는 것은 받아들임(뒤 단계에서 같은 시험이 비지 않은 목록을 검사) · test:record · G6 재실행은 조정자 몫 · eslint의 e2e 무시 설정은 기존 그대로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP128-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
