역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-036-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-036-fix2.md, 결정 D-092 덧붙임 5(권한 없는 버튼 DOM 0)
작업: T-P3-036 재리뷰 2 — `git diff a5604881..e61d0723`(수정 2만). worktree t-p3-036. 목업 · 동작 목록 · UX 문서.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만. 04 ~ 06 → F-940 ~ F-942 — 다시 지적하지 않는다)
- TP3036-R1-01: standardize.html 192 — 공용 판정에서 추가된 엔터티 행도 T-HAVE 진단의 용어 ID가 entTermHave 조회 결과(용어 id)인지, 판정 · 적용 · 진단이 같은 조회를 쓰는지.
- TP3036-R1-02: model.html 315 · 2854(mkBtn) — 잠긴 사본에서 액션이 없으면 [확정 신청] · 잠금 버튼이 DOM에 0개인지(display none으로 숨긴 것 없음), 회수 · 작업 버전 열기 · 다음 작업 시작이 정해질 때만 생성되는지, 작업본의 역할별 생성(kim · park 1, jung · hyun · lee 0)과 담당 밖 모델러 흐리게 + 이유가 그대로인지.
- 동작 목록(BH-model-006 · 007 · 008 · BH-standardize-069)과 03-erd-editor 변경 기록이 맞는지. 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3036-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 끝에 E2E 기대가 바뀌는 BH id 목록. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
