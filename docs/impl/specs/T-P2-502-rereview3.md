역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-502-fix3.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-502-rereview2.md
작업: T-P2-502 재리뷰 3 — 범위 `3d6af22...0d78679`(worktree t-p2-502, 수정 3). **속도 규칙 1: TP2502-R1-01(R2-01)이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · high
## 중점
- 직렬화: 짓기 쓰기 트랜잭션이 워터마크 재조회 **전에** 공유 권고 잠금(judge.dict)을 잡고 커밋까지 쥐는가, 알림(markApprAffected)이 머리 고르기 **전에** 배타 잠금을 잡고 한 트랜잭션에서 고르기 · stale 표시를 하는가. 기존 머리 + 새 이름, 첫 구축(머리 없음) 두 경우 모두 빠짐이 없는가.
- 회귀: 잠금 순서(권고 잠금 → 버전 FOR SHARE → 머리 FOR UPDATE)가 짓기 · 알림 · 다른 judge-store 쓰기 경로(전체 다시 짓기 · markJudgeHead 호출처)와 교착을 만들지 않는가. 알림 트랜잭션화로 outbox 처리 실패 · 재시도 의미가 바뀌지 않았는가. 시험 갈고리(hooks.afterApprCheck)가 제품 경로에서 동작을 바꾸지 않는가.
- 시험 ⑤ · ⑥이 sleep 없이 순서를 고정하고 DB로 단언하는가.
- 조정자 결정(지적하지 않음): F-570 · F-571 · F-572 · F-576. 버전 물리 삭제 경로(F-575 나머지).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2502-R3-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
