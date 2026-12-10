역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-019-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-019-fix1.md, 결정 D-074 · D-084 §①
작업: T-P3-019 재리뷰 1 — `git diff fdae2966..dc7e80f3`(수정 1만). worktree t-p3-019. 목업 · UX 문서 · 동작 목록.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- 이전 지적 TP3019-01 ~ 05 · 09 각각 고쳐졌는지(인라인 주석 · 통합 보기 재측정 · 엔터티 준수 판정이 rules compliance.ts 의미(연결 id · reqDoc)와 같은지 · 미준수 이동 대상 · 공통 범위 검사 scope · 모델 범위 밖 영역 = 첫 영역 + 안내(D-084 ①) · approvals 동작 목록 v1 문구).
- 수정이 새로 넣은 것: entTermLink · entTermSeedLink(시드 사전 기준 연결)가 다른 화면(홈 · 시스템 · 산출물 · 표준 맞추기 · 용어 마법사) 배지 값을 뜻하지 않게 바꾸지 않는지, add()의 지역 변수 고침.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖의 새 지적은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3019-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 끝에 E2E 기대가 바뀌는 BH id 목록. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded.
