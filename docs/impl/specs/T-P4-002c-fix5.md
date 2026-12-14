# T-P4-002c 수정 5(마지막) — 재리뷰 4 높음 1(R06 — 수정 4 회귀: 이력 제거 때 auto 표시 미복원)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-101, 이 작업 브랜치 그대로(9f92c12c 위). 모델 claude-opus-5-5 · **high**(수정 5 — 마지막 회차, 이 뒤는 조정자 결정). 지시서 T-P4-002c.md · T-P4-002c-fix1.md ~ fix4.md(docs/impl/specs · C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad) 그대로, 수정 3 원칙(편집 전 상태 한 덩어리) 유지.

```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • R03 고침. 이름을 제거하기 전 요청을 맨 끝 이력과 비교합니다. 이력에 없는 이름이 섞이면 행과 이력이 그대로 유지됩니
    다. apps/api/src/dict-batch/dict-batch.service.ts:252
  • R05 고침. 수동 약어가 그대로인 분류 편집을 되돌리면 검증에 사용한 이력 항목이 제거됩니다. apps/api/test/
    integration/p4-002b-dict-batch.test.ts:747
  • 점검 ① 요청에 이름이 있으면 이력의 이름과 일치해야 결재 대기 예외가 적용됩니다. packages/rules/src/dict-
    batch.ts:343
  • 점검 ② 086은 기존 이름 복원 분기를 사용하고, 087·088의 ID 되돌리기는 새 이력 제거 조건에 해당하지 않습니다. 기존
    단언은 그대로입니다. packages/rules/src/dict-batch.ts:409, apps/api/src/dict-batch/dict-batch.service.ts:895
  [TP4002c-R06] 높음 · packages/rules/src/dict-batch.ts:420
  분류를 바꾸면서 자동 약어와 같은 문자열을 수동 값으로 저장한 뒤 이전 분류만 보내 되돌리면, 수동 표시가 남은 채 이전
  자동 표시를 담은 이력이 삭제됩니다. 규칙 함수 비교에서 직전 버전은 이력이 남아 약어를 명시한 후속 되돌리기로 자동 표
  시를 복구할 수 있었지만, 수정 4에서는 복구할 수 없었습니다. docs/impl/specs/T-P4-002c.md:10의 작업 전 자동 표시 복원
  요구에 맞춰, 일치한 이력 항목을 제거할 때 그 항목의 auto 값도 복원하세요.
  단위 테스트 79건과 git diff --check가 통과했습니다. 통합·E2E는 재실행하지 않았습니다.
```

## 고칠 것
- **R06(높음)** packages/rules/src/dict-batch.ts:420 — 덩어리와 일치한 이력 항목을 꺼낼(제거할) 때 그 항목의 auto(자동 약어 표시) 값을 행에 복원한다. 이력 항목을 지우는 모든 길에서 '항목을 지우면 그 항목이 담은 편집 전 상태 전체를 행에 되돌린다'를 지킨다.
  - 시험 먼저: 분류 변경 + 자동 약어와 같은 문자열을 수동으로 저장 → 이전 분류만 보내 되돌림 → 행 auto 표시 = 편집 전(자동) · 이력 항목 제거(rules 단위 + 통합 1).
  - 086 · 087 · 088 기존 단언 그대로.

## G1
- tsc(임시 방법 그대로) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch` · 통합 p4-002b-dict-batch · E2E p4-008-excel-import.spec.ts 한 파일(--workers=1, 여유 5GB 이상).
- 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 5`.
