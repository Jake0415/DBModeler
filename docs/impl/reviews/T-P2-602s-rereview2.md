치명 0 · 높음 1 · 중간 0 · 낮음 0

`d7e87d4...ae23423` 재리뷰 2 · 막는 실패 1건 · outcome `failed`

- **R1-01 고침 확인.** API와 worker가 기존 항목 변환으로 이름을 정규화합니다. 종류와 이름이 일치하는 항목이 모두 반려됐을 때 `T-ENDED`로 판정합니다. 추가 통합 시험은 이름이 다른 반려 항목과 탭으로 둘러싼 이름의 완료 신청을 확인합니다. [API](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/apps/api/src/model-versions/model-check.ctx.ts:112>) · [worker](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/apps/worker/src/judge/context.ts:158>)
- **R1-02 고침 확인.** 이전 재현 사례에서 `(엔터티 ID, 속성 ID)`로 판정을 조회해 앞 속성의 차단을 보존합니다. 본문 `extra`의 중복 ID 표시도 판정에서 제외하며, 추가 통합 시험은 신청 422와 승인 409를 단언합니다. 새 조회 구현에서 아래 회귀를 발견했습니다. [model-check.ts](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/model-check.ts:114>) · [통합 시험](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/apps/api/test/integration/model-versions.test.ts:849>)
- **R1-03 고침 확인.** 중복 ID에서도 `defaultValue`를 `def`로 변환합니다. 추가 단위 시험은 표준 표시가 빠지고 `def`가 남는지 확인합니다. [std-marks.ts](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/model-doc/src/std-marks.ts:108>) · [단위 시험](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/model-doc/test/std-marks-602m.test.ts:222>)

**[TP2602s-R2-01] 높음 · [std-judge.ts:182](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/rules/src/std-judge.ts:182>)**  
문제 — 새 `byEnt` 조회는 일반 객체의 상속 속성을 엔터티 항목으로 취급합니다. 객체 프로토타입의 속성명과 겹치는 엔터티 ID가 들어오면 전용 판정 맵을 만들지 않고 상속 객체에 기록하므로, 엔터티 간 판정이 섞일 수 있습니다.  
근거 — D-057 결정 04는 엔터티 간 판정 분리를 요구합니다. 모델 문서 검증은 ID와 키가 일치하는지 확인하며, 객체의 상속 속성명과 겹치는 키를 제한하지 않습니다. [D-057](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/docs/impl/decisions/D-057-p2-602s-review-scope.md:22>) · [validate.ts](</C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602s/packages/model-doc/src/validate.ts:73>)  
제안 — 엔터티와 속성 조회의 두 단계 모두 `Map` 또는 프로토타입 없는 객체를 사용하고, 해당 ID 경계값에서도 판정이 분리되는지 단위 시험으로 확인합니다.

`git diff --check`를 통과했습니다. 시험 코드는 읽기 검토만 했습니다.