역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P2-401 리뷰 — 처음(05fbdfc..e91c780)
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P2-401.md(완료 기준 · 범위) · docs/arch/01-backend-architecture-v1.md §3 · §4.2 · §13.1 · §13.2(조회 범위 403/404) · 목업 docs/ux/mockups/system.html · settings.html(시스템 탭 · 등록 — DBMS는 등록 뒤 못 바꿈) · assets/app.js(RULES0 · physBy · fkPlan 이름 규칙) · packages/rules PERMS · docs/ux/15-rbac.md · 29-rbac-r2.md · 추적 행 RP-R01 · PH-R03 · ST-R02 · MD-40
검토 대상: worktree t-p2-401 · 범위 05fbdfc..e91c780
명령: `git diff 05fbdfc..e91c780`

볼 것: 0004 마이그레이션(제약 · 트리거 · 부분 고유 · 권한 GRANT · neodb_app/neodb_ro 범위)과 drizzle 스키마 일치, 버전 전이 표가 설계 · 목업과 맞는가, physType · physName이 목업 physBy · 명명 템플릿과 같은 결과인가, 계약 조각(x-perm · x-errors · If-Match · Idempotency-Key · 조회 범위 403 FORBIDDEN_SCOPE/404)과 권한(PERMS) · denyCodeOf 표, 시드 다시 실행 안전, 시험 누락 · 추적 ID 누락 · TDD 증거 · 커버리지.
조정자 답(지적하지 않음): 시험 층 규칙(2026-12-07)으로 G1에서 trace:test · test:record 요약 없음 · release-bundle 시간 초과는 F-263 환경 · journal idx · 0004 스냅샷 prevId · schemaFilter · roles.ts 스키마 목록 · db-roles 기대 문자열은 101 병합 뒤 조정자가 맞춤(지금 브랜치 단독 기준으로 보지 않음) · api:check CLI에 허용 목록 인자가 없어 조각 단독 검사가 종료 1인 것은 시험 두 개로 대신한 것을 받아들임 · worktree 전용 node_modules 접합(무시 파일) · ydoc_* · 영역 옮기기/복제/삭제 동작은 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP2401-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
