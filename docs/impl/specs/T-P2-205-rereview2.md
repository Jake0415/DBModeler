역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-205-fix2.md
작업: T-P2-205 재리뷰 2 — 범위 `913ef59...8bf6e12`(worktree t-p2-205)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2205-R1-01: 정책 409 뒤 최신 정책을 다시 받는 동안 편집 · 되돌리기 · 저장 잠금 + ‘최신 정책을 확인하는 중’ 표시, 받은 뒤 잠금 풀림 · 실패 시 처리.
- TP2205-R1-02: 전체 건수 받는 중 · 실패를 따로 표시(일치 건수로 메우지 않음, 실패 시 [다시 시도]), 응답 순서 뒤바뀜 처리, 필터가 있을 때 빈 결과 = none + 모두 지우기.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2205-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
