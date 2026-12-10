역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-103-review.md(리뷰 1과 조정자 판정 — batch.sub 저장 방식 D → A 포함), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-103-fix1.md
작업: T-P3-103 재리뷰 1 — git diff adce0f6b..110d547e(수정 1만) + main 합침 커밋 adce0f6b의 충돌 해소 3곳(approvals.service 신청 checkVer + batch 칸 · approvals.sql DOC_COLS · dict-check.ctx parts + 적용 범위)이 양쪽 동작을 모두 살렸는지. worktree t-p3-103. apps/api.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3103-01 ~ 09가 고쳐졌는지(각각 고쳐짐 / 남음): 01 기준본 = before.ver로 찾고 비교 칸 모두 복원, 02 코드값 활성 값만 병합 · parentValue 보존 · 미사용 값 안 살림, 03 기존 용어 chg · ID · curVer 유지, 04 토큰 확인 ~ 커밋 같은 판정 세대(FOR SHARE) · 바뀐 행 409, 05 409 rows에 값 · 버전 변화, 06 배열 단일 매개변수(10만 행), 07 batch.sub 문서별 보존(doc_items op 셈 + 셀 수 없는 칸은 첫 항목 after 서버 칸 batchSub — 입력 · 응답 · 이력에서 숨김), 08 반영본 = applied 항목만, 09 판정 픽스처가 API 판정을 부르지 않음 · 멱등 · 반려 · 회수 재신청 시험.
- 서버 칸 batchSub가 클라이언트 입력으로 위조 · 노출되지 않는지.
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): 10만 항목 신청의 권고 잠금 수 한계(max_locks_per_transaction)는 예전부터 있던 설계 한계 — F-1016으로 따로 처리.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3103-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 12줄 이내. outcome: 치명 · 높음 0이면 succeeded.
