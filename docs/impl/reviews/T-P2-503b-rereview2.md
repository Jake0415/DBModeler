치명 0 · 높음 0 · 중간 1 · 낮음 0

**결과 `succeeded`** · T-P2-503b 재리뷰 2 · `f1bb7dd...3b7b784` · 막는 실패 0건

- **TP2503b-01 고침 확인** — 멱등 키를 차지하거나 저장 응답을 재생하기 전에 버전 열람을 검사합니다. 결재 중 전환 후 결재선 밖 계정의 `404`와 신청자의 `200` 재생을 확인하는 시험이 추가됐습니다. [std-align.controller.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.controller.ts:67) · [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/test/integration/std-align.test.ts:658)
- **TP2503b-02 고침 확인** — RPC 결과 불명 뒤 찾은 커밋도 감사 지문을 대조합니다. 다른 본문은 `409 CONFLICT_DUPLICATE`로 거절하고, 같은 본문은 커밋된 결과를 복구합니다. 가짜 collab도 `change_batches`와 지문이 담긴 감사 행을 같은 트랜잭션에 기록합니다. [std-align.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:236) · [가짜 collab](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/test/integration/std-align.test.ts:141) · [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/test/integration/std-align.test.ts:676)
- **TP2503b-03 고침 확인** — 목록에서 `s: 'req'`인 속성에 `reqDoc`이 없으면 `wait_term`을 제공하고, 연결 문서가 있으면 숨깁니다. 두 경우를 단위 시험이 확인합니다. [std-align-calc.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-calc.ts:305) · [단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/test/std-align/std-align-calc.test.ts:332)
- **TP2503b-04 고침 확인** — 미리보기와 적용이 공통으로 엔터티의 현재 이름으로 신청 문서를 검증합니다. 통합 시험은 현재 이름이 일치하면 문서를 연결하고 제안 이름만 일치하면 `no_doc`을 반환하는지 확인합니다. [context.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/context.ts:103) · [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/test/integration/std-align.test.ts:691)

**후속 후보**

**[TP2503b-R2-01] 중간 · [std-align-calc.ts:306](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-calc.ts:306)**  
문제: 목록의 각 행을 처리할 때 모델 전체의 속성 표시를 순회하고 새 객체로 복사합니다.  
근거: `page.map`이 행마다 `listRowOf`를 호출합니다. 한 페이지에 최대 500개 행을 반환하므로, 모델이 클수록 같은 복사 비용이 반복됩니다. [std-align.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:121) · [std-align-input.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-input.ts:14)  
제안: 목록 요청당 한 번만 속성 표시를 정리하거나, 현재 행의 속성 표시만 정리합니다.

지정 범위를 정적으로 검토했고 `git diff --check`는 통과했습니다. 단위·통합 시험은 실행하지 않았습니다.