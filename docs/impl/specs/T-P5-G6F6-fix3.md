# T-P5-G6F6 수정 3 — 재리뷰 2 높음 1건(지운 항목 되살림에 물리 좌표를 새로 씀 — 수정 2 회귀)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 apply_patch(또는 Edit/Write)만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 공동 편집(docs/impl/roles/collab.md) — packages/model-doc.
- worktree t-p3-107, 브랜치 Jake0415/t-p5-g6f6(마지막 커밋 23560412). main 병합은 하지 않는다. worktree 환경 · worktree 전용 링크는 그대로.
- 모델 Codex gpt-6.3-astra · high · 회차 **수정 3**.
- Codex 업데이트 안내는 받지 않는다(‘Update now’ 고르지 않음). 유료 크레딧 명령 금지.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 배경
- 이전 지시서 docs/impl/specs/T-P5-G6F6.md · T-P5-G6F6-fix1.md · T-P5-G6F6-fix2.md, 리뷰 docs/impl/reviews/T-P5-G6F6-review.md(끝 절이 재리뷰 2), 결정 docs/impl/decisions/D-178-p5-import-build-mockup.md. 목업(사양) docs/ux/mockups/import.html 276 · 280 · 289 · 305 ~ 307줄.

## 고칠 것(막는 실패 — 이것 하나)
- **[TP5G6F6-RR2-01]** packages/model-doc/src/import-build.ts:172 — 수정 2가 ‘전체 또는 물리 좌표가 비면 배치 대상’으로 바꾸면서, **지운 항목 되살림**에서 전체 좌표만 남은 엔터티(예: PRJ_M)에도 물리 좌표 (60, 1200)을 새로 쓴다. 그래서 같은 깊이의 신규 TMP_LOG가 물리 보기에서 x=60 → 460으로 밀린다. 목업 289줄은 되살린 항목의 전체 좌표 x가 있으면 자동 배치에서 뺀다.
  - **물리 좌표 누락만으로 자동 배치에 넣는 조건은 확정본 되살림에만** 둔다(수정 2의 네 경우 동작은 그대로). 지운 항목 되살림은 목업 289줄대로(전체 좌표 x가 있으면 배치 대상 아님 — 물리 좌표도 새로 쓰지 않음).
  - 회귀 시험: 지운 항목 되살림 시험(import-build-g6f6.test.ts:148 부근)에 PRJ_M의 물리 좌표가 비어 있고 신규 TMP_LOG가 물리 보기 첫 칸(px=60)에 놓이는지 단언 추가 — RED → GREEN. 수정 2의 확정본 네 경우 시험은 그대로 통과.
- 그 밖은 하지 않는다(F-1727 ~ F-1730 · F-1732).

## 범위(쓰기 허용)
packages/model-doc(src · test). 금지: 그 밖 전부.

## 제출(G1 — 수정 회차는 고친 범위만)
npm run typecheck(worktree 사정은 지난번처럼 — worktree 전용 링크 그대로) · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run packages/model-doc` · `npx playwright test e2e/behaviors/p5-104-import-ddl.spec.ts --workers=1` — 통과 · 실패 · 건너뜀 수, RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식(이모지 + 범위 + 요약) + gpt-6.3-astra high · 수정 3.
