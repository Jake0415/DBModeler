역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F25-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F25-fix2.md, 결정 D-088(docs/impl/decisions/D-088-p2-g6f25-undo-entity-name.md)
작업: T-P2-G6F25 재리뷰 2 — 수정 커밋 `8448e900`만 본다(`git show 8448e900`). worktree t-p2-g6f25.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R1-02가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). R1-06(F-774)은 다시 적지 않는다.
- apps/api/test/openapi.test.ts의 operation 수 73 실패는 이 브랜치가 main 이전 기준이라 생긴 것(main은 74) — 지적하지 않는다.
## 중점
- 계약 조각 · 대조 사본 · 생성물의 entityName이 선택 칸으로 일치하는지(옛 응답 통과).
- BE가 속성 행에 ‘그 엔터티의 지금 이름’을 채우는 근거 · 엔터티가 이미 지워진 경우.
- FE editedGroups의 우선순위(entityName > 같은 id 엔터티 행 이름 > 원래 이름)가 이름 접두 추측 없이 행을 묶는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F25-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
