# T-P5-301 리뷰 기록 — 산출물 부록 · 사전 시점 비교 서버

## 리뷰 1 (gpt-6.2-sol · medium) — af365373

치명 0 · 높음 5 · 중간 0 · 낮음 0

- [TP5301-01] 높음 · `apps/worker/src/outputs/generators.ts:316` · 운영 인쇄 화면의 CSP `style-src 'self'`가 부록의 인라인 스타일과 `<style>`을 차단합니다. OUT-R05에서 요구하는 새 페이지 시작이 보장되지 않습니다. 기존 인쇄 CSS나 CSSOM으로 스타일을 적용하고, 운영과 같은 CSP를 건 시험에서 페이지 나눔을 확인하세요.
- [TP5301-02] 높음 · `apps/worker/src/outputs/erd-render.ts:113` · 부록이 포함된 PDF를 반환하면서 `renderMeta.pages`에는 부록을 붙이기 전 쪽 수를 기록합니다. `outputs.openapi.json`의 `ErdRenderMeta.pages` 계약에 맞춰 최종 PDF의 쪽 수를 저장하고, 기존 ERD 쪽 수 검증은 부록을 붙이기 전에 수행하세요.
- [TP5301-03] 높음 · `apps/worker/src/outputs/generators.ts:76` · 부록은 속성 ID만으로 준수 표시를 찾습니다. 같은 속성 ID가 두 엔터티에 있으면 준수율 API는 F-599에 따라 두 표시를 모두 무효화하지만, 부록은 둘 다 준수로 집계할 수 있습니다. OUT-R05에 맞춰 요약과 미매핑 목록에 엔터티별 판정 맵을 공통으로 넘기고, 중복 ID가 있는 사본에서 준수율 API와 대조하세요.
- [TP5301-04] 높음 · `apps/api/src/dict/dict-compare.service.ts:64` · `?a=`와 `?b=`는 계약의 시점 패턴에 맞지 않는데도 기본값으로 처리되어 200을 반환합니다. 생략된 값에만 기본값을 적용하고, 빈 값에는 `400 VALIDATION_FORMAT`과 해당 `field`를 반환하세요.
- [TP5301-05] 높음 · `apps/api/src/dict/dict-compare.sql.ts:24` · SC-16 계약은 소수점 아래 6자리 시점을 허용하지만 `Date` 변환은 밀리초 아래를 버립니다. 예를 들어 `.000100Z`와 `.000900Z`가 같은 시점으로 처리되어 유효한 구간에 `why`가 반환됩니다. 계약이 허용하는 정밀도를 시점 해석, `(A, B]` 필터, 반영 시각 정렬에 일관되게 유지하고, 실제 반영 시각이 같을 때만 `applied_seq`로 순서를 정하세요.

커밋 `af365373`의 diff를 검토했고, 커밋된 OpenAPI의 operation 270개와 `git diff --check`를 확인했습니다. 테스트 스위트는 재실행하지 않았습니다.
### 조정자 판정
- 막는 실패 5(TP5301-01 ~ 05, 모두 높음) → 수정 1([specs/T-P5-301-fix1.md](../specs/T-P5-301-fix1.md), opus-5-5 medium).

## 재리뷰 1 (gpt-6.2-sol · medium) — b20fd22b

치명 0 · 높음 2 · 중간 0 · 낮음 0

