역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-200.md
작업: T-P2-200 리뷰 — 범위 `main...2564fdf`(worktree t-p2-200, apps/worker 새 workspace · 루트 package.json · lock(pg-boss 추가분) · .env.example · docs/arch/02-dev-setup.md)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 설계 §2.2 · §13.5 · §14.2와 맞는지: pg-boss 12 · ESM · 작업 등록 규칙(이름 `<모듈>.<동작>` · timeoutSec 필수 · retry 범위) · dedupeKey(exclusive + singletonKey) · 정상 종료(진행 중 작업 · 시간 제한) · /healthz · /readyz.
- DB 권한(T-P1-17 원칙): 런타임 neodb_app은 DDL 없음(migrate:false · reindex:false), 설치 명령만 소유 계정. pgboss 스키마 GRANT가 필요한 만큼만인지(CREATE 회수 · TRUNCATE 없음 · PUBLIC 회수), 권한 약화가 없는지.
- 시험(단위 53 · 통합 13)이 정상 · 거부 · 실패 경로를 실제로 단언하는지, 종료 · 재시도 시험이 시간에 기대 불안정하지 않은지.
- lock 파일 변경이 pg-boss 딸린 것 추가뿐인지(지운 줄 0).
## 지적하지 않음
운영 compose job-worker · Dockerfile 연결 · 배포 순서(followups F-295), 실패 목록 화면 · redrive · reindex 정기 작업 · 지표(P6), WORKER_HEALTH_PORT를 worktree-env가 배정하지 않음(F-296), 시험 헬퍼를 apps/api에서 가져다 씀(공용 위치 미정), G1 test-runs 요약 없음(속도 규칙 6).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show · (필요하면) npx vitest run apps/worker만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2200-). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
