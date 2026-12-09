역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12-fix1.md
작업: T-P2-G6F12 재리뷰 1 — 범위 `0f9f969...a1919a3`(worktree t-p2-g6f12). 수정 1이 TPG6F12-01 · 02 · 03(높음)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 3건이 고쳐졌는지 건마다 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다.
- 중간 04 · 05 · 낮음 06은 followups(F-684)로 보냈으니 다시 적지 않는다.
## 중점
- 01: WorkAreaFields.tables 설명이 ‘호출자가 열람할 수 있는 모델 기준’(결재 중 제출 사본은 신청자 · 결재선만, 그 밖은 마지막 확정본 · 없으면 0)을 빈틈 없이 적는지.
- 02: 제약 model_versions_work_ck — work_st가 NULL인데 rev · 시각 · 완료 칸이 있는 모든 조합이 거절되는지(NULL 3값 논리로 다시 따져 본다), SQL · schema-catalog.ts · 0017 스냅숏 · _journal이 서로 같은지, 기존 행(칸이 모두 기본값)이 통과하는지, 되돌리기 SQL.
- 03: workTouch(prev, { state, archived, deleted }, ctx)가 canSetWork와 같은 판정을 쓰는지 · 서명 변경으로 깨지는 호출부가 범위 안에 남지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F12-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
