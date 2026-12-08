역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406kb.md · T-P2-406k.md(‘공통 설계’ · § 406kb · 조정자 결정 D-053), 406k 리뷰 docs/impl/reviews/T-P2-406k-review.md · T-P2-406k-rereview1.md, docs/arch/01-backend-architecture-v1.md §13.1
작업: T-P2-406kb 리뷰 — 범위 `a639e92...074ea6e`(worktree t-p2-406kb, 브랜치 Jake0415/t-p2-406kb). BE L3: 작업본 시점 목록 · 조회 · 변경자 · 되돌리기 API(→ collab 묶음 RPC, 지금은 가짜 포트) · 감사 · 생성물.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 권한: 가드 + 서비스 재검사, model.view(보기 3종) · model.edit(되돌리기), 범위 밖 403 FORBIDDEN_SCOPE, 역할 없음 403 FORBIDDEN(collab 호출 0), 존재 숨김 404. PERMS · rules와 같은지.
- 되돌리기 흐름: API 선판정(결재 중 · 확정본 · 고정 중) → collab 묶음 → 실패 대응 표(plan_changed · locked · confirmed · revoked · forbidden · not_found · audit_failed) → 결과 불명(시간 초과 · 503 · 모양 틀림)에서 request_key로 DB 확인 → replayed true / 503. 같은 Idempotency-Key 재요청은 공용 인터셉터. 이중 적용 · 거짓 성공 경로가 없는지.
- 변경자(changes): fromSeq 규칙(confirmed = 0, 406k 수정 1) · toSeq를 변경 행보다 먼저 읽기 · user_id null 제외. 목록 커서(keyset) 안정성 · stats null 행 계산(F-577).
- 계약: 조각 4 operation과 구현 · 생성물 일치(api:check), 감사 act · why 문구.
- 시험 강도: 통합 19건이 DB(감사 · item_changes · change_batches)를 단언하는지. 숨은 skip · 통과만 하는 시험 없음. TDD가 대부분 구현 뒤 작성된 점은 보고만.
- 조정자 결정(지적하지 않음): 실제 collab 통합 · BatchKind 단언 제거 · applied를 collab 값으로는 406kc 병합 뒤 별도 회차. stats 계산을 apps/api 로컬 함수로 둠(406kc 뒤 교체). 조각 IdempotencyKeyConflict · ModelVersionState 설명 차이 · F-577 조각 설명은 계약 담당 후속.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406kb-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
