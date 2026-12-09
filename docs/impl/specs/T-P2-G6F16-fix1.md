역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F16-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F16.md(## 할 일 4 · 5 · 7 · 10)
작업: T-P2-G6F16 수정 1 — 같은 worktree · 브랜치(t-p2-g6f16 · Jake0415/t-p2-g6f16, 마지막 e6e141ec)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 먼저
- `git merge --no-edit main`으로 main을 받는다(G6F17 · 픽스처 복구가 들어와 있다 — apps/web 타입 오류 62건이 사라져야 한다). 충돌이 나면 멈추고 조정자에게 묻는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F16-01(치명) — 사용 건수 집계가 영역 · 버전 · 상태만 맞춰 판정 투영을 읽어, 같은 버전을 다시 제출하면 비동기 재구축 전까지 **이전 사본**의 건수가 `use` · `usageTotal` · `impact`로 나감(dict-usage.ts 158) | **고친다** — 열람 판정을 통과한 원본(사본 id 또는 사본 해시 · 원본 종류)과 투영의 원본을 맞춰 대조한다. 맞는 투영이 아직 없으면 그 버전은 건수에서 빼거나 ‘다시 짓는 중’으로 둔다(지어낸 수를 내지 않음) — 고른 쪽을 보고. 재제출 뒤 옛 투영이 남은 경우를 통합 시험으로 |
| TPG6F16-02(높음) — worker가 미리 계산한 `mark` 계획이 결재 트랜잭션이 머리를 `stale`로 바꾼 뒤에도 `fresh`로 덮을 수 있음(apps/worker/src/judge/scan.ts 110 · `markJudgeHead`) | **고친다** — mark는 계획할 때 본 머리 상태(세대 · 갱신 시각 등)가 그대로일 때만 적용(조건부 갱신). 결재 쓰기가 끼어든 경우를 시험으로(계획 → 결재 stale → mark 적용 시도 → stale 유지 → 다시 지은 뒤 fresh). **항목 반려 직후 stale**과 **전이 실패(롤백) 때 머리 상태 그대로**도 이 시험 파일에 함께 단언한다(리뷰 07) |
| TPG6F16-03(높음) — 상세 `approveBlock`은 그 단계의 승인 자격을 보는데, 실행 쪽 NOT_ACTOR 해석은 신청자 여부 · 자기 승인 정책만 봄 → 최종 승인 권한만 가진 신청자가 자기 문서의 DA 단계에서 상세엔 막힘 표시 없이 실행은 403(approvals.service.ts 149) | **고친다** — 상세와 실행이 **같은 판정 함수**의 같은 결과(막힘 사유)를 쓴다. 지적한 조건(최종 승인 권한만 가진 신청자 · DA 단계)을 통합 시험으로: 상세의 approveBlock과 실행 응답이 같은 사유 |
| TPG6F16-04(높음) — `impact.use` · 경고의 작업본 건수가 엔터티와 속성을 함께 셈(doc-impact.ts 101) — 계약은 모델 **컬럼** 수 | **고친다** — 속성(컬럼) 행만 센다. 엔터티에만 연결된 사전 항목이 0으로 나오는 시험 |
| TPG6F16-05 · 06(중간) — 상세 영향의 항목별 반복 질의 · 접두 검색 forbidHit | 넘김(followups) — 고치지 않는다 |

## 범위
- apps/api(approvals · dict) · apps/worker(judge) + 시험. packages/* · apps/web · e2e 금지. 바뀐 쪽 외의 동작은 건드리지 않는다.

## 검사(G1)
- `npm run typecheck`(main 받은 뒤 오류 0이어야 한다) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api apps/worker` · `npm run test:integration`(결재 · 사전 · 판정 관련 파일 — 그리고 전체 1회)
- 합격 E2E: 여유 메모리 7GB 이상이면 지시서 원문의 107 · 114 · 115 · 118만 `-g`로(보강 브랜치 파일을 가져와 쓰고 커밋하지 않음). 7GB 미만이면 돌리지 않고 보고.
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(지적 4건 각각). 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 01에서 고른 쪽 · 스스로 정한 것 · 커밋 해시.
