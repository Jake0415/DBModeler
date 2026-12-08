역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602.md(덧붙임 포함), 결정 docs/impl/decisions/D-040-p2-601-freeze-snapshot.md · D-050-p2-602-model-doc-std-marks.md, docs/arch/01-backend-architecture-v1.md §13.1(고정 → 검증 → 커밋)
작업: T-P2-602 리뷰 — 범위 `a6a704e...d5b6d33`(worktree t-p2-602, 브랜치 Jake0415/t-p2-602). BE L4: 확정 신청 API(고정 → 검증 → 커밋) · 모델 버전 API 연결 · F-449 · 사본 선택 · 생성물(603 연결용) + 단위 · 통합 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 상태 흐름: 고정(collab RPC pin) → 검증 → 커밋이 한 흐름으로 맞게 이어지는지. 실패 · 시간 초과 · 중복 신청 때 고정이 반드시 풀리는지(unpin · 만료), 커밋과 결재 행 생성이 한 트랜잭션인지, 경합(같은 버전 동시 신청 · 신청 중 편집)에서 상태가 꼬이지 않는지.
- 권한: 가드 + 서비스 재검사(BE 규칙), PERMS 권한 id · 역할별 허용, 범위 밖 403 FORBIDDEN_SCOPE / 존재 숨김 404, 409 상태 충돌이 rules · 계약 조각과 같은지.
- 계약: 응답 · 오류 코드가 api-client 조각과 같은지, 생성물(openapi.json · src/generated) 갱신이 실제 구현과 일치하는지. F-519(ApprovalDetailDto model-doc 칸 채우기).
- 검증 단계: stdJudge · 모델 검사 결과를 제출 차단 · 경고로 나누는 규칙이 지시서 · 목업과 같은지.
- 시험 강도: 통합 시험이 실제 DB 상태(결재 · 버전 · 감사 행)를 단언하는지. 통과만 하는 시험 · 숨은 skip이 없는지. 가짜 collab RPC가 602c 실제 계약과 어긋날 위험이 있는지(보고만).
- 조정자 결정(지적하지 않음):
  - ① D-050 — 속성 표준 표시 칸(s · reqDoc · exReason · term)은 T-P2-602m 몫이다. 지금은 표준 판정이 모든 속성을 comb/unreg로 보아 제출이 422로 끝나도 결함이 아니다.
  - ② stdJudged=false → 503, F-505 ver 없으면 404, F-506 손대지 않음.
  - ③ 실제 collab 연동 통합 시험은 602c 병합 뒤 수정 회차에서 돈다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
