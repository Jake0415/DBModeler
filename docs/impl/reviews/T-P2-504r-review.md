치명 0 · 높음 2 · 중간 2 · 낮음 0

T-P2-504r · `3d65ea8...524c94d` · outcome `failed`

**[TP2504r-01] 높음 · [StandardizePage.tsx:472](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/apps/web/src/pages/standardize/StandardizePage.tsx:472)**  
문제 · 적용 응답을 잃은 뒤 목록에서 같은 행의 길이만 바뀌어도, [다시 시도]가 창을 닫고 저장된 본문과 키를 재전송하지 못합니다.  
근거 · `doApply`가 `runApply`의 `st.pending` 분기보다 먼저 행 전체를 대조합니다. 이번 변경 전에는 길이만 바뀌면 재시도를 막지 않았습니다. 지시서의 TP2504-04 예외에 어긋납니다. [재전송 분기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/apps/web/src/pages/standardize/flow.ts:242) · [지시서](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/docs/impl/specs/T-P2-504r.md:13)  
제안 · 결과 불명 시도는 행 대조 전에 저장된 본문과 키로 재전송하고, 목록 갱신을 끼운 화면 시험에서 두 값이 같은지 확인합니다.

**[TP2504r-02] 높음 · [port.ts:185](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/apps/web/src/pages/standardize/port.ts:185)**  
문제 · 신청 문서 목록을 기다리는 동안 제안이 바뀌거나 목록이 `building`으로 바뀌어도 문서 상세 조회와 다음 결재 단계 목록 조회가 이어집니다.  
근거 · 화면은 `findOpenTermDoc` 진입 직전에만 `pinGate`를 호출합니다. 함수 안에서는 각 `await` 뒤에 검사 없이 후속 요청을 보냅니다. 지시서는 조회를 포함해 매 요청 직전 검사와 `building` 중 요청 보류를 요구합니다. [화면 호출](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/apps/web/src/pages/standardize/StandardizePage.tsx:448) · [지시서](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/docs/impl/specs/T-P2-504r.md:10)  
제안 · 각 목록·상세 요청 직전에 같은 검사를 호출하고, 첫 목록 응답을 기다리는 사이 상태가 바뀌면 후속 조회가 0건인지 단언합니다.

**[TP2504r-03] 중간(후속) · [StandardizePage.tsx:457](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/apps/web/src/pages/standardize/StandardizePage.tsx:457)**  
문제 · 기존 일괄 선택에서 2,001건 이상을 고르면 계약 한도를 넘는 미리보기 요청을 보낼 수 있습니다.  
근거 · 목록은 500건씩 최대 20쪽을 모으고, 미리보기는 0건만 차단합니다. 계약의 `maxItems`는 2,000입니다. [목록 포트](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/apps/web/src/pages/standardize/port.ts:132) · [요청 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/packages/api-client/contract/fragments/std-align.openapi.json:2904)  
제안 · 계약 한도를 넘으면 전송을 막고 선택을 줄이도록 안내합니다.

**[TP2504r-04] 중간(후속) · [standardize.spec.ts:100](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-504r/e2e/behaviors/standardize.spec.ts:100)**  
문제 · 기존 E2E가 목록 API의 403·500도 API 미병합으로 간주해 칩·빈 목록 검사를 건너뜁니다.  
근거 · `hasStdApi`는 200에서만 참이며, 기준 커밋에도 같은 분기가 있습니다. 시험 계획 §0-2는 건너뛴 시험을 관문 실패로 봅니다.  
제안 · 목록 API의 200을 단언해 권한·서버 회귀가 시험 실패로 드러나게 합니다.

R5-01의 제안·문서 ID 혼합은 고정 사본으로 차단됩니다. R5-02·03은 신청과 적용 직전 변경을 검사합니다. R5-04의 409 경로는 `building` 동안 삭제 표시 없이 창을 유지하며, 판정 완료 뒤 [적용]으로 재개할 수 있습니다. 복귀 동작까지 단언하는 시험은 없습니다.

`requestOf`·`rebuild`·`staleInputs`는 제거됐습니다. `sigOf`는 목록 행과 행별 입력을 깊게 비교하며, 갱신 시각은 목록 헤더에 있어 비교에 영향을 주지 않습니다. 미리보기 0건 차단과 기존 권한 검사 경로를 확인했습니다. 변경된 단위 시험에서 건너뛰기 선언은 발견하지 못했습니다. `git diff --check`는 종료 코드 0이며 시험은 실행하지 않았습니다.