역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F06-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F06-fix1.md(조정자 판정 — 01 ~ 08 고침, 09 ~ 11 넘김(F-739))
작업: T-P2-G6F06 재리뷰 1 — 수정 커밋 `3d7259df`만 본다(`git show 3d7259df`). worktree t-p2-g6f06.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 ~ 08이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). 09 ~ 11은 다시 적지 않는다.
## 중점
- 01: 계약 edited[]에 엔터티 id가 없어 ‘서버 항목 하나 = 행 하나(key = itemId)’로 바꿈(지시서가 허용한 대안). 고른 행의 항목만 alsoRemove로 가는지, 다른 항목이 섞이는 길이 남았는지. 엔터티 단위 묶기는 계약 몫(F-742 — 지적하지 않음).
- 02: 선택이 바뀌면 바로 실행 막음 · 늦은 옛 계획 버림(요청 순번) · 마지막 계획 기준 실행, 막힘이 풀리지 않는 길(계획 요청 실패 때).
- 03 · 04 · 05 · 06 · 08: 지시서 표의 방향대로인지, 403 · 404 구분, 열람 판정 대기 중 데이터 숨김이 정상 경로(볼 수 있음)에서 표를 늘 비우는 회귀가 없는지.
- 07: 작업자 보고 — 지금 UI에서는 생기지 않는 경로라 방어용으로 고침(RED 없음). 그 판단이 맞는지(실제로 생기는 경로가 있으면 근거).
- 조정자가 아는 것(지적하지 않음): 타입 검사 46건(범위 밖 시험 고정값 ModelVersion.work — main에서는 고쳐져 있음) · E2E 043 · 048 확정 신청 500(환경) · E2E 078 행 이름(01 결정 결과, F-742).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F06-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
