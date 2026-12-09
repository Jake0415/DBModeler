역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F10-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F10.md(## 할 일 1 · 2), 결정 D:/project/DBModeler/docs/impl/decisions/D-070-p2-g6b01-model-spec.md(1번), 목업 docs/ux/mockups/model.html의 [v<n+1> 작업 시작] · assets/app.js의 같은 동작(목업 = 사양)
작업: T-P2-G6F10 수정 1 — 같은 worktree · 브랜치(t-p2-g6f10 · Jake0415/t-p2-g6f10, 마지막 fc4e742d)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 먼저
- `git merge --no-edit main`으로 main을 받는다. 충돌이 나면 멈추고 조정자에게 묻는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F10-01(높음) — 중복 확정 신청 응답의 `detail.docId` · 메시지가 그 진행 중 문서를 **볼 수 없는** 다른 모델러에게 문서 번호를 줌(model-versions.service.ts 60) | **고친다** — 기존 열람 판정(`canUserSeeDoc` 등 결재 열람과 같은 함수)을 지나면 번호를 주고, 못 보면 번호 없이 ‘이미 진행 중인 확정 신청이 있습니다’만(코드는 그대로 CONFLICT_DUPLICATE). 통합 시험: 볼 수 있는 계정 = 번호 있음 · 같은 영역의 볼 수 없는 모델러 = 번호 없음 |
| TPG6F10-02(높음) — 자동 생성을 없앴는데 화면의 [v<n+1> 작업 시작]은 아직 흐림 + ‘준비 중’이라, 이 브랜치만 병합하면 확정 뒤 다음 작업을 시작할 길이 없음(confirmRules.ts 179 · ConfirmButton.tsx 44) | **고친다 — 이번 수정에 화면 연결까지 넣는다(조정자 허용 예외: apps/web의 `pages/model-confirm/confirmRules.ts` · `ConfirmButton.tsx` + 그 시험만).** 버튼은 주 버튼, 누르면 기존 `modelVersionsStartNext`(Idempotency-Key)를 부르고 돌아온 버전을 연다(목업 동작 — 이동 경로 · 알림 문구는 목업 그대로). 권한(model.edit · 담당 범위)이 없으면 지금처럼 숨김/흐림+이유(PERMS 판정 그대로), 누르는 중 중복 클릭 막기, 실패(403 · 409 not_confirmed · 네트워크)는 알림으로 이유. 단위 시험(흐림이 풀림 · 호출 1회 · 이동 · 실패 알림) |
| TPG6F10-03(높음) — 두 신청이 편집 상태 검사를 함께 통과한 뒤, 늦은 쪽이 collab 고정 단계에서 `not_edit` → `CONFLICT_STATE`로 바뀌어 BH-model-358의 CONFLICT_DUPLICATE가 안 나감(submit-flow.ts 49 · apps/collab freeze/service.ts 60) | **고친다** — 그 분기에서도 버전과 진행 중 문서를 다시 읽어 진행 중 신청이 있으면 01과 같은 응답(열람 판정 포함). apps/collab은 고치지 않는다(apps/api 쪽 변환에서 처리). 통합 시험: 동시 신청 두 건 → 한 건 201 · 한 건 CONFLICT_DUPLICATE |
| TPG6F10-04(중간) — 조각의 제출 409 설명 · 다음 버전 시작 설명(자동 생성 문구)이 낡음 | 조정자가 계약 묶음 G6F18에 얹는다 — 이 작업은 조각을 고치지 않는다 |
| TPG6F10-05(중간) — 명시 시작 시험의 범위 밖 403 · 동시 200 본문 단언 | 넘김(followups) |

## 범위
- apps/api(모델 버전 · 결재) + 시험, 위 허용 예외의 apps/web 두 파일 + 시험. packages/* · apps/collab · e2e · 목업 금지. 3 · 4번(계약 뒤)은 이번에 하지 않는다.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api apps/worker apps/web/test/model-confirm` · `npm run test:integration`(모델 버전 · 결재 관련 파일)
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(지적 3건 각각). 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
