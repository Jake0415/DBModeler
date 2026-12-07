역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-303.md(맨 끝 ‘조정자 결정’ 포함)
작업: T-P2-303 리뷰 — 범위 `a43fd93...c3b4eb9`(worktree t-p2-303, 브랜치 Jake0415/t-p2-303)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 화면 동작이 목업 docs/ux/mockups/import-excel.html + assets/app.js와 맞는지: 4단계(올리기 → 읽는 중 → 미리보기 → 완료), 파일 검사 문구, 대상(새 영역 · 기존 영역) 선택과 If-Match rev, 미리보기 문제 행 정렬 · 선택 반영, commit 409 세 갈래, 가져오기 취소(undo dryRun → 실행), 폴링 진행률 · 실패.
- 권한: 가져오기 권한(packages/rules PERMS · canUser)과 역할별 허용, 숨김 · 흐리게+이유 · 403 → /error, 권한 회수 · 401 처리.
- 업로드 포트(pages/import-excel/uploadPort.ts): 같은 출처 · 쿠키, FormData 파트 순서(target → areaName|areaId → file)가 서버(apps/api modelImportsUpload)와 맞는지, 오류 변환, 네트워크 재시도 시 같은 Idempotency-Key.
- 폴링: 화면을 떠나거나 대상이 바뀐 뒤 늦은 응답이 상태를 덮지 않는지, 오류 시 폴링 멈춤.
- 가짜 서버(apps/web/test/modelImportServer.ts)가 실제 계약(openapi.json의 modelImports*)과 다른 응답을 만들어 시험이 거짓 통과하는지.
- E2E(e2e/behaviors/import-excel.spec.ts · e2e/fixtures/model-def-data.ts): DB 직접 넣기 없음, 단언이 실제 결과를 확인하는지.
- 이미 넘긴 것(지적하지 않음): BH-090 표준 예상 값(F-436) · 시스템 사용 중지 상태(099, 계약 없음) · FormData 공용화(F-435) · 005 · 053 · 064 · 065 · 089(P3 · P5) · 013(Q-4).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2303-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
