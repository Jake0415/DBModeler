치명 0 · 높음 1 · 중간 1 · 낮음 1

T-P2-505w 재리뷰 1 · `ad9ae6e...45c57f6` · outcome `failed`

- **TP2505w-01 고침** · 두 링크가 칩 변경 동작을 호출하며, 클릭 후 활성 칩과 표시 행을 단언합니다.
- **TP2505w-02 고침** · 닫을 때 활성 칩을 먼저 찾습니다. [미등록] 칩에서 닫은 뒤 초점을 단위 시험과 E2E에서 단언합니다.
- **TP2505w-03 고침** · 준수율 조회의 모델 엔터티 수를 반영합니다. 등록 엔터티에 판정 행이 없어도 ①단계가 되지 않는다고 단언합니다.
- **TP2505w-04 안 고침 · 높음** · 띠 표시, 닫기 후 초점, 새로고침 후 숨김, 용어 신청·예외 선택은 E2E에 추가됐습니다. 조정자가 단위 시험으로 확인하도록 한 네 조건 중 확정 이력 영역의 숨김만 단언합니다. 판정 생성 중·실패·과거 판 보기에서 띠가 숨겨지는 단언을 추가해야 합니다. 후보 등록은 현재 선택지가 비활성이라 BH-standardize-060의 해당 경로도 E2E에서 확인되지 않습니다. [단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/test/standardize/band-page.test.ts:64) · [E2E](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/e2e/behaviors/standardize.spec.ts:179)
- **TP2505w-05 고침** · 두 띠가 함께 보이는 ③단계에서 [반영]은 주 버튼, [용어 자동분석]은 보조 버튼이라고 단언합니다.

**followups 후보**

[TP2505w-R1-01] 중간 · [StandardizePage.tsx:180](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/src/pages/standardize/StandardizePage.tsx:180)  
문제 — 모델 맥락으로 들어온 뒤 띠의 필터 링크를 누르면 `e`·`a`가 남습니다. 필터가 원래 행을 숨겨도 맥락 배너는 해당 행을 표시했다고 안내할 수 있습니다.  
근거 — 목업 `assets/app.js` 1878줄의 링크는 영역과 대상 필터로 이동합니다.  
제안 — 띠 링크의 목적지 쿼리로 이동하면서 칩 상태를 동기화하세요.

[TP2505w-R1-02] 낮음 · [FlowBand.tsx:29](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-505w/apps/web/src/pages/standardize/FlowBand.tsx:29)  
문제 — Ctrl/Cmd+클릭도 가로채 현재 탭의 필터를 바꿉니다.  
근거 — 새 클릭 핸들러가 보조 키와 관계없이 `preventDefault()`를 호출합니다.  
제안 — 일반 클릭만 처리하고 보조 키 클릭은 브라우저에 맡기세요.

지정 diff와 시험 단언을 읽었고 `git diff --check`를 통과했습니다. 시험은 실행하지 않았습니다.