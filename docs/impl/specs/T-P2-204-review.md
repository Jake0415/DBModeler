역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-204.md, 결정 D-036
작업: T-P2-204 리뷰 — 범위 `origin/main...3d31bfa`(worktree t-p2-204, 브랜치 Jake0415/t-p2-204; 기준은 merge-base — main 병합 커밋 안의 남의 변경은 보지 말 것)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 사전 신청 화면(바구니 · 등록 · 변경 · 사용 중지 · 삭제 신청 · 직접 등록 표) — 목업(docs/ux/mockups) 동작 · 문구와 같은지, 지시서 BH 행.
- 신청 검사: 즉시 표시(rules itemRuleProblems) · 서버 미리 검사(담을 때 · 바구니 변경 400ms · 제출 전) · 결과 서명(checkSig)으로 낡은 응답 버림 · 막음/경고 두 번 누르기 · 약어 중복 사유 칸. 서버가 답하지 못하면(501 · 401 · 5xx) 화면 결과로 진행하고 신청 때 서버 재검사가 막는 구조가 안전한지(401은 로그인 흐름으로 가야 하는지 포함).
- 신청 제출: Idempotency-Key · 409(다른 신청 진행 중) 처리 · pending docId(못 보는 문서는 번호 없음 — R-07).
- 권한: 역할별 숨김 · 흐리게+이유 · 403 처리(PERMS dict.request 등).
- 범위: apps/web만(목업 수정 없음).
## 이미 판정된 것(지적하지 말 것)
- 분해 결과(약어 자동 채움) 계약 부재 → F-373. dict-grid 행 검사 서버 연결 → F-373. 서버 미리 검사 실제 API E2E → 202b 병합 뒤. ?redo · 075 ~ 077 · 216 미구현 행 · 결재선 미리보기 → 기존 보고대로(지시서 범위 확인만).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
