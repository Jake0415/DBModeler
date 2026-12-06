역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식), **결정 docs/impl/decisions/D-013-t-p1-13-rereview4.md**
작업: T-P1-13 재리뷰 5(마지막) — 수정 5가 TP113-10 · 06(D-013 범위 축소분) · 11을 고쳤는지 + 새 결함(시나리오 시험 · fixture 자체의 결함만)
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 5
기준 문서: docs/impl/specs/T-P1-13-fix4.md · T-P1-13-fix5.md · D-013 · docs/impl/03-test-plan.md §2 · §4 · §6-1
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 수정 범위 `git diff f864784..Jake0415/t-p1-13`(13e5a13 · f2d28e6), 전체 `origin/main...Jake0415/t-p1-13`
명령: `git diff f864784..Jake0415/t-p1-13 --stat` 뒤 필요한 파일만
추적 ID: T-P1-13 · T-P1-13c · TP113-06 · 10 · 11

구현자 요약: 10 db-lock.ts:52 assertLockTarget · :141 run이 대상 DB 이름 · 키가 잠금과 다르면 실행 전 LOCK_MISMATCH, scenario-db.ts:93 · :99 대상 DB 전달, db-lock.spec.ts:156 · :169 시험용 DB 이름 + 표시 파일만 쓰는 무해한 명령. 06(D-013분) scenario-db.ts:104 지문 읽은 뒤 assertHeld, db-lock.ts:148 IPC 채널, e2e/fixtures/parent-watch.mjs:10 withParentWatch, scripts/e2e-db-reset.mjs:12 감싸기, 남는 한계 db-lock.ts:15(D-013 링크). 11 scenario-db-lock.test.ts:187 임시 저장소에서 거부 · 기록 검사. RED vitest 7 → GREEN scenario-db-lock 26/26 · db-lock.spec 11/11. e2e 132 · 통과 131 · 실패 1(S-13 — T-P1-13s 몫) · DB 충돌 0 · 전역 오류 0.
조정자 답(지적하지 않음): **D-013 — SQL 문마다 잠금 소유를 묶지 않음, 유실 이벤트 도착 전 자식이 보낸 명령 하나는 알려진 한계(다시 세지 않음).** 남은 실패 S-13은 T-P1-13s 몫. changedDuringRun F-233. e2e/rbac 직접 초기화 F-242.

중점: 10이 실제로 실제 DB를 건드리지 않는지(무해한 명령 경로 · 불일치 검사 우회), parent-watch가 부모 종료를 놓치거나 정상 실행을 오판해 멈추는지, 지문 뒤 assertHeld가 실패를 숨기지 않는지, 11이 실제 결과 폴더를 정말 안 건드리는지, 새 코드의 회귀.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP113-12부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
