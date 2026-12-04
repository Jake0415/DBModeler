역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 수정 1 지시서 docs/impl/specs/T-P1-11c-fix1.md, 재리뷰 1 지시서 docs/impl/specs/T-P1-11c-rereview1.md
작업: T-P1-11c 수정 2 — 재리뷰 1 높음 TP111C-08 ~ 11
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
이어받기: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 직전 SHA 3dfd185. DB는 이 worktree 것만.
권한 영향: 없음.
추적 ID: TP111C-08 ~ 11 · F-078 · F-069 · TP111C-S01

재리뷰 1 판정: 01 일부 · 02 일부 · 03 해결 · S01 일부 · 04 일부 · 06 해결.

지적:
1. **TP111C-08 높음** — scripts/trace-lib.mjs:311 (01 이어서). 제목을 변수로 받은 `skip` · `fixme` 선언이 대조 전에 빠진다. Unicode · 16진 이스케이프가 든 정적 제목은 Playwright가 기록한 제목과 다르게 해석될 수 있다.
   - 요구: 동적(정적으로 제목을 못 정하는) 비통과 선언은 **호출 위치(파일 · 줄 · 열)로** 대조한다 — 빠뜨리지 않는다. 정적 제목은 이스케이프를 푼 실제 JS 문자열 값으로 비교(소스 문자열 그대로 비교 금지). 대조할 수 없으면 ‘실행 사실 없음’(정적 보조 판정)으로 — 안전한 쪽으로 떨어진다. 시험: 변수 제목 skip · fixme / \u · \x 이스케이프 제목 / 템플릿 문자열.
2. **TP111C-09 높음** — scripts/allure-trace-lib.mjs:35 (02 이어서). 관문이 첨부 파일명 규칙을 결과 · 전역 JSON 규칙보다 먼저 적용 → 둘 다 해당하는 파일은 Allure가 읽어도 검사에서 빠진다. 그 밖의 파일을 본문 문자열로 검사해 환경 메모 속 MIME 언급에 거짓 실패하고, JSON 이스케이프를 풀어야 보이는 MIME 값은 놓친다.
   - 요구: 설치된 Allure 3.33 읽개의 **분류 순서 그대로** 파일을 분류하고, 형식마다 파싱한 첨부 MIME 필드(type · contentType 등)를 본다(본문 문자열 검색 금지). 파싱 못 하는 Allure 읽기 대상 파일은 실패로(안전한 쪽). 시험: 두 규칙에 다 해당하는 이름 / 환경 메모에 MIME 글 / \u 이스케이프된 MIME.
3. **TP111C-10 높음** — scripts/test-record-lib.mjs:513 (S01 이어서). 자산 태그 속성 순서가 바뀌는 등 추출에 실패하면 빈 스크립트 목록 → 게시 관문이 ‘외부 링크 0’으로 통과.
   - 요구: 한 파일 보고서의 필수 자산(묻힌 앱 스크립트)을 찾고 **풀었음을 확인한 뒤에만** 게시 — 못 찾거나 못 풀면 게시하지 않고 실패(판이 바뀌면 실패). 시험: 속성 순서 바뀜 · 자산 없음 · 깨진 base64/gzip → 게시 안 함.
4. **TP111C-11 높음** — scripts/e2e-db-reset-lib.mjs:88 (04 이어서). 59바이트 worktree DB 이름에 `_tpl_new`를 붙이면 PostgreSQL 63바이트 식별자 한도에서 잘려 기존 `_tpl`과 같아진다 → 첫 임시 DB 삭제가 기존 TEMPLATE을 지울 수 있다(worktree-env.ps1:284 이름 규칙).
   - 요구: 첫 변경 전에 대상 · TEMPLATE · 임시 이름을 **바이트 길이 63 기준으로** 계산해 셋이 서로 다름을 검사(다르지 않거나 63바이트를 넘으면 종료 2 · 아무것도 안 바꿈 — 또는 63바이트 안에 드는 짧은 임시 이름 규칙). 시험: 최대 길이 worktree 이름(worktree-env.ps1 규칙으로 만든 가장 긴 이름) · 한글 등 다바이트 없음 확인.

할 일 순서: 시험 먼저(RED 확인) → 고침(GREEN) → 자체 검사(typecheck · lint · vitest) → trace:test → test:report(외부 주소 0) → test:record(회차 `수정2`).
쓰기 범위: 루트 scripts/*. package.json · 잠금 파일 · playwright.config.ts는 바꾸지 않는다(필요하면 보고).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · G1 요약(통과 · 실패 · 건너뜀 · 미실행) · 커밋 SHA.
