역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-503c.md · docs/impl/specs/T-P2-503c-fix1.md, 리뷰 원문 docs/impl/reviews/T-P2-503c-review.md, 결정 docs/impl/decisions/D-062-p2-503c-judge-gens-share-migration.md
작업: T-P2-503c 재리뷰 1 — 범위 `dc390cd...c45aa37`(worktree t-p2-503c, 브랜치 Jake0415/t-p2-503c — 수정 1 커밋 edf12c4 · c45aa37만).
모델 · effort: gpt-6.2-sol · medium
## 범위 제한(속도 규칙 1)
- 이전 지적 TP2503c-01 ~ 04가 고쳐졌는지 + 고친 부분만 본다. 05는 F-613으로 보냄 — 지적하지 않음.
- 새로 나온 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적고, 그 밖은 ‘후속 후보’로 표시한다.
## 중점
- 01 · D-062: 0016 함수 `model.judge_gens_share()` — SECURITY DEFINER 안전(search_path 고정 · PUBLIC 회수 · EXECUTE는 neodb_app만 · 소유자) · FOR SHARE가 확인 → 커밋 트랜잭션 안에서 잡혀 judge_bump(FOR UPDATE)와 실제로 충돌하는지 · 교착 위험 · drizzle meta(_journal · 0016_snapshot prevId) 일관성 · 장벽 통합 시험이 실제 잠금 대기를 단언하는지.
- 02 멱등 재응답 경합 · 03 속성 대상 (엔터티, 속성) · 04 사유 칸 전환이 지시서대로인지, 시험이 그 경로를 단언하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2503c-R1-). 보고는 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
