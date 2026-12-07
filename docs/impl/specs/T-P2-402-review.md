역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P2-402 리뷰 — 처음(05fbdfc..0ff6146)
난이도: L4
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P2-402.md(완료 기준 · 범위) · docs/arch/01-backend-architecture-v1.md §2.2 · §5.3 · §13.1(쓰기 검증 · 거부의 뜻 · 안정 id · 제자리 지움) · 목업 docs/ux/mockups/model.html(makeRel · fkPlan · fkApply · dupFlow) · docs/ux/16-attribute-edit-grid.md 155 · 157줄 · 추적 행 RP-R01 · RP-R02 · LG-R07
검토 대상: worktree t-p2-402 · 범위 05fbdfc..0ff6146
명령: `git diff 05fbdfc..0ff6146` (package-lock.json은 yjs · lib0 · isomorphic.js · workspace 등록만인지 확인)

볼 것: 문서 구조가 설계 §13.1과 맞는가(안정 id · 제자리 지움/되살리기 · FK 짝 위치), validateUpdate가 ‘그 갱신이 새로 만든 손상만’ 세며 원래 문서를 바꾸지 않는가, applyFkPlan · transactAtomic이 중간 오류 때 문서를 그대로 두는가(한 Y 트랜잭션), 스냅샷 왕복 · canonicalize 결정성, 동시 편집 시험이 실제로 다른 순서 · 다른 결과를 검사하는가, 시험 누락 · 추적 ID 누락 · TDD 증거 · 커버리지.
조정자 답(지적하지 않음): 시험 층 규칙(2026-12-07)으로 G1에서 trace:test · test:record 요약 없음 · 전체 npm test의 api · scripts 시간 초과는 F-263 환경 문제 · 300 엔터티 성능 · 참조 사본 수정 거부 · 갱신 크기 상한 · 보정 트랜잭션은 403 몫 · M:N 교차 엔터티 만들기는 406 몫 · modelInvariants 위치(rules로 옮길지)는 조정자가 후속으로 결정 · 루트 vitest alias는 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show · (필요하면) npx vitest run packages/model-doc만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP2402-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
