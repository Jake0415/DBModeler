역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-201b-fix1.md
작업: T-P2-201b 재리뷰 1 — 범위 `72ad93c...59f79f3`(worktree t-p2-201b)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2201b-01: CheckOpenItem.doc = string | null, canUserSeeDoc 통과 문서만 번호 · 못 보면 일반 문구(번호 · 신청자 · 단계 없음), 분해 ‘승인 전 단어’도 문서 정보 없음, 조각 설명 · 예시.
- TP2201b-02: page 유지 + 계약 예외 명시(page × limit 10,000 상한, 넘으면 400 VALIDATION_FORMAT) · 경계 시험.
- TP2201b-03: changeSearchNorm → 낱말별 AND, 낱말마다 여러 칸(반영 뒤 표시 이름 · 신청 때 이름 · 약어 · 항목 ID · 신청번호 · 처리자) 중 하나에 부분 일치, 통합 시험.
- TP2201b-04: 대조 실행기에 목업 FIELD · mergedOf, chg 변환, 사례 6건(65 → 71).
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2201b-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
