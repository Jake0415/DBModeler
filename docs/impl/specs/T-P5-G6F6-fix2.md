# T-P5-G6F6 수정 2 — 재리뷰 1 높음 1건(확정본 되살림 시 보기별 위치 보존)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 지난 회차에 sed -i를 한 번 썼다. 다시 쓰지 않는다).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 공동 편집(docs/impl/roles/collab.md) — packages/model-doc.
- worktree t-p3-107, 브랜치 Jake0415/t-p5-g6f6(마지막 커밋 772240b1). main 병합은 하지 않는다. worktree 환경 · worktree 전용 링크는 그대로.
- 모델 claude-opus-5-5 · medium · 회차 **수정 2**.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 재리뷰 1 결과
docs/impl/reviews/T-P5-G6F6-review.md 끝 절(gpt-6.2-sol · medium). 이전 지시서 docs/impl/specs/T-P5-G6F6-fix1.md.

## 고칠 것(막는 실패 — 이것 하나)
- **[TP5G6F6-RR1-01]** packages/model-doc/src/import-build.ts:319 — 확정본에 물리 보기 좌표만 있는 엔터티(예: 물리 (910, 905), 전체 없음)를 되살리면 전체 보기 좌표가 없다는 이유로 기본 배치가 물리 좌표까지 (60, 60)으로 덮어쓴다. **보기별로** 좌표 유무를 보고 **빈 보기만** FK 깊이 배치로 채운다(전체만 있음 · 물리만 있음 · 둘 다 있음 · 둘 다 없음). 회귀 시험: 네 경우 모두 — RED → GREEN.
- 같은 시험 파일의 중간 TP5G6F6-RR1-02(자기 참조만 있는 엔터티 깊이 0 검사, F-1731)는 함께 해도 된다 — 하면 보고에 적는다.
- 그 밖은 하지 않는다(F-1727 ~ F-1730 · F-1732).

## 범위(쓰기 허용)
packages/model-doc(src · test). 금지: 그 밖 전부.

## 제출(G1 — 수정 회차는 고친 범위만)
npm run typecheck(worktree 사정은 지난번처럼) · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run packages/model-doc` · `npx playwright test e2e/behaviors/p5-104-import-ddl.spec.ts --workers=1` — 통과 · 실패 · 건너뜀 수, RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2.
