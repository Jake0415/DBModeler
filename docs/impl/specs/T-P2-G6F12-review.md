역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F12.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md · D-003-fb3-work-state.md, 목업 docs/ux/mockups/assets/app.js 690 ~ 720 · model.html 320 ~ 346 · system.html 39 · 150 ~ 152(목업 = 사양)
작업: T-P2-G6F12 리뷰 — 범위 `9017ff8...0f9f969`(worktree t-p2-g6f12, 브랜치 Jake0415/t-p2-g6f12). 계약 L3: 작성 상태(FB-3) 1단계 — domain 형 · rules 판정 · 마이그레이션 0017 · 새 조각 model-work.openapi.json. 앱 코드 없음(BE = G6F12b · FE = G6F12c가 이어받음).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업 일치: rules의 workStateOf · workLabel · canSetWork · nextWork · workTouch · planWorkSet이 app.js 703 ~ 719 판정(잠금 · 보관 · 삭제 · 자동 ‘작업 중’ · 시작일 한 번 · 완료 칸)과 같은지 줄 근거로. 이름 표(WORK_NAME 등)가 목업 글자 그대로인지.
- 마이그레이션 0017: 칸 5개 + 제약만 더하는지(기존 행 · 칸을 지우거나 바꾸지 않는지), 기본값 · null 허용이 기존 행에서 안전한지, 스냅숏 · _journal 순서, 주석의 되돌리기 SQL이 맞는지, 통합 시험이 실제 DB로 확인하는지.
- 계약 모양: PUT /api/v1/areas/{areaId}/versions/{ver}/work — x-perm model.edit(PERMS 그대로, 새 권한 없음) · 403 세 코드 · 404(지운 영역) · 409 두 갈래(CONFLICT_STALE_REVISION + detail.work / LOCK_HELD · CONFLICT_STATE + reason)가 기존 조각 규칙(C1 ~ C13)과 맞는지, BE가 planWorkSet 하나로 모든 갈래를 정할 수 있는지(빈 갈래 · 모순), expectRev 경합(같은 상태 다시 요청 200 · 기록 없음 = rev 0).
- 정보 노출: WorkAreaFields(tables · ownerName · reviewStep · submittedAt)를 model.view 범위에 보이는 것이 설계 §13.2(결재 중 제출 사본은 신청자 · 결재선만)와 부딪치는지 — 단계 이름 · 시각만이고 사본 내용은 아님.
- 시험 강도: 통과만 하는 시험 · 구현을 베낀 기대값이 없는지.
- 조정자 결정(지적하지 않음): 경로는 기존 버전 경로 규칙(areas/{areaId}/versions/{ver}) · 오류 코드는 이미 있는 CONFLICT_STALE_REVISION · 읽기 칸(WorkVersionFields · WorkAreaFields)은 이번에는 새 조각에 ‘더할 칸(x-adds-to)’으로만 두고 기존 조각(model-versions · catalog) · 앱 사본 · types.gen으로 옮기는 일은 G6F12b에서 · 저장 값은 doing · done만 · Idempotency-Key 없음 · FE 토스트 문구는 FE.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPG6F12-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
