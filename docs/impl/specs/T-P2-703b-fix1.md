역할: FE — 먼저 읽기: docs/impl/roles/_common.md, docs/impl/specs/T-P2-703b.md(702 vs 703 차이 표)
작업: T-P2-703b 수정 1 — worktree t-p2-703b(브랜치 Jake0415/t-p2-703b, 이미 3커밋 ...7891ca9). 모델 claude-opus-5-5 · medium.
리뷰(gpt-6.2-sol medium): 치명 0 · 높음 3 · 중간 3. 막는 실패 3건(01 · 02 · 03)만 고친다. 기준은 늘 실제 702 코드(apps/api/src/outputs/*). RED 시험 먼저.

## [TP2703b-01] 높음 — apps/web/test/outputsServer.ts:344 · apps/web/src/pages/outputs/OutputsPage.tsx:287
- DDL 내려받기로 생긴 done 기록을 산출물 화면에서 다시 받으면 가짜 서버는 .sql 이름으로 XLSX 바이트를 준다. 실제 702는 DDL 기록에 fileKey를 저장하지 않아 409 CONFLICT_STATE detail{status:'done'}(apps/api/src/outputs/exports.service.ts:175). 화면은 done만 보고 버튼을 켠다.
- 고칠 것: 가짜 서버가 파일 없는 done 기록에 실제와 같은 409. 화면은 파일 없는 기록(DDL 종류 등 — 실제 응답에서 판별 가능한 칸으로)의 내려받기 버튼을 흐리게 + 이유(예: DDL 화면에서 다시 받기 안내) 또는 DDL 화면 연결. 목업에 해당 행 동작이 있으면 목업을 따른다.

## [TP2703b-02] 높음 — apps/web/test/outputsServer.ts:162
- 가짜 서버가 모든 snap에 hidden을 적용 → 못 보는 완료 문서도 403. 실제 702(apps/api/src/outputs/basis.ts:191)는 연결된 확정본을 열고 docId를 볼 수 있는 최근 완료 문서 또는 null로 준다. 반대로 결재 중 basis=work는 실제(basis.ts:160)는 결재 중 버전의 문서 열람 판정으로 막지만, 가짜는 fixture에 hidden을 따로 줘야만 막힌다.
- 고칠 것: 가짜 서버 판정을 basis.ts와 같은 규칙으로 — 작업본 접근은 결재 중 버전 문서 열람 판정, 완료 문서 snap은 확정본 열기 + docId 규칙. 두 사례 시험.

## [TP2703b-03] 높음 — outputsServer.ts 내려받기 · 만들기 검사 순서 · 오류 코드
- 실제 702는 본문 필드 검증 · 사유 정규화를 기준 선택보다 먼저 하고(apps/api/src/outputs/outputs.service.ts:86), 조회 범위 거절은 FORBIDDEN_SCOPE로 내려받기 권한(out.export) 거절과 구분한다(outputs.service.ts:286). 가짜 서버는 순서가 다르고 범위 거절을 일반 FORBIDDEN으로 줘 FORBIDDEN_SCOPE 분기를 시험할 수 없다.
- 고칠 것: 가짜 서버 순서 · 코드를 실제와 같게. 형식 오류 · 범위 거절이 개인정보 사유 요구보다 먼저 나오는 사례 시험. 화면이 FORBIDDEN_SCOPE를 받으면 어떻게 보이는지 확인(이미 처리가 있으면 시험만).

## 고치지 않는 것(followups — 704)
- 04 내려받기 실패에 snapshotDenied 미적용(F-489) · 05 가짜 목록 cursor 형식(F-490) · 06 가짜 준수율 정책 미적용(F-491).

## 시험(수정 회차)
- npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/ddl-page.test.ts apps/web/test/ddl-units.test.ts apps/web/test/outputs-page.test.ts`. trace:test · npm install 금지.
- 커밋 메시지: 기존 형식 + "수정 1 · opus medium · 리뷰 sol medium 높음 3".
보고(worker_done): 커밋 · RED→GREEN · 명령별 통과/실패/건너뜀 수.
