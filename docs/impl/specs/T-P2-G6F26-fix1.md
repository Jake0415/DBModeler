역할: fe (계약 · BE 포함 — D-086 범위 예외)
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F26-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F26.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-086-p2-g6f08-adopt-fix3-sig-redesign.md(덧붙임 1 · 2)
작업: T-P2-G6F26 수정 1 — 같은 worktree · 브랜치(t-p2-g6f26 · Jake0415/t-p2-g6f26, 마지막 be12fd58)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md · docs/impl/roles/contract.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(치명) — sig가 원본 값 JSON이라 속성 req · 엔터티 reqDoc(신청 문서 ID)가 그대로 응답에 실림. 열람 불가로 doc을 생략해도 sig로 노출(packages/rules/src/judge-sig.ts 20) | **고친다** — sig는 판정 입력의 **해시 지문**(예: 정규화한 입력 문자열의 SHA-256 앞부분, 서버 · 화면이 같은 함수 사용)으로. 원문 ID · 이름이 sig에서 복원되지 않아야 한다. 화면 · worker가 같은 함수(rules)를 쓰므로 해시는 브라우저 · Node 둘 다 동기로 도는 순수 JS 구현(의존성 추가 금지 — 잠금 파일 금지)으로. 시험: 단위 = 같은 입력 같은 sig · 한 칸 달라지면 다른 sig · sig에 문서 ID 문자열 없음. 통합 = 열람 불가 계정의 std-align(또는 sig를 싣는 모든 응답) 본문 전체에 그 문서 ID 문자열이 없음 |
| 02(높음) — 엔터티가 다른데 속성 ID가 같으면 마지막 판정을 두 행에 붙이고 sig 저장 INSERT가 기본 키 충돌(apps/worker/src/judge/rows.ts 72 · packages/db/src/schema-judge.ts 147 · gridModel.ts 37) | **고친다** — 판정 · sig · 화면 조회를 **엔터티 · 속성 복합 식별**로 맞춘다. 지금 저장 키로 두 행이 구분되지 않으면: 기본 키를 바꾸는 마이그레이션이 필요한지 먼저 확인하고, **필요하면 고치기 전에 멈추고 `orca orchestration ask`로 묻는다**(D-086 덧붙임 1은 sig 칸 추가만 승인). 필요 없으면(예: 이미 entity 칸이 키에 있음) 그대로 진행. 통합 시험: 두 엔터티에 같은 속성 ID → 판정 성공 · 행별 판정 · sig가 각자 맞음 · 화면 단위 시험도 두 행 구분 |
| 03(높음) — 이전 제출 · 확정 사본의 body.extra는 worker 판정에 병합되나 화면 사본 복원(packages/model-doc/src/snapshot.ts 160)이 잃어 s · reqDoc이 extra에만 있으면 sig 영영 불일치 | **고친다** — 화면 sig 입력도 worker(apps/worker/src/judge/context.ts 25)와 **같은 우선순위**로 extra를 병합한다. 가능하면 병합 규칙을 rules의 한 함수로 모아 worker · 화면이 함께 쓴다. packages/model-doc 수정이 필요하면 snapshot 복원의 extra 보존만(D-086 덧붙임 2). 시험: judge.test.ts j4 같은 사본(값이 extra에만)에서 서버 sig = 화면 sig |
| 04(높음) — 재조회 중 빈 목록 · 조회 실패 한 번에 jd가 사라지고 대기 키가 비워져 재조회 · 포커스 재개가 멈춤(AttrGrid.tsx 84 · 114) | **고친다** — 빈 목록 · 일시 실패에도 대기 상태와 시도 수를 유지하고 상한까지 재조회. 화면 시험: 대기 중 실패 → 다음 응답에서 sig 일치 → 판정 수용 · 포커스 재개 |
| 05(중간) — 첫 응답도 재조회 횟수에 들어감 · 시험이 실제 요청 수를 안 봄(AttrGrid.tsx 121) | **함께 고친다**(작은 일) — 대기 시작 뒤 재조회만 세고 시험은 실제 요청 수를 단언 |
| 06(중간) — 판 4 → 5 재구축 실패 시 markJudgeHead 규칙 판 조건 때문에 failed 미기록(build.ts 221 · judge-store.ts 245) | 넘김(F-775, P3) |

## 범위
- D-086 범위 예외 그대로: packages/rules(judge-sig 등) · packages/api-client(조각 설명 · 생성물 — sig 설명을 ‘해시 지문’으로) · packages/db(쿼리 · 0021 범위 안, 새 마이그레이션은 위 02 조건) · apps/worker/src/judge · apps/api(sig 싣는 곳) · apps/web 표 보기 + 시험.
- 덧붙임 2: packages/model-doc/src/snapshot.ts 복원의 extra 보존(필요할 때만).
- 금지: 잠금 파일(의존성 추가 없음) · PERMS · 목업 · e2e.
- 계약 조각을 바꾸면 `npm run api:export && npm run api:generate`로 생성물도 다시 만든다(손으로 고치지 않음). 계약을 바꾼 worktree의 typecheck는 main dist를 보므로(F-726) 필요하면 임시 tsconfig paths로 확인하고 보고에 적는다.

## 검사(G1)
- `npm run typecheck` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/web/test/model-g6f08-units.test.ts apps/worker` + 바꾼 시험 파일
- 통합: worker judge · api std-align(`npm run test:integration` 중 해당 파일)
- RED → GREEN 증거(01 · 02 · 03 · 04 · 05 각각). 시도는 3번 · 30분 안에서. E2E는 돌리지 않는다.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
