# T-P6-401b 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 8f8af162..f264fe95)

치명 0 · 높음 1 · 중간 3 · 낮음 0

**[TP6401b-01] 높음 · [e2e/behaviors/ops-status.spec.ts:273](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/e2e/behaviors/ops-status.spec.ts:273)**  
문제 — worker 종료 확인이 실패하면 임시 파일 삭제와 환경 변수 복원이 건너뛰어집니다. 별도의 DB 복원 훅은 계속 실행될 수 있어, 살아 있는 worker가 복원된 DB에 다시 접속해 다음 시험에 영향을 줄 수 있습니다.  
근거 — `scenario-db.ts`의 `beforeRestore` 계약과 기존 리뷰 `TP4008-R2a`.  
고칠 방향 — worker를 생성 즉시 추적하고 `beforeRestore`에서 종료를 확인하세요. 임시 파일 삭제와 환경 변수 복원은 `finally`에서 처리하세요.

**[TP6401b-02] 중간 · [e2e/behaviors/ops-status.spec.ts:286](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/e2e/behaviors/ops-status.spec.ts:286)**  
문제 — `BH-ops-status-001`의 화면 가드는 Admin 외 다섯 계정을 확인하지만, 새 실제 API 시험의 403 검증은 DA 한 계정에만 적용됩니다. API 통합 시험까지 합쳐도 Auditor와 Viewer의 직접 호출은 빠져 있습니다.  
고칠 방향 — 기존 화면 시험의 다섯 계정으로 실제 상태 API의 `403 FORBIDDEN`을 검증하세요.

**[TP6401b-03] 중간 · [e2e/behaviors/ops-status.spec.ts:36](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/e2e/behaviors/ops-status.spec.ts:36)**  
문제 — F-1822에서 알림 UUID와 바이트 필드 세 곳을 고쳤지만, `repoFreeBytes: 1.2 * TB`는 여전히 소수입니다. `ops.openapi.json`의 `OpsBackup.repoFreeBytes`는 정수 또는 `null`을 요구합니다.  
고칠 방향 — 이 필드에도 기존 `bytes()`를 적용하세요.

**[TP6401b-04] 중간 · [e2e/behaviors/ops-status.spec.ts:162](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/e2e/behaviors/ops-status.spec.ts:162)**  
문제 — F-1823에서 추가한 `BH-ops-status-027` 태그는 최초 미측정 응답으로 안내와 배지를 확인합니다. 호스트 저장 공간 요약이 1시간 넘게 갱신되지 않은 경우의 응답은 별도로 검증하지 않습니다.  
고칠 방향 — 오래된 저장 공간 측정값을 반영한 응답으로 목업의 안내 문구와 카드 머리 표시를 검증하세요.

실제 API 시험은 Admin 200부터 `[확인]` 후 기록과 `rev + 1`, 새로 고침 뒤 표시 유지, 감사 로그의 대상과 수행자까지 검증합니다. `ops.check`는 기존 pg-boss 발행 경로로 예약하고 실제 worker가 알림을 생성하므로 DB 직접 입력 금지 규칙을 충족합니다. 코드에는 Compose 개발용 슈퍼유저 기본 비밀번호가 리터럴로 들어 있습니다. 운영 비밀 값이 커밋되거나 로그로 출력되는 경로는 변경분에서 발견되지 않았습니다.

F-1820의 조회·확인 403 `need`·`what`, F-1821의 나눠 받기 안내 초기화, F-1823의 두 `CONFLICT_STATE` 응답 후 재조회는 검증 코드에서 확인했습니다. 503 시험도 `SERVER_UNAVAILABLE` 응답 뒤 읽기 실패 배너, 요약 카드 제거, 성공 토스트 미표시를 확인합니다.

`git diff --check`는 통과했습니다. 파일 수정·커밋·시험 실행 없이 검토했으며, 작업자 보고의 Playwright 8건 통과는 이번 리뷰에서 재실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- TP6401b-01 높음(worker 종료 실패 시 정리 건너뜀 → 다음 시험 오염) → **수정 1**(T-P6-401b-fix1.md, opus-5-5 medium). 03(F-1822 미완 — repoFreeBytes 소수)은 맡은 항목의 빠진 한 줄이라 같이 고침(회차 셈 아님).
- 02 → F-1853, 04 → F-1854.
- 개발 슈퍼유저 기본 비밀번호 리터럴(compose.dev 값)은 개발 · 시험 전용 — 운영 비밀 유출 경로 없음 확인(리뷰). 그대로 둠.

## 재리뷰 1 (gpt-6.2-sol · medium, f264fe95..86bec379)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **TP6401b-01 해결.** worker는 생성 직후 준비 대기 전에 추적됩니다. `beforeRestore`에서 종료를 확인하지 못하면 DB 복원을 중단합니다. `afterAll`은 종료 확인에 실패해도 환경 변수 복원과 임시 파일 삭제를 각각 시도한 뒤 종료 오류를 다시 던집니다.
- **공용 fixture 회귀 없음.** 기존 worker 시작·종료 함수는 그대로이며, 새 도우미를 사용하는 E2E 파일은 `ops-status.spec.ts`뿐입니다.
- **단위 시험 검토.** 새 시험 4건은 종료 실패 시 두 정리 콜백 실행과 오류 재전파, 정리 하나가 실패한 뒤 나머지 정리 실행, 실제 자식 프로세스 종료, 종료 확인 실패 후 재시도를 검증합니다. DB 복원 차단은 `beforeRestore` 연결과 훅의 제어 흐름에서 확인했습니다.
- **TP6401b-03 해결.** `repoFreeBytes`에 기존 `bytes()`를 적용해 OpenAPI의 정수 조건을 충족합니다.

`f264fe95..86bec379`의 `git diff --check`는 통과했습니다. 정적 재리뷰만 수행했으며, 단위 시험 4건과 Playwright 8건의 통과는 작업자 보고 기준입니다.
### 조정자 판정(2026-12-18)
- **통과** → main 병합 · G4.
