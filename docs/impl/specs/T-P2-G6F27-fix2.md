역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F27-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F27-fix1.md
작업: T-P2-G6F27 수정 2 — 같은 worktree · 브랜치(t-p2-g6f27 · Jake0415/t-p2-g6f27, 마지막 77908a20)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2 · 도구 작업 마지막 회차)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다. support.ts는 건드리지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-02(높음) — S-07 이름 노출 검사를 2xx 응답에만 적용해, 오류 응답 본문에 범위 밖 이름이 있어도 통과(s07-scope-403 163) | **고친다** — 성공 응답 확인(지금 그대로)과 별개로, **수집한 모든 응답 본문**(상태 상관없이)과 화면에서 범위 밖 이름이 없음을 단언 |
| R1-03(높음 · 회귀) — 249 트리 메뉴 닫힌 상태를 `toHaveCount(0)`로 단언해, Esc로 메뉴를 숨기는(요소는 남는) 목업에서도 실패(model-g6b04 617 · app.js 3395) | **고친다** — 닫힌 상태는 `toBeHidden()`으로 |

## 검사
- `npm run lint`
- Playwright(여유 메모리 6GB 이상): `-g "S-07"` 1번(249는 제품 몫 F-757로 앞에서 실패하므로 돌리지 않아도 됨 — 돌리면 결과만 보고).
- 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 줄 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
