역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-502-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-502-review.md
작업: T-P2-502 재리뷰 1 — 범위 `b3a3b9a...5a5c568`(worktree t-p2-502, 수정 1 — b3a3b9a는 main 병합). **속도 규칙 1: TP2502-01 · 02가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01: appr.notify 처리기(apps/worker/src/judge/notify.ts)가 사전 문서 전이(등록 · 문서 반려 · 항목 반려 · 회수 · 마지막 승인)마다 영향 머리를 찾아 그 머리 자신의 기준으로 markJudgeHead(stale)하고 judge.scan을 깨우는가. 머리가 그사이 바뀌었으면 건드리지 않는가. 모델 문서 · 없는 문서는 무시하는가. 처리기 실패 · 재시도가 outbox 처리를 막지 않는가. 연결 신청 문서(extra reqDoc)만으로 걸린 항목의 한계는 보고만.
- 02: items 삭제(removeItemIds · 묘비 · 늦은 재삽입 거부)와 rulesVer 주입(1 → 2 full)을 통합 시험이 DB에서 단언하는가. rulesVer 주입이 제품 기본값(JUDGE_RULES_VER)을 바꾸지 않는가.
- 조정자 결정(지적하지 않음): 03 · 04는 F-570 · F-571. toDdlExtra 연결은 별도(F-572).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2502-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
