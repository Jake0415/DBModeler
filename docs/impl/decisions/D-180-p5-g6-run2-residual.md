# D-180 P5 G6 2회차(마지막) 남은 실패 — 시험이 옛 가져오기 동작에 맞춰져 있음 → P6에서 고침

- 날짜: 2026-12-17 · 결정: 조정자(위임 모드, 속도 규칙 5) · 사후 검토 대상
- 실행: `.trace/runs/2026-12-16T10-31-31-864Z`(main 31748968, 관문 DB neodb_gate) — vitest 727 파일 통과 · 통합 2181 통과 · 1 실패 · Playwright 2535 통과 · **30 실패** · 121 건너뜀 · 불안정 0
- `trace:check --phase P5 --gate end --report` — 관문 실패(러너 integration · playwright 종료 1, 범위 P1 ~ P5 2799행 중 통과 2357 · 실패 54 · 건너뜀 · fixme 103 · 작업 ID 문제 236)

## 원인(하위 에이전트 분류 — 읽기만)
- 30건 모두 **이번에 새로 생긴 실패**(1회차 실패 9건은 모두 통과, 재시도 없이 1회 실패).
- **29건 + 통합 1건 = T-P5-G6F6(가져오기) 변경**: 가져온 속성에 표준 상태 `s`(ok · comb · unreg)를 쓰게 됨(import-build.ts · api std-est.ts `loadImportStd`). 판정(rules/std-judge.ts:184 · 190)은 `s='ok'`면 바로 표준(OK) → ‘사전에 있음(okapply · T-HAVE)’ 행이 생기지 않는다. 그래서
  - 시험 준비 도우미(`alignArea` · `applyDictRows` · std-import `ready` · ‘사전에 있음’ 칩 대기)가 60 ~ 300초 기다리다 실패(약 25건),
  - `s='ok'`라 도메인 잠금(PH-R04) · 트리 ‘도메인’ 행 없음(BH-model-389), `s=comb · unreg`라 게이트 B 경고(S-08), 용어 자동분석 대상에서 빠짐(term-wizard 2 · S-27).
  - 통합 checkpoint.restore.test.ts:101 — 가져오기가 보기 위치(`placeByDepth`)를 쓰게 되어 비교 행에 EMP 위치 행이 늘어남(defaultPick 기대 2 · 실제 4).
- **목업(사양)과 제품이 같다**: import.html:143 · 253, import-excel.html `stdOf`(용어 이름이 같으면 ok · 분해되면 comb · 아니면 unreg), app.js:1912(`s==='ok'` → 표준). 즉 **시험이 옛 동작(가져온 속성 s 없음 → 사전에 있음)에 맞춰져 있다.**
- 환경(메모리 부족) 원인 0건 — 낮은 메모리 구간의 4건도 같은 대기 실패. 로그의 500 `3D000`은 시간 초과 뒤 작업자 재시작 중 남은 폴링(결과).
- 불명 1건: req-g6b16-b:283 [LG-R04] 관계 추가 토스트 없음 — FK 깊이 배치로 두 테이블이 같은 줄에 놓여 `clickCenter`와 어긋났을 가능성.

## 결정
1. **P5 관문은 2회로 끝낸다**(속도 규칙 5) — 3회째 없음, **P6으로 바로 넘어간다**. 관문 기준은 낮추지 않는다: 남은 실패는 P6 작업과 함께 고치고 **P6 G6(P1 ~ P6 누적)에서 다시 판정**한다.
2. **제품은 목업대로 둔다**(가져온 속성의 표준 상태 = 이름 기준 ok · comb · unreg). 고치는 쪽은 시험:
   - T-P6-R01: dictionary-p3cov(-b) · rbac/p4-bypass · outputs-p3 · outputs-p5-302 · model-g6b06 — 8건
   - T-P6-R02: req-g6b16-b · req-g6b16-c — 12건(불명 LG-R04 포함 — 먼저 그 파일만 재실행, 다시 실패하면 원인 확인 · 제품 결함이면 재현 보고)
   - T-P6-R03: std-import-g6b14-a/b · term-wizard · term-wizard-g6f5 · 시나리오 s08 · s16 · s18 · s27 — 10건
   - T-P6-R04: collab 통합 checkpoint.restore — 위치 행이 엔터티를 따르는지 목업 `checkpointDiff` · `checkpointPick`(app.js, model.html:2514 · 2537) 기준으로 확인해 제품 또는 시험을 고침
   - 원칙: 준비 단계는 ‘사전에 있음’이 필요하면 **조합 이름(분해 ok)이나 그려 넣은 속성**으로 만든다(목업 판정 그대로). 단언을 지우거나 약하게 하지 않는다(D-094 §6) — 기대값은 목업 판정에 맞게 바꾼다.
3. **S-18 사양 충돌**: 02-flows ‘② 표준 입히기’ 예(주문일자 ORDR_DT ↔ 사전 ORDR_YMD → 사전에 있음)와 목업(이름이 같으면 ok)이 다르다. **목업 우선**(화면 · 동작 SoT) — S-18 시험 자료를 조합 이름으로 바꿔 ②를 거치게 한다. ‘이름은 같고 물리명이 사전과 다른 가져온 속성도 표준으로 보는 것’이 맞는지는 UX 검토 followup(F-1737, 중간, P6).

## 되돌리기
- 2의 판단이 틀리면(가져온 속성은 s를 비워야 한다면) G6F6의 `s` 쓰기만 되돌리면 시험은 옛 기대 그대로 통과한다(merge 99ec72a8의 import-build · std-est 부분).

## followups
F-1733 ~ F-1737 — `[속도]` 높음(원래 관문 실패) · 처리 시점 P6 G6.
