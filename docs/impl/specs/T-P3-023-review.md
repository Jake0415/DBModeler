역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-023.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-092-p3-start.md(덧붙임 3), D-091(단언 약화 금지)
작업: T-P3-023 리뷰 — `git diff main...Jake0415/t-p3-023`(끝 커밋 b9494dd9). worktree t-p3-023. 결재 화면 FE + E2E g6b11 · g6b11-b.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **시험을 고친 곳이 근거 줄(목업)과 맞고 단언을 약하게 하지 않았는지**: #tm-abbr fill → toHaveValue(dictionary.html 172 · 649), 163 띠 숨김(approvals.html 679), 088 · 086 · 082 준비 데이터 바꿈이 시험 의도를 피해 간 것이 아닌지.
- **fixme 단독 8건**이 D-092 덧붙임 3에서 허락한 행(081 vA=vB · 131 · 132 · 114)뿐이고 다른 단언을 함께 덮지 않는지.
- **화면 고침**(ModelChecksTab · groupRows · CommentForm · footView noFinal)이 목업(approvals.html 462 ~ 468 · 566 ~ 591 · 732 · 767 ~ 777 · 904)과 같은지, 권한(approvalsComment · 자기 승인 거부 — 서버 거부 알림)과 숨김 · 흐리게 · 403 처리가 PERMS와 맞는지.
- 의견 쓰기(approvalsComment)가 공용 클라이언트를 쓰는지(행위자 헤더 — T-P3-003 대상).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3023-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
