역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-407f-fix5.md, 결정 docs/impl/decisions/D-056-p2-407f-identity-change-cache.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview4.md
작업: T-P2-407f 재리뷰 5(마지막) — 범위 `fc8d11a...d543ce8`(worktree t-p2-407f, 수정 5). **속도 규칙 1: R4-01 · R4-02가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. D-056 범위를 넘는 새 요구는 참고로만.
모델 · effort: gpt-6.2-sol · high
## 중점
- R4-01: 공유 시스템 목록 캐시에 쓰는 곳이 모두 putSystemInList를 거치는가(grep으로 빠진 곳 확인). 시작 때 epoch ≠ 완료 때 epoch이면 버리고 무효화만 하는가. cancelRefetch false가 새 계정 다시 읽기를 취소하지 않는가.
- R4-02: ImportExcelPage 판정 키에 정체 epoch가 들어가 같은 주소 계정 바뀜에서 새 조회가 끝날 때까지 열지 않는가.
- 회귀: 설정 › 시스템 저장 · 등록 · 정보 수정의 정상 경로(같은 계정)가 그대로 목록에 반영되는가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407f-R5-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
