역할: FE
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 지시서 docs/impl/specs/T-P2-103d.md
작업: T-P2-103d 수정 1 — 리뷰(Sol medium) 막는 지적 4건(높음 4). worktree t-p2-103d(브랜치 위에 커밋). 먼저 `git fetch && git merge origin/main`.
모델 · effort: claude-opus-5-5 · medium
## 고칠 것
- [TP2103d-01] 높음 · apps/web/src/pages/dictionary/virtual.ts:63 — 마우스 · 스크롤 막대로 움직여 포커스된 행이나 체크 칸이 DOM에서 빠지면 포커스가 body로 가서 키보드 탐색이 끊김(포커스 복구는 reveal(..., true) 예약 이동에만). → 활성 행(포커스 행 번호)은 창 밖이어도 DOM에 유지하거나(고정 렌더), 빠질 때 표 안의 안정 대상으로 포커스를 옮기고 다시 들어오면 복구. 행 · 체크 칸 각각 시험.
- [TP2103d-02] 높음 · virtual.ts:122 — 밀도(--row)나 스크롤 영역 크기가 바뀌어도 즉시 다시 재지 않고, 다시 재도 행 구간이 같으면 바뀐 높이가 위아래 여유 칸에 반영되지 않음(디자인 가이드 §6.4). → ResizeObserver(스크롤 영역 · 첫 행)로 변화를 받아 행 높이 · 창 크기를 다시 계산하고, 높이 변경만으로도 다시 그림. 시험.
- [TP2103d-03] 높음 · DictionaryPage.tsx:280 — 첫 쪽에 없는 ?sel도 ‘처리함’으로 기록해, 대상이 뒤 쪽에서 들어와도 스크롤하지 않음. → 대상을 실제로 찾은 뒤에만 처리 완료, 두 번째 쪽에서 처음 나오는 대상으로 시험.
- [TP2103d-04] 높음 · DictionaryPage.tsx:532 — 이어 받기가 실패하면 받은 행은 보이는데 list.isError 때문에 검색칸 ↓ · Enter가 막힘(591줄 오류 표시 분기와 어긋남). → 결과 행을 보여 줄 수 없는 오류(첫 쪽 실패)에서만 막고, 이어 받기 실패에서는 행 이동 · 열기 유지. 시험.
## 고치지 않을 것(followups)
- TP2103d-05 loadedRows()가 여유 칸 높이로 건수를 복원해 새 행이 창에 실제로 안 그려지는 회귀를 놓칠 수 있음(F-426).
## 검사(G1 — 고친 범위)
- 지적마다 RED → GREEN. `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-virtual.test.ts apps/web/test/dict-page.test.ts apps/web/test/dict-request*.test.ts` · `npx playwright test e2e/behaviors/dictionary.spec.ts`(앞서 맡긴 E2E 재실행과 함께 한 번) — 명령마다 통과 · 실패 · 건너뜀 수.
- 보고: 고친 내용 · 커밋 · 결과 수. worker_done 전송.
