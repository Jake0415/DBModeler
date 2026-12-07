역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-703-fix2.md
작업: T-P2-703 재리뷰 2 — 커밋 7276988(worktree t-p2-703). 변경 보기: `git diff 7276988~1 7276988`(앞의 origin/main 병합 커밋은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 재리뷰 1 막는 지적 4건(TP2703-R1-01 ~ 04)이 고쳐졌는지만: 캐시 적중이어도 새 응답 전 복사 · 내려받기 흐리게 · 확인 성공한 사본 id만 선택지 · 기준 · DDL 링크(주소 A → B 경합 포함) · 사본 확인 실패면 안내 + [다시 시도], 확정본 기준은 계속 사용 · 결과 불명확한 만들기 요청은 본문(사유 포함) + Idempotency-Key 보관 후 그대로 재전송.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 정상 미리보기 뒤 내려받기가 계속 흐린지, 볼 수 있는 사본이 선택되지 않는지, 기준을 바꿨는데 옛 키 · 옛 본문이 재전송되는지 등)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2703-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
