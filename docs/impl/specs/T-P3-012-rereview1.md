역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-012-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-012-fix1.md
작업: T-P3-012 재리뷰 1 — `git diff bfa09e98..29fcac19`(수정 1 커밋 2826d9a8 + 덧붙임 29fcac19만). worktree t-p3-012.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- 이전 지적 TP3012-01(치명) · 02 · 03 · 04(높음) · 07 각각 고쳐졌는지: 참조 사본 갱신에 섞은 칸 고침이 모두 ref-modified로 막히는지(우회 칸 남음 없음), FK 만들기 적용 직전 대조(종류 · 양 끝 · 부모 PK), 보기 ord · 엔터티 seq 스냅샷 왕복 · 옛 문서 해시 호환, 체크포인트 cls · sig 적용과 제거, 상속 키 조회 제거.
- 덧붙임(엔터티 seq): checkpoint-restore 비교에서 seq를 뺀 판단이 맞는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖의 새 지적은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3012-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded.
