치명 0 · 높음 3 · 중간 1 · 낮음 0

T-P2-504 재리뷰 4 · `43417dd...5b0a0fa` · outcome `failed`

- **TP2504-01 · 안 고침.** 신청 문서 조회 중 `relink`에서 `request_term`으로 바꾸는 기존 재현은 차단합니다. 다만 `stalePicks`가 현재 입력을 만들 때도 기존 행의 보관본을 우선 사용합니다. 대기 중 목록의 `apply_term` 제안 용어가 A에서 B로 갱신되면 양쪽 모두 A의 `termId`로 비교해 이전 용어를 보냅니다. 수정 4 지시서 01에 맞게 현재 입력은 최신 행에서 읽어야 합니다. [StandardizePage.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:360)
- **TP2504-03 · 고침 확인.** 완료 알림은 처음 3건과 `[외 n건 보기]`를 표시하며, 버튼을 누르면 제외된 전체 행과 각 사유가 표시됩니다. 4건의 이름과 사유를 확인하는 단언이 있습니다. [page.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/test/standardize/page.test.ts:775)
- **TP2504-05 · 고침 확인.** 적용 응답도 `putChanged`를 거칩니다. 물리명 변경만 받으면 물리명 확인만 풀리고 이름 확인은 유지됩니다. 칸 정보가 없는 응답에서는 행을 다시 확인받습니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:217)
- **TP2504-R2-01 · 안 고침.** 승인 띠의 409 자동 재미리보기는 이미 `gone`으로 표시된 행을 제외합니다. 다만 신청 전 미리보기에서 일반 적용 행이 `gone`으로 확인돼도, 신청 후 재미리보기는 처음 만든 `live`를 재사용해 그 행을 다시 보냅니다. 수정 4 지시서 R2-01에 맞게 재미리보기를 보내기 직전에 `livePicks`를 다시 적용해야 합니다. [flow.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/flow.ts:283)

**[TP2504-R4-01] 높음 · StandardizePage.tsx:433**

- 문제 · 신청 문서 조회를 기다리는 사이 선택 행이 모두 사라지면 첫 미리보기가 `picks: []`를 보냅니다. 409 자동 재미리보기도 남은 행이 0건이면 같은 요청을 보냅니다.
- 근거 · 수정 4에서 추가한 제외 처리 뒤 빈 배열 검사가 없습니다. `StdAlignPreviewRequest`는 최소 1건을 요구하므로 사용자는 삭제 사유 대신 미리보기 오류를 받습니다. [API 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/packages/api-client/contract/fragments/std-align.openapi.json:2902) · [자동 재미리보기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/pages/standardize/StandardizePage.tsx:509)
- 제안 · 남은 행이 0건이면 요청을 생략하고, 보관한 행 이름과 삭제 사유를 표시합니다.

**[TP2504-R4-02] 중간 · Toast.tsx:103 · 후속 후보**

- 문제 · `[외 n건 보기]`로 연 전체 목록이 다른 화면으로 이동한 뒤에도 남습니다.
- 근거 · 경로가 바뀌면 `shown`에 기록한 요약 토스트 ID만 닫습니다. 전체 목록은 자동으로 닫히지 않으며 그 ID도 기록하지 않습니다. [Toast.tsx](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504/apps/web/src/shell/Toast.tsx:89)
- 제안 · 전체 목록을 열 때 `shown`의 ID를 전체 목록 토스트 ID로 갱신합니다.

지정 범위를 정적으로 검토했고 `git diff --check`는 종료 코드 0이었습니다. 테스트는 실행하지 않았습니다. 수정 지시서·이전 리뷰·D-060은 `t-p2-604` 워크트리에서 읽었습니다.