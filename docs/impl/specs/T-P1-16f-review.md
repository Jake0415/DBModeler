역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-16f 리뷰 — 500 오류 ID 표시 · 복사(MS-error-7)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P1-16f.md · docs/ux/mockups/error.html(40 · 49 · 58줄 부근) + assets/app.js(오류 화면) · docs/arch/01-backend-architecture-v1.md §13(오류 · 로그) · docs/impl/03-test-plan.md
검토 대상: worktree t-p1-16f(브랜치 Jake0415/t-p1-16f) · `git diff main...Jake0415/t-p1-16f`(961dec2 · e3af01e · 4bbefec)
명령: `git diff main...Jake0415/t-p1-16f --stat` 뒤 필요한 파일만
추적 ID: T-P1-16f · MS-error-7 · BH-error-010 · BH-error-013

구현자 요약: Fastify genReqId 한 곳(requestIdHeader false) — 받은 X-Request-Id가 /^[A-Za-z0-9_-]{1,64}$/이면 그대로, 아니면 E-<YYYYMMDD>-<16진 8>. 모든 응답 머리 X-Request-Id = 오류 로그 reqId = 5xx 본문 requestId(4xx 본문은 기존 계약 그대로). OpenAPI ApiError.requestId · api-client ClientError.requestId(본문 없으면 머리). 화면: 500 → /error?code=500&rid=… → ‘오류 ID: <값>’ · [오류 ID 복사](클립보드 · 토스트, 실패 시 prompt). rid 없음 · 꼴 아님 → 그리지 않음.
조정자 답(지적하지 않음): G1 실패 6은 환경 — worktree 웹이 main api-client dist를 읽음(F-219), openapi-no-db 부하 시간 초과(F-244), rbac 시나리오 DB 복제 경합(이 브랜치는 T-P1-13s의 workers 1 이전 기준 — 병합 뒤 main에서 확인).

중점: 요청 ID 신뢰 경계(밖에서 온 값을 로그 · 응답에 그대로 쓰는 위험 — 꼴 검사 · 길이 · 로그 주입), trust-proxy 변경이 nginx 외 주소의 머리를 받지 않는지, 5xx에서 스택 · SQL · 내부 메시지가 새지 않는지, rid 쿼리 꼴 검사(XSS · 열린 이동), 목업과 문구 · 위치 · 복사 동작 일치(UX), 시험이 실제로 잡는지(RED 증거 · e2e 실제 500 경로).

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID는 TP116F-01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
