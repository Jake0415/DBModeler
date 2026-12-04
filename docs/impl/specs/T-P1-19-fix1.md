역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 처음 지시서 docs/impl/specs/T-P1-19.md(main에 있음 — 이 worktree 브랜치에는 없으면 `git show origin/main:docs/impl/specs/T-P1-19.md`), 리뷰 지시서 `git show origin/main:docs/impl/specs/T-P1-19-review.md`, docs/arch/03-infrastructure-design-v1.md §4 · §8
작업: T-P1-19 수정 1 — 리뷰 높음 TP119-01 · 02(보안) + 함께 고칠 중간 TP119-03
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-19(브랜치 Jake0415/t-p1-19) · 직전 SHA 5cafef2. Docker · DB는 이 worktree 것만(개발 DB 컨테이너 neodb-dev-postgres는 그대로 둔다).
권한 영향: 없음.
추적 ID: TP119-01 ~ 03 · I-02

지적:
1. **TP119-01 높음 · 보안** — infra/nginx/nginx.conf:12. 429(limit_req) · 413(client_max_body_size) 등 nginx **오류 로그**에 원본 요청 줄(질의 문자열 포함)이 붙어, 질의 속 비밀 값이 stderr에 남을 수 있다(설계 03 §8, SECURITY.md §3.6). 점검 ⑩은 정상 응답에만 질의 표식을 넣어 이 경로를 못 봤다.
   - 요구: 오류 로그에 요청 줄 · 질의가 남지 않게(예: 해당 경고 수준을 끄는 `limit_req_log_level` · `error_log` 수준 조정, 또는 질의가 붙을 수 있는 오류 로그 줄 자체를 막는 설정 — nginx가 오류 로그 형식을 바꿀 수 없음을 고려해 고른 방법과 이유를 보고). 운영에 필요한 신호(제한 발생 사실)는 접근 로그(질의 없는 형식)의 상태 코드로 남는지 확인. 점검 ⑩에 413 · 429 · 그 밖 오류 응답을 **질의 표식과 함께** 보내고 stdout · stderr 모두에 표식 0을 확인하는 단계 추가.
2. **TP119-02 높음 · 보안** — nginx.conf:151. `rate=10r/m` + `burst=9 nodelay`는 처음 10회 뒤에도 약 6초마다 다시 허용 → 같은 60초 안에 10회를 넘겨 api에 닿는다(설계 03 §4 — 로그인 출처 IP당 분당 10회).
   - 요구: 출처 IP별 **어떤 60초 구간에서도 10회 상한**이 되게(nginx limit_req로 정확히 안 되면 설계 의도를 지키는 가장 가까운 설정 + 그 차이를 보고 — 예 rate를 낮추고 burst를 맞추는 방식의 실제 최대 허용 수 계산). 설계값을 바꿔야 하면 고치지 말고 ask. 점검 ⑩: 시간 경계(처음 10회 → 6 · 30 · 59초 뒤 시도 → 거절, 60초 지난 뒤 → 허용)를 검증 · 기존 ‘7초 후 성공 기대’ 판정을 고친다.
3. **TP119-03 중간(함께 고침, 회차 안 셈)** — nginx.conf:76 · compose.prod.yml:208 · prod-edge-lib.mjs:200. `NEODB_HTTPS_PORT`를 443이 아니게 해도 80→301이 443으로 간다 · 점검이 그것을 성공으로 판정.
   - 요구: 301 목적지에 실제 HTTPS 게시 포트를 반영(443이면 포트 생략) · 점검은 이동한 주소의 응답까지 확인.

후속으로 돌린 것(이번에 고치지 않음): TP119-04 중간 · 보안(점검 ⑩이 TLS 키를 0444로 — 운영 UID 101 · 0400 기동 · 권한 과다 탐지 미검증, Docker Desktop 한계 → F-221).

할 일 순서: 시험 먼저(RED 확인) → 고침(GREEN) → 자체 검사(typecheck · lint · vitest) → `node scripts/prod-compose-check.mjs --record`(⑩ 새 단계 포함) → trace:test → test:record(회차 `수정1`).
쓰기 범위: infra/* · scripts/* · apps/api/src/trust-proxy.ts · main.ts(바뀔 일 없으면 손대지 않음). 잠금 파일 바꾸지 않음.
완료 보고: 지적별 고친 곳(파일:줄) · 01 방법과 이유 · 02 실제 최대 허용 수(계산 + 실측) · RED/GREEN 증거 · 기동 점검 수 · G1 요약 · 커밋 SHA.
