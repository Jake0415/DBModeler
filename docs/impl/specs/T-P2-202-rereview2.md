역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-202-fix2.md
작업: T-P2-202 재리뷰 2 — 범위 `39bcc99...5743b73`(worktree t-p2-202)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2202-R1-01: 소수 6자리가 아닌 커서(옛 밀리초 꼴)를 all · queue 모두 400으로 거부(조정자 판정 — 호환 제거). 오류 코드는 계약 x-errors에 있는 VALIDATION_FORMAT(field cursor) 수용.
- TP2202-R1-02: 범위 검사가 dict.request만 보고 type:model은 400 VALIDATION_FORMAT(field type).
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2202-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
