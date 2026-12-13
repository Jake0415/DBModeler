# T-P4-003c 수정 3 — 재리뷰 2 높음 1(수정 2 회귀) · 원인 점검 반영

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-102, 이 작업 브랜치 그대로(main 다시 합치지 않음). 역할 fe. 모델 claude-opus-5-5 · **high**(수정 3). 지시서 docs/impl/specs/T-P4-003c.md · -fix1.md · -fix2.md 그대로. 리뷰 docs/impl/reviews/T-P4-003c-review.md.

## 조정자 원인 점검(수정 3)
- 수정 1 · 2가 모두 **첫 탭 규칙을 응답(ids · 바구니 · 상세)마다 따로 덧대어** 응답이 오는 순서가 바뀌면 다른 갈래가 탭을 덮었다(R11: ids 뒤 보정이 mode=new를 덮음, R12: 늦은 ids 응답이 바구니 변경 보기 탭을 덮음).
- 목업 dict-grid.html:975 ~ 992는 **한 번에 차례대로** 적용한다: ids → 주소 mode → basket 진입 → 주소 tab → (고치기면) 도메인분류 보정 → 찾기 종류.
- **그래서 고치는 방법을 바꾼다**: 첫 탭 결정을 **순수 함수 하나**(입력: 최종 작성 방식(주소 mode 반영) · 주소 tab · 고칠 행 · 바구니 변경 행 · 사용자가 이미 탭을 골랐는지)로 만들고, 초기 읽기(ids · 바구니)가 **모두 끝난 뒤 한 번만** 그 함수 결과를 적용한다. 각 응답 처리기는 행만 넣고 탭을 직접 바꾸지 않는다. 사용자가 그 사이 탭을 고르거나 편집하면(gen 증가) 자동 탭 적용을 하지 않는다(TP4003c-03 유지).
- **조합 표 시험**: 작성 방식(new · edit · basket · 없음) × 주소 tab(class · word · 도메인 · 없음) × 행(도메인 고칠 행 · 단어 고칠 행 · 없음 · 바구니 변경 행) 각 조합의 기대 탭 · 찾기 종류를 목업 규칙으로 표에 적고 순수 함수를 표로 시험한다. 화면 시험은 **응답 순서 두 가지(ids 먼저 · 바구니 먼저)** 로 대표 조합을 돌린다.

## 고칠 것
- **TP4003c-R12(높음, 수정 2 회귀)**: DictGridPage.tsx:591 — `?ids=T-1&mode=basket&tab=class`, 바구니 응답이 먼저 오면 단어 탭 → 뒤이어 ids 응답이 도메인분류로 되돌려 변경 표 대신 분류 안내가 보인다. 목업 989: 바구니 변경 보기에서도 첫 변경 행 종류로 보정. 명시 탭 유지 예외는 **mode=new에만**.
- **TP4003c-R13(낮음, 같은 시험)**: dict-grid-first-tab.test.ts:166 — 고정 50ms 대기 대신 지연 응답을 act 안에서 풀고 상태 반영이 끝난 뒤 탭을 확인한다.
- R11(mode=new 명시 탭 유지) · TP4003c-01 ~ 05의 시험 · 단언은 그대로 통과해야 한다.

## G1
- `npm run typecheck`(excel-import 쪽 HeaderStatus 8건은 환경 불일치로 알려짐 — 그 밖 0이어야) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-grid-first-tab.test.ts apps/web/test/std-common-fail.test.ts` + 새 순수 함수 시험 — 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN.
- 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 3`.
