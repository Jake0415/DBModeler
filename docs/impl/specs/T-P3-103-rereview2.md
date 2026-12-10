역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-103-review.md(리뷰 1 · 재리뷰 1과 조정자 판정), 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-103-fix2.md
작업: T-P3-103 재리뷰 2 — git diff 110d547e..cc28be5e(수정 2만). worktree t-p3-103. apps/api.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 재리뷰 1의 R1-01 ~ R1-05가 고쳐졌는지(각각 고쳐짐 / 남음): 01 기준본 시점 도메인 이름 복원(반영 이력 before.name), 02 미사용 코드값 판정(같은 이름 = 동일, 다른 이름 = 오류 · 신청 목록 · 재활성화에서 뺌), 03 신청 잠금 순서(세대 먼저 읽기 → createDict FOR SHARE 뒤 judge_gens_share 재확인 → 다르면 409, 교착 없음), 04 409 rows에 검증 세대 뒤 바뀐 항목(빠짐 행 포함 · 기록 정리 시 전체), 05 보류 행 1,000행씩 저장.
- 시험이 실제 실패를 잡는지(고치기 전 실패 5건 주장).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): R1-06 기각 유지. 권고 잠금 수 한계는 F-1016(시험이 5,000건 × 3문서로 나눈 것 포함). worker(102)의 미사용 코드값 판정 맞추기 · CV-RETIRED 전용 규칙 ID는 followup.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3103-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