- [TP5301-01] 고쳐짐 · 운영 CSP를 유지하면서 CSSOM으로 부록 스타일을 적용합니다. 운영 헤더를 그대로 사용하는 시험이 부록의 새 쪽 시작을 확인합니다. [erd-render.test.ts:109](apps/worker/test/outputs/erd-render.test.ts:109)
- [TP5301-02] 고쳐짐 · ERD 쪽 수는 부록을 붙이기 전에 검증하고, `renderMeta.pages`에는 최종 PDF 쪽 수를 반환합니다. [erd-render.ts:105](apps/worker/src/outputs/erd-render.ts:105)
- [TP5301-03] 안 고쳐짐 · 높음 · 전체 산출물에서는 본문과 부록 모두 준수율 API의 F-599 판정을 따릅니다. 테이블을 하나만 고르면 `pickModel` 이후에 `byEnt`를 만들어 선택 밖 테이블과 중복된 속성 ID가 다시 표준으로 집계됩니다. 전체 스냅샷에서 `byEnt`를 만든 뒤 집계 대상만 선택 범위로 제한하세요. [table-def.ts:299](apps/worker/src/outputs/table-def.ts:299)
- [TP5301-04] 고쳐짐 · `?a=`와 `?b=`는 각각 `400 VALIDATION_FORMAT`과 해당 `field`를 반환합니다. [dict-compare.service.ts:30](apps/api/src/dict/dict-compare.service.ts:30)
- [TP5301-05] 안 고쳐짐 · 높음 · SQL은 명시 시점의 `(A, B]`와 반영 순서를 마이크로초까지 처리합니다. 그러나 유효한 `1969-12-31T23:59:59.000100Z`는 `…59.001-900Z`로 변환되어 예외가 납니다. `now`의 응답·순서 판정과 SQL 상한도 최대 999µs 다르며, 시점 목록은 같은 밀리초 안에서 이름순으로 정렬됩니다. 음수 시각의 나머지를 정규화하고, `now`를 한 번 구해 응답·비교 경계에 공통으로 쓰고, 시점 목록도 마이크로초로 정렬하세요. 근거는 SC-16과 `33-w2-mockup.md` §3-4입니다. [dict-compare.ts:52](apps/api/src/dict/dict-compare.ts:52) · [dict-compare.service.ts:65](apps/api/src/dict/dict-compare.service.ts:65)

`b20fd22b`의 `git diff --check`가 통과했고, 음수 시각 변환 오류는 Node에서 재현했습니다. Chromium과 DB 통합 시험은 재실행하지 않았습니다.
### 조정자 판정
- 01 · 02 · 04 고쳐짐. 03 · 05 안 고쳐짐(이전 지적 남음 — 높음 2) → 수정 2([specs/T-P5-301-fix2.md](../specs/T-P5-301-fix2.md), opus-5-5 medium).

## 재리뷰 2 (gpt-6.2-sol · medium) — 956dfdf1

치명 0 · 높음 1 · 중간 0 · 낮음 0

- [TP5301-03] 고쳐짐 · 테이블 하나를 선택해도 본문, 부록 요약, 미매핑 목록이 전체 사본의 `byEnt`로 판정합니다. `표준`이 아니라는 단언은 새로 추가됐으며 기존 단언은 그대로입니다.
- [TP5301-05] 고쳐짐 · 1970년 이전 시각을 정상 변환하고, 요청마다 한 번 구한 `now`를 응답·판정·SQL 상한에 공통으로 사용합니다. 시점 목록은 마이크로초 순으로 정렬됩니다.
- [TP5301-06] 높음 · [dict-compare.service.ts:66](apps/api/src/dict/dict-compare.service.ts:66) · 이번 수정은 공표 조회 전에 `now`를 잡습니다. 그 사이 새 공표가 조회되면 기본 A가 B보다 늦어져 기본 비교가 순서 오류와 빈 결과를 반환합니다. 기본 A가 현재 공표이고 B가 `now`인 [API 계약](packages/api-client/contract/fragments/model-w2.openapi.json:1387)에 맞게, 공표 조회를 마친 직후 `now`를 한 번 구하세요.

단위 테스트 14개 통과. 시계를 제어한 재현에서 수정 전에는 정상 비교, `956dfdf1`에서는 순서 오류를 확인했습니다. DB 통합 테스트는 재실행하지 않았습니다.
### 조정자 판정
- 03 · 05 고쳐짐. [TP5301-06] 높음 — 수정 2가 만든 회귀(now를 공표 조회 전에 잡음) → 막는 실패. 수정 3([specs/T-P5-301-fix3.md](../specs/T-P5-301-fix3.md), Codex gpt-6.3-astra high).

## 재리뷰 3 (gpt-6.3-astra · high, D-166) — e075b675

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

[TP5301-06] 고쳐짐 · `apps/api/src/dict/dict-compare.service.ts:65` · 공표 조회 직후 `now`를 한 번 구해 응답·판정·SQL 상한에 공통으로 사용합니다.

새 회귀 시험은 수정 전 `efac431b`에서 순서 오류를 재현했고, 수정 후 `e075b675`에서 통과했습니다. 1970년 이전 시각·마이크로초 정렬을 포함한 단위 시험 11건 모두 통과했습니다. DB 통합 시험은 재실행하지 않았습니다.
### 조정자 판정
- 통과 — TP5301-06 고쳐짐. 병합(처음 · 수정 1 · 2 opus, 수정 3 Astra).
