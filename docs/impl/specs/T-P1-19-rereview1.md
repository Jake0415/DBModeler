역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식), 수정 1 지시서 `git show origin/main:docs/impl/specs/T-P1-19-fix1.md`(지적 원문 요약), 처음 리뷰 지시서 `git show origin/main:docs/impl/specs/T-P1-19-review.md`
작업: T-P1-19 재리뷰 1 — 수정 1(TP119-01 · 02 보안, 03)이 지적을 해결했는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: docs/arch/03-infrastructure-design-v1.md §4 · §8 · docs/arch/01-backend-architecture-v1.md §13 · SECURITY.md §3.6
검토 대상: worktree t-p1-19(브랜치 Jake0415/t-p1-19) · 수정 범위 `5cafef2..Jake0415/t-p1-19`(c5d2bb5 고침 · 4660c7d G1 기록). 전체 범위는 `origin/main...Jake0415/t-p1-19`.
명령: `git diff 5cafef2..Jake0415/t-p1-19 --stat` 뒤 필요한 파일만.
추적 ID: TP119-01 ~ 03 · I-02

구현자 요약:
- TP119-01: http 단계 `error_log /dev/stderr crit;` + `limit_req_log_level info`(main 단계 error_log warn은 기동 줄만). 정적 검사 prod-lib.mjs:627(http · server · location error_log가 crit보다 낮지 않게, http 없으면 main 상속까지). 실측: 고치기 전 stderr 표식 12줄 → 0줄. 잔여: crit 이상 요청 문맥 줄(디스크 · 소켓 · SSL 내부 고장).
- TP119-02: `rate=1r/m` burst=9 nodelay, Retry-After 63. prod-lib.mjs:569 limitReqWindow가 ngx 정수 계산을 흉내 내 ‘어떤 60초 구간에서도 10회 이하’를 판정. 실측 6 · 30 · 59초 429, 63초 200.
- TP119-03: 80 server `include /tmp/neodb-runtime/*.conf` + `return 301 https://$host$neodb_https_port_suffix$request_uri`, 새 진입 스크립트 infra/nginx/web-entrypoint.sh(NEODB_HTTPS_PORT 1 ~ 65535 숫자만, 아니면 종료 64, 443이면 생략, `exec nginx "$@"`), Dockerfile ENTRYPOINT · CMD, compose web environment.
- G1 수정1 통과 1758 · 실패 0, prod-compose-check 182/182.

조정자 판정(지적하지 않음):
- TP119-02 재충전 약 10.4분(칸마다 62.5초)은 설계 ‘분당 10회’보다 엄격한 쪽이라 받아들인다.
- TP119-01로 502/504 원인 문구가 stderr에서 빠지는 운영 영향은 받아들인다(원인은 접근 로그 upstream_status — 운영 안내는 후속 F-226).
- TP119-04(TLS 키 0444)는 F-221 후속. 처음 리뷰 ‘조정자 답’ 목록은 그대로 유효.

중점:
1. TP119-01: 질의 · Referer · 업스트림 URL이 남는 오류 로그 경로가 정말 막혔는가 — server · location · include 조각 · 진입 스크립트가 만드는 런타임 조각(/tmp/neodb-runtime/*.conf)으로 수준이 다시 낮아질 수 있는가, 정적 검사가 이를 잡는가.
2. TP119-02: limitReqWindow 흉내가 실제 nginx 계산과 어긋나 거짓 통과할 여지, 로그인 외 경로 · 다른 IP 기준과의 상호작용, Retry-After 값.
3. TP119-03 진입 스크립트: 셸 주입 · 글 삽입(환경 값이 conf로 들어가는 경로), 읽기 전용 루트 · 비루트 · tmpfs 조건에서의 실패 동작, `include /tmp/...*.conf`가 컨테이너 안 다른 쓰기 주체에게 설정 주입 통로가 되는가, PID 1 · 신호 처리, 이미지 다이제스트 · 비루트 유지.
4. 시험이 모의 객체로 거짓 통과하지 않는가 · 새 결함 · 범위 밖 파일 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 · docker 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 처음 지적별 `해결 · 일부 · 미해결`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP119-, 05부터), 보안 지적은 `· 보안`. outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
