역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-602-fix3.md, 이전 재리뷰 docs/impl/reviews/T-P2-602-rereview2.md, 결정 docs/impl/decisions/D-050-p2-602-model-doc-std-marks.md
작업: T-P2-602 재리뷰 3 — 범위 `88a5b4b...ab2a417`(worktree t-p2-602, 브랜치 Jake0415/t-p2-602). 연동 회차: 실제 collab 연동 통합 시험 4건(apps/api/test/integration/model-versions.collab.test.ts) · F-548 이어받기 원자 키 교체(model-versions.service.ts · submit-flow.ts · audit kinds.ts) · 가짜 RPC를 실제 collab 동작(DB 고정 칸 근거)에 맞춤.
모델 · effort: gpt-6.2-sol · high
## 중점(속도 규칙 1 — 이 범위만)
- F-548: 이어받기 UPDATE가 freeze_key만 바꾸고 순번 · 해시 · 만료를 지키는지, 이전 시도 해제가 'taken'이면 unfreeze를 보내지 않는지, 이어받은 뒤 freeze 실패 때 칸을 비우는지. 끼워 넣기(다른 사용자 · 다른 키) 409가 빈틈 없는지.
- 연동 시험: 실제 collab(startCollab)과 HTTP 프록시로 고정 → 검증 → 커밋 · 422 해제 · 시간 초과 503 해제 · 이어받기를 실제로 단언하는지(통과만 하는 시험 · 숨은 skip 없음). not_frozen 허용이 결함을 숨기지 않는지.
- 가짜 RPC 변경이 602c 실제 계약과 같은지.
- 병합 생성물(api-client generated)이 api:verify 기준과 맞는지.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 중간 이하로 적는다.
- 조정자 결정(지적하지 않음): 표준 판정 입력 연결은 602m 병합 뒤(422 유지). api 시험이 apps/collab src를 가져오는 방향은 보고만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602-R3-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
