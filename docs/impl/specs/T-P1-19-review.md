역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-19 리뷰 — nginx 설정(I-02) · neodb/web 이미지 · compose neodb-web · api 신뢰 프록시(NEODB_TRUST_PROXY) · prod-compose-check ⑩
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-19.md · docs/arch/01-backend-architecture-v1.md(§13 우선 — nginx · 보안 머리글 · 속도 제한 · 프록시) · docs/arch/ 운영 · 보안 문서(지시서가 가리킨 것) · SECURITY.md
검토 대상: worktree t-p1-19(브랜치 Jake0415/t-p1-19) · 범위 `origin/main...Jake0415/t-p1-19`(커밋 89c2664 · 949f64c · 5cafef2)
명령: `git diff origin/main...Jake0415/t-p1-19 --stat` 뒤 필요한 파일만 `git diff origin/main...Jake0415/t-p1-19 -- <파일>`
추적 ID: T-P1-19 · I-02

구현자 요약: infra/nginx/nginx.conf · neodb/security-headers.conf · proxy-api.conf(HSTS 1년 · CSP · nosniff · Referrer-Policy · X-Request-Id 새로 만듦 · 들어온 값 버림), TLS 1.3/1.2 · 80→301 · SPA 대체 · /assets 긴 캐시 · .map 404, 로그인 속도 제한(10번 뒤 429 JSON · Retry-After), api 전체 초당 50 · 버스트 100(출처 IP별), 본문 상한 2m(업로드 자리 /api/v1/uploads/ 25m · 버퍼링 끔), SSE 버퍼링 끔 · 1h, /collab은 erd-collab:4320 resolve — 없으면 503 collab_unavailable. web.Dockerfile(nginx:1.30-alpine@sha256, 비루트 8443/8080, 읽기 전용) + 파일별 dockerignore. compose neodb-web(net-app 10.231.10.10 기본). api trust-proxy.ts — 기본 신뢰 안 함, NEODB_TRUST_PROXY가 web 주소를 따라감, main.ts 한 줄. 기동 점검 ⑩: 위조 XFF 무시(세션 · 감사 IP = nginx 주소), 접근 로그에 질의 · Authorization · 쿠키 · 비밀번호 0, 헤드리스 CSP 위반 0. G1 1730 통과.

조정자 답(지적하지 않음): collab upstream만 두고 compose에 collab 서비스 없음(지시서대로) · 업로드 라우트가 아직 없어 자리만 둠 · SSE 실제 60초 유지 미확인(경로 없음 — 후속) · api 요청 줄 로그 없음(후속) · Docker Desktop에서 NEODB_PERMS_CHECK=warn · 이미지 고위험 취약점(Q-8 — 보고만, 사람 결정 대기) · trust-proxy.ts를 main.ts에서 뗀 새 파일 · 파일별 dockerignore.

중점:
1. 신뢰 프록시: 기본값이 정말 ‘신뢰 안 함’인가, NEODB_TRUST_PROXY 해석(빈 값 · 여러 주소 · CIDR · 잘못된 값)이 넓게 열리지 않는가, api에 net-app 다른 컨테이너가 위조 XFF를 보내 IP를 속일 수 없는가(세션 · 감사 · 로그인 실패 잠금 · 속도 제한 기준 IP).
2. nginx: X-Forwarded-For · X-Real-IP · X-Request-Id · Host 처리(덮어쓰기 vs 덧붙이기), 머리글이 오류 응답(4xx · 5xx · 429 · 413 · 503)에도 붙는가(add_header always · location 상속 함정), CSP가 앱 실제 동작(웹소켓 collab · SSE · data: 아이콘)과 맞으면서 너무 넓지 않은가, 경로 정규화 · 경로 우회(/api/../, 인코딩)로 속도 제한 · 상한을 피할 수 있는가, 접근 로그에 비밀 값 · 개인정보.
3. 이미지 · compose: 비루트 · 읽기 전용 · 비밀 파일 권한 · 다이제스트 고정 · 빌드 문맥에 비밀 · .env · .git이 들어가지 않는가.
4. 시험이 모의 객체로 거짓 통과하지 않는가(설정 검사 함수가 실제 nginx 해석과 다를 위험) · 새 결함 · 범위 밖 파일 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 · docker 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP119-, 01부터), 보안 지적은 심각도 옆에 `· 보안`. outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
