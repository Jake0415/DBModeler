# T-P4-002c 수정 4 — 재리뷰 3 높음 1(R03 남은 몫: 이름을 지운 뒤 비교)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-101, 이 작업 브랜치 그대로(03fedae3 위). 모델 claude-opus-5-5 · **high**(수정 4). 지시서 T-P4-002c.md · T-P4-002c-fix1.md(D:/project/DBModeler/docs/impl/specs) · C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P4-002c-fix2.md · C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P4-002c-fix3.md 그대로(수정 3의 '편집 전 상태 한 덩어리와 정확히 같을 때만' 원칙 유지).

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
  • R04 고침. 길이·분류 편집으로 결재 대기가 된 행에서 화면이 보내는 되돌리기 값으로 이전 상태를 복원합니다.
  • R03 일부 고침. 설명·약어·선택 등이 이력과 다르면 거절하지만, 이력에 없는 이름이 섞인 분류 되돌리기는 여전히 처리됩
    니다.
  [TP4002c-R03] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:255
  서버가 이력에 없는 이름을 요청에서 먼저 지운 뒤 비교합니다. 이름 유지가 꺼진 행에서는 나머지 값이 맞으면 요청을 받아
  행을 변경합니다. docs/impl/specs/T-P4-002c-fix1.md:15는 서버 이력과 일치하는 요청만 허용합니다. 결재 대기 행은 이름
  을 제거하기 전 요청으로 검사하고, 분류 복원에 잘못된 이름이 섞인 경우 행이 그대로인지 통합 테스트로 확인하세요.
  [TP4002c-R05] 중간 · 후속 · packages/rules/src/dict-batch.ts:417
  분류 편집 전후에 수동 약어가 같으면 화면은 이전 분류만 보냅니다. 행은 복원되지만, 이전 이름이 기록된 이력 항목은 남
  아서 다음 되돌리기 검사에 사용됩니다. 결재 대기 예외로 복원할 때 검증에 사용한 이력 항목을 함께 제거하고, 약어가 그
  대로인 분류 편집 사례를 추가하세요.
  단위 테스트 75건과 git diff --check가 통과했습니다. 기존 086·087·088 단언은 그대로입니다. 통합·E2E는 재실행하지 않았
  습니다. 커밋 기록에는 통합 34건 통과, E2E 13건 통과와 기존 실패 1건(076, F-1395)이 보고돼 있습니다.
```

## 고칠 것
- **R03(높음)** dict-batch.service.ts:255 — 결재 대기 행의 되돌리기 검사는 이력에 없는 이름을 지우기 **전** 요청 그대로를 편집 전 상태 덩어리와 비교한다. 이름 유지가 꺼진 행에서도 요청에 섞인 이름이 덩어리와 다르면 거절하고 행은 그대로다.
  - 시험 먼저: 분류 되돌리기 요청에 잘못된 이름이 섞인 경우 → 거절 · 행 변경 없음(통합 시험 1건 + 단위).
- R05(중간)는 같은 곳이면 함께 고친다(복원에 쓴 이력 항목 제거 + 약어가 그대로인 분류 편집 사례). 못 하면 보고에 적는다 → F-1405.

## G1
- 임시 tsconfig 방법 그대로 tsc · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch`(바뀐 경로) · 통합 dict-batch 파일 · E2E p4-008-excel-import.spec.ts 한 파일(--workers=1, 여유 5GB 이상).
- 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 high · 수정 4`.
