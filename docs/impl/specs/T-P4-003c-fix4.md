# T-P4-003c 수정 4 — 재리뷰 3 높음 1(수정 3 회귀)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-102, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 fe. 모델 claude-opus-5-5 · **high**(수정 4). 지시서 docs/impl/specs/T-P4-003c.md · -fix1 · -fix2 · -fix3 그대로(첫 탭 순수 함수 firstTabOf + 초기 읽기 끝난 뒤 한 번 적용 구조 유지). 리뷰 docs/impl/reviews/T-P4-003c-review.md.

## 고칠 것
- **TP4003c-R14(높음, 수정 3 회귀)**: apps/web/src/pages/dict-grid/grid.ts:157 — 단어 변경 행이 든 바구니를 `?mode=basket&tab=word`로 열고 **상세 응답 전에 사용자가 도메인분류 탭을 고르면** 변경 표 대신 분류 안내가 남는다(수정 2 커밋은 단어 탭 · 찾기 종류를 복원했다). 목업 dict-grid.html:864의 **바구니 변경 보기 진입 보정**(변경 보기에서는 도메인분류 탭을 첫 변경 행 종류로)을 사용자가 고른 탭에도 적용한다 — ‘사용자가 고른 탭 유지’(TP4003c-03)는 변경 보기에서 보일 수 있는 탭일 때만. 응답 전에 도메인분류를 고르는 화면 시험(RED → GREEN) + 조합 표에 ‘사용자가 고른 탭’ 축을 더한다.
- 같은 함수라 함께 고쳐도 된다(보고에 적는다, 아니면 followups): **TP4003c-R15(중간)** DictGridPage.tsx:648 — 저장본에 이미 있는 행을 가리키는 ids는 added에서 빼고 **실제로 새로 넣은 행만** firstTabOf의 added로(목업 958 · 982 — 중복은 건너뛰고 마지막 저장 행 종류).
- 이전 지적(01 ~ 05 · R11 ~ R13) 시험 · 단언은 그대로 통과해야 한다.

## G1
- `npm run typecheck`(excel-import HeaderStatus 8건은 환경 불일치 — 그 밖 0) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-grid-first-tab.test.ts apps/web/test/dict-grid-first-tab-rule.test.ts apps/web/test/dict-grid-fix3.test.ts apps/web/test/std-common-fail.test.ts` — 명령마다 통과 · 실패 · 건너뜀 · RED→GREEN.
- 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 4`.
