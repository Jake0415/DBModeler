역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-702-fix1.md
작업: T-P2-702 재리뷰 1 — 범위 `8e501fc...3cfecba`(worktree t-p2-702, 브랜치 Jake0415/t-p2-702). BE L3.
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 지적 TP2702-01 · 02 · 03 · 06 · 07(막는 실패)과 08 · 09 · 10(같이 고침)이 고쳐졌는지 + 고친 부분만. 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘넘김’.
- 04 · 05는 넘김(F-472 · F-473).
- 조정자 결정(지적하지 않음): 03 — 완료 문서 snap은 요청 문서를 못 봐도 확정본 규칙(model.view 범위면 연다, docId = 열람 가능한 최근 완료 문서 또는 null)으로 연다. 06 — 타입 규칙 판 이력이 P3라 ‘실제 적용한 판’(type_maps.rev)을 기록하는 방식.
- 특히 볼 것: 01의 REPEATABLE READ 읽기 트랜잭션이 모든 조회 경로(DDL · 게이트 · 준수율)를 덮는지, 07 advisory 임대(세션 잠금을 쥔 연결 · 전용 풀 3 · 연결 끊김 시 풀림 · 회수 판정)가 연결 누수 · 교착 없이 맞는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적별 고쳐짐/안 고쳐짐, 새 지적 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2702R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
