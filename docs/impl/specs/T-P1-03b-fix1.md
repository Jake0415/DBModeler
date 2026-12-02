역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-03b.md
작업: T-P1-03b 수정 1 — UTC 다음 달 파티션 · 트랜잭션 전용 서명 · 중첩 비밀 칸 가림 · DB 주소 비밀 값 로그
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 원래 지시서 · 설계 §13.5 · §13.6 · 리뷰 지적(아래)
범위(쓰기 허용 경로): 원래 지시서 범위와 같음(packages/db/** · packages/domain/src/audit.ts · packages/domain/test/** · vitest.integration.config.ts include 줄 · apps/api/test/integration/migrate.smoke.test.ts 승인된 줄 · docs/impl/test-runs/). **0001_audit_partition.sql은 아직 병합 전이라 고쳐도 된다**(새 0002를 만들지 않는다) — 고치면 rollback/0001-down.sql의 해시 점검 값도 맞추고, 보고에 새 sha256(LF)을 적는다(병합 때 조정자가 개발 DB neodb를 되돌린 뒤 다시 적용).
의존 · 이어받기: 같은 worktree t-p1-03b · 브랜치 Jake0415/t-p1-03b · 직전 검토 SHA 1a8141a. **npm install 금지**(접합 — F-084). DB 명령은 이 worktree DB에만(.env — migrate가 찍는 ‘대상 DB’ 줄 확인). 개발 DB neodb에 붙지 않는다.
권한 영향: 없음
추적 ID: 없음

앞 회차(리뷰 — 막는 지적, 채택):
- [TP103b-01] 높음 · 0001_audit_partition.sql:70 — `timestamptz + interval '1 month'`가 세션 시간대로 계산돼, 비UTC 세션(예 America/New_York)에서 `2026-03-01 00:30 UTC`면 다음 UTC 달(4월) 파티션이 빠진다. 고칠 것: UTC 월초를 먼저 구한 뒤(`date_trunc('month', ts AT TIME ZONE 'UTC')`) 달을 더하고 다시 UTC로. TS 도우미(ensureAuditPartitions · auditPartitionsToEnsure)도 같은 규칙인지 확인. 시험: 비UTC 세션(`SET TIME ZONE 'America/New_York'` · 'Asia/Seoul')에서 UTC 월초 경계 · 월말 경계 시각으로 ensure_events_partitions → 이번 달 · 다음 달 둘 다 생성.
- [TP103b-02] 높음 · packages/db/src/audit.ts:110 — `insertAudit(tx: Pick<Db,'insert'>)`가 루트 DB도 받아 업무 변경과 감사를 따로 커밋할 수 있다. 고칠 것: 실제 Drizzle 트랜잭션 타입(예 `PgTransaction<…>` · 또는 `Parameters<Parameters<Db['transaction']>[0]>[0]`)으로 제한. 시험: 루트 DB를 넘기면 타입 오류(`// @ts-expect-error` 시험 — tsc가 실제로 검사하는 파일에) · 통합: 트랜잭션 안 insertAudit + 업무 변경 → 롤백하면 감사 행도 0.
- [TP103b-03] 높음 · packages/domain/src/audit.ts:96 · db audit.ts:101–102 — auditDiff가 최상위 키만 가리고, auditRow는 before/after JSON을 그대로 저장 → 중첩된 비밀번호 해시 · 토큰이 감사에 남는다. 고칠 것: **저장 경계(auditRow/insertAudit)에서** 깊이 상관없이 민감 키(pwHash · password · passwordHash · token · secret · 그 밖 지금 목록 — 대소문자 · `_` 변형 포함) 값을 '(가림)'으로, 배열 안 객체 포함. auditDiff를 거치지 않은 직접 입력도 가려진다. 시험: 생성(before null) · 수정 · 삭제(after null) · 중첩 객체 · 배열 · 직접 입력 · 키 변형.
- [TP103b-04] 높음 · packages/db/src/index.ts:15 · scripts/migrate.ts:13 · seed.ts:28 — URL 파싱 실패 때 `ERR_INVALID_URL`이 원본 DATABASE_URL(비밀번호 포함)을 담아 console.error로 찍힌다. 고칠 것: describeDbTarget · 연결 오류 처리에서 URL 원문을 담지 않는 오류로 바꾸고(호스트 · DB 이름만, 비밀번호 '***'), migrate · seed 실패 로그에도 원문이 없게. 시험: 잘못된 URL(비밀번호 포함) → 던져진 오류 메시지 · 로그 출력(console 가로채기)에 비밀번호 문자열이 없음.
- 고치지 않음(후속): [TP103b-05] 중간(무한 시각 · 기원전 at — 0001 사전 점검) → F-098 · [TP103b-06] 중간(파티션 함수 = 호출자 권한, 앱 역할은 못 만듦) → F-099(T-P1-17 지시서 필수) · [TP103b-07] 중간(rollback이 0001이 최신인지 확인 안 함) → F-100. [TP103b-08] 낮음 기각(기대 배열 변경은 조정자 승인 범위 안).

완료 기준:
- 회귀 시험 RED → GREEN(위 지적마다 1건 이상, RED 실패 이유 발췌) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · `npm run test:integration` 통과 n · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- 이 worktree DB에서 `npm run db:migrate`(-Reset 뒤 시드 있음 · 없음) 성공 · `npm run build` exit 0 · `npm run lint` 오류 0
- 0001을 고쳤으면 새 sha256(LF) · rollback 해시 점검 값 맞춤 · rollback 통합 시험 통과
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-03b --gate G1 --round 1 --model "claude-opus-5-5 · xhigh"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npm run db:migrate · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · 루트 package.json · lock · 옛 표 DROP · 0000 수정 · 개발 DB neodb 접속 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 0001 새 sha256.
Placement: this machine (local), the user named it.
