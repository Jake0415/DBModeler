# T-P4-109f 수정 1 — 리뷰 1 높음 1(01) + D-146(조회만 계정 DDL 배지 단언)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-110, 이 작업 브랜치 그대로(045c37c3 위). 모델 claude-opus-5-5 · medium(수정 1). 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P4-109f.md · 결정 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/D-145.md · **C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/D-146.md를 먼저 읽는다**. 범위 · 금지는 109f 지시서 그대로 + e2e/behaviors/p4-109-area.spec.ts의 tview 단언 한 곳(D-146 ②).

```
• 치명 0 · 높음 1 · 중간 1 · 낮음 1
  [TP4109f-01] 높음 · apps/web/src/pages/outputs/outputsRules.ts:152
  주소로 연 확정본의 결재 문서를 열람할 수 없어 서버가 docId: null을 반환해도, DDL 카드는 주소의 문서 번호를 &snap= 링크
  에 다시 넣습니다. 확정본 열람과 결재 문서 번호 표시는 별도 판정입니다. F-449와 D-146에 맞춰 서버가 반환한 opened.doc를
  사용하고, 값이 null이면 &ver=N으로 연결하세요. 이 경우를 회귀 시험에 추가하세요.
  [TP4109f-02] 중간 · apps/web/src/pages/import-excel/importRules.ts:277
  건너뜀 근거를 만들 때 숨김 안내 문구가 영역명이나 엔터티명에 포함되어도 그 위치에서 줄을 나눕니다. 이름 안의 (물리명 일
  치), 도 근거 끝으로 해석해 이름을 바꿉니다. docs/ux/mockups/import-excel.html:470처럼 이름을 그대로 유지하려면 일치 항
  목을 구조화된 값으로 받아 한 항목씩 표시하세요.
  [TP4109f-03] 낮음 · apps/web/src/pages/import-excel/importRules.ts:258
  테이블 탭이 문제 탭의 긴 오류 문구를 그대로 사용합니다. 목업은 대소문자 충돌과 시스템 내 물리명 충돌에 각각 별도의 짧은
  근거를 표시합니다. docs/ux/mockups/import-excel.html:341, docs/ux/mockups/import-excel.html:353에 맞춰 두 코드의 테이블
  탭 문구를 구성하세요.
  D-145의 tblRow 변경은 첫 번째 셀로 검색 범위를 좁혔으며 기존 단언을 유지했습니다. git diff --check는 통과했고 단위 시험
  과 E2E는 실행하지 않았습니다.
```

## 고칠 것
- **01(높음)** outputsRules.ts:152 — DDL 카드 링크는 서버가 돌려준 opened.doc를 쓴다. null이면 주소의 문서 번호를 다시 넣지 않고 &ver=N으로 연결한다. 시험 먼저: 확정본은 열 수 있지만 결재 문서는 볼 수 없는 경우 → 링크에 문서 번호 없음.
- **D-146 ②** p4-109-area.spec.ts:159 — tview 배지 = 'v2 확정본'(문서 번호 없음) + 배지에 A.d2가 없음을 단언한다. 문서를 볼 수 있는 계정의 단언은 그대로 둔다.
- 02(중간) · 03(낮음)은 같은 곳(importRules.ts)이니 함께 고친다. 못 하면 보고에 적는다 → F-1407 · F-1408.
- BH-model-497(p4-109-area:209)은 고치지 않는다(F-1406). 대신 main 상태에서도 실패하는지 알 수 있으면 보고에 한 줄.

## G1
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/import-excel-units.test.ts apps/web/test/outputs-g6f5.test.ts` · E2E p4-109-area.spec.ts · p4-109-import-excel.spec.ts(파일 하나씩 --workers=1, 여유 5GB 이상).
- 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 수정 1`.
