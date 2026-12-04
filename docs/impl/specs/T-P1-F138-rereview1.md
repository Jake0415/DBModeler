역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F138 재리뷰 1 — 수정 1(TPF138-01 ~ 07: 치명 3 · 높음 4) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-F138-fix1.md · 원래 리뷰 지시서 T-P1-F138-review.md · 지시서 T-P1-F138.md(조정자 판정 ① ~ ⑤) · docs/ux/14-*.md §3 · §8(인증 · 감사 — 파일은 `ls docs/ux | grep ^14`) · docs/arch/01-backend-architecture-v1.md §13 · packages/domain(ErrorCode)
검토 대상: worktree t-p1-f138(브랜치 Jake0415/t-p1-f138) · 범위 2a950e3..7a6d92a(55e9cf7 수정 · 7a6d92a G1)
명령: `git diff 2a950e3..7a6d92a --stat` 뒤 필요한 파일만 `git diff 2a950e3..7a6d92a -- <파일>`
추적 ID: TPF138-01 ~ 07

구현자 요약:
- 01: 없는 ID · SSO · 비밀번호 없는 계정도 더미 해시(같은 argon2id 매개변수, 프로세스당 한 번)로 verify. 없는 ID 실패는 감사를 남기지 않음(잘못 친 비밀번호가 ID 칸에 들어올 수 있어서). 남은 시간 차 = 실제 계정의 감사 INSERT 한 번.
- 02: 실패 기록 조건부 UPDATE와 감사 write를 한 트랜잭션.
- 03: 오류 로그 = 이름 · SQLSTATE · 요청 id · 질의 문자열 뺀 경로만.
- 04(일부): 실패 기록 조건에 sess_rev — 중지 → 다시 사용 ABA 막음. 잠금 해제 ABA는 조정자 판정 (C) → F-205(지적하지 않음).
- 05: 행 없음 = 언제나 SESSION_EXPIRED, 회수 알림 빠른 거부는 시각상 살아 있는 세션만. 기존 세션 시험 6곳 기대값 변경(알림을 기다릴 수 있는 곳 REVOKED 유지, 못 오는 곳 EXPIRED).
- 06: 라우트 메타데이터에서 자동으로 모든 라우트 x-errors에 SERVER_INTERNAL, GET · HEAD 밖은 VALIDATION_MALFORMED(400 · 413 · 415). 413 · 415 칸은 예시 없이 설명 + 스키마(api-client 계약 검사가 예시 code 상태를 400과 대조해 거부).
- 07: AUTH_ACCOUNT_LOCKED detail { minutes } · AUTH_ACCOUNT_EXPIRED detail { until } — 비밀번호 확인 통과 분기에서만.
- ci 0 · 단위 1174 · 통합 218 · G1 통과 1393.

조정자 답(지적하지 않음): 잠금 해제 ABA(F-205) · 413/415 예시 생략(계약 검사 한계 — 후속 후보) · IP 단위 시도 제한은 이 작업 밖.

중점:
1. 01: 없는 ID / 있는 ID + 틀린 비밀번호 / SSO · 비밀번호 없는 계정의 응답 시간이 해시 비용 기준으로 같은가. **없는 ID 실패 감사 생략이 설계(14 §8 · 01 §13 감사 대상 표)와 맞는가 — 설계가 없는 ID 실패도 감사로 요구하면 '보안 약화'로 높음 이상으로 올리고 근거 줄을 적는다(조정자가 사람 확인으로 올림).**
2. 02 · 04: 트랜잭션 경계가 실제로 하나인가(감사 실패 → 횟수 · 잠금 롤백), sess_rev 조건이 다른 정상 경로(첫 실패 · 잠김 전환)를 막지 않는가.
3. 03: 어떤 오류 경로(Drizzle · pg · cause 사슬 · 사용자 정의 오류)에서도 바인딩 값 · 비밀번호 · 해시 · SQL 원문이 로그에 나오지 않는가.
4. 05: 기대값을 바꾼 6곳이 판정 ①(행 없음 = EXPIRED)과 맞는가 — 시험을 구현에 맞춰 느슨하게 바꾼 곳이 없는가.
5. 06 · 07: 실제 응답과 계약(openapi.json · 생성된 api-client)이 같은가, detail이 비밀번호 확인 전 분기로 새지 않는가(계정 상태 노출).
6. 새 결함 · 범위 밖 파일 없음(packages/api-client 생성물은 api:generate 결과로 허용).

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TPF138-, 08부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
