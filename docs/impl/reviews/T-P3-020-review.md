치명 0 · 높음 2 · 중간 5 · 낮음 0

**TP3020-01 · 높음 · `scripts/trace-test.mjs:78`**  
문제 — `VITEST_INCLUDE_SLOW=1` 없이 관문을 실행하면 설치 묶음 시험이 빠지고, 결과와 `meta.json`에도 누락이 표시되지 않아 통과할 수 있습니다.  
근거 · 제안 — `03-test-plan.md:111`은 G6·G7에서 이 시험을 요구합니다. 관문에서 포함을 강제하고 실제 실행 여부를 기록·판정하세요.

**TP3020-02 · 높음 · `infra/compose.prod.yml:46`**  
문제 — 운영 Compose에 `erd-collab` 서비스가 없어 nginx의 `/collab` 업스트림이 resolve되지 않고 503으로 응답합니다.  
근거 · 제안 — T-P3-020 §8(F-392)에 따라 `erd-collab` 서비스에 `COLLAB_*`, `DATABASE_URL`, `SESSION_IDLE_MIN`, `/healthz`를 연결하세요.

**TP3020-03 · 중간 · `scripts/vitest-run-limits.mjs:19`**  
문제 — `VITEST_MAX_WORKERS=0` 또는 `abc`이면 메타에는 폴백 값이 기록되지만, Vitest는 비어 있지 않은 입력을 그대로 `parseInt`해 설정을 `0` 또는 `NaN`으로 덮습니다.  
근거 · 제안 — F-794. 러너 시작 전에 잘못된 값을 거부하거나 제거하고, 실제 Vitest 설정 해석 경로를 검증하세요.

**TP3020-04 · 중간 · `scripts/allure-vitest-dom-safe.mjs:67`**  
문제 — Allure 직렬화 중 사용자 정의 `toJSON`이 `node.toJSON()`을 먼저 직접 부르면 일반 호출 판정이 캐시되어, 뒤의 DOM 노드까지 축약을 건너뜁니다.  
근거 · 제안 — F-800. 직렬화 진입점에서 호출자를 판별하고 직접 `toJSON` 호출이 뒤 노드의 판정에 영향을 주지 않는 사례를 추가하세요.

**TP3020-05 · 중간 · `apps/collab/test/integration/collab.durability.test.ts:16`**  
문제 — 20초 제한은 DB 조회가 반환된 뒤에만 검사합니다. 조회가 멈추면 기본 쿼리 제한 300초가 시험 제한 120초보다 길어 후속 시험이나 풀 종료와 겹칠 수 있습니다.  
근거 · 제안 — F-603. 개별 조회에도 남은 대기 시간 이내의 기한을 적용하세요.

**TP3020-06 · 중간 · `apps/web/test/dict-grid-fix2.test.ts:228`** — F-761·F-830의 501행 시험은 실패 메시지만 보강해 경합 원인이 여전히 미확인입니다. 마지막 검사 응답을 제어해 담기 시점과 누락 여부를 검증하세요.  
**TP3020-07 · 중간 · `e2e/fixtures/scenario-db.ts:217`** — T-P3-020 §6(F-813)이 요구한 종료 훅 540초의 실측 근거가 없습니다. T-P3-025 담당과 조율해 초기화 대기·복원·지문 확인 시간을 기록하세요.

outcome `failed` · `30905aae` 정적 리뷰. 시험 실행 없이 판정했습니다.

## 재리뷰 1 (7aa9019b)

치명 0 · 높음 1 · 중간 0 · 낮음 0

TP3020-01 고쳐짐. `trace:test`의 Vitest 인자에 제외 옵션이 없고, `vitest list`에서 기본 설정은 설치 묶음 시험을 포함하며 `VITEST_EXCLUDE_SLOW=1` 또는 명시적 `--exclude`로 제외됨을 확인했습니다. `npm test`와 G4는 같은 `--exclude`를 사용합니다.
`meta.json`의 `vitestLimits.includeSlow` 기록 경로와 기본값·제외값·러너 인자를 검증하는 단위 시험을 코드로 확인했습니다. 검증은 `vitest list`와 코드 검토로 수행했습니다.

[TP3020-R1-01] 높음 · `package.json:43`
- 문제 — `npm run test:coverage`가 수정 전에는 제외하던 약 30분짜리 설치 묶음 시험을 기본으로 포함합니다. `vitest list --coverage`에서 확인했습니다.
- 근거 — `T-P3-020.md:12` F-263 및 `docs/impl/03-test-plan.md:111`은 설치 묶음 시험의 실행 범위를 별도로 제한합니다.
- 제안 — `test:coverage`에도 `--exclude scripts/test/release-bundle.test.ts`를 명시합니다.

outcome `failed`

## 재리뷰 2 (f10e6eb7) — 통과

Last output:
치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP3020-R1-01 고쳐짐.** `test:coverage`에 제외 옵션을 적용한 `vitest list` 결과는 346개였고, 옵션을 뺀 결과는 347개였습니다. 차이는 `release-bundle.test.ts` 한 파일이었습니다. 다른 스크립트에서도 제외 누락은 없었습니다.

추가 테스트는 `test`와 `test:coverage` 중 하나라도 제외 옵션을 잃으면 실패하도록 작성됐습니다. 테스트 목록과 단언을 확인했으며 테스트 본문은 실행하지 않았습니다.

outcome `succeeded`
