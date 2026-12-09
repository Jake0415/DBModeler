역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F13-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F13-fix1.md
작업: T-P2-G6F13 수정 2 — 같은 worktree · 브랜치(t-p2-g6f13 · Jake0415/t-p2-g6f13, 마지막 e9895464)에서 이어서. main을 다시 받지 않는다. **도구 작업 — 이번이 마지막 회차**(속도 규칙 2).
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정 — 4건 모두 고친다
| 지적 | 고치는 방향 |
|---|---|
| R1-01(높음) — 숨겨진 aria-current="step" 항목을 세기 전에 빼서, 숨은 항목 + 맞는 항목 1개면 통과(state-check.ts 129) | 패널 안 `[aria-current="step"]`를 **숨김 여부와 상관없이 모두** 세어 정확히 1개인지, 그 1개가 보이고 단계 이름을 담는지 |
| R1-02(높음) — 페이지 전체에서 ‘확정 신청’으로 시작하는 버튼을 찾아 ‘확정 신청 계속’ 같은 다른 버튼으로 통과(state-check.ts 162) | 목업과 구현에 함께 있는 `#confirm-btn`을 지정해 보이는지 · 흐린지(disabled · aria-disabled) 확인. 목업 model.html · 구현 ConfirmButton.tsx에서 id를 먼저 확인하고, 다르면 멈추고 조정자에게 묻는다 |
| R1-04(높음) — 사전 검색 결과를 행 전체에서 ‘산출’로 찾아 설명에만 ‘산출’이 있는 행도 통과(states-gen.mjs 130) | 목업의 검색 규칙(두 글자 — 이름 · 약어 접두)에 맞춰 각 행의 이름(또는 약어) 칸이 ‘산출’로 시작하는지 확인(app.js에서 규칙 확인) |
| R1-05(중간) — 새 결재 문서 조회가 404 등이면 공용 준비가 멈춰 다른 시험도 실패(mock-data.ts 200) | 조회 실패 이유도 `problems['risk-v2']`에 적고 id null — 그 시험만 실패 |

## 검사
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run scripts/test/states-gen.test.ts` · `npm run e2e:states:gen` 뒤 생성물 차이 커밋.
- 여유 메모리 6GB 이상이면 `npx playwright test e2e/states/mockup-states.spec.ts -g "approvals-3|approvals-4|model-4|dictionary-4" --workers=1` 1번(model-4 · approvals-4 @town 실패는 구현 몫 — 알고 있음).
- RED → GREEN: 새 단언마다 생성기 시험 1건(숨은 항목 · 다른 버튼 · 설명에만 ‘산출’ 경우가 실패로 판정되는지).
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 시험 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
