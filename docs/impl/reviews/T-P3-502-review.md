# T-P3-502 리뷰

## 리뷰 1(Sol medium, 2026-12-11)

치명 0 · 높음 4 · 중간 3 · 낮음 1
- [TP3502-01] 높음 · `apps/api/src/outputs/exports.service.ts:87` — 문제는 ERD 옵션의 허용 키 검사에 상속 속성이 섞여 잘못된 입력에 500이 날 수 있다는 점입니다. 근거는 ExportCreate의 `ErdRenderOptions.additionalProperties: false`와 T-P3-502 §2입니다. 제안은 허용 목록의 자체 키만 검사해 `400 VALIDATION_FORMAT`을 반환하는 것입니다.
- [TP3502-02] 높음 · `apps/worker/src/outputs/generators.ts:125` — 개인정보 목록은 도메인 상속 행만 만들고 암호화 방식을 일괄 ‘암호화’로 표시합니다. 목업 `outputs.html:43,89,172`는 직접 지정과 상속을 구분하며 암호화 방식도 표시합니다. 생성기와 API의 개인정보 집계가 같은 출처 판정을 쓰도록 맞추세요.
- [TP3502-03] 높음 · `apps/worker/src/outputs/table-def.ts:269` — 모델 검토 전에 관계를 잘라내므로 선택한 테이블이 범위 밖 테이블과 연결돼 있어도 ‘관계 없음’으로 보고될 수 있습니다. 근거는 T-P3-502 §3의 결과 행 필터링과 `model-check.ts:112`입니다. 전체 사본을 검토한 뒤 결과 행을 거르고, 통합 시험에서 실제 진단을 단언하세요.
- [TP3502-04] 높음 · `apps/worker/src/outputs/generators.ts:149` — 변경 이력이 속성 기본값만 바뀐 경우를 누락합니다. `outputs.html:46`은 속성 변경 내역을 요구하고 `packages/rules/src/model-diff.ts:29`는 기본값도 비교합니다. 안정 ID로 짝지은 뒤 공용 비교 기준을 적용하세요.
- [TP3502-05] 중간 · `apps/worker/src/outputs/table-def.ts:333` — Chromium 탐색 오류를 원문으로 기록해 `rt`가 포함된 인쇄 URL이 로그에 남을 수 있습니다. 근거는 `erd-render.ts:76`과 D-095의 일회 토큰 보호입니다. 오류 유형과 export ID만 기록하거나 URL의 질의 문자열을 제거하세요.
- [TP3502-06] 중간 · `packages/api-client/contract/fragments/outputs.openapi.json:1200` — 감사 계약은 `after`에 `entityIds`와 `reason`을 기록한다고 설명하지만 구현은 F-1015에 따라 둘 다 제외합니다. 계약 설명을 실제 감사 형식과 맞추세요.
- [TP3502-07] 중간 · `apps/api/test/integration/outputs-p3.test.ts:294` — 렌더 실패 시험은 `failed`와 nonce 초기화를 확인하지만 파일 삭제를 확인하지 않습니다. T-P3-502의 실패 정리 조건을 검증하도록 최종 파일과 `.part` 파일의 부재를 단언하세요.
- [TP3502-08] 낮음 · `packages/api-client/test/outputs-p3-fragment.test.ts:127` — 계약 시험 변경은 D-096이 열거한 패키지 변경 범위 밖입니다. 계약 담당 변경으로 묶거나 D-096에 시험 보강 범위를 명시하세요.
- 결과 `failed` · 지정 커밋 범위를 정적으로 검토했습니다. 시험은 실행하지 않았습니다.

- 조정자 판정: 높음 4건(01 ~ 04) 막는 실패 → 수정 1(+ F-1035 503과 약속 맞추기). 중간 05(인쇄 URL 로그 — rt) → F-1047, 06(감사 after 계약 설명) → F-1048, 07(실패 정리 파일 단언) → F-1049. 낮음 08은 D-096 허용 범위(해당 조각 시험)에 든다 — 지적 아님.

## 재리뷰 1 (gpt-6.2-sol · medium, 3bc7de80)
- 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과. TP3502-01 ~ 04 · F-1035 고쳐짐.
- followup 후보 R1-01: erd-render 시험의 두 소스 쪽 수가 같아 구분하지 못한다 → F-1053.
- 조정자 판정: 통과. 501 · 503과 함께 병합(G4I).
