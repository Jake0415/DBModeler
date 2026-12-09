치명 0 · 높음 0 · 중간 1 · 낮음 0

[TPG6F22-01] 중간 · [Preview.tsx:27](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f22/apps/web/src/pages/import-excel/Preview.tsx:27)  
문제 — 초안에서 관계의 첫 컬럼을 찾지 못하면 다른 행의 첫 `REF_OTHER_UNAVAILABLE` 경고를 가져와 잘못된 부모 영역과 사유를 표시할 수 있습니다. 테스트도 이 동작을 기대합니다.  
근거 — 목업은 해당 관계의 `par.why`를 표시하고, 서버는 해당 관계의 첫 컬럼 위치에 경고를 기록합니다. 정상 서버 응답에서는 위치가 일치합니다. [목업](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f22/docs/ux/mockups/import-excel.html:475) · [서버 계획](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f22/packages/rules/src/model-def-plan.ts:266) · [테스트](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f22/apps/web/test/std-import-g6f22.test.ts:127)  
제안 — 같은 시트와 행의 경고만 사용하고, 위치를 확인할 수 없으면 기본 문구를 표시합니다.

- `.dx`는 목업 스타일과 일치합니다. `#rows select.sd-proc`는 170px 폭을 적용하며, 현재 다른 화면에는 이 선택자와 일치하는 요소가 없습니다.
- 확정본에서 찾은 부모는 체크박스와 기본 선택을 유지합니다. 사용할 수 없는 부모는 기본 저장에서 빠지고 낙관적 갱신에서도 `take: false`를 유지합니다. 요청의 `asReference`에 해당 부모가 들어와도 서버는 재계획에서 `take: false`로 계산해 관계를 생성하지 않습니다.
- 신규 테스트는 이유 문구, 체크박스 부재, 기본 저장 요청 부재, 낙관적 `take` 값을 직접 단언합니다. 기존 테스트는 사용 가능한 부모의 기본 체크와 P-RULE 링크 클릭 후 이동을 단언합니다. `git diff --check`는 통과했고 테스트는 실행하지 않았습니다.

outcome `succeeded`