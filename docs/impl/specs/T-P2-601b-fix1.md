# T-P2-601b 수정 1 (리뷰 sol medium: 치명 0 · 높음 2 · 중간 1 · 낮음 1)

같은 worktree t-p2-601b · 같은 브랜치에서 고친다. 모델 claude-opus-5-5 · medium.

## 막는 실패(고칠 것)
- **TP2601b-01 높음**: modelVersionsGetSnapshot · approvalsListSnapshotItems 설명이 반려 · 회수(그리고 결재 중) 사본의 열람자를 신청자 · 결재선으로 좁혀 적었다. 실제 열람 판정(apps/api의 `canUserSeeDoc` — 신청자 · 결재선 · 문서를 열람할 수 있는 참조자 · `appr.viewall` 권한자)과 같게 고친다. 판정 함수를 읽고 그 조건을 그대로 문장으로 옮긴다(새 조건을 만들지 않는다). 시험 단언도 맞춘다.
- **TP2601b-02 높음**: exportsCreate 409 설명에 그 operation의 `x-errors`에 없는 `CONFLICT_STALE_REVISION`이 있다 — 설명에서 뺀다. DDL 내려받기(outputsDownloadDdl)의 ‘사본 상태가 바뀜’ 예시 오류 코드는 그 operation의 `x-errors`와 서버 오류 코드 목록을 확인해 실제로 내는 코드로 맞춘다(리뷰 제안: CONFLICT_STATE → CONFLICT_STALE_REVISION — x-errors에 있는지 확인하고, 없으면 x-errors에 있는 코드 중 맞는 것을 쓴다). 설명 · 예시 · x-errors가 서로 맞는지 확인하는 시험을 하나 둔다.

## 같이 고쳐도 되는 것(같은 파일 · 한 줄)
- TP2601b-03 중간: F-450 시험 제목에 `[F-450][TP2601-R2-02]`.
- TP2601b-04 낮음: `EXPORT_QUEUE_CHANNEL` 주석 — ‘queued 행을 넣은 트랜잭션 안에서 pg_notify(커밋될 때 전달됨 — 롤백되면 알림도 없음)’로 분명히 적는다.

## 검사(수정 회차 = 실패했던 시험 + 고친 범위)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client packages/domain` · `npm run api:check`. 명령마다 통과 · 실패 · 건너뜀 수.
- 커밋 메시지: 기존 형식 + 모델 · 회차(수정 1) · 리뷰 결과. 끝나면 worker_done.
