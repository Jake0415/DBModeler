역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-407f-fix4.md, 결정 docs/impl/decisions/D-056-p2-407f-identity-change-cache.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview3.md
작업: T-P2-407f 재리뷰 4 — 범위 `f28909f...fc8d11a`(worktree t-p2-407f, 수정 4). **속도 규칙 1: 이전 지적(R1-01 · R3-01 · R3-02 · 01 · R3-03)이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. **D-056이 정한 범위(계정 정체가 바뀔 때만 전역 캐시 비우기)를 넘는 새 요구는 참고로만 적는다.**
모델 · effort: gpt-6.2-sol · high
## 중점
- sessionIdentity: /auth/me 정체(id · 역할 · 담당 시스템 · 구분) 비교가 바뀔 때만 me 밖 캐시를 resetQueries로 비우고 epoch를 올리는가. 같은 정체면 아무것도 지우지 않는가(DDL 같은 경로 권한 재확인 R2-01 재발 없음).
- R3-01: 같은 경로에서 /auth/me를 다시 묻는 중 열린 메뉴가 목록을 가리고, 정체가 바뀌면 다시 조회하는가.
- R3-02: 시스템 홈이 새 계정 목록을 기다리고 이전 이름이 한 번도 그려지지 않는가.
- 01: ImportExcelPage 판정 완료가 ?system · ?area 변경 때 초기화되는가(A → B → A).
- 회귀: resetQueries가 열린 화면 · 진행 중 변경(mutation)에 미치는 영향, 로그인 · 로그아웃 · 세션 만료.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407f-R4-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
