역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-601-fix2.md
작업: T-P2-601 재리뷰 2 — 커밋 6700741(worktree t-p2-601). 변경 보기: `git diff 6700741~1 6700741`(앞의 origin/main 병합 커밋은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 재리뷰 1 막는 지적 2건이 고쳐졌는지만: R1-01 0009의 모든 area::uuid가 CASE WHEN 형식 검사 안(형식 불일치 문서는 snapshot_legacy로) · R1-02 snapshot 조회 인자 snapshotId + hash만일 때 선택 순서(열람 가능 중 결재 중 > 확정 > 최근) + 열람 판정 = 그 사본에 연결된 결재 문서, 항목 조회 설명.
- 선택 10(NOTIFY at 보정 값 거름)도 보았으면 참고로.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 정상 UUID area 문서가 연결되지 않는지, snapshotId · hash 조합 규칙이 정상 조회를 막는지 등)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright · DB 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2601-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
