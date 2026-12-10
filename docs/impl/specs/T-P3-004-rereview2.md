역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-004-review.md(리뷰 1 · 재리뷰 1과 조정자 판정), 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-004-fix2.md, docs/arch/01-backend-architecture-v1.md §13.2 · §13.4, docs/ux/29-rbac-r2.md(R-08), 목업 docs/ux/mockups/approvals.html(830 ~ 836 · 903 ~ 910)
작업: T-P3-004 재리뷰 2 — git diff 5acde728..874da40c(수정 2만). worktree t-p3-004. 계약(rules · domain · OpenAPI · 0025).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- R1-01 · R1-02가 고쳐졌는지(각각 고쳐짐 / 남음): 01 직접 결정 = 결정자의 직접 자격만, 대리 = 같은 원 담당자의 위임 유효 + 원 담당자의 직접 자격(다른 위임 · 대리인 자신의 직접 자격으로 통과 금지), canUserAct 동작이 그대로인지. 02 처리 id(op_id · opId)로만 반려 표시와 승인을 묶음, 독립 반려 유지, 기존 행 NULL, 클라이언트가 보내는 opId를 위조해 남의 반려를 묶을 수 없는지(같은 문서 · 같은 사람 · 같은 단계 조건).
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): 중간 04 · 05(F-1039 · F-1040). exportsRenderInput 관련 4 실패는 502 몫. typecheck는 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3004-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
