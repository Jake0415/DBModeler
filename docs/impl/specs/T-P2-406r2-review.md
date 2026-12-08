역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406r2.md, 재리뷰 원문 docs/impl/reviews/T-P2-406r-rereview5.md(R5-01), 결정 docs/impl/decisions/D-059-p2-406r-after-fix5.md · D-051 · D-053(있으면 docs/impl/decisions/D-05*)
작업: T-P2-406r2 리뷰 — 범위 `6a42e83...e46cacf`(worktree t-p2-406r2, 브랜치 Jake0415/t-p2-406r2). FE: F-611(R5-01) 고침 + 작업본 기록 포트를 406kb 실제 API(`/api/v1/areas/{areaId}/versions/{ver}/checkpoints…`)로 연결.
모델 · effort: gpt-6.2-sol · high
## 중점
- R5-01: 사본 삭제 중(dropping>0) 순변경 0 + 미확인 편집으로 닫을 때 보조 사본이 반드시 남는지 · droppedBase를 삭제 뒤에도 기준본으로 쓰는 것(작업자 결정 1)이 covered · 이동 판정을 깨지 않는지 · 쓰기 순서(삭제 뒤).
- 실제 포트(apiCheckpointPort): api-client 호출 · 오류 코드(409 RESTORE_PLAN_CHANGED · CONFLICT_FROZEN · CONFLICT_DUPLICATE · 403 · 404) 처리가 계약 조각과 같은지 · 페이지(100 × 최대 10) · main.tsx 설치 · 포트 없으면 탭 숨김(D-051) 유지.
- 비교를 model-doc checkpointDiff · checkpointPick · defaultPick으로 바꾼 것(작업자 결정 2 — D-053 ③ 서버와 같은 함수)이 맞는지, 화면 선택과 보내는 요청이 어긋나지 않는지.
- 권한: BH-523 결재 중 · 확정본에서 되돌리기 흐리게 + 이유(작업자 결정 4: 숨김 → 흐리게, 목업 cp-why 근거 확인) · model.view만 조회 · 403 문구.
- 시험 강도: R5-01 순서 시험 · 포트 단위 시험이 실제 계약 모양을 단언하는지 · E2E model-history.spec.ts 2건이 실제 API 경로를 지나는지. 숨은 skip.
- 조정자 결정(지적하지 않음): D-059 수정 5까지의 판정 · F-611 처리 방식(지시서대로).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r2-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
