치명 0 · 높음 2 · 중간 0 · 낮음 0

- **TPG6F27-R1-01 — 고쳐짐.** 194는 첫 자식의 UK가 FK 컬럼과 일치하고, 둘째 자식은 PK가 FK와 정확히 일치하며 UK가 없음을 검사합니다. [model-g6b03.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b03.spec.ts:1146)
- **TPG6F27-R1-02 — 안 고쳐짐 · 높음(회귀).** S-07은 성공 응답과 본문 읽기를 확인하지만, 이름 노출 검사를 2xx 응답에만 적용합니다. 허용 영역 응답이 정상이고 다른 카탈로그 오류 응답에 범위 밖 이름이 있어도 통과합니다. D-084 §①에 맞춰 성공 응답 확인과 별개로 수집한 본문 전체에서 이름 노출을 검사해야 합니다. [s07-scope-403.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/scenarios/s07-scope-403.spec.ts:163)
- **TPG6F27-R1-03 — 고쳐짐 · 높음(신규 회귀).** 249는 패널 버튼이 사라지고 트리 메뉴의 갱신 항목이 비활성화되며 이유가 표시되는지 확인합니다. 다만 새 `toHaveCount(0)` 단언은 Esc로 메뉴를 숨기는 목업에서도 실패합니다. 닫힌 상태는 `toBeHidden()`으로 확인해야 합니다. [model-g6b04.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b04.spec.ts:617) · [목업 app.js](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/docs/ux/mockups/assets/app.js:3395)
- **TPG6F27-R1-05 — 고쳐짐.** 514는 빈 목록에서 0행, 채운 목록에서 1행과 `엔터티 1 · 관계 1`을 검사합니다. [model-g6b07-b.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b07-b.spec.ts:471)
- **TPG6F27-R1-06 — 고쳐짐.** 387은 정의서의 테이블 물리명으로 만든 `${TAG}_DEPT_PK` 행이 정확히 하나인지 확인합니다. [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f27/e2e/behaviors/model-g6b06.spec.ts:360)

**outcome `failed`** · `77908a20` 정적 재리뷰. `git diff --check` 통과, Playwright 미실행.