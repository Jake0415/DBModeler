역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-03b 재리뷰 1 — 수정 1(UTC 월 파티션 · insertAudit 트랜잭션 타입 · 깊은 비밀 가림 · DB 주소 오류 로그) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-03b-fix1.md · docs/arch/01-backend-architecture-v1.md §3(118줄) · §13.5 · §13.6 · docs/impl/03-test-plan.md §0-2
검토 대상: worktree t-p1-03b(브랜치 Jake0415/t-p1-03b) · 범위 1a8141a..29a00e8(직전 검토 SHA 1a8141a)
바뀐 파일: packages/db/migrations/0001_audit_partition.sql(병합 전이라 제자리 수정) · packages/db/rollback/0001-down.sql · packages/db/src/audit.ts · index.ts · scripts/migrate.ts · scripts/seed.ts · packages/domain/src/audit.ts · packages/db/test/**(새 audit-tx-type · typecheck · fixtures/0001 처음 사본 · db-scripts 통합) · packages/domain/test/audit.test.ts · docs/impl/test-runs/20261202-1726_T-P1-03b_수정1.*
명령: `git diff 1a8141a..29a00e8`
추적 ID: 없음

앞 회차 지적: [TP103b-01] 비UTC 세션에서 다음 UTC 달 파티션 빠짐 · [TP103b-02] insertAudit이 루트 DB를 받음 · [TP103b-03] 중첩 비밀 칸 원문 저장 · [TP103b-04] 잘못된 DATABASE_URL 오류가 비밀번호를 로그에 남김. 구현자: 0001 새 sha256 7daf666f…, rollback 해시 점검이 처음(19e0064a…)과 새 해시 **둘 다** 받음(개발 DB neodb에 처음 0001이 적용돼 있어 병합 때 되돌리기 → 새 0001 적용 순서를 위해).

볼 것: ① 지적 4건 해결 여부(경계 시각 · 시간대 · DateStyle 무관 · 타입 시험이 실제로 루트 DB를 막는지 · 민감 키 판정이 과하게 넓거나 좁지 않은지 · formatDbError가 주소 원문 · 비밀번호를 남기지 않는지) ② rollback이 두 해시를 받는 것이 안전한가(다른 내용의 0001을 지우지 않는지 — 두 판이 같은 개체만 만드는지) ③ 0001이 데이터를 지우거나 기존 행을 잃지 않는지(데이터 보존) ④ 고친 부분의 새 문제 ⑤ 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 변경 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 통합 시험(컨테이너) 실행. 읽기 · git diff · git show · `npx vitest run packages/db/test packages/domain/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP103b-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
