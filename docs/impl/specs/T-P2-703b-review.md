역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-703b.md(702 vs 703 차이 표 21행)
작업: T-P2-703b 리뷰 — 범위 `95c6194...7891ca9`(worktree t-p2-703b, 브랜치 Jake0415/t-p2-703b). FE L1(DDL · 산출물 화면을 702 실제 계약에 맞춤).
모델 · effort: gpt-6.2-sol · medium
## 중점
- F-433: 포트 타입이 api-client 생성물로 바뀌었는지, api.call operation 이름 · Idempotency-Key 헤더, 파일 두 개 fetch.
- F-442: 가짜 서버(apps/web/test/outputsServer.ts)가 702 실제 API(apps/api의 outputs · exports — resolveBasis · 내려받기 순서 ①~⑧ · 오류 코드 · detail 꼴)와 맞는지 — 실제 코드와 대조. 다르면 화면 시험이 실제와 다른 것을 통과시킨다.
- 오류 detail 좁히기(snapshotDenied · stateConflictOf · staleOf · piiCountOf)와 화면 분기: 열람 제한은 reason snapshot만, 사유 창(piiCount 미리 · 400 왕복), 실패 괄호 문구.
- F-446 세 사례: 조회 실패 중 복사 · 내려받기 흐리게, 확인된 사본 사라지면 pickedSnap 지움, 재확인 오류면 확정본으로.
- 권한: 내려받기 · 만들기 버튼 숨김/흐리게+이유가 PERMS(out.export 등)와 일치.
- 조정자 결정(지적하지 않음): 새 문구 ①(사유 창 '개인정보 컬럼 N개가 들어 있습니다 — ') · ④(조회 실패 툴팁)는 UX 확인 followup으로 처리. E2E는 704.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만(필요하면 `npx vitest run apps/web/test/ddl-page.test.ts` 정도). orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2703b-). outcome: 막는 실패 0이면 succeeded.
