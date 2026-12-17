# T-P6-R05 수정 2 — 재리뷰 1 높음 2(물리 타입 인수 검증) + 남은 가져오기 E2E

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).** **범위 밖 파일은 잠시라도 바꾸지 않는다(RED 확인용 임시 수정 포함) — RED는 시험으로 보인다. git stash 쓰지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.**
> 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6). 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선. **E2E는 여유 메모리 5GB 이상일 때만, 파일 한두 개씩.**

역할: 계약(docs/impl/roles/contract.md). 회차 **수정 2** · 모델 claude-opus-5-5 · medium.
- worktree t-p3-107, 브랜치 **Jake0415/t-p6-r05 그대로**(e76b1924 위에 커밋).
- 지시서 T-P6-R05.md · T-P6-R05-fix1.md, 리뷰 전문 docs/impl/reviews/T-P6-R05-review.md(재리뷰 1 포함), 수정 1 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-r05-fix1.md(E2E 실행 방법 — worktree 패키지 dist용 resolve 훅 참고).

## 고칠 것(막는 실패) — 지적마다 RED → GREEN 시험
1. **[TP6R05-RR1-01] 높음(수정 1 회귀) · packages/rules/src/ddl.ts:79** — MySQL `type: 'DATETIME', len: 3`이 게이트 B는 통과하나 DDL은 `DATETIME`(인수 없는 매핑이 먼저 선택 → 소수 초 정밀도 사라짐). 길이 · 소수가 따로 주어지면 그 인수를 받는 매핑을 우선 — 목업 `typeStr`(docs/ux/mockups/assets/app.js:540)처럼 별도 길이 필드를 다시 붙인다. `DATETIME` + 길이 3 → `DATETIME(3)` 단언, 기존 `number` + 15 · 2 → `NUMBER(15,2)` 유지.
2. **[TP6R05-RR1-02] 높음(TP6R05-01 잔여) · ddl.ts:38 · :83** — DBMS별 인수 검증: Oracle `NUMBER(p,s)`는 p 1 ~ 38, s -84 ~ 127(`NUMBER(4,5)` · `NUMBER(10,-2)` 유효 — 지금 잘못 막음), PostgreSQL `TIMESTAMP(p)` · `TIME(p)`는 0 ~ 6(`TIMESTAMP(7)` 거부). 고정 매핑(예: `TIMESTAMP(0)`)은 지정 값만 허용하고 가변 인수는 **DBMS · 타입별 범위 표**로 검증. 매핑 표에 있는 타입마다 공식 문서 범위를 표로 두고 시험은 경계값(최소 · 최대 · 밖)으로.
3. **남은 가져오기 E2E**: std-import-g6b14-b · term-wizard · term-wizard-g6f5 · rbac/p4-bypass · s08-ddl-gate-b · s16-import-standardize · s18-first-standardize(F-1773 ⑨) · s27-common-edition + 이번 수정이 영향을 주는 DDL E2E(s08-ddl-gate-b 등) — 파일별 통과 · 실패 · 건너뜀. 메모리가 끝내 5GB 미만이면 돌린 것까지 보고하고 남은 목록을 적는다(조정자가 G6에서 확인).

## 범위(쓰기 허용)
packages/rules/src/ddl.ts · 그 시험 · (필요하면) R05 범위 시험. 금지: 그 밖 packages · apps/*/src · 마이그레이션 · e2e(실행만) · 목업 · docs/* · package.json.

## 제출(G1 — 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules` · DDL 관련 api · web 단위 시험 · 통합 model-imports · model-ddl-move · E2E(3번). 끝나면 커밋하고 `worker_done`(지적별 · 시험 수 · 남은 실패 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2 · 재리뷰 1 높음 2.
