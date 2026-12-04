역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F138 리뷰 — apps/api 오류 code를 domain 코드로(F-138) · 로그인 실패 원자 증가 + TP105-06 조건(F-111) · 서버 비밀번호 규칙 passwordProblems(F-175) · F-194
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-F138.md(표 1 ~ 17 · 할 일 · 조정자 판정 ① ~ ⑤ — 83줄부터) · packages/domain(ErrorCode · apiError · 문구) · docs/arch/01-backend-architecture-v1.md §13 · apps/api/openapi/openapi.json(오류 응답)
검토 대상: worktree t-p1-f138(브랜치 Jake0415/t-p1-f138) · 범위 0733145..2a950e3(3cba3da 구현 + 시험 · 2a950e3 G1)
명령: `git diff 0733145..2a950e3 --stat` 뒤 필요한 파일만 `git diff 0733145..2a950e3 -- <파일>`
추적 ID: 없음(후속 F-138 · F-111 · F-175 · F-194 · TP105-06)

구현자 요약: 비domain code 15곳 → 0(소스 검사 시험 errors.filter.test.ts) · 전역 error.filter(Nest 기본 404 · 413 · 415 포함) · 세션 갈래 AUTH_REQUIRED / SESSION_EXPIRED / SESSION_REVOKED · 변경 전용 SESSION_PASSWORD_CHANGE_REQUIRED · FORBIDDEN + detail.perm · 로그인 실패 한 문장 원자 증가 · 잠금 경쟁 AUTH_ACCOUNT_LOCKED(판정 ⑤) · 413/415 = VALIDATION_MALFORMED + detail.reason(판정 ④). 단위 1169 · 통합 214 · ci 0 · G1 1384 · 바뀐 파일 줄 커버리지 98.56%. 동시 로그인 RED: 20개 동시 실패 → fails 1(고친 뒤 20).

조정자 판정(지적하지 않음): 지시서 ① ~ ⑤ 기본안 그대로. 문구 형식 정리(F-177)는 후속.

중점:
1. 보안: 오류 응답이 계정 존재 여부를 드러내지 않는가(없는 ID · 틀린 비밀번호 · 중지 · 회수 뒤 검증이 같은 code · 같은 시간 성격인가 — 표 5 · 7과 판정) · 잠김 detail.minutes가 다른 정보를 흘리지 않는가 · error.filter가 내부 메시지 · 스택 · SQL 오류를 본문에 넣지 않는가(500 경로 포함) · 감사 기록이 빠지지 않았는가.
2. F-111 원자성: 증가 · 잠금 판정이 한 문장(UPDATE … RETURNING)인가 · TP105-06 조건(초기화 · 해제 뒤 늦은 실패가 덮어쓰지 않음)이 rev/버전 조건으로 보장되는가 · 맞는 비밀번호가 그 사이 잠긴 경우 세션이 만들어지지 않는가. 동시성 시험이 실제 병렬(Promise.all · 다른 연결)인가.
3. 세션 갈래: SESSION_EXPIRED vs SESSION_REVOKED 판정이 조작된 쿠키 · 청소된 행에서 정보를 흘리지 않는가 · 프로세스 메모리(본 세션)에 기대는 판정이 다중 인스턴스에서 다르게 나오지 않는가.
4. 계약 일치: openapi 오류 목록 · route-contract 시험과 실제 응답이 같은가 · 프런트(apps/web authRedirect 등 main 코드)가 바뀐 code를 그대로 처리하는가(소문자 처리 남은 곳은 지적 아님, 정보로).
5. 범위 밖 파일 없음 · packages/* 미변경 · G1 요약에 비밀 값 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/api/test --exclude '**/integration/**'`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TPF138-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
