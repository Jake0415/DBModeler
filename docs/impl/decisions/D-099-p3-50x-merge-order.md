# D-099 501 · 502 · 503 병합 점검 실패 — 병합 되돌림 · 통합 수정 · 병합 순서(조정자 결정)

- 날짜: 2026-12-11 · 결정: 조정자(위임 모드) · 사후 검토 대상(범위 예외)
- 근거: main에서 501 → 502 → 503을 `--no-ff`로 합친 뒤 G4(G4I=1)를 돌렸다. 결과는 `build=2 tc=2 lint=0 vitest=1 integ=1`.
  1. tsc TS2430 `apps/web/src/pages/print-erd/erdPrint.ts:15`: 503의 PrintErdInput(model = LiveItems)에 502 계약 ErdRenderModel의 필수 `extra`가 없다. 503은 502 이전 main에서 갈라졌다.
  2. `apps/api/test/openapi.test.ts` 4건: 502가 더한 `exportsRenderInput`(@public)이 기대 목록(74개)에 없다.
  3. `apps/api/test/approvals/approvals-contract.test.ts`: 501에 섞인 101 계약(ApprovalDetail `batch`)이 103 구현 없이 들어왔다. 원래 계획은 101을 103과 함께 합치는 것이었다(101 병합 G4 실패 → 되돌림).
  4. 통합 `packages/db/test/integration/audit-partition.integration.ts` 1건: 50x와 관련이 없다. 다음 G4에서 한 번 더 확인하고, 또 실패하면 환경 · 날짜 문제로 따로 본다.

## 결정
- **병합 3건은 push 전이었으므로 main을 da412857로 되돌린다.** 브랜치는 그대로 남는다.
- **통합 수정 작업(T-P3-503-int)** 을 t-p3-503 worktree에서 한다: 502를 합치고 1 · 2를 고친다.
  - 2는 BE 범위(apps/api)의 시험 기대 목록만 바꾸는 일이다. 같은 원인(502 API 추가)이라 한 작업에서 고치는 **범위 예외**를 허용한다. 회차로 세지 않는다.
- **병합 순서**: 103 통과 → 101 + 103 → 501 → 503(502 포함) 순서로 합치고 G4I 한 번.
  - 3은 103이 들어오면 풀린다. 그때까지 50x는 병합을 기다린다.
- 033 · 504는 50x 병합 뒤에 배정한다(기존 계획 유지).

## 되돌리는 방법
- 범위 예외는 시험 기대 목록뿐이다. 문제가 되면 BE 작업으로 다시 만들면 된다.
