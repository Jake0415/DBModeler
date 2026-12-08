역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406k-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-406k-review.md, 지시서 docs/impl/specs/T-P2-406k.md(406kb 절 ‘결과 불명 → request_key’ 경로)
작업: T-P2-406k 재리뷰 1 — 범위 `2e9e365...26d500d`(worktree t-p2-406k, 수정 1). **속도 규칙 1: TP2406k-01 ~ 03이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01: keys minItems 0 · maxItems 20000, domain checkCheckpointRestoreBody가 all = keys 무시 · pick 빈 목록 = VALIDATION_REQUIRED_SELECT · 상한 초과 처리를 하고 시험이 세 경우를 단언하는가.
- 02: confirmed 변경자 fromSeq = 0(domain checkpointChangesFromSeq · 조각 설명 · 예시 — 이전 확정본 400 > 작업본 20 사례).
- 03: 같은 Idempotency-Key 재요청 = 공용 인터셉터가 첫 응답 그대로, `replayed: true` = request_key(사람:Idempotency-Key 해시)로 이미 커밋된 묶음을 DB에서 찾은 경우(결과 불명 복구). 이 정의가 지시서 406kb · 05-api-contract §1과 모순 없는지.
- 조정자 결정(지적하지 않음): 03을 판정 문구(다른 Idempotency-Key)와 다르게 정한 것 — request_key 정의상 작업자 해석을 채택. F-577 · F-578.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406k-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
