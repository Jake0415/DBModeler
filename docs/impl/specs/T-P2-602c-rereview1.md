역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602c.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-602c-review.md
작업: T-P2-602c 재리뷰 1 — 범위 `1142b5e...2a9e69f`(worktree t-p2-602c, 수정 1 — 836b8f4 RED · 2a9e69f GREEN). **속도 규칙 1: 이전 지적 TP2602c-01 ~ 05가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적는다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01: verifyFresh DB 재판정 · resync · blockReads(readGate) — 교착이나 영구 차단 위험이 없는지, 닫힌 연결 메시지 버림.
- 02: 정책 조회를 같은 연결 · 같은 repeatable read 트랜잭션으로 옮김.
- 03: docFromBase가 submissionOf 꼴 복원 · 지원하지 않는 schemaVer는 load-failed · 체크포인트 없음.
- 04: resync 지수 재시도의 끝 조건(문서 내려감 · 서비스 멈춤) · 타이머 누수.
- 05: DB 고정 칸 우선 · releaseExpired 조건부 정리 · 최신 행 재확인 · freeze RPC 거부.
- 06 · 07은 F-536 · F-537(지적하지 않음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침(일부) + 근거, 새 지적은 [ID] 심각도 · 파일:줄(접두 TP2602c-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
