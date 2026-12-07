역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-204-fix3.md(판정 — R2-01 기각 · R2-04 F-384 포함)
작업: T-P2-204 재리뷰 3 — 범위 `0fc6817...15a89f0`(worktree t-p2-204)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- R2-02: requestSig = requestBody(최신 바구니 · 사유 · 중복 사유)의 정렬된 JSON, 검사 응답 뒤 · 모든 대기 뒤(본문 만들기 직전) 같은 함수 비교 — 본문에 실리는 칸이 모두 서명에 드는지.
- R2-03: readCheckResult — 2xx인데 results 형식이 틀리면 막음 + 문구, 진행 허용은 status 0 · 5xx(501 포함)만.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. R2-01 · R2-04 · TP2204-03은 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204-R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
