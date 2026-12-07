역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-206.md · docs/impl/specs/T-P2-206b.md
작업: T-P2-206 · 206b 리뷰 — 범위 `72fcc20...613f259`(worktree t-p2-206). 0bf588d = 시나리오 시험(e2e/scenarios), 613f259 = 결함 1 수정(apps/web 사전 ?redo=)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 시나리오(0bf588d): S-02 · S-03 · S-04 단계가 docs/ux/02-flows.md · 목업과 맞는지, 화면 조작으로만 데이터를 만드는지(DB 직접 삽입 · API로 결재 상태 만들기 금지 — GET 확인 · 거부 경로 확인만 허용), 기대값을 낮춘 곳이 없는지, 정책을 바꾼 시험이 끝에 되돌리는지(다른 시험 오염), 거짓 통과(단언 없는 단계 · 항상 참인 조건).
- 수정(613f259): ?redo=가 반려 · 회수된 **내** 사전 문서만 채우는지(남의 문서 · 진행 중 · 403/404 처리), 기존 바구니를 덮어쓰지 않고 초안으로 옮기는지, 목업 dictionary.html 824 ~ 835와 문구 · 띠, 주소에서 redo 지움.
- 이미 넘긴 것(지적하지 않음): S-04 판정 시험 7 실패(F-438 — 605) · 변경 내역 문서 번호 노출(F-437).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2206-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
