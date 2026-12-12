# T-P4-009 리뷰

## 리뷰 1(gpt-6.2-sol · medium) — 2047a223

```
• 치명 0 · 높음 1 · 중간 2 · 낮음 0
  [TP4009-01] 높음 · scripts/trace-lib.mjs:350
  const title = '미해결'; test.fail(title, body);에서 body가 함수 참조이면 실제 시험 선언을 실행 중 표시로 분류합니다. 같
  은 파일의 다른 시험 결과만 남아 있어도 이 선언의 결과 누락을 대조하지 않아 ‘실행 사실 없음’과 ‘제목 확인 불가’가 모두
  빠집니다.
  근거는 F-1285와 CLAUDE.md 속도 규칙 5입니다. 함수 참조처럼 선언 여부가 불확실한 호출은 대조에 남기고, 해당 시험 결과만
  누락된 경우 관문이 막히는지 단언하세요.
  [TP4009-02] 중간 · scripts/trace-lib.mjs:356
  이유를 생략한 test.skip(({ browserName }) => browserName === 'webkit')은 유효한 조건부 표시입니다. 현재 코드는 유일한
  화살표 함수 인자를 시험 본문으로 해석해, 실제 시험 결과가 있어도 파일을 ‘실행 사실 없음’으로 분류합니다. 조건 함수만 받
  는 호출을 처리하고 이유 없는 사례를 단위 시험에 추가하세요.
  [TP4009-03] 중간 · scripts/test/e2e-esm-import.test.ts:25
  F-1278 회귀 검사가 여러 줄이나 백틱으로 작성한 동적 import()를 놓칩니다. 반대로 주석과 type Domain = typeof
  import('@neodb/domain')처럼 런타임 로딩이 없는 코드
```

```
[TP4009-03] 중간 · scripts/test/e2e-esm-import.test.ts:25
  F-1278 회귀 검사가 여러 줄이나 백틱으로 작성한 동적 import()를 놓칩니다. 반대로 주석과 type Domain = typeof
  import('@neodb/domain')처럼 런타임 로딩이 없는 코드도 검출합니다. TypeScript 구문으로 실제 호출을 구분하고 누락과 오탐
  사례를 각각 단언하세요.
  정적 리뷰와 git diff --check를 마쳤습니다. 시험은 리뷰 지시대로 실행하지 않았습니다.
› Ask Codex to do anything
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-109 · Fetch Orca task brief
```

판정: 01 → 수정 1(02 함께). 03 → F-1295.

## 재리뷰 1 — 2047a223..231b279f

```
• 치명 0 · 높음 2 · 중간 0 · 낮음 0
  [TP4009-01] 높음 · scripts/trace-lib.mjs:351 · 미해결
  문제: test.fail(title, 'webkit' === browser ? async () => {} : body)는 두 번째 인자가 함수로 평가되는 시험 선언입니다.
  수정 전에는 화살표를 감지해 대조에 남겼지만, 수정 후에는 인자가 문자열로 시작한다는 이유로 실행 중 표시로 분류합니다.
  같은 파일의 다른 시험 결과만 남으면 이 선언의 결과 누락을 놓칩니다.
  근거: T-P4-009-fix1.md의 ‘불확실한 호출은 대조에 남긴다’ 조건과 docs/impl/03-test-plan.md §0의 미실행 판정 기준.
  제안: 두 번째 인자 전체가 문자열 또는 템플릿 리터럴일 때만 이유로 인정하고, 위 선언의 결과만 빠지면 관문이 막히는지 단
  언하세요.
  [TP4009-04] 높음 · scripts/trace-lib.mjs:350 · 신규 회귀
  문제: test.skip(({ browserName }) => { return browserName === 'webkit'; }, REASON)은 유효한 조건부 표시입니다. 수정 전
  에는 표시로 분류했지만 수정 후에는 블록 본문과 이유 변수 때문에 선언으로 분류해, 정상 결과가 있는 파일도 ‘실행 사실 없
  음’으로 판정합니다.
  근거: docs/impl/specs/T-P4-009.md 항목 2(F-1285).
  제안: 이유 인자가 있는 조건 콜백의 블록 본문을 인식하고, 조건이 거짓일 때 정상 결과가 인정되는지 단언하세요.
  TP4009-02의 원래 사례인 이유 없는 식 본문 콜백은 수정됐습니다. git diff --check는 통과했고 시험은 지시대로 실행하지 않
  았습니다.
```

판정: 01 미해결 · 04 회귀 → 수정 2(마지막, 구문 트리).

## 재리뷰 2 — 231b279f..1d3daaba

```
• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  [TP4009-05] 높음 · scripts/trace-lib.mjs:336 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-109/scripts/trace-
  lib.mjs:336)
  문제 — 이번 수정은 변수의 초기값만 보고 함수가 될 수 없다고 판단합니다. const title = '미해결'; let body: string |
  (() => Promise<void>) = ''; body = async () => {}; test.fail(title, body);는 Playwright 시험 선언이지만, 추적 도구는
  실행 중 표시로 분류합니다. 같은 파일의 정상 시험 결과만 남으면 누락된 선언이 결과 대조에서 빠지고 제목 확인 불가도
  보고되지 않습니다.
  근거 — 수정 2 지시서는 함수가 될 수 있는 둘째 인자를 선언으로 유지하도록 요구합니다. Playwright _modifier (/C:/
  Users/ysh/orca/workspaces/DBModeler/t-p3-109/node_modules/playwright/lib/common/index.js:2433) · 결과 대조 (/C:/
  Users/ysh/orca/workspaces/DBModeler/t-p3-109/scripts/trace-lib.mjs:571)
  제안 — 호출 위치에서 재할당 불가능한 바인딩을 확인한 경우에만 초기값으로 판단하고, 재할당한 함수의 시험 결과가 누락
  되는 단언을 추가하세요.
  • TP4009-01 해결 — 기존에 지적한 조건식 본문은 선언으로 남습니다.
  • TP4009-04 해결 — 블록 콜백과 이유 변수가 있는 호출은 표시로 분류됩니다. test.fixme(isMobile)과 함수 하나만 받는
    test.skip도 Playwright에서 시험을 생성하지 않습니다.
```

판정: 01 · 04 해결. 05(재할당한 let 변수가 함수가 되는 경우) 남음 → 도구 작업 수정 2회 상한(속도 규칙 2) — [D-124](../decisions/D-124-p4-009-adopt-main-red.md)로 채택 · 병합, F-1296.
