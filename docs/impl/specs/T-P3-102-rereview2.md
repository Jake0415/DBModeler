역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-102-review.md(재리뷰 1과 조정자 판정), 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-102-fix2.md
작업: T-P3-102 재리뷰 2 — git diff 720d1f3d..8dc7a83e(수정 2만). worktree t-p3-102. apps/worker(jobs/dict-batch* · jobs/index.ts) + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3102-R1-01 · 02가 고쳐졌는지(각각 고쳐짐 / 남음): 01 검증 풀과 진행률 풀 분리로 기본 동시성 2에서 두 묶음이 함께 ready까지 가는지(풀 크기 · 연결 수 합계가 운영 DB 한도 안인지), 02 보류 해제가 묶음 FOR UPDATE 뒤 상태 · fix_rev · baseline_id를 다시 보고 reading이면 건너뛰어 검증과 행 잠금에서 만나지 않는지(재시도 3회 · 잠금 순서).
- 시험이 실제 실패를 잡는지(훅으로 순서 재현).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. F-1012는 범위 밖.
- 조정자 판단(지적하지 않음): 그대로 돌린 typecheck 48건은 main 체크아웃 옛 패키지 링크 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3102-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
