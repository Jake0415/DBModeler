역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-020.md, followups F-263 · F-794 · F-795 · F-800 · F-603 · F-612 · F-761 · F-830 · F-810 · F-392
작업: T-P3-020 리뷰 — `git diff main...Jake0415/t-p3-020`(끝 커밋 30905aae). worktree t-p3-020. 시험 도구 · 설정 · 흔들리는 시험.
모델 · effort: gpt-6.2-sol · medium (처음) — 도구 작업(수정 2회까지)
## 중점
- **느린 시험 분리(F-263)**: vitest.config.ts 기본 제외 · `VITEST_INCLUDE_SLOW=1` · vitest.slow.config.ts · `test:slow` — 다른 시험이 실수로 빠지지 않는지(SLOW_TESTS 목록 매칭이 넓지 않은지), 관문 trace:test에서 느린 시험이 빠지는 것이 기록 · 판정에 숨지 않는지(meta 등에 드러나는지).
- **한도 기록(F-794)**: VITEST_MAX_WORKERS > VITEST_MAX_FORKS > 3 순서가 vitest 실제 해석과 같은지, meta.json vitestLimits가 같은 함수로 기록되는지.
- **흔들리는 시험**: 단언을 약하게 하지 않았는지(대기 시간만 늘려 덮은 것인지 조건 대기인지). F-603 조건 대기가 무한 대기 · 다른 시험 간섭이 없는지. F-612 asyncUtilTimeout 전역 configure가 그 파일 밖으로 새지 않는지.
- **Allure 직렬화(F-800)**: JSON.stringify 감싸기가 전역 동작을 바꾸지 않는지(중복 감싸기 · 예외 · 일반 결과 동일).
- **DB 연결 수(F-810)**: docker-compose.dev.yml max_connections=300이 통합 시험 컨테이너 · 운영 설정에 새지 않는지.
- scan-images 60초 예외 제거 근거(F-795), nginx 주석이 설정을 바꾸지 않는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3020-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
