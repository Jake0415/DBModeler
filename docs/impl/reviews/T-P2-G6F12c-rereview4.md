치명 0 · 높음 1 · 중간 0 · 낮음 0

`7ca01d28` 재리뷰 4 · outcome `failed`

**[TPG6F12C-R4-01] 높음 · R3-01 안 고쳐짐.** 화면이 `done` rev 2인 상태에서 PUT을 보낸 뒤, 포커스 GET이 같은 `done` rev 2를 반환해도 `workSeq`가 증가합니다. 이어서 PUT이 `409 work: null`을 반환하면 `fromPut`은 화면이 바뀌었다고 판단합니다. `applyWork`가 `null`을 rev 0으로 비교해 버리므로 배지와 버튼은 그대로이고 재시도도 `expectRev: 2`를 보냅니다. [동일 rev를 허용하는 `applyWork`](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:382) · [카운터 증가](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:375) · [PUT 응답 분기](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:459)

근거 및 제안 — 수정 4 지시서는 PUT 이후 화면 작성 상태가 그대로면 `null`을 반영하도록 요구합니다. 실제 작성 상태가 달라질 때만 `workSeq`를 올리고, 동일한 포커스 GET이 409보다 먼저 끝나는 순서를 회귀 시험에 추가하세요. [수정 4 지시서](D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix4.md:11)

포커스 GET과 `workKey` 효과는 `applyWork`를 통해, PUT 직접 반영은 `setWorkRec`을 통해 카운터를 올립니다. 같은 편집기의 PUT은 `workBusy`가 직렬화합니다. R2-05 시험은 최신 GET rev 3이 늦은 PUT 성공 rev 2에 덮이지 않는 경우를 확인합니다. [PUT 가드](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/src/pages/model/ModelPage.tsx:449) · [R2-05 시험](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f12c/apps/web/test/model-work.test.ts:453)

`git diff --check` 종료 코드 0. `model-` 844건 통과는 작업 기록에서 확인했으며 이번 재리뷰에서는 시험을 실행하지 않았습니다. [작업 기록](D:/project/DBModeler/docs/impl/progress.md:323)