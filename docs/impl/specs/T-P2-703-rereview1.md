역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-703-fix1.md
작업: T-P2-703 재리뷰 1 — 커밋 f0a2296(worktree t-p2-703). 변경 보기: `git diff 1bada1c f0a2296`(앞의 origin/main 병합 커밋 1bada1c는 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 막는 지적 5건(TP2703-01 ~ 05)이 고쳐졌는지만: 미리보기 응답과 조건을 함께 보관 · 새 응답 전 복사/내려받기 흐리게 · 내려받기 본문은 보이는 미리보기 조건 · ?snap= 사본 열람 확인 뒤에만 기준으로(403 · 404면 확정본 기준 + 토스트, 오류 화면 아님) · 내려받기 403 · 409 뒤 다시 읽기 · 개인정보 사유 창(400 VALIDATION_REQUIRED_INPUT field reason → 사유 넣어 재요청, 새 Idempotency-Key) · 진행 조회 오류 시 폴링 멈춤 + 401 · 403 · 404 · 그 밖 처리.
- 선택 07(형식 xlsx만) · 08도 보았으면 참고로.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 정상 미리보기 뒤 내려받기가 계속 흐린지, 볼 수 있는 사본이 막히는지, 사유 재요청이 무한 반복되는지 등)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다.
- 06은 followups로 넘겼으니 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2703-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
