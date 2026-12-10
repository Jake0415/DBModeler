역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F39.md, 결정 D-091(덧붙임 5)
작업: T-P2-G6F39 리뷰 — `git diff main...Jake0415/t-p2-g6f39`(커밋 62c531ed까지). worktree t-p2-g6f39.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- apps/collab/src/store.ts touchWork: saveBatch와 같은 트랜잭션인지, 조건부 UPDATE(work_st is null · state edit · 영역 off false · deleted_at null)가 동시 저장 두 번에도 기록 하나인지, 저장이 실패(롤백)하면 기록도 남지 않는지, 권한 · 영역 잠금 · 확정본(조회 전용) 상태에서 기록이 생기지 않는지. rev 1 · work_start_at 값이 API 쪽 작성 상태 규칙(apps/api 작업 상태 서비스)과 같은 뜻인지.
- 감사를 남기지 않는 결정(D-091 덧붙임 5)이 지켜졌는지, 그런데도 API의 다른 상태 전이(작업 완료 등)와 rev 충돌이 없는지.
- apps/web workRules.ts needsWorkSync · ModelPage.tsx 효과: 버전마다 한 번만 다시 읽는지(무한 다시 읽기 · 저장마다 요청 없음), 저장 ACK 전에는 부르지 않는지.
- 통합 시험 work-touch.test.ts가 위 경우를 실제로 덮는지(단언 강도).
- 묶음 경로(엑셀 가져오기 · 일괄 편집)에 기록을 넣지 않은 선택이 사양(목업 app.js 작업 상태 · BH-model-528 · 534)과 맞는지 — 맞지 않으면 심각도를 근거와 함께.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F39-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
