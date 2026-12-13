# T-P4-003c 수정 2 — 재리뷰 1 높음 1(수정 1이 만든 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-102, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 fe. 모델 claude-opus-5-5 · medium. 지시서 docs/impl/specs/T-P4-003c.md · T-P4-003c-fix1.md 그대로. 리뷰 docs/impl/reviews/T-P4-003c-review.md.

## 고칠 것
- **TP4003c-R11(높음, 수정 1 회귀)**: apps/web/src/pages/dict-grid/DictGridPage.tsx:589 — `/dict-grid?ids=D-1&mode=new&tab=class`(D-1은 고칠 수 있는 도메인)로 열면 처음 보인 도메인분류 탭이 상세 응답 뒤 도메인 탭으로 바뀐다. `editTabOf(tb, edit, true)`가 작성 방식과 관계없이 class를 첫 고칠 행 종류로 바꾸기 때문이다.
  - 목업 dict-grid.html:985 ~ 989: 주소의 mode · tab을 먼저 적용하고, **고치기 방식(isEdit)일 때만** 도메인분류 탭을 첫 고칠 행 종류(없으면 단어)로 보정하며 찾기 종류도 그때만 맞춘다. 신규 작성(mode=new)에서는 주소의 탭을 그대로 둔다.
  - ids 읽기가 끝난 뒤의 탭 결정에 **읽기를 시작할 때의 최종 작성 방식**(주소 mode 반영)을 넣어, new면 명시 탭 유지 · edit면 지금 규칙 그대로.
  - 단위 시험(RED → GREEN): ① `?ids=<도메인>&mode=new&tab=class` → 응답 뒤에도 도메인분류 탭 ② 기존 `?ids=<도메인>&tab=class`(고치기) → 도메인 탭 + 찾기 종류 유지(TP4003c-04 회귀 없음). 태그는 F-1343(새 시험).
- 이전 지적 01 ~ 05의 시험 · 단언은 그대로 둔다.

## G1
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-grid-first-tab.test.ts apps/web/test/std-common-fail.test.ts` — 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. E2E는 이번 수정에 없다.
- 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 2`.
