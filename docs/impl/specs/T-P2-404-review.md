역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-404.md, 결정 docs/impl/decisions/D-033-final-model-toggle-immediate.md
작업: T-P2-404 리뷰 — 범위 `3da6722...c44a101`(worktree t-p2-404, apps/api/src/catalog/* 구현 · 시험). cb20f8b · 3da6722(껍데기 · 생성물)는 main에 이미 병합 — 그 범위는 보지 않되 구현이 계약 조각(catalog.openapi.json)과 맞는지는 본다.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 권한: 가드(@Can) + 서비스 재검사(denyCodeOf · lookupDenyCode) — settings(시스템 등록 · 수정) · area.create(모델러 · DA · Admin, 담당 시스템 범위) · area.info(모델러 · Admin) · type.map(DA) · model.view(조회 범위). 범위 밖 403 FORBIDDEN_SCOPE vs 404 구분이 존재 노출을 막는지, 목록에서 범위 밖이 빠지는지.
- 동시성: rev / If-Match 409 CONFLICT_STALE_REVISION, 바뀐 칸만 갱신(다른 칸 덮어쓰기 없음), 이름 · 코드 고유 제약 409, 감사가 같은 트랜잭션에 before/after와 함께 남는지.
- SQL 안전성(매개변수), cursor(base64url 마지막 키) 위변조 · 경계, Intl.Collator('ko') 앱 정렬 뒤 자르기가 쪽 경계에서 빠지거나 겹치지 않는지.
- 타입 매핑 PUT(보낸 축약명만 · 모르는 축약명 400), 명명 템플릿 판 id 규칙, 명명 미리보기 입력 검사.
- 작업자가 '계약과 다르게 한 것'으로 적은 결정(형식 틀린 경로 값 → 없는 대상 판정, Idempotency-Key 저장 안 함 등)이 보안 · 계약상 문제인지 판단.
- D-033 되돌리기 플래그 미구현(계약에 CONFLICT_STATE 없음)은 지적하지 않는다(followups).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/catalog`).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2404-). outcome: 막는 실패 0이면 succeeded. 보고 전송
