역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-202b.md(‘추가’ 절 포함), 결정 D-036
작업: T-P2-202b 리뷰 — 범위 `origin/main...e50f0f6`(worktree t-p2-202b, 브랜치 Jake0415/t-p2-202b; 기준은 merge-base — 껍데기 7b655f6 · 36ae12e는 main에 이미 있음)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 미리 검사(POST /api/v1/dictionary/check): ctx 조립(단어 · 도메인 · 같은 이름 항목 · 분류 · 결재 중 항목)의 정확성 · 비용, 못 보는 문서 번호 미노출(canUserSeeDoc, doc null — R-07), docId 제외 조건, F-362(항목 종류별 open), F-365(공통 표준 항목 변경 막음), 읽기 전용(감사 · 멱등 없음), 권한 재검사(가드 뒤 회수 → FORBIDDEN_STALE_PERMISSION).
- 변경 내역(GET /api/v1/dictionary/changes): q → words · 기간 · page × limit 상한 · 400 문구가 계약대로.
- 신청(approvalsCreate) 서버 재검사: 막음 = 400 VALIDATION_FORMAT(field items, detail.items[{key, problems}]) — 계약 x-errors 안(조정자 수용), 검사 위치가 예약 겹침 · 버전 409 뒤인지, 트랜잭션 안 · 롤백.
- SQL 바인딩 · 주입 없음. 범위: apps/api만(+ 생성물).
## 이미 판정된 것(지적하지 말 것)
- 반영(203) 직전 재검사 연결 → 203 병합 뒤 별도(F-378). texp · tstop이 HTTP에서 401(세션 단계 — 기존 앱 동작). F-360 직접 반영 쓰기 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2202b-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
