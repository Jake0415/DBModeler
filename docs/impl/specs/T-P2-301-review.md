역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-301.md, docs/arch/01-backend-architecture-v1.md §5.4 · §13(§13이 앞 절보다 우선)
작업: T-P2-301 리뷰 — 범위 `main...0b87d11`(worktree t-p2-301, 브랜치 Jake0415/t-p2-301; 기준은 merge-base)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 0008 intake 마이그레이션: batches · batch_issues · model_drafts — PK · FK(ON DELETE: areas · change_batches SET NULL, issues · drafts CASCADE) · 검사 제약(상태 · 대상 · 해시 · 이름 길이 = areas_name_ck) · 색인, journal · snapshot(prevId = 0007)이 drizzle 규칙대로인지.
- DB 권한: batches DELETE 없음(입력 근거 보존), issues · drafts는 갈아 끼움용 DELETE, ro SELECT, backup 없음, ALTER DEFAULT PRIVILEGES — 최소 권한인지.
- 입력 근거 고정(ARCH-13.7): file_sha256 · base_ver · base_seq · basis가 적용 때 재판정 · IMPORT_PLAN_CHANGED 판정에 충분한지(302가 이 계약만으로 구현 가능한지).
- 공용 헤더 매핑(rules header-map): mapHeaders · pickRow가 목업(가져오기 화면 SC-36a · app.js 헤더 연결 · 예전 18열 · 뒤집힌 NULL 허용 열)과 같은지, 사전 일괄(P3 SC-13)이 overrides로 재사용 가능한지, 순수 계산(브라우저 · 서버 공통).
- API 조각 model-imports.openapi.json: operation 9개의 x-perm(model.edit · 새 영역 area.create · model.view) · x-errors · If-Match(rev) · Idempotency-Key · 응답 예시가 기존 조각 규칙(contract-check)과 목업 문구와 맞는지. 오류 코드 4개(413 포함) errors.ts · messages.ts 일치.
- 범위: packages/db · domain · rules · api-client만, 잠금 파일 변경 없음.
## 이미 판정된 것(지적하지 말 것 — 조정자 수용)
- 초안 = 파일 중립 모양(model-doc 모양 아님) · 행 10만 · 셀 200만 · 읽기 120초 상한은 302 측정 뒤 조정 · 양식 내려받기 · 검사 결과 파일은 FE 생성(서버 끝점 없음) · 매핑 고치기 화면은 P3 · undo는 계약만(구현은 302) · batch_rows · baselines · candidates는 P3.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2301-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
