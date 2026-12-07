역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-204-fix5.md
작업: T-P2-204 재리뷰 5(마지막 회차) — 범위 `ee16a6e...e4f6415`(worktree t-p2-204)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- R4-01: 첫 누름이 바구니 ID만 저장해도 경고 · 확인 상태가 지워지지 않고, 두 번째 누름에 올라가는가. 초기화 기준 = 바구니 행 내용 서명(requestSig — 바구니 ID · 신청 사유 제외). 행 내용이 바뀌면 초기화, 다른 탭에서 ID만 바뀌면 유지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. 앞 회차에서 판정된 R2-01(기각) · R2-04(F-384) · TP2204-03은 보지 않는다.
- 참고(작업자 보고): 신청 사유 · 새 단어(add) 행 사유는 신청 본문에 실리지 않아 초기화하지 않는다 — 본문에 실리지 않는 값이 맞는지만 확인.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204-R5-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
