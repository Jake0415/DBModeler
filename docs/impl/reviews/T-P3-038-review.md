# T-P3-038 리뷰

## 리뷰 1(Sol medium, 2026-12-11)

치명 0 · 높음 8 · 중간 0 · 낮음 0  
[TP3038-01] 높음 · `e2e/behaviors/dictionary.spec.ts:263` · 문제 — 종류 칩 기대값에서 공통 원본 폐기를 빼도록 바꿨습니다. 근거 — BH-dictionary-036과 목업 `dictionary.html:299`~`301`은 필터링 전 전체를 셉니다. 제안 — 칩 건수는 전체, 결과 줄 건수는 검색 조건을 적용해 검증합니다.  
[TP3038-02] 높음 · `e2e/behaviors/dictionary-p3cov.spec.ts:363` · 문제 — 같은 날 만든 행의 날짜만 비교해 잘못된 순서나 임의의 8건도 통과합니다. 근거 — BH-dictionary-031과 목업 `dictionary.html:288`. 제안 — 변경 시점이 구별되는 자료로 최근 8건의 항목과 순서를 함께 검증합니다.  
[TP3038-03] 높음 · `e2e/behaviors/dictionary-p3cov.spec.ts:400` · 문제 — 도메인 하나의 이름으로 좁혀 다른 그룹 선택 시 결과를 무조건 비워도 통과합니다. 근거 — BH-dictionary-040과 목업 `dictionary.html:234`, `286`. 제안 — 분류 화면의 그룹 목록을 대조하고 같은 검색에서 두 그룹의 포함·제외를 양방향으로 검증합니다.  
[TP3038-04] 높음 · `e2e/behaviors/dictionary-p3cov.spec.ts:416` · 문제 — 기관 공통 행만 확인해 시스템 전용 결과가 항상 비어도 통과합니다. 근거 — BH-dictionary-041과 목업 `dictionary.html:239`~`241`. 제안 — 대상·다른 시스템 전용 항목과 공통 항목을 API로 준비해 두 옵션의 결과를 대조합니다.  
[TP3038-05] 높음 · `e2e/behaviors/dictionary-p3cov.spec.ts:427` · 문제 — 방금 만든 단어로 검색을 좁혀 7일·30일 조건을 무시해도 통과합니다. 근거 — BH-dictionary-042와 목업 `dictionary.html:286`. 제안 — 7일 이내, 8~30일, 30일 초과 자료를 준비해 각 필터의 포함·제외를 확인합니다.  
[TP3038-06] 높음 · `e2e/behaviors/dictionary-p3cov.spec.ts:465` · 문제 — 체크 후 건수만 늘면 원본 폐기 행이 없어도 통과합니다. 근거 — BH-dictionary-045와 목업 `dictionary.html:287`. 제안 — 알려진 원본 폐기 항목이 기본 상태에서 숨겨지고 체크 후 나타나는지 확인합니다.  
[TP3038-07] 높음 · `e2e/behaviors/dictionary-g6b09.spec.ts:1324` · 문제 — 검색어를 바꾼 직후 행이 0개인지 확인해 새 결과가 오기 전에 제외 단언이 통과할 수 있습니다. 근거 — BH-dictionary-219와 목업 `dictionary.html:287`. 제안 — 각 검색의 결과가 반영된 뒤 다른 차수와 차수 없는 항목의 부재를 확인합니다.  
[TP3038-08] 높음 · `e2e/behaviors/dictionary-p3cov.spec.ts:522` · 문제 — 작업본만 준비해 결재 중·확정본을 항상 0으로 표시해도 통과합니다. 근거 — BH-dictionary-216과 목업 `dictionary.html:523`. 제안 — 결재 중 문서와 확정본을 준비해 각각의 건수·문서 번호·버전을 검증합니다.  
결과 `failed`. 생성물 diff는 `MS-dictionary-1` 두 줄이며, 039·043의 결함 원인은 소스에서 확인했습니다. 시험은 실행하지 않았습니다.

- 조정자 판정: 높음 8건 모두 막는 실패(앱이 틀려도 통과하는 약한 단언) → 수정 1. 01은 목업 299 ~ 301 근거를 다시 확인해, 목업이 원본 폐기를 빼고 센다는 근거가 있으면 보고에 줄 번호로 반박한다.

## 재리뷰 1 (gpt-6.2-sol · medium)
- 치명 0 · 높음 1 · outcome failed
- TP3038-R1-01 높음 · e2e/behaviors/dictionary-g6b09.spec.ts:1338 — BH-dictionary-219가 응답 헤더 · 새 검색어만 확인해, 이전 행이 남은 동안에도 0건 단언이 통과할 수 있다(07 남음).
- 05는 F-1070(시드) 그대로.
- 조정자 판정: 수정 2(specs/T-P3-038-fix2.md).

## 재리뷰 2 (gpt-6.2-sol · medium)
- 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과. R1-01 고쳐짐(결과 줄 total 표시 뒤 0건 단언).
- 조정자 판정: 통과 → 병합.
