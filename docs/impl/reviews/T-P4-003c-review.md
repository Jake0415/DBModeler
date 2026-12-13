# T-P4-003c 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 89fde72b)

```
• 치명 0 · 높음 1 · 중간 3 · 낮음 1
  [TP4003c-01] 높음 · apps/web/test/dict-grid-first-tab.test.ts:97, apps/web/test/std-common-fail.test.ts:33
  새 단위 시험의 추적 태그가 실제 단언과 맞지 않습니다. BH-dict-grid-006은 작성 방식 전환과 붙여넣기 안내 닫힘을 검증하는
  항목인데, 새 시험은 URL 진입만 확인합니다. SC-18이 붙은 400 응답 시험은 제목과 오류 문구를 확인하며, 정상 목록·검색·상
  세 흐름은 별도 E2E에 있습니다. D-094 §6에 따라 새 시험에는 F-1343과 F-1344를 각각 남기고, 기존 E2E의 추적 태그와 단언을
  유지하세요. 근거는 e2e/behaviors/dict-grid-g6b13.spec.ts:251과 e2e/behaviors/req-g6b16-a.spec.ts:603입니다.
  [TP4003c-02] 중간 · apps/web/src/pages/dict-grid/DictGridPage.tsx:608
  도메인 변경 행만 담긴 바구니를 /dict-grid?mode=basket으로 열면 단어 탭이 선택되지만 찾기 종류는 전체로 남습니다. 목업은
  URL 탭 유무와 관계없이 초기 변경 보기의 찾기 종류를 최종 탭에 맞춥니다. 초기 로딩이 끝나면 URL 탭이 없는 경우에도 찾기
  종류를 동기화하고, 탭과 필터를 함께 단언하세요. 근거는 docs/ux/mockups/dict-grid.html:990입니다.
  [TP4003c-03] 중간 · apps/web/src/pages/dict-grid/DictGridPage.tsx:627
  ?mode=basket&tab=class로 진입한 뒤 상세 응답 전에 탭을 클릭하거나 화살표로 이동하면, 탭 전환이 편집 세대를 올려 바구니
  응답 전체가 버려집니다. 저장본에 바구니 표가 없으면 화면은 잠긴 채 남고, 바구니 버튼을 다시 눌러야 복구됩니다. 탭 이동
  후에도 바구니가 열리도록 초기 로딩과 탭 선택을 함께 처리하고, 지연 응답 중 키보드 이동을 검증하세요. 근거는 docs/ux/
  mockups/dict-grid.html:930과 docs/ux/mockups/dict-grid.html:986입니다.
  [TP4003c-04] 중간 · apps/web/src/pages/dict-grid/DictGridPage.tsx:586
  새 상태에서 /dict-grid?ids=<도메인 ID>&tab=class로 열면 고칠 행을 읽기 전에 단어 탭이 선택됩니다. 상세를 다 읽어도 URL
  에 탭이 있다는 조건 때문에 도메인 탭으로 이동하지 않아 불러온 행이 바로 보이지 않습니다. ids 로딩이 끝난 뒤 첫 탭 규칙
  을 적용하고 찾기 종류도 맞추세요. 근거는 docs/ux/mockups/dict-grid.html:979와 docs/ux/mockups/dict-grid.html:989입니다.
  [TP4003c-05] 낮음 · apps/web/test/std-common-fail.test.ts:25
  일시적 오류와 NOT_FOUND 문구를 검증하는 두 시험이 공통 첫 문장만 단언합니다. 두 오류에 같은 원인과 다음 행동을 표시해도
  통과합니다. 각 경우의 전체 문구를 비교해 오류 사전과 일치하는지 확인하세요.
  커밋 89fde72b에서 관련 Vitest 15개 파일 220건이 통과했습니다. 웹 타입 검사, 변경 파일 ESLint, git diff --check도 통과했
  습니다. Vitest는 프로세스 생성이 EPERM으로 차단돼 스레드 풀로 실행했습니다. Playwright E2E, RED→GREEN 실행 로그, 변경
  파일 커버리지는 이 리뷰에서 확인하지 못했습니다.
```

- 조정자 판정: 막는 실패 1(TP4003c-01 높음 — 추적 태그 D-094 §6) → 수정 1. 02 ~ 04(중간)는 이 작업의 목적(F-1343 · F-1325 첫 탭 규칙)이 덜 된 것이라 함께 고친다. 05(낮음)도 같은 시험 파일이라 함께.

## 재리뷰 1(커밋 972bbd01, gpt-6.2-sol · medium)
```
치명 0 · 높음 1 · 중간 0 · 낮음 0
TP4003c-01 ~ 05 고침(관련 vitest 4파일 46건 통과).
[TP4003c-R11] 높음 · apps/web/src/pages/dict-grid/DictGridPage.tsx:589
  /dict-grid?ids=D-1&mode=new&tab=class에서 처음 보인 도메인분류 탭이 상세 응답 뒤 도메인 탭으로 바뀜.
  목업(dict-grid.html:985 ~ 989)은 고치기 방식에서만 도메인분류 탭을 보정. 신규 작성에서는 명시 탭 유지.
```
- 조정자 판정: R11은 수정 1(TP4003c-04 ids 뒤 탭 보정)이 만든 회귀(높음) → 속도 규칙 1에 따라 막는 실패 → 수정 2([지시서](../specs/T-P4-003c-fix2.md)). 회차 2/5.

## 재리뷰 2(커밋 8fd2b5cd, gpt-6.2-sol · medium)
```
치명 0 · 높음 1 · 중간 0 · 낮음 1
TP4003c-R11 해결(mode=new 도메인분류 유지, edit · 생략은 도메인 탭 + 찾기 종류).
[TP4003c-R12] 높음 · apps/web/src/pages/dict-grid/DictGridPage.tsx:591
  ?ids=T-1&mode=basket&tab=class — 바구니 응답이 먼저 오면 단어 탭, 뒤이은 ids 응답이 도메인분류로 되돌려 변경 표 대신 분류 안내.
  목업 989는 바구니 변경 보기에서도 첫 변경 행 종류로 보정. 이전 분기에서 통과, 이번 커밋에서 실패.
[TP4003c-R13] 낮음 · apps/web/test/dict-grid-first-tab.test.ts:166 — 고정 50ms 대기.
```
- 조정자 판정: R12는 수정 2가 만든 회귀(높음) → 막는 실패 → 수정 3(high, [지시서](../specs/T-P4-003c-fix3.md)). 원인 점검: 응답마다 탭 규칙을 덧대는 구조 → 순수 함수 하나 + 초기 읽기 끝난 뒤 한 번 적용 + 조합 표 시험. R13은 같은 시험이라 함께. 회차 3/5, 재리뷰는 Sol high.
