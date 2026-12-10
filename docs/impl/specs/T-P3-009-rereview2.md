역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-009-review.md(리뷰 1 · 재리뷰 1과 조정자 판정), 수정 2 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-009-fix2.md, 목업 docs/ux/mockups/dictionary.html(540 ~ 541 · 625 · 644 · 656) · assets/app.js(1104), 결정 D-073
작업: T-P3-009 재리뷰 2 — `git diff c16c11f2..94a73ca9`(수정 2만). worktree t-p3-009.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- TP3009-R1-01 ~ 04가 고쳐졌는지(각각 고쳐짐 / 남음): 01 대상 시스템 항목(단건 · 같은 값 일괄, scope · targetSystem D-073), 02 groupId 갱신(replaceChg · withGid), 03 취소 뒤 늦은 응답 무시, 04 이름 바뀌면 자동 약어 즉시 무효화.
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. 06 · 07은 이미 followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3009-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
