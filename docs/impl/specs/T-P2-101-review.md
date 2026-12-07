역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P2-101 리뷰 — 처음(05fbdfc..df5974f)
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P2-101.md(완료 기준 · 범위) · docs/arch/01-backend-architecture-v1.md §4.2 · §5.1 · §6.1 · §13.4 · §13.5 · 목업 docs/ux/mockups/dictionary.html · std-common.html · assets/std-common.js · docs/spec/da-feature-spec/23(검색 성능 §2 · §6-1) · 추적 행 ST-R01 · ST-R06 · ST-R10
검토 대상: worktree t-p2-101 · 범위 05fbdfc..df5974f
명령: `git diff 05fbdfc..df5974f -- . ':!packages/db/seed-data/common-2025.11.json'` (4.5MB 생성물은 변환 도구 · 시험으로 확인, 통째로 읽지 않는다)

볼 것: 0003 마이그레이션(제약 · 색인 · GRANT · ALTER DEFAULT PRIVILEGES)과 drizzle 스키마 일치, 변환 · 적재가 원본과 건수 · 금칙어 · 이음동의어 · 폐기 상태를 맞추고 다시 실행 안전한가(같은 판 다른 원본이면 멈춤), 검색 규칙(정규화 · LIKE 이스케이프 · 초성 · 커서 · 쪽 상한)이 거짓 결과 · 주입 없이 동작하는가, 계약 조각(x-perm dict.view · x-errors · 조회 범위)과 PERMS, 성능 측정 방법의 타당성, 시험 누락 · 추적 ID 누락 · TDD 증거 · 커버리지.
조정자 답(지적하지 않음): 시험 층 규칙으로 G1에서 trace:test · test:record 없음 · release-bundle 등 전체 npm test 시간 초과는 환경(F-263) · **compose의 --locale=C 한글 trigram 문제와 api.Dockerfile seed-data 복사는 조정자가 도구 작업 T-P2-010으로 처리**(이 브랜치 지적 아님) · api:check 조각 모드 없음(시험으로 대신) · rules · db의 domain 상수 · chosung 사본은 worktree 접합 때문 — 병합 뒤 followup · seed-data JSON 커밋 · journal · schemaFilter는 401과 병합 때 조정자가 맞춤.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP2101-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
