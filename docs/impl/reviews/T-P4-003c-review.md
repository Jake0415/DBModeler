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

## 재리뷰 3(커밋 57ce722d, gpt-6.2-sol · high)
```
• 치명 0 · 높음 1 · 중간 1 · 낮음 0
• [TP4003c-R14] 높음 · apps/web/src/pages/dict-grid/grid.ts:157 — 단어 변경 행이 든 바구니를 ?mode=basket&tab=word로
  열고, 상세 응답 전에 도메인분류 탭을 선택하면 변경 표 대신 분류 안내가 남습니다. 이전 커밋은 단어 탭과 찾기 종류를
  복원했습니다. docs/ux/mockups/dict-grid.html:864의 바구니 변경 보기 진입 보정을 이 경우에도 적용하고, 응답 전에 도
  메인분류를 선택하는 화면 시험을 추가하세요.
• [TP4003c-R15] 중간 · 후속 · apps/web/src/pages/dict-grid/DictGridPage.tsx:648 — 저장본에 도메인 행과 단어 행이 이
  순서로 있고 URL의 ids가 이미 저장된 도메인 행만 가리키면, 도메인 탭이 선택됩니다. 목업은 중복 행을 건너뛰고 마지막
  저장 행인 단어의 탭을 선택합니다. 실제로 새로 넣은 행만 firstTabOf의 added에 전달하세요. 근거는 docs/ux/mockups/
  dict-grid.html:958과 docs/ux/mockups/dict-grid.html:982입니다.
이전 지적 해결. R12는 두 응답 순서 모두 도메인 탭·찾기 종류·변경 행을 확인했습니다. R13은 act 안에서 지연 응답을 풀
고 저장본 반영을 기다립니다. R11과 TP4003c-04도 통과했습니다.
조합표의 고정 기대값은 목업 순서와 일치합니다. TPG6F04-R2-04의 중간 대기는 고칠 행 반영으로 확인하며, 최종 탭·바구니
표·대상 행 단언은 유지됐습니다.
관련 Vitest 3개 파일에서 99건이 통과했습니다. R14는 이전 보정 함수와 현재 함수에 같은 입력을 주어 결과 차이를 확인했
습니다.
```
- 조정자 판정: R14는 수정 3이 만든 회귀(높음 — 이전 커밋은 복원했음) → 막는 실패 → 수정 4(high, [지시서](../specs/T-P4-003c-fix4.md)). R15(중간)는 같은 함수라 함께 고쳐도 되고 아니면 followups. 회차 4/5 — 수정 4 뒤에도 막는 실패면 조정자 결정(채택 · 범위 축소).

## 재리뷰 4(커밋 5b198cfe, gpt-6.2-sol · high)
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
T-P4-003c 4차 재리뷰 통과. 57ce722d..5b198cfe에서 막는 회귀를 발견하지 않았습니다.
• R14 해결. 바구니 상세 응답 전에 도메인분류 탭을 골라도 변경 보기에서 첫 변경 행의 종류 탭으로 이동합니다. 변경 행
  이 없으면 단어 탭을 열고, 찾기 종류도 열린 탭에 맞춥니다. 일반 고치기에서는 사용자가 고른 도메인분류 탭을 유지합니
  다. apps/web/src/pages/dict-grid/grid.ts:162
• R15 해결. 저장된 행과 주소 내 중복 ID를 건너뛰고 실제로 추가한 첫 행으로 탭을 정합니다. 새 행이 없으면 마지막 저장
  행의 종류를 사용합니다. apps/web/src/pages/dict-grid/DictGridPage.tsx:670
• 회귀 검증. 이전 지적 01~05와 R11~R13의 시험 및 단언이 유지됐습니다. 기본 Vitest 프로세스 실행이 EPERM으로 차단돼
  스레드 풀로 재실행했고, 지정된 4개 파일에서 141건이 통과했습니다. git diff --check도 통과했습니다.
```
- 조정자 판정: 통과 → 병합. 회차 4/5.
