역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-03b 재리뷰 2 — 수정 2(DB 오류 로그에서 쿼리 password · 따로 든 비밀번호 글자 가림) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-03b-fix2.md · docs/arch/01-backend-architecture-v1.md §13.5 · §13.6
검토 대상: worktree t-p1-03b(브랜치 Jake0415/t-p1-03b) · 범위 29a00e8..7b91738(직전 검토 SHA 29a00e8)
바뀐 파일: packages/db/src/index.ts(maskQuery · maskDbUrl · scrubDbSecrets · secretForms, formatDbError env 타입에 PGPASSWORD) · packages/db/test/db-error-query-secret.test.ts(새 14건) · docs/impl/test-runs/20261202-1948_T-P1-03b_수정2.*
명령: `git diff 29a00e8..7b91738`
추적 ID: 없음

앞 회차 지적: [TP103b-04] 높음 — 쿼리 `password`가 로그에 남음. 구현자: 이름에 pass · secret · token이 든 쿼리 키 값 → *** · 사용자 정보 칸 · 쿼리 · PGPASSWORD 값을 적힌 꼴 · 푼 꼴 모두 긴 값부터 *** · DATABASE_URL과 다른 주소도 주소 모양이면 가림. sslkey · sslcert · sslrootcert 경로는 남김(조정자 승인 — 파일 경로, 비밀 아님). 조정자 후속: F-109(__proto__) · F-116(describeDbTarget이 쿼리 host · port · user 무시) · F-117(seed-test.ts e.message) — 다시 올리지 않음.

볼 것: ① TP103b-04 해결 여부(남는 경로 — 퍼센트 인코딩 · 대소문자 키 · `PASSWORD=` · 같은 키 여러 번 · 원인 사슬 · 스택 · 형식이 틀린 주소) ② 가림이 과해 진단 글을 망가뜨리지 않는지(짧은 비밀번호 — 구현자 보고: 안전 쪽으로 둠) · 정규식이 긴 입력에서 느려지지 않는지(되돌이 폭발) ③ 고친 부분의 새 문제 ④ G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 · 0001 SQL 무변경. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 통합 시험 실행. 읽기 · git diff · git show · `npx vitest run packages/db/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP103b-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
