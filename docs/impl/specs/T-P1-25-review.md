역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-25 리뷰 — 권한 E2E 보강 R-04 · R-15(e2e/rbac/standard-content-audit.spec.ts)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-25.md · packages/rules PERMS · docs/impl/rbac-matrix.md · e2e/rbac/perm-matrix.json · docs/ux/15-rbac.md · 29-rbac-r2.md · docs/impl/03-test-plan.md §2(G6 — 태그 관례 · 건너뜀 금지)
검토 대상: worktree t-p1-25(브랜치 Jake0415/t-p1-25) · 범위 f30a787..74563c0
명령: `git diff f30a787..74563c0`
추적 ID: R-04 · R-15

조정자 답(지적하지 않음): R-04의 변경 API 403 · 화면 흐리게+이유는 P1에 표면이 없어 ‘배정 재검토’(조정자가 assign.json 정정) · vitest에서 release-bundle 시험 제외는 조정자 지시 · scan-images 시간 초과는 환경.

중점:
1. 시험이 행 문장을 실제로 증명하는가 — R-15(기관 담당자 · 감리 audit.view 200 + 메뉴 보임, 없는 역할 403 + 메뉴 숨김 + 직접 주소 403 화면), R-04(Admin에 type.std · type.add · dict.group · dict.purge 없음 · DA에는 있음). 거짓 통과(항상 참인 단언 · 잘못된 계정 · 빈 목록 반복) 없는가.
2. 기대 근거가 권한표(PERMS · perm-matrix)에서 오는가, 시험 안에 하드코딩된 값이 권한표와 어긋날 위험.
3. 제목 태그 [R-04] · [R-15]가 trace-lib 정적 수집 · 실행 결과 양쪽에서 잡히는 형태인가 · 기존 permissions.spec.ts와 중복 · 충돌 · 병렬 실행 시 상태 오염 없는가 · 범위 밖 파일 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP125-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
