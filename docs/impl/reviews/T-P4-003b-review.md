# T-P4-003b FE 직접 등록 첫 탭 리뷰 기록

## 리뷰 1 (커밋 bb477c25 · Sol medium) — 2026-12-13
- 작업자 보고: 첫 탭 도메인분류(목업 fresh() tab:'class'), ?mode=edit · 바구니 변경 보기에서 단어 탭(목업 989 · 864). 단위 약 37곳 · E2E 4파일 전제 변경(단어 탭 클릭 한 줄). apps/web vitest 4607 통과 · 2 실패(login 불안정 · model-collab-page F-393 무관), E2E dict-grid-g6b13 75 · dictionary-g6f5 8 · rules-consumers 4 · bundle3-standards 10 통과, req-g6b16-a SC-18 1 실패(std-common MessageParamError — 무관, F-1344).
```
• 치명 0 · 높음 2 · 중간 1 · 낮음 0
  [TP4003b-01] 높음 · e2e/behaviors/dict-grid-g6b13.spec.ts:327
  문제 — BH-dict-grid-008에서 끝 탭을 클릭하면 선택 탭과 포커스가 같아집니다. 이후 화살표 단언은 포커스 기준으로 이동하는
  회귀도 통과시킵니다. 단위 시험은 두 탭을 구분하지만, 브라우저 시험에서는 그 검증이 빠졌습니다.
  근거 — F-1236 첫째, dict-grid.html:930, D-094 §6, 시험 계획 T7.
  제안 — 끝 탭을 선택한 뒤 다른 탭에 포커스만 옮기고, →를 누르면 첫 탭이 선택되고 포커스도 첫 탭으로 이동하는지 확인합니
  다.
  [TP4003b-02] 높음 · e2e/behaviors/dict-grid-g6b13.spec.ts:286
  문제 — 복원 안내에서 [비우기]를 누른 직후 시험이 단어 탭으로 이동합니다. [비우기]가 잘못된 탭을 선택해도 빈 단어 행과
  실행 취소 단언이 통과합니다. 단위 시험도 같은 순서입니다.
  근거 — BH-dict-grid-005의 처음 상태 복원, dict-grid.html:968의 fresh() 호출, D-094 §6.
  제안 — [비우기] 직후 도메인분류가 선택됐는지 먼저 확인한 다음, 기존 단어 행과 실행 취소 단언을 유지합니다.
  [TP4003b-03] 중간 · apps/web/src/pages/dict-grid/DictGridPage.tsx:601
  문제 — 도메인 변경 행만 담긴 바구니를 /dict-grid?mode=basket&tab=class로 열면 제품은 단어 탭을 선택해 변경 행이 바로 보
  이지 않습니다. 목업은 URL의 탭을 적용한 뒤 첫 변경 행의 종류인 도메인 탭을 선택합니다.
  근거 — dict-grid.html:864, dict-grid.html:986부터 :989까지의 적용 순서.
  제안 — 버튼으로 바구니에 들어갈 때는 단어 탭 이동을 유지하고, URL로 열 때는 변경 행을 읽은 뒤 목업의 초기 선택 규칙을
  적용합니다.
  bb477c25 정적 리뷰를 완료했고 git diff --check main...HEAD는 통과했습니다. 일반 첫 진입, 계정 전환, 저장 탭 값 복구,
  빈 ?mode=edit 진입 및 권한 처리에서 추가 지적은 없었습니다. 시험은 재실행하지 않았으며, G1의 파일별 커버리지와
  RED→GREEN 실행 로그는 확인하지 못했습니다.
```

- **01 · 02(높음, 단언이 바뀐 동작을 놓침)** → 수정 1([지시서](../specs/T-P4-003b-fix1.md)). 03 → F-1343.

## 재리뷰 1 — 통과 (gpt-6.2-sol · medium, 커밋 ac497d6f)

```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  통과. 수정 커밋 ac497d6f에서 이전 지적 두 건이 해결됐으며, 변경 범위에서 새 지적은 없었습니다.
  • TP4003b-01 · 고침. 끝 탭을 선택한 채 포커스만 용어 탭으로 옮긴 뒤 →를 누릅니다. 첫 탭이 선택되고 포커스도 첫 탭으로
    이동하는지 확인하므로, 포커스를 기준으로 이동하는 회귀를 잡습니다. E2E 시험 (/C:/Users/ysh/orca/workspaces/DBModeler/
    t-p3-101/e2e/behaviors/dict-grid-g6b13.spec.ts:332) · 목업 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/
    mockups/dict-grid.html:930)
  • TP4003b-02 · 고침. 복원된 단어 탭에서 [비우기]를 누른 직후 도메인분류 탭의 선택과 분류명 표시를 확인합니다. 그 뒤 단
    어 탭으로 돌아가 빈 행과 실행 취소에 따른 복원을 검증합니다. E2E 시험 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-
    101/e2e/behaviors/dict-grid-g6b13.spec.ts:279) · 단위 시험 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/
    web/test/dict-grid-page.test.ts:285) · 목업 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/mockups/dict-
    grid.html:968)
  변경분을 정적으로 검토했고 git diff --check bb477c25 ac497d6f를 통과했습니다. 단위 시험과 E2E는 이번 재리뷰에서 재실행
  하지 않았습니다.
```

- 조정자 판정: 통과 → G4 끝난 뒤 main에 병합(--no-ff).
