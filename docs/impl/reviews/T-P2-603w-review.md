치명 0 · 높음 2 · 중간 2 · 낮음 0

[TP2603w-01] 높음 · [host.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model-confirm/host.ts:11)  
문제: 신청 상태에 406w의 실시간 잠금이 반영되지 않습니다. 저장을 마친 탭에서 검토 중 잠금을 받아도 버전 목록 캐시가 `edit`이면 [확정 신청]이 활성 상태로 남습니다. 이미 열린 PN-38에서도 요청을 보낼 수 있어 서버의 409 응답 뒤에야 차단됩니다.  
근거: T-P2-603 §할 일 2, T-P2-603w 지시의 406w 잠금 연동 조건.  
제안: 세션 잠금과 사유를 머리 버튼 및 PN-38 제출 직전 판정에 반영하고, 잠금 전환 시 버전 목록을 갱신하세요.

[TP2603w-02] 높음 · [ModelPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/model/ModelPage.tsx:213)  
문제: `?snap=` 열람 판정이 배지와 띠에는 적용되지만 편집 권한에는 적용되지 않습니다. 담당 모델러가 이전 확정본 주소를 열면 편집 도구와 쓰기 동작이 계속 활성화되어 현재 작업본을 바꿀 수 있습니다.  
근거: BH-model-004, T-P2-603 §할 일 6의 조회 전용 조건.  
제안: `snap`이 있는 주소에서는 진입 즉시 편집 도구와 쓰기 경로를 차단하세요. 같은 영역에서 사본으로 이동할 때 열려 있던 신청 패널도 닫으세요.

[TP2603w-03] 중간 · [model-confirm-wire.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/test/model-confirm-wire.test.ts:103)  
문제: 권한 숨김 시험은 버전 목록 로드 전에 표시될 수 있는 배지와 메뉴를 확인한 뒤 50ms를 기다립니다. 버전 조회가 끝나지 않아 버튼이 없는 경우에도 통과할 수 있습니다. 저장 대기 시험은 변환 함수에 그쳐 실제 화면에서 PN-38이 열리지 않는지 확인하지 않습니다.  
근거: T-P2-603 §시험의 BH-model-054~057·509, 리뷰어 지시 §3.  
제안: 버전 목록으로만 표시되는 UI를 기다린 뒤 버튼이 DOM에 없는지 확인하고, 저장 대기 중에는 비활성 사유가 표시되며 클릭해도 PN-38이 열리지 않는지 단언하세요.

[TP2603w-04] 중간 · [ApprovalsPage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-603w/apps/web/src/pages/approvals/ApprovalsPage.tsx:668)  
문제: 업무 검토 승인 뒤 최종 승인자가 0명이면 `danger`는 유지되지만, 토스트 첫 문장이 목업의 `DA 승인.`과 달리 `업무 담당자 승인.`으로 표시됩니다.  
근거: `docs/ux/mockups/approvals.html` 917줄.  
제안: 0명 분기의 문구를 목업에 맞추고, 업무 검토에서 최종 승인으로 넘어가는 0명 사례를 시험에 추가하세요.

결과 `failed`. `a639e92...9f8eef4`를 정적으로 검토했고 `git diff --check`는 통과했습니다. 테스트는 실행하지 않았습니다. 로컬에 `T-P2-603w.md`가 없어 대화에 제공된 지시와 `T-P2-603.md`를 기준으로 삼았습니다.