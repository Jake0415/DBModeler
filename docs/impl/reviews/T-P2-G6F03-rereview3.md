치명 1 · 높음 0 · 중간 3 · 낮음 0

T-P2-G6F03 재리뷰 3 · `32b3193...a8d1e43` · outcome `failed`

- **TPG6F03-R2-01 고쳐짐.** 원 지적의 [바구니 닫기] 경로에서 패널이 언마운트되면 늦은 응답을 버립니다. `chgRun`과 `addRun`은 각 대기 뒤에 상태를 확인하고, 연쇄 행 저장과 알림 사이에는 추가 대기가 없습니다. StrictMode에서 효과가 다시 실행되면 `alive`가 복구되고, 실제로 다시 열면 새 인스턴스가 별도 표지를 받습니다. 두 담기 잠금은 `finally`에서 풀립니다. [패널 생명주기](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:101) · [변경 반영](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:403)
- **TPG6F03-R2-02 고쳐짐.** 참조 60건 중 1건을 읽고 그 1건을 분해하지 못하면 칸 안내와 반영 알림에 두 사실이 모두 표시됩니다. 분해 안내는 1건 이상일 때만, 잘림 안내는 전체 수가 읽은 수보다 클 때만 표시됩니다. [칸 안내](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/cascade.ts:74) · [반영 알림](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:445)

**막는 지적**

- **[TPG6F03-R3-01] 치명 · `RequestPanel.tsx:464`.** 같은 주소에서 `dict.request` 권한이 있는 다른 계정으로 전환되면 패널이 유지될 수 있습니다. 이때 이전 계정의 [고치기] 응답은 `alive`만 확인하고, 이전 계정의 미신청 변경값을 새 계정의 폼에 채웁니다. 새 계정에서 [바구니에 반영]을 누르면 그 값이 새 계정의 바구니에 저장될 수 있습니다. 수정 3 지시서 R2-01과 결정 D-056에 따라 [고치기]의 응답도 요청 시작 시점의 계정과 대조해 폐기해야 합니다. [응답 처리](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:460) · [패널 마운트 조건](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:1006) · [D-056](D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md:11)

**참고**

- **[TPG6F03-R3-02] 중간 · `DictionaryPage.tsx:159`.** 같은 경로에서 뒤로 가 `req`나 `basket`이 빠져도 기존 패널이 남아 대기 중인 반영이 계속됩니다. 다른 종류의 `req`로 이동하면 폼이 전환된 뒤 변경 서명이 달라집니다. 다른 화면으로 돌아가거나 시스템을 바꾸면 패널이 언마운트됩니다. [주소 처리](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/DictionaryPage.tsx:157) · [시스템 이동](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/shell/ModelTree.tsx:61)
- **[TPG6F03-R3-03] 중간 · `RequestPanel.tsx:451`.** 참조가 잘려도 읽은 용어 중 일부는 자동으로 담깁니다. 칸 안내는 그 건수를 보여 주지만 반영 알림은 잘림 안내만 보여 줍니다. 반영 알림에도 읽은 범위에서 실제로 담긴 건수를 표시하면 두 안내가 같은 결과를 설명할 수 있습니다. [칸 안내](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/cascade.ts:96) · [반영 알림](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:445)
- **[TPG6F03-R3-04] 중간 · `dict-request-fix6.test.ts:374`.** 추가 시험 8건은 저장된 행이나 안내 문구를 단언합니다. 계정 시험은 `applyIdentity`를 직접 호출해 세대 변경을 확인하는 범위여서, 새 계정이 실제로 표시된 뒤 늦은 [고치기] 응답이 도착하는 경로는 검증 범위 밖입니다. [계정 전환 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/test/dict-request-fix6.test.ts:374)

이미 전송된 신청의 성공 응답은 패널이 닫혀도 요청을 보낸 계정의 바구니에서 제출한 행만 제거합니다. 지정 범위의 세 파일과 관련 호출부를 정적으로 검토했고 `git diff --check`는 통과했습니다. 시험은 실행하지 않았습니다. [신청 성공 처리](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/RequestPanel.tsx:616) · [계정별 바구니 저장](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f03/apps/web/src/pages/dictionary/request/basketStore.ts:49)