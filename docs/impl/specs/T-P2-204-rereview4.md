역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-204-fix4.md
작업: T-P2-204 재리뷰 4 — 범위 `15a89f0...ee16a6e`(worktree t-p2-204)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- R3-01: 제출 서명 = 실제로 보낼 본문(basketRequest — 그 시점 저장된 바구니 ID 포함)의 정렬된 JSON, 바구니 ID는 첫 제출 때 정해 저장, 누를 때 본문과 보낼 본문 직렬화가 같을 때만 올림.
- R3-02: readCheckResult가 CHECK_RESULT_SHAPE(결과 policyVer · blocking · results[], 항목 key · problems[], 문제 f · lvl(block|warn) · msg)를 모두 검사, OpenAPI required와 대조 시험.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. 앞 회차에서 판정된 R2-01(기각) · R2-04(F-384) · TP2204-03은 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204-R4-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
