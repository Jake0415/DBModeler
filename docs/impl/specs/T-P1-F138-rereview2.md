역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F138 재리뷰 2 — 수정 2(TPF138-01 높음 · TPF138-08 중간) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-F138-fix2.md · 재리뷰 1 지시서 T-P1-F138-rereview1.md · docs/ux/14-user-account-auth.md §8(98 ~ 101줄)
검토 대상: worktree t-p1-f138(브랜치 Jake0415/t-p1-f138) · 범위 7a6d92a..2b026a5(73bc2cc 수정 · 2b026a5 G1)
명령: `git diff 7a6d92a..2b026a5 --stat` 뒤 필요한 파일만 `git diff 7a6d92a..2b026a5 -- <파일>`
추적 ID: TPF138-01 · TPF138-08

구현자 요약:
- 01 ①: 더미 해시를 AuthController.onModuleInit(app.init 안, 요청 받기 전)에서 생성, 준비 실패 = 기동 실패.
- 01 ②: AUTH_INVALID_CREDENTIALS 응답(빈 칸 · 없는 ID · 틀린 비밀번호 · SSO/비밀번호 없음 · 검증 뒤 회수)은 요청을 받은 때부터 바닥 시간 뒤에(AUTH_FAIL_FLOOR_MS 기본 250ms, 0이면 없음). 바닥보다 오래 걸린 실패는 더 기다리지 않음. 성공 · 비밀번호 확인 뒤 상태 오류에는 바닥 없음. 측정 n=15: 중앙값 차이 0.7ms(바닥 있음) · 1.2ms(없음).
- 08: 오류 이름 허용 목록(내장 8종 · Drizzle 3종 · DatabaseError · HttpException), 나머지 'Error'.
- ci 0 · 단위 1180 · 통합 219 · G1 통과 1400.

조정자 답(지적하지 않음): 바닥 250ms 기본값 · 준비 실패 = 기동 실패는 승인. AUTH_FAIL_FLOOR_MS를 .env 예시에 적는 일은 후속(F-208). F-205(해제 ABA)는 다시 올리지 않는다.

중점:
1. 01: 바닥이 모든 '자격 증명 실패' 갈래에 같게 걸리는가 — 바닥 밖으로 새는 실패 갈래(잠김 · 기한 만료 · 중지 계정의 비밀번호 확인 전 분기, 검증 오류 400 등)가 계정 존재를 드러내지 않는가. 바닥 대기 중 요청이 끊기면(클라이언트 종료) 자원 누수 · 예외가 없는가.
2. 01: 바닥 대기가 성공 경로 · 다른 요청을 막지 않는가(이벤트 루프 차단 없음), 바닥 값 설정 해석이 안전한가(음수 · 아주 큰 값).
3. 08: 허용 목록 밖 이름이 cause 사슬 · 중첩 오류 어디서도 새지 않는가.
4. 새 결함 · 범위 밖 파일 없음 · 시험이 가짜 시계로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TPF138-, 09부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
