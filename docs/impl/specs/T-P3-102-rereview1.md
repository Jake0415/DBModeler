역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-102-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-102-fix1.md
작업: T-P3-102 재리뷰 1 — `git diff f0a40a1c..720d1f3d`(수정 1만). worktree t-p3-102. apps/worker(jobs/dict-batch*) + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- TP3102-01 · 02 · 04 · 05 · 06 · 07이 고쳐졌는지(각각 고쳐짐 / 남음): 01 색인 후보 = 파일 · 지금 · 기준본 합집합, 02 서명된 _bl 기준본(다르면 파일 값 + 경고 — 조정자 채택), 04 REPEATABLE READ 한 스냅샷, 05 2차 INSERT + 마감 한 트랜잭션(실패 시 되돌림, 진행률은 밖), 06 마감 뒤 끝난 대기 문서 바로 해제 · on conflict 갱신, 07 빠진 행은 item_id로 승계.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음): 특히 긴 트랜잭션(10만 행 약 8초)의 잠금 범위 · 진행률 쓰기와의 교착, 다시 검증 중 동시 보정 요청.
- 시험이 실제 실패를 잡는지.
- 그 밖은 ‘followup 후보’ 한 줄씩. 03은 조정자 기각, 08 · 09는 followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3102-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
