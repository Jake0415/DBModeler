역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F29-review.md, 처음 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F29.md, 결정 D-089(덧붙임 1 포함)
작업: T-P2-G6F29 수정 1 — 같은 worktree · 브랜치(t-p2-g6f29 · Jake0415/t-p2-g6f29, 마지막 43d017ae)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.
> 범위: D-089 범위(apps/web · packages/rules/src/compliance.ts · apps/api/src/outputs) + 결재 기록 경로(submitMetaOf가 있는 apps/api 파일)와 그 시험. 계약 조각 · 생성물 · 잠금 파일 · PERMS · 마이그레이션은 바꾸지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) entityTerms 미전달 — 물리명 불일치를 연결 여부만 봄 | **이번에 안 고침** — 이미 F-788(P3). 세 경로(화면 · 산출물 · 결재 기록)가 같은 기준으로 맞으면 G6 목표는 충족. D-089 덧붙임 1 |
| 02(높음) 사본 화면 CompBar가 사본 본문 extra를 안 넣음 → 사본 산출물 100% · 화면 0% | **고친다** — CompBar도 AttrGrid처럼 사본 본문 extra(snapshotExtraOf)를 넣고, 산출물 judgedModel과 **같은 우선순위**(문서 표시가 이김 · 본문에만 있는 값 보존)로 병합. 같은 병합 함수를 쓰면 더 좋다(rules에 두어도 됨) |
| 03(높음) 결재 기록은 stdJudgeMap(run.rows), 화면 · 산출물은 저장된 s → 자동 비대상 속성 처리 차이로 분모 · 미준수 수가 갈림 | **고친다** — 같은 모델에서 세 경로의 준수율 · 분모 · 미준수 수가 같아야 한다. 기준은 **MD-55**(평가 대상만 분모 · 대상 없으면 ‘미산정’): 자동 비대상이 MD-55상 평가 대상이 아니면 세 경로 모두에서 빠지게 하라(rules complianceOf 한 곳에서). 결재 재검사(막기 판정)는 그대로 둔다 — 표시용 준수율만 맞춘다 |
| 04(중간) 엔터티만 미준수면 바로가기 ‘없음’ | 이미 F-787(P3) — 안 고침 |
| 05(중간) 병합 우선순위 단언이 약함 | **02를 고치면서 함께**: 같은 id에 상충하는 표시를 넣어 문서 표시가 이기고 본문에만 있는 값이 남는지 단위 시험 1건. 통합 `?snap=` 값 비교는 선택 |

## 시험
- 02 · 03마다 RED → GREEN: 사본(extra에만 term · s:'ok')에서 화면 = 산출물, model-versions 신청 모델(자동 비대상 2)에서 결재 기록 = 산출물 = 화면(분모 · 미준수 수까지).

## 검사
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 패키지 · 앱 시험>` · `npm run test:integration`(출력은 `> "$TEMP/g6f29i.log"`로 받아 `grep -a "Test Files\|Tests \|FAIL"`만 본다)
- E2E(여유 메모리 6GB 이상이면): `npx playwright test e2e/behaviors/req-g6b16-a.spec.ts -g "MD-41" --workers=1` 1번.
- 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 세 경로 대조 표(분모 · 미준수 · %) · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
