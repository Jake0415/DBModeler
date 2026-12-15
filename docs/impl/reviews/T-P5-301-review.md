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
