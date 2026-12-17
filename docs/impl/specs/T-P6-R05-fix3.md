# T-P6-R05 수정 3 — 재리뷰 2 높음 1(MySQL VARCHAR 매핑 상한 회귀)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 편집 도구로만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 편집).** **범위 밖 파일은 잠시라도 바꾸지 않는다 — RED는 시험으로 보인다. git stash · checkout · reset으로 src를 되돌리지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다(Update now 금지).**
> 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선. **E2E는 여유 메모리 5GB 이상일 때만.**

역할: 계약(docs/impl/roles/contract.md). 회차 **수정 3** · 모델 **Codex gpt-6.3-astra · high**(D-153).
- worktree t-p3-107, 브랜치 **Jake0415/t-p6-r05 그대로**(6f48b926 위).
- 지시서 T-P6-R05.md · T-P6-R05-fix1.md · T-P6-R05-fix2.md, 리뷰 전문 docs/impl/reviews/T-P6-R05-review.md(재리뷰 2 포함).

## 고칠 것(막는 실패) — RED → GREEN 시험
**[TP6R05-RR2-01] 높음 · packages/rules/src/ddl.ts:66** — 수정 2의 DBMS · 타입별 범위 표가 매핑 규칙의 길이 상한을 덮어써서, 수정 1에서 막던 MySQL `VARCHAR(16384)`가 다시 출력된다(기본 매핑은 16,383자 초과부터 `LONGTEXT` — docs/ux/27-datatype-abbreviation.md §4, utf8mb4에서 `VARCHAR(16384)`는 무효).
- 검증은 **매핑 규칙의 상한과 DBMS 범위 표 둘 다** 적용한다(더 좁은 쪽). 범위 표가 매핑 상한을 넓히지 못하게 하는 일반 규칙으로 고친다 — VARCHAR만 땜질하지 않는다.
- 시험: MySQL `VARCHAR(16383)` 허용 · `VARCHAR(16384)` 차단. 수정 2의 경계값 시험(DATETIME(3) · NUMBER(15,2) · Oracle NUMBER p · s 범위 · PostgreSQL TIMESTAMP 0 ~ 6)이 계속 통과.

## 고치지 않는 것(followups)
[TP6R05-RR2-02] TIME(n) 경계 시험(F-1812) — 손대지 않는다.

## 범위(쓰기 허용)
packages/rules/src/ddl.ts · packages/rules/test/*(gate-b · ddl). 금지: 그 밖 packages · apps/* · 마이그레이션 · e2e · 목업 · docs/* · package.json.

## 제출(G1 — 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules` · DDL 관련 api 단위 시험 · (메모리 5GB 이상) `npx playwright test e2e/scenarios/s08-ddl-gate-b.spec.ts` — 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`(지적별 · 시험 수 · 남은 실패 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + gpt-6.3-astra high · 수정 3 · 재리뷰 2 높음 1.
