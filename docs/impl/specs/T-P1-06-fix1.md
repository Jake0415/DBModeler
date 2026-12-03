역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P1-06.md · T-P1-06-resume.md
작업: T-P1-06 수정 1 — 커서 값 검증 · 기간 날짜 경계 · 검색 정규화(목업과 같게) · 큰 id · NUL
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 위)   회차: 수정 1
범위(쓰기 허용 경로): apps/api/src/audit/** · apps/api/test/**(audit 관련) · apps/api/openapi/openapi.json · packages/api-client/src/generated/**(api:generate 결과만) · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-06 · 브랜치 Jake0415/t-p1-06 · 직전 검토 SHA b8598dd. **먼저 `git merge origin/main`**(T-P1-F083 병합 — trace:test가 통합 시험도 돌림, Docker 필요). npm install · 마이그레이션 금지.
권한 영향: 있음 — audit.view(바뀌지 않음, 감리 좁은 범위 유지)
추적 ID: R-15

앞 회차(리뷰 — 막는 지적, 조정자 판정):
- [TP106-01] 높음(범위 좁혀 채택) · query.ts:62 — 커서가 형식만 확인해 연도 0 같은 값이 PostgreSQL 시각 변환까지 가서 500이 될 수 있고, 다른 필터 · 기간에서 얻은 커서도 받는다. 고칠 것: ① 커서 안 at은 PostgreSQL timestamptz 범위 안 · 유한 · 서버 시각 + 허용 오차 이하만, id는 1 이상 PostgreSQL bigint 범위(문자열로 다루기) — 아니면 400 VALIDATION_MALFORMED(field cursor) ② 커서에 필터 지문(period · kind · q 정규화 값의 해시 — 사용자 id는 넣지 않아도 됨)을 넣고 요청 필터와 다르면 400. **서명(HMAC)은 요구하지 않는다** — 범위(감리 등)는 서버가 질의마다 걸기 때문에 위치 위조로 범위 밖이 보이지 않는다(그 사실을 시험 하나로 고정: 감리가 범위 밖 행의 at · id로 만든 커서를 보내도 범위 밖 행 0 · counts 같음).
- [TP106-02] 높음(채택) · query.ts:109 · audit.html:76 — 목업은 **날짜 단위** 경계(`since()` = 오늘에서 N일 전 날짜, 그날 0시부터 포함). API는 서버 시각의 시 · 분을 유지해 경계일 일부를 older로 보낸다. 고칠 것: 기간 하한 = **한국 시간(Asia/Seoul) 기준 (오늘 − N일)의 0시** — 목업 `toISOString()`의 UTC는 목업 장치로 본다(조정자 판단, 상수 한 곳 + 근거 주석, 설정값으로 빼는 것은 후속). **전체 기간 · 모든 기간에서 상한(서버 시각 + 5분 뒤 기록 제외)을 없앤다** — 감사 기록은 시각이 이상해도 숨기지 않는다(미래 시각 행은 그대로 맨 위에 보임). 경계 시험: 경계일 00:00:00 · 23:59:59 KST · 그 전날 23:59:59 · UTC 날짜와 KST 날짜가 다른 시각(예: 15:30 UTC) · 미래 시각 행.
- [TP106-03] 높음(채택) · audit-log.service.ts:66 · app.js:3870 — 목업 `normQ`(NFC · 전각 ！-～ → 반각 · 전각 공백 → 공백 · 소문자 · trim)를 검색어에만 쓰고 DB 칸에는 소문자 · ASCII 공백 제거만. 고칠 것: **검색어와 대상 칸에 같은 정규화** — SQL 쪽은 `normalize(…, NFC)` · `translate`(전각 → 반각 94자 · U+3000 → 공백) · `lower` · 공백 처리 규칙을 검색어와 똑같이(한 함수에서 SQL 조각과 JS 정규화를 함께 만들어 어긋나지 않게). 시험: 전각 영숫자 · 분해형 한글(NFD) · 전각 공백 · 탭이 든 기록이 반각 · 조합형 검색어로 찾아짐, 반대도.
- 함께 고침(중간이지만 같은 파일 · 500 경로): [TP106-04] audit-log.service.ts:110 · query.ts:60 — bigint id를 number로 읽어 2^53 넘으면 응답 id · 커서가 달라짐 → DB에서 id를 문자열로 읽고 커서도 문자열 bigint(19자리 허용, 범위 검사). [TP106-05] query.ts:93 — NUL(U+0000)이 든 q가 PostgreSQL에서 500 → 400 VALIDATION_MALFORMED(field q). 제어 문자 처리 규칙을 한 줄로 보고.

완료 기준:
- 회귀 시험 RED → GREEN(위 사례 모두 — 단위 + 통합) · `npm test` · `npm run test:integration` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- EXPLAIN 시험이 정규화 · 기간 하한 변경 뒤에도 파티션 가지치기(30일 = 2)를 유지
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0
- G1 요약: origin/main 합친 뒤 깨끗한 트리 `npm run trace:test`(통합 포함) → `npm run test:record -- --task T-P1-06 --gate G1 --round 1 --model "claude-opus-5-5 · xhigh"` → 요약 두 파일 커밋
금지: 범위 밖 파일 · npm install · package.json · lock · 마이그레이션 · packages/*(생성물 제외) · 목업 · apps/api/src/auth/** · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`. 사용 한도에 걸리면 WIP 커밋 + 남은 일 목록.
Placement: this machine (local), the user named it.
