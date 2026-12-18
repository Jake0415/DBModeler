# T-P6-G6R2 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-19 06:59) — 커밋 43d473b5

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

T-P6-G6R2 리뷰 1에서 `0afb8c19..43d473b5`의 시험 변경 5개를 검토했습니다. 기존 추적 태그와 동작 단언은 유지됐고, 만료 시험은 SSE 재접속 금지와 로그인 URL까지 확인합니다.

- **항목 1 · 세션 만료.** F-1242(`beabfffc`)는 회수 알림을 받은 API가 DB에서 사용 기한을 확인해 SSE 종료 이유를 `SESSION_EXPIRED`로 전달하도록 바꿨습니다. `reconnect: false`는 SSE 계약과 일치하고, `login?expired=1`과 만료 배너는 BH-_shell-060과 맞습니다. 기존 API 401, 공동 편집 종료, 새 로그인 거절 단언도 유지됐습니다. [만료 시험](e2e/behaviors/p4-307-expiry.spec.ts#L122) · [BH-_shell-060](docs/impl/trace/behaviors/_shell.json#L795)
- **항목 4·5 · 처음 물리 기준.** 관계 도구 클릭과 캔버스 Enter는 실행할 때마다 쓰기 가능 여부를 확인합니다. 보류 중에는 “물리 기준을 잡는 중입니다 — 잠시 뒤 다시 하세요”가 표시되고, 기준 응답이 처리되거나 공동 편집 문서에 기준이 도착하면 같은 화면에서 다시 시도할 수 있습니다. 요청이 시간 초과되면 `[다시 불러오기]`가 표시됩니다. `physBasisReady`는 서버 문서의 기준 해시와 저장된 본문을 확인합니다. 브라우저의 보류 해제는 별도 상태지만, 두 시험 모두 본문에서 모델을 다시 열어 이미 기준이 있는 작업본으로 시작하므로 이 준비 조건은 적절합니다. [보류 해제](apps/web/src/pages/model/phys/usePhysSync.ts#L159) · [재시도 배너](apps/web/src/pages/model/phys/SyncBanner.tsx#L63) · [시험 도우미](e2e/fixtures/phys-basis.ts#L11)
- **항목 7 · 시스템 사용 중지.** `off`만 갱신하던 SQL은 `off_at`도 요구하는 `areas_off_ck`를 위반합니다. `cleanup kind=off`와 `If-Match`는 선행 영역을 적법하게 사용 중지합니다. 시험 본문은 여전히 화면에서 시스템 사용 중지를 확인하고, 선택 상자의 `(사용 중지)` 표시, 상단 목록 제외, 성공 알림과 감사를 검증합니다. [DB 제약](packages/db/migrations/0047_p6_101_area_life.sql#L33) · [BH-settings-045·072 시험](e2e/behaviors/p4-105-settings-sys-perms.spec.ts#L90)

## G6 마지막 회차 전 재발 위험

- **항목 2·3 · DB 복원 직후 회수 표.** 후보 원인은 코드와 맞습니다. DB 복원으로 `sess_rev`가 낮아져도 살아 있는 API의 메모리 표에는 이전 값이 남을 수 있습니다. 리스너가 재동기화하기 전에 새 세션의 첫 인증 요청이 캐시에 들어가면 후속 요청이 `401 SESSION_REVOKED`를 받을 수 있습니다. `p4-307`이 기한을 직접 바꾸는 계정은 `t307exp`이므로 당시 `town2`·`tda2`의 높은 rev가 어디서 들어왔는지는 확인되지 않았습니다. 마지막 관문 전에는 시험 DB 복원 훅에서 새 리스너 연결의 재동기화 완료를 기다린 뒤 로그인하는 편이 낫습니다. `/readyz`의 단발성 200은 DB 조회 성공만 확인하므로, **이번 복원 이후** `sessRev: listening`에 도달했는지 확인해야 합니다. 그 전이를 확실히 관찰하기 어렵다면 관문용 API를 복원 뒤 재기동해 회수 표를 초기화하는 방법이 확실합니다. [복원 훅](e2e/fixtures/scenario-db.ts#L194) · [세션 판정](apps/api/src/auth/session.service.ts#L178) · [리스너 재동기화](apps/api/src/common/sess-rev.listener.ts#L408) · [준비 상태 응답](apps/api/src/health.controller.ts#L19)
- **항목 6 · S-18 진행 띠.** 두 후보 모두 가능합니다. `building`·`stale` 응답의 재조회는 3초 간격으로 최대 10회입니다. 일시적 503은 `null`로 반환되고, 이 경우 `retry: false`와 재조회 조건이 함께 작동해 같은 화면에서 자동 복구가 멈춥니다. G6 당시 어느 경로가 발생했는지는 확인되지 않았습니다. 관문 전에는 같은 화면에서 일시적인 503·네트워크 오류를 제한적으로 다시 조회하도록 고치고, 정상 응답의 `building`이 약 30초를 넘기는 경우는 별도로 지연을 재현해 확인하는 편이 좋습니다. S-18의 같은 화면 표시 단언을 유지하고 실패 시 브라우저가 받은 HTTP 상태와 `head.state`의 시간 순서를 남기면 두 원인을 구분할 수 있습니다. [ModelFlowBand 조회](apps/web/src/pages/model/ModelFlowBand.tsx#L58) · [S-18의 동일 화면 단언](e2e/scenarios/s18-first-standardize.spec.ts#L350)

커밋 diff와 관련 사양을 읽기 전용으로 검토했고 `git diff --check`가 통과했습니다. E2E 실행 결과는 작업자 보고를 참고했으며, 이번 리뷰에서 별도로 실행하지 않았습니다.

치명 0 · 높음 0 · 중간 0 · 낮음 0
- 조정자 판정: 통과(치명 0 · 높음 0). 재발 위험 의견(2 · 3 DB 복원 뒤 회수 표 · 6 진행 띠 다시 읽기)은 G6 2회차 전 T-P6-G6R3로.
