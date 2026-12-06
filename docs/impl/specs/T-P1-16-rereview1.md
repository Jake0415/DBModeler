역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-16 재리뷰 1 — 수정 1이 TP116-01 ~ 05를 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: docs/impl/specs/T-P1-16.md · T-P1-16-fix1.md(조정자 판정 포함) · docs/impl/03-test-plan.md §2(미래 단계 MS fixme 예외) · packages/rules/src/perms.ts · docs/ux/mockups/db-catalog.html · error.html · settings.html
검토 대상: worktree t-p1-16(브랜치 Jake0415/t-p1-16) · 수정 범위 `git diff ea9bbb0..Jake0415/t-p1-16`(27bad80 · 9d2b269 — ea9bbb0은 main 병합), 전체 `origin/main...Jake0415/t-p1-16`
명령: `git diff ea9bbb0..Jake0415/t-p1-16 --stat` 뒤 필요한 파일만(생성물 e2e/states/*.spec.ts는 표본만)
추적 ID: T-P1-16 · MS-* · TP116-01 ~ 05

구현자 요약: TP116-01 ~ 05 반영. 생성기 RED 5 · GREEN 12(줄 92.95%), 탭 · 권한 · 링크 변형 RED 3. 84건(활성 9 · fixme 75). P1 8 통과 · 1 실패(MS-error-7). G1 2299 통과 · 1 실패 · fixme 75. 참고 실행 75건 중 열림 50 · 콘솔 오류 1, 스크린샷 차이 상위 10(docs/impl/test-runs/20261206-1159_T-P1-16_수정1-참고.md).
조정자 답(지적하지 않음): MS-error-7은 T-P1-16f 몫. MS-term-wizard-1 · 2는 F-238 결정 대기로 fixme(조정자 판정 — 수정 1 지시서 2-다). changedDuringRun은 F-233.

중점: 01 탭 단언이 다른 탭 패널이 열려도 통과하는 경로가 없는지, 02 겹침 검사가 실제로 생성을 막는지 · distinctBy가 남용되지 않는지 · db-catalog-1 · 6 데이터 준비가 서로 다른 상태를 만드는지, 03 권한 → 동작 대응이 PERMS와 맞는지(없는 권한 id · 잘못 연결), 04 링크 단언이 역할 · 이름 · 이동할 곳까지 보는지, 다른 P1 MS 보강 상태, 05 참고 실행 · 차이 표가 관문 수치와 섞이지 않는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP116-06부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
