역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-203.md
작업: T-P2-203 리뷰 — 범위 `5d423d0...2d26f93`(worktree t-p2-203, 브랜치 Jake0415/t-p2-203)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 최종 승인 한 트랜잭션: 재검사 → 사전 반영 → doc_items applied(before · after · item_ver) → 예약 해제 → 감사 → outbox dict.applied, 202 문서 전이와 같은 트랜잭션 · 어디서 던져도 전부 롤백. 막으면 아무것도 쓰지 않음.
- 재검사 규칙(ver 충돌 · MD-01 이름+약어 · 분해 단어 · 도메인 · 삭제 막음(목업 FB-4 — 조정자 수용) · MD-11 영향 표시), SQL 바인딩 · 잠금 순서(advisory lock 교착) · 기관 id 채번 경합.
- 권한: 포트는 approvals.service act() 한 곳, 최종 승인 독립성(R-02) 유지, PERMS 변경 없음.
- worker: outbox.dispatch cron · syncSchedules(재설치 한 행 · 등록표에서 뺀 예약 정리) · F-338(적어도 한 번 + 멱등) · F-339(정지 유예 계산).
- 범위: apps/api · apps/worker만(BE). 공용 패키지 변경 없어야 함.
## 이미 판정된 것(지적하지 말 것)
- 공통 항목을 기관이 바꾸는 것 막기 · checkItem 연결 → T-P2-202b(201b 포트). ApplyResult impacts 타입 · doc_items 색인 → followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2203-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
