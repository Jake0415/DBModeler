역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-702.md(끝의 ‘조정자 추가(2026-12-08, 601b 결과)’ 포함)
작업: T-P2-702 리뷰 — 범위 `33b05d9...8e501fc`(worktree t-p2-702, 브랜치 Jake0415/t-p2-702). BE L3(outputs — 제품 API · 권한 · 감사, 수정 5회 규칙).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 권한: 8개 operation의 가드(x-perm) + 서비스 재검사, 영역 범위 403 FORBIDDEN_SCOPE · 404 판정(lookupDenyCode), 제출 사본 열람(canUserSeeDoc — 신청자 · 결재선), 결재 중 작업본을 못 보는 사람에게 403(결정 ③), review 행 목록 거름 · exportsGet 404. 열람할 수 없는 문서 내용이 응답 · 파일 · 오류 detail로 새지 않는지.
- 기준 고르기(basis.ts resolveBasis): 기본값 순서(최신 확정본 → 볼 수 있는 review → 작업본), confirmed docId(F-449 — 열람 가능한 완료 문서 중 최근), ended + step, 다른 영역 · 모델 사본 404, 동시성(결재 상태가 바뀌는 사이 판정 · 내려받기).
- 내려받기 검사 순서 ①~⑧(작업자 보고 그대로인지), expectedHash · basis 불일치 409 STALE, 게이트 B 재판정 409, 개인정보 reason, 실행자 재검사(세션 rev), 행 done + 감사가 한 트랜잭션 · 감사 실패 시 행 없음, 커밋 뒤 스트리밍.
- exportsCreate: queued 행 + pg_notify(EXPORT_QUEUE_CHANNEL)가 트랜잭션 안(커밋 때 전달), Idempotency-Key 범위, worker table-def(exceljs 스트리밍) 실패 · 회수 · 재시도 · 깨우기(table-def-wake 재연결), 파일 받기 409 상태들 · 받을 때마다 감사.
- 감사 kinds 4줄 · 응답 머리(filename · filename* · X-Export-Id — 머리 주입 · 경로 글자), DDL 파일 BOM.
- 생성물(openapi.json · api-client generated)은 스크립트 산출물인지만(손 수정 여부), 계약 조각과 일치.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2702-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
