역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 재리뷰 1 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F34-rereview1.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F34-fix2.md
작업: T-P2-G6F34 재리뷰 2 — `git diff caf80bd1..dc8bd5c4 -- apps/web`(수정 2 커밋만). worktree t-p2-g6f34.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1)
- R1-01: drafts.ts 초안에 dupWhy 저장 · draftBasket 불러오기(RequestPanel 723), 글 칸 목록 DRAFT_TEXTS를 redoArchives 비교와 같이 쓰는지 — 사용자 입력 칸이 초안 · 비교 어느 쪽에서도 빠지지 않는지.
- R1-02: checkPort 반려 표시 뒤 POST 재검사에 용어 · 엔터티 용어 변경의 지금 도메인(dictionaryGetItem relations.domain)을 실어 원본 + 바뀐 칸으로 보내는지, 못 읽으면 ‘검사 제외’(옛 통과 지움 — 통과로 남지 않음), 설명만 바꾼 용어가 ‘도메인이 비어 있음’으로 막히지 않는지. 상세 조회가 권한 · 요청 수 면에서 문제(항목마다 조회 폭주 등)가 없는지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F34-R2-. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
