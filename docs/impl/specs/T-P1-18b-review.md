역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18b 리뷰 — 이미지 스캔 판정(D-019: 예외 목록 · 고칠 수 있는 고위험 0 · 엄격 모드 · 미실행 종료 2) + 기반 이미지 openssl 갱신
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음 + 수정 1 (리뷰 1회차)
기준 문서: docs/impl/specs/T-P1-18b.md · docs/impl/decisions/D-019-q8-image-scan-high.md(덧붙임 1 포함) · 인프라 03 I-04 · I-09 · docs/impl/03-test-plan.md
검토 대상: worktree t-p1-18b(브랜치 Jake0415/t-p1-18b) · 전체 `git diff origin/main...Jake0415/t-p1-18b`(main 병합 1931fcb 제외하고 5a97655 · 152b9bc · ffd007d · d54a5b0)
명령: `git diff origin/main...Jake0415/t-p1-18b --stat` 뒤 필요한 파일만

구현자 요약: scripts/scan-verdict-lib.mjs judgeScans → pass|fail|not-run. 기본 실패 = ① 고칠 판 있는 고위험 ② 예외 밖 Critical ③ 만료 예외 ④ 고칠 판 생긴 예외 + 틀린 예외 칸(빈 칸 · fixState 밖 · 날짜 꼴 · 오늘+90일 초과). 예외 밖 High(고칠 판 없음)는 수치만. 엄격(NEODB_SCAN_STRICT=1 · --strict)은 예외 무시 고위험 0. 좁은 YAML 파서(새 의존성 없음). scan:images [--from|--images --db-volume] [--init-exceptions] [--strict]. 예외 139건(만료 2027-03-06). Dockerfile 두 개에 openssl 계열만 apt --only-upgrade + 판 확인(미만이면 빌드 실패) + 지울 조건 주석. 기본 모드 통과(고칠 수 있음 0 · 예외 밖 Critical 0), 엄격 실패(56 · 83). 단위 11 + prod-run 81 통과, 줄 커버리지 100%.
조정자 답(지적하지 않음): G1 기록의 ‘건너뜀 75’(main fixme 자리) · changedDuringRun은 F-251 · F-233 후속. 엄격 모드 실패는 D-019상 수치 보고만. 공용 태그 이미지 재빌드는 병합 뒤 조정자 몫.

중점: 판정이 보안을 의도보다 더 낮추는 틈이 없는지 — 예외 일치 키(CVE + 패키지 + 이미지?)가 너무 넓지 않은지, 만료 · 90일 상한 · 날짜 검증, 예외 밖 Critical이 반드시 실패인지, 결과 없음 · 파싱 실패 · grype 오류가 ‘통과’로 새지 않는지(종료 2), 엄격 모드 스위치가 실제로 원래 기준인지. Dockerfile 판 확인이 비교 실패 시 빌드를 멈추는지, 캐시 층 때문에 갱신이 빠질 위험, 다른 패키지 판 변화 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker 빌드 · 스캔 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID TP118B-01부터). outcome: 막는 실패 0이면 succeeded.
