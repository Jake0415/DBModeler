**통합 보류.** 기존 지적 13건 중 6건이 고쳐졌습니다. 이번 수정으로는 확인 대기 중 회수한 업무 영역이 다시 부여되는 치명 결함 1건이 생겼습니다.

| 항목 | 판정 | 근거 |
|---|---|---|
| F7-01 | 고쳐짐 | 기존 `biz` 계정에 업무 영역을 추가하면 기관 담당자 확인 요청이 생깁니다. 확인 전 저장에는 기존 할당 중 유지할 영역만 반영됩니다. [settings.html](/D:/project/DBModeler/docs/ux/mockups/settings.html:522) |
| F7-02 | 고쳐짐 | 목업과 규칙 모두 업무 검토를 위임받은 사람과 원 담당자에게 해당 영역의 결재 권한을 요구합니다. 위임받아도 할당 밖 영역은 처리할 수 없다는 단위시험이 통과했습니다. [app.js](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:151) · [access.ts](/D:/project/DBModeler/packages/rules/src/access.ts:100) |
| F7-03 | 일부 | 승인·반려 직전에 행위자 계정을 다시 읽고, 영역 회수 시 세션 무효화 시각을 기록합니다. 위임자는 여전히 탭의 `USERS`에서 읽으며 실행 시 세션 무효화 시각을 검사하지 않습니다. [approvals.html](/D:/project/DBModeler/docs/ux/mockups/approvals.html:860) · [app.js](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:148) · [settings.html](/D:/project/DBModeler/docs/ux/mockups/settings.html:701) |
| F7-04 | 일부 | 결재선 생성과 업무 검토 권한 판정에 담당 시스템 검사가 추가됐습니다. 영역 이동 시 기존 할당이 남아 있어, 영역을 원래 시스템으로 되돌리면 별도 확인 없이 그 할당이 다시 유효해집니다. [app.js 권한 판정](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:133) · [영역 이동](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:607) · [access.ts](/D:/project/DBModeler/packages/rules/src/access.ts:56) |
| F7-05 | 일부 | 신규·기존 계정에 `biz`를 처음 부여할 때 선택한 영역이 확인 요청에 보존되고 승인 뒤 적용됩니다. 직접 영역을 회수할 때 감사 로그에는 영역의 변경 전후 값이 빠집니다. [settings.html 확인 요청](/D:/project/DBModeler/docs/ux/mockups/settings.html:551) · [감사 기록](/D:/project/DBModeler/docs/ux/mockups/settings.html:708) · [app.js](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:1404) |
| F7-06 | 일부 | `biz` 단독 계정이 대기함에 들어갈 수 있고 목록은 문서별 결재 권한으로 거릅니다. 도움말은 여전히 이 계정에 결재 역할이 없어 내 신청·참조함만 볼 수 있다고 안내합니다. [approvals.html](/D:/project/DBModeler/docs/ux/mockups/approvals.html:185) · [app.js 도움말](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:2659) |
| F7-07 | 일부 | 신청 검사는 세 단계 조합을 탐색하고 자기 승인 사전 검사도 업무 검토 후보를 고려합니다. 앞 단계의 대리 이력을 가정할 때 원 담당자 `forId`가 빠지고, 일반 승인 저장 전에는 실제 행위자를 기준으로 이후 단계가 가능한지 검사하지 않습니다. 규칙에서 업무 검토 후보가 두 명이어도 유일한 최종 승인자가 업무 검토를 맡으면 최종 후보가 0명이 되는 것을 확인했습니다. [access.ts](/D:/project/DBModeler/packages/rules/src/access.ts:140) · [approvals.html](/D:/project/DBModeler/docs/ux/mockups/approvals.html:893) |
| F7-08 | 고쳐짐 | 새 결재선은 임시 비밀번호 상태인 할당자만 있으면 업무 검토 단계를 넣지 않습니다. 기존 문서는 저장된 결재선으로 다음 단계를 계산합니다. [app.js](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:1370) · [access.ts](/D:/project/DBModeler/packages/rules/src/access.ts:123) |
| F7-09 | 일부 | 이번에 같은 ERP 내 미할당 영역, 위임, 임시 비밀번호 등을 규칙 단위시험으로 보강했습니다. 화면 E2E를 구현 단계로 두는 처리는 추적표와 일치합니다. 화면 동작은 T-P2-605, S-25 시나리오는 T-P2-606에 배정돼 있습니다. 업무 검토 중 회수·반려 등 필수 갈래는 구현 단계의 E2E와 G3에서 확인해야 합니다. [access.test.ts](/D:/project/DBModeler/packages/rules/test/access.test.ts:154) · [작업 목록](/D:/project/DBModeler/docs/impl/01-task-list.md:140) · [G3 기준](/D:/project/DBModeler/docs/impl/03-test-plan.md:44) |
| F7-10 | 고쳐짐 | 목업과 규칙 모두 `appr.biz`에 문서가 전달되면 모델 문서만 허용합니다. 영역이 붙은 사전 문서의 거부 시험이 통과했습니다. [app.js](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:133) · [access.test.ts](/D:/project/DBModeler/packages/rules/test/access.test.ts:166) |
| F7-11 | 안 됨 · 이관 적절 | 목업은 영역 키, 규칙은 시스템 키를 계속 사용합니다. 설계 §13.4가 구현 단계의 시스템 키 전환을 명시하고, F-044에 정책 변환과 결재선 스냅샷 호환 시험이 등록돼 있습니다. [백엔드 설계](/D:/project/DBModeler/docs/arch/01-backend-architecture-v1.md:333) · [followups F-044](/D:/project/DBModeler/docs/impl/followups.md:50) |
| F7-12 | 고쳐짐 | 홈에서 업무 검토 대기 건수와 평균 대기를 집계하고, 지연이 가장 큰 단계 비교에도 포함합니다. [home.html](/D:/project/DBModeler/docs/ux/mockups/home.html:184) |
| F7-13 | 고쳐짐 | 업무 검토로 필터링할 수 있습니다. 상세 스테퍼는 저장된 결재선에 따라 업무 검토 칸을 표시하고, `DA → 업무 검토` 문서에는 업무 검토로 완료된다고 안내합니다. [approvals.html 필터](/D:/project/DBModeler/docs/ux/mockups/approvals.html:120) · [상세 스테퍼](/D:/project/DBModeler/docs/ux/mockups/approvals.html:359) |

### 이번 수정에서 생긴 치명·높음

**[F7-N01] 치명 · 확인 대기 중 회수된 영역이 다시 부여됨.** `arStale()`은 역할과 시스템만 비교합니다. 영역만 회수하면 기존 확인 요청을 적용할 수 있고, `applyAdminReq()`가 요청에 저장된 전체 영역 목록으로 덮어써 회수한 결재 권한을 되살립니다. R-01·R-03은 확인 전에 값이 바뀌면 적용하지 않도록 요구합니다. 적용 직전에 현재 영역과 `before.areas`를 비교하고, 변경됐으면 요청을 만료 처리해야 합니다. [app.js 변경 검증](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:1392) · [요청 적용](/D:/project/DBModeler/docs/ux/mockups/assets/app.js:1404) · [R-01·R-03](/D:/project/DBModeler/docs/ux/29-rbac-r2.md:69)

규칙 단위시험 51개, 목업 스크립트 구문 검사, `git diff HEAD --check`가 통과했습니다. 브라우저 E2E는 미실행이며 파일 수정은 없었습니다.

**고쳐짐 6 · 일부 6 · 안 됨 1 · 신규 치명 1 · 신규 높음 0 · 통합 보류**