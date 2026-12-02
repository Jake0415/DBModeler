역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-03b 리뷰 — 감사 테이블 계약(전후 값 · 월 범위 파티션 · 데이터 보존 마이그레이션 0001 · 같은 트랜잭션 규칙)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-03b.md · docs/arch/01-backend-architecture-v1.md §3(118줄 — 추가만 · 월 파티션 · 5년) · §13.5 · §13.6 · docs/impl/03-test-plan.md §0-2
검토 대상: worktree t-p1-03b(브랜치 Jake0415/t-p1-03b) · 범위 f9f62a5..1a8141a
바뀐 파일: packages/domain/src/audit.ts · index.ts · test/audit.test.ts · packages/db/src/schema.ts · src/audit.ts · src/index.ts · src/scripts/migrate.ts · seed.ts · package.json · migrations/0001_audit_partition.sql · meta/* · rollback/0001-down.sql · test/** · vitest.integration.config.ts(include 줄) · apps/api/test/integration/migrate.smoke.test.ts(조정자 승인 범위 확장 — 표 목록 쿼리 줄만) · docs/impl/test-runs/20261202-1708_T-P1-03b_처음.*
명령: `git diff f9f62a5..1a8141a`
추적 ID: 없음

중점:
1. **데이터 보존**: 0001이 어떤 경우에도 행을 잃지 않는가 — 한 트랜잭션인지(drizzle 마이그레이터가 실제로 한 트랜잭션으로 묶는지 근거) · 대조 함수(행 수 + EXCEPT)가 중복 행 · NULL 값에서 놓치는 것이 없는가 · 옛 표 DROP 없음 · 시퀀스 이어 가기(setval)가 동시 쓰기 · 빈 표에서 맞는가 · 옛 행 at이 NULL이거나 아주 오래된 달이면.
2. **파티션**: UTC 달 경계 계산(월말 · 연말 · 시간대) · ensure 함수의 동시 호출 안전(자문 잠금 + 재확인) · 기본 파티션 없음 정책(파티션 없는 달 = 쓰기 실패 → 업무 롤백)이 운영 위험인지 — 시작 때 · 주기 확인이 BE 몫으로 넘어가는 동안의 공백. T-P1-17(앱 계정 INSERT · SELECT만)과 부딪힘(구현자 보고 — SECURITY DEFINER 제안)이 막는 문제인지.
3. **같은 트랜잭션 규칙**: AuditWriter<Tx>.write(tx, input) 서명 · auditTxFor 규칙(거부 · 실패 = 롤백 뒤 자체 트랜잭션)이 설계 §13.6과 맞는가 · auditDiff 민감 칸 가림 목록이 충분한가(감사에 비밀번호 해시 · 토큰이 들어갈 길).
4. **보안 · 환경**: migrate · seed의 --env-file-if-exists · describeDbTarget 로그가 비밀 값(비밀번호 들어간 DATABASE_URL)을 찍지 않는가 · rollback/0001-down.sql이 실수로 실행될 길(마이그레이션 폴더 밖인지 · 사전 점검)
5. 시험이 허용 · 거부 · 경계를 실제로 단언하는가 · 통합 시험 건너뜀 0 · 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 변경 없음(apps/api는 승인된 줄만).

금지: 파일 수정 · 커밋 · npm install · db:migrate · trace:test · test:record · test:integration(컨테이너) 실행. 읽기 · git diff · git show · `npx vitest run packages/domain/test packages/db/test --exclude "**/integration/**"`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP103b-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
