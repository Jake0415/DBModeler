역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 이전 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F35-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F35-fix1.md
작업: T-P2-G6F35 재리뷰 1 — `git diff f83bc4d8..6f84db42`(수정 1 커밋만 — main 병합 f83bc4d8 위). worktree t-p2-g6f35.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1)
- 이전 지적 TPG6F35-01 ~ 04 · 06이 고쳐졌는지 + 고친 부분만:
  - 01: g6b01 547 fixme 제목 태그가 [BH-import-015][BH-import-022]뿐이고 둘 다 assign.json P5인지, BH-model-041은 메뉴 이동 시험에만.
  - 02: 063이 앞 시험에 기대지 않고 스스로 v2 작업본을 준비(화면 · DB 직접 insert 없음)하고 목업 app.js 706 · 713 규칙대로 단언하는지.
  - 03: confirmRules blockOnlyEnded — 막음이 모두 ‘끝난 연결 신청에서 온 attrStd’일 때만 반려 · 회수 안내(덧붙임 12), dupCol · attrRule 섞이면 모델 검증 안내 우선. 단위 시험이 섞인 경우를 덮는지.
  - 04: baseCompare comparableSnapshot(meta.origin · legacy 본문 · 배열 형식)과 ConfirmButton 읽기 실패 토스트(목업 model.html 2811). 정상 확정 사본이 잘못 걸러지지 않는지(새 형식 사본의 meta.origin 값이 실제로 ‘submit’인지 API · 마이그레이션 근거 확인).
  - 06: model-g6b04 종료 훅 finally 순서(worker 종료가 다른 정리 실패와 무관).
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups’로 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F35-R1-. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
