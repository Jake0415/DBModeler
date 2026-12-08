역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-602s-fix3.md, 이전 리뷰 docs/impl/reviews/T-P2-602s-rereview2.md
작업: T-P2-602s 재리뷰 3 — 범위 `ae23423...ad96da7`(worktree t-p2-602s, 브랜치 Jake0415/t-p2-602s). 수정 3이 재리뷰 2의 높음 1건(TP2602s-R2-01 — byEnt 프로토타입 키 · 판정 섞임 · 오염)을 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · **high** (수정 3 뒤)
## 범위 제한(속도 규칙 1)
- R2-01이 고쳐졌는지 + 고친 부분(packages/rules/src/own-keys.ts ownDict · ownGet, stdJudgeMap attrs · byEnt · entities, xt · modelCheck · complianceOf 조회, api submitMetaOf 사전)만 본다. 같은 패턴이 남은 조회(판정 맵을 일반 객체로 읽는 곳)가 있으면 R2-01 미해결로 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 알려진 것(지적하지 않음): typecheck 2건은 F-397(worktree가 main dist 형을 읽음) — 병합 뒤 main에서 확인.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. R2-01 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602s-R3-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
