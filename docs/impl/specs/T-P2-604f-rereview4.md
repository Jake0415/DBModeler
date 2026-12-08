역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 4 지시서 docs/impl/specs/T-P2-604f-fix4.md, 재리뷰 3 원문 docs/impl/reviews/T-P2-604f-rereview3.md, 결정 docs/impl/decisions/D-066-p2-604f-hidden-recover-copy.md
작업: T-P2-604f 재리뷰 4 — 범위 `941a306...f5fbf1b`(worktree t-p2-604f, 브랜치 Jake0415/t-p2-604f).
모델 · effort: gpt-6.2-sol · high
## 범위(속도 규칙 1)
- 재리뷰 3의 TP2604f-R3-01(공유 표식 조회 · 비교 · 삭제 한 트랜잭션)과 R2-01 남은 부분(요청 뒤 표식 보존 · 해제 판정 요청의 HTTP 캐시 우회)이 고쳐졌는지 + 이번에 고친 부분만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘followups 후보’로 따로 적는다.
- 조정자 결정(지적하지 않음): fetch `cache: 'no-store'` 대신 요청 머리글(Cache-Control: no-cache, no-store · Pragma) — api-client 옵션 추가는 계약 작업 몫. fake-indexeddb 대신 직접 만든 IndexedDB 흉내(잠금 파일 금지).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 / 안 고침, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2604f-R4-). 보고는 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
