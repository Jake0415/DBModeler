역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-601.md, 결정 docs/impl/decisions/D-040-p2-601-freeze-snapshot.md
작업: T-P2-601 리뷰 — 범위 `bda81c9...4696013`(worktree t-p2-601, 브랜치 Jake0415/t-p2-601)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 마이그레이션 0009_snapshots_exports.sql: 데이터를 지우는 변경 없음 · 제약 구멍(NULL로 CHECK 통과 등) · model_versions 고정 칸 6개 일관 · (state = edit) ⇔ snapshot_id 없음 · 상호 외래 키 순서(마이그레이션이 기존 데이터 — review · confirmed 버전 행 · model 결재 문서 — 에서 실패하지 않는지: 기존 행이 있으면 어떻게 되는지) · snapshots 불변 트리거(UPDATE · DELETE · TRUNCATE) · outputs.exports 상태 전이 트리거 · 역할 권한(GRANT — 앱 SELECT · INSERT만, 읽기 전용).
- 해시(packages/rules/src/snapshot-hash.ts): submissionOf가 결정적인지(키 정렬 · 순서 · NFC · -0 · NaN), del 항목 · 끊긴 관계 제외, 같은 내용이면 같은 해시 · 다른 내용이면 다른 해시, 골든 값. sha256 순수 JS 구현이 node:crypto와 같은 값인지(긴 입력 · 유니코드).
- domain model-snapshot.ts · 오류 코드 CONFLICT_FROZEN(409) · VALIDATION_MODEL_CHECK(422) · 문구가 오류 문구 규칙(‘…하지 않았습니다. 이유. 할 일’)과 맞는지 · NOTIFY 내용 8000바이트 · 틀린 모양 null.
- 계약 조각 model-versions.openapi.json: operation 4개의 x-perm(model.view · model.submit)이 packages/rules PERMS와 맞는지, submit Idempotency-Key · 409/422 detail 모양, 열람 범위(결재 중 사본은 신청자 · 결재선만 — §13.2) · approvals snapshot/items 404 숨김.
- D-040 ①~⑤와 어긋나는지.
- 작업자가 스스로 정한 것 1 ~ 11은 조정자가 채택했다 — 틀린 근거가 있으면만 지적(특히 2 해시 범위: 메타 · imp 제외, 보기 좌표 · 메모 포함 / 3 body = toSnapshot 전체, hash = submissionOf(body)).
- 이미 넘긴 것(지적하지 않음): 스냅샷 · 산출물 기록이 영역 영구 삭제를 막음(P6) · 701 조각 예시 snapshotHash 짧은 꼴(702 · 703) · 생성물(openapi.json · src/generated) 미갱신(602가 구현 후) · worktree api:check CLI가 main dist를 읽는 것(F-397).
- 범위: packages/db · packages/domain · packages/rules · packages/api-client 조각.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2601-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
