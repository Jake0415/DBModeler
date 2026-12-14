# T-P4-G4F5 G4 3회째 단위 실패 — 다시 계산한 이름 제안 적용의 [실행 취소](002c · D-138과 옛 단언 충돌)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109(main e873f809에 맞춰 둠). 역할 fe. 모델 claude-opus-5-5 · medium · 처음. 작은 작업(L1, 시험 한 곳).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- G4(main e873f809) vitest 실패 1건: apps/web/test/rules/consumers.test.ts:112 — '다시 계산한 이름은 되돌릴 수 없다 — [실행 취소]를 내지 않는다' 단언이 토스트 '2행을 보정했습니다 — 통과 · 신규 실행 취소'에서 실패.
- 기준: 결정 docs/impl/decisions/D-138-p4-002b-after-5.md ② — 목업(docs/ux/mockups/excel-import.html 412 · 690 · 723)은 이름 다시 계산 제안 적용도 되돌릴 수 있다. T-P4-002c(병합 0f5fc7d3)가 그렇게 고쳤다. **화면이 맞고 이 단언이 낡았다.**

## 고칠 것
- consumers.test.ts:111 ~ 112 — 주석과 단언을 D-138대로 바꾼다: 토스트에 [실행 취소]가 있고, 누르면 이름이 원래 값으로 돌아가며 되돌리기 요청이 서버에 가는지까지 단언한다(002c의 excel-import-review · p4-002b-excel-import 시험의 되돌리기 단언 방식을 따른다). 약하게 하지 않는다 — 없애는 것이 아니라 반대 방향의 실제 동작을 단언한다.
- 제품 코드는 바꾸지 않는다. 같은 낡은 단언('되돌릴 수 없다' · not.toContain('실행 취소'))이 apps/web/test 다른 곳에 있으면 함께 보고(고치지 말고 줄만).

## G1
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/rules apps/web/test/excel-import-review.test.ts apps/web/test/p4-002b-excel-import.test.ts.
- 명령마다 통과 · 실패 · 건너뜀 수, RED(지금 실패)→GREEN, 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
