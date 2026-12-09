역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F10-rereview2.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F10-fix2.md, 목업 docs/ux/mockups/model.html 2861 부근(목업 = 사양)
작업: T-P2-G6F10 수정 3 — 같은 worktree · 브랜치(t-p2-g6f10 · Jake0415/t-p2-g6f10, 마지막 a605ab70)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · high (수정 3)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R2-01(높음 · 회귀) — 수정 2에서 nextBtn이 **모든** 세션 잠금을 무시해, revoked(권한 회수) · stale-tab 잠금에서도 버튼이 활성이고 POST를 보냄(confirmRules.ts 200 · collab/session.ts 567 · collabPort.ts 32) | **고친다** — 잠금 **사유**를 판정에 넘겨, 옛 버전이 확정 · 결재 중이라 걸린 잠금(review · confirmed 계열)만 예외로 둔다. revoked · stale-tab · 그 밖의 잠금은 지금처럼 흐림 + 이유 · POST 0회. 시험: revoked 잠금 → 흐림 · 호출 0회 / stale-tab → 흐림 / 확정 잠금 → 활성 · 호출 1회(R1-01 시험 유지) |
| R2-02(중간) · R2-03(낮음) | 넘김(F-747) |

## 범위
- apps/web/src/pages/model-confirm/(confirmRules.ts · ConfirmButton.tsx) + 시험. 잠금 사유를 읽으려고 collabPort의 기존 타입을 쓰는 것은 되지만 session.ts · collabPort.ts는 고치지 않는다(사유가 밖으로 나오지 않으면 멈추고 묻는다).

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm`
- RED → GREEN 증거(revoked · stale-tab). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
