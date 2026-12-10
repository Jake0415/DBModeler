역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-017-review.md, 수정 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-017-fix2.md, D-091(단언 약화 금지)
재리뷰 1 요약: TP3017-R1-01 높음 — ConfirmPanel.tsx:72 · 320 · 354 신청 조회 중 · 5xx 실패 때 ‘0 / 없음’ 표시(목업 model.html 513 ~ 517 · BH-model-351). TP3017-R1-02 높음 — ModelPage.tsx:1425 물리 배치에서 보이는 대상도 phys 좌표가 없으면 전체 보기로 전환(model.html:1651은 보기 밖일 때만).
작업: T-P3-017 재리뷰 2 — `git diff c369b665..939021ca`(수정 2만). worktree t-p3-017.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3017-R1-01: ConfirmPanel.tsx 66 ~ 89 · 329 · 360 ~ 374 — 404 · 403만 null(수정 1 규칙 유지), 그 밖 실패는 오류, 조회 중 · 실패이고 성공 0건이면 건수 ‘—’, ‘없음’은 정말 없을 때만, #cf-req-state 문구가 목업 표현과 어긋나지 않는지. 새 시험(조회 중 · 500)이 실제로 잡는지.
- TP3017-R1-02: viewModel.ts drawnItems · ModelPage.tsx 368 shown · 1425 inView — 물리 배치는 모든 엔터티를 그린다는 기존 동작이 그대로인지, 논리 배치 · 영역 필터에서 판정이 바뀌지 않는지. 새 시험 drawnItems가 잡는지.
- 작업자 보고: model-g6b06 BH-model-391(트리에서 고른 속성 유지) 실패가 이전 커밋에서도 같다고 함 — 이번 변경과 무관한지 한 줄.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3017-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
