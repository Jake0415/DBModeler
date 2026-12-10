역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-031-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-031-fix1.md, 결정 D-094 6 · 덧붙임 2
작업: T-P3-031 재리뷰 1 — `git diff 0fb81bd8..d8a83777`(수정 1만). worktree t-p3-031.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3031-01: dictionary-p3cov.spec.ts 140 BH-dictionary-003 — 공표 fixme로 바뀌었고 DA 보임 + 권한 없는 계정 숨김을 함께 정확히 단언하는지.
- TP3031-02: 478 BH-dictionary-215 — 사용 여부 셀 정확 단언(‘사용 중 11’ 불허), 사용처 목록 · ‘안 씀’ 필터는 493 별도 fixme로 나뉘어 실행 시험이 행 전체를 통과로 세지 않는지.
- TP3031-03: dictionary-p3cov-b.spec.ts 219 BH-approvals-174 — 해당 용어 영향 행 안의 경고 1건 · 전체 문구 · 일반 경고 없음.
- TP3031-04: 두 파일 워커 종료 훅이 복원 훅보다 먼저인지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3031-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
