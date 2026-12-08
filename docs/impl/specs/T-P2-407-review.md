역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-407.md, 결정 D-049 · D-052, QA 보고 docs/impl/reviews/T-P2-407-qa-report.md
작업: T-P2-407 리뷰 — 범위 `9668485...0824a61`(worktree t-p2-407, 브랜치 Jake0415/t-p2-407). 역할 시나리오 QA L3:
- F-469 · F-470 시험 도우미(apps/web/test/catalogServer.ts · modelFixtures.ts · model-page.test.ts)
- collab 시험 도우미 e2e/scenarios/collab-server.ts
- S-07 s07-scope-403.spec.ts(①~⑫ + 판정 시험 gapExpect)
- S-05 ⑨ s05-co-edit.spec.ts
- support.ts
모델 · effort: gpt-6.2-sol · medium
## 중점
- E2E가 DB 직접 insert 없이 API · 화면으로만 데이터를 만드는지. collab-server.ts의 임시 비밀 · 포트 0 처리가 안전한지(.env 안 바꿈). 다른 시험을 깨지 않는지(서버 종료 · 정리).
- 단언이 약하지 않은지(통과만 하는 시험 · 넓은 대기 · 숨은 skip). gapExpect 판정 시험이 차이를 숨기지 않고 실패로 드러내는지.
- 권한 대조(tmod · taud · tda2 · tmodin): FORBIDDEN_SCOPE · not-found · read-only · ACK 기대가 rules · PERMS · 계약과 일치하는지. 작업자가 ‘forbidden → not-found’로 기대를 바꾼 근거가 계약에 맞는지.
- F-469 · F-470 도우미 수정이 기존 웹 시험(404건)의 의미를 바꾸지 않는지.
- 조정자 결정(지적하지 않음):
  - ① 웹 결함 D1 · D2 · D3 · D5 · D6은 407f가 고친다(D-052).
  - ② D4는 PERMS 기준이다. 판정 시험의 D4 기대는 수정 회차에서 PERMS 문구로 바꾼다.
  - ③ S-05 ①~⑧은 407b 몫이다.
  - ④ collab E2E 정식화(playwright webServer)는 G6 전 도구 작업이다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407-). 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
