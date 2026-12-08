역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-G6E.md, 작업자 보고 docs/impl/reviews/T-P2-G6E-worker-report.md, docs/impl/03-test-plan.md §0-2
작업: T-P2-G6E 리뷰 — 범위 `9ef2f9e...32299be`(worktree t-p2-g6e, 브랜치 Jake0415/t-p2-g6e). 도구 작업: 기본 E2E 실행에 collab 변수 공급(playwright.config.ts · scripts/playwright-reporters.mjs applyCollabEnv · worktree-env.ps1 포트 배정) + standardize E2E 건너뜀 제거(F-627) + BH-standardize-050 기다림(F-618).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 값이 있을 때 덮어쓰지 않는지 · 상대 경로 → 절대 경로 · 비밀 파일 생성(권한 · 값이 출력 · 로그 · 보고서에 남지 않는지) · CI(ciServerEnv)와 로컬 둘 다 같은 값이 시험 프로세스 · api · web에 가는지.
- 포트 배정(API_PORT+2000 · +3000)이 다른 worktree · main 개발 포트와 겹치지 않는지, worktree-env.ps1 기존 동작(DB · API_PORT · WEB_PORT · -Drop · -Reset)을 바꾸지 않았는지.
- API가 이제 늘 COLLAB_RPC_URL을 받는다 — collab을 띄우지 않는 E2E에서 실패가 숨거나(오류를 삼킴) 늦게 터질 위험(작업자 확인: s15 · import-excel · s08 · s07 통과).
- F-627: 건너뜀 분기 제거 뒤 목록 API 200 단언이 실제로 실패를 잡는지 · 다른 숨은 skip. F-618: 기다림이 단언을 약하게 하지 않는지.
- 도구 작업이라 수정 2회까지(속도 규칙 2) — 막는 실패는 실제로 G6 판정을 틀리게 하거나 비밀이 새는 것만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2G6E-). 보고는 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
