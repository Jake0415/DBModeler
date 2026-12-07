역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-402b.md, docs/arch/01-backend-architecture-v1.md §13.1
작업: T-P2-402b 리뷰 — 범위 `main...d0319de`(worktree t-p2-402b, 브랜치 Jake0415/t-p2-402b; 기준은 merge-base)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 0007 마이그레이션: model.ydoc_updates · ydoc_checkpoints · item_changes · change_batches — PK · FK(버전 cascade, 묶음 · undone_by no action) · 검사 제약 · 색인이 §13.1(쓰기 주인 collab · seq 내구 저장 · 체크포인트 · 버전 확정까지 정리 안 함)과 맞는지, journal · snapshot(prevId = 0006)이 drizzle 규칙대로인지, 되돌리기 · 재실행 안전.
- 권한(GRANT): 덧붙이기 전용(neodb_app SELECT · INSERT, change_batches만 칸 4개 UPDATE), neodb_ro SELECT, PUBLIC · backup 없음 — 최소 권한인지.
- 도우미 appendYdocUpdates · seqConflict · latestCheckpoint · updatesAfter의 SQL 바인딩 · bytea 처리 · 정렬, domain 상수와 DB 검사 목록 일치.
- 범위: packages/db · packages/domain만.
## 이미 판정된 것(지적하지 말 것 — 조정자 수용)
- 지시서와 다른 4가지: change_batches UPDATE 칸 4개(created_ids · linked_rel_ids 포함) · item_changes.batch_id 외래 키 · change_batches.by not null · 체크포인트 seq 0 허용. user_id · by에 iam.users 외래 키 없음. 압축 · 30일 정리는 P6.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2402b-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
