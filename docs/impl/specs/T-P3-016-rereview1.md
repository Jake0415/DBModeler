역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-016-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-016-fix1.md, D-091(단언 약화 금지)
작업: T-P3-016 재리뷰 1 — `git diff 5a677346..7af6dd91`(수정 1만). worktree t-p3-016.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3016-01: model-versions.service.ts 470 ~ 476 제출 잠금 순서(시스템 FOR SHARE → 버전 FOR UPDATE → 권고 잠금)가 가져오기 writeTx · collab batch/tx.ts · upload · catalog의 시스템 → 영역/버전 순과 같은지, 버전 → 시스템 순 호출자가 정말 없는지. 새 시험 [TP3016-01][F-746](pg_locks 대기 · deadlocks 불변)이 실제 교착 경로를 재현하는지, F-746 시험의 끼어들기 지점 이동이 원래 단언을 약하게 하지 않았는지. 시스템 FOR SHARE를 먼저 잡아 생기는 새 대기(시스템 쓰기와 제출 사이)가 기존 동작을 바꾸지 않는지.
- TP3016-02: model-imports.service.ts 537 ~ 541 영역째 취소 감사 after.result(areaDeleted 포함) · 591 ~ 595 undoneResult 복원 — 멱등 키 행 삭제 뒤 재요청이 첫 응답과 같고 쓰기 0인지, 감사에 계정 id 외 민감 값이 늘지 않았는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3016-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
