# D-103 501이 004 경로로 먼저 들어옴 — 503(502 포함) 바로 병합(조정자 결정)

- 날짜: 2026-12-11 · 결정: 조정자(위임 모드) · 사후 검토 대상(D-099 병합 순서 변경)
- 근거: 004 · 005 · 006을 main에 합친 G4I 결과 `build=0 tc=0 lint=0 vitest=1 integ=1`.
  - 004 브랜치가 작업 중 501 브랜치를 합쳤다(b94bda99). 그래서 005 · 006을 거쳐 501(+ 섞인 101 계약)이 main에 들어왔다.
  - 501의 허용 목록 · outputs 계약 조각에는 `exportsRenderInput`이 있지만 구현(502)은 없었다. 그래서 계약 시험 9건이 실패했다(openapi.test 1 · outputs-contract 4 · real-contract 3 · catalog-fragment 1).
  - 통합 1건(audit-partition, `events_y2032m06 already exists`)은 50x 때와 같은 실패로, 이번 병합과 관련이 없다.

## 결정
- 004 · 005 · 006 병합을 되돌리지 않는다. 세 브랜치 모두 501을 품고 있어, 되돌려도 다시 들어온다.
- **503(502 포함)을 바로 합친다**(D-099의 ‘103 통과 뒤’ 순서를 앞당김).
  - 충돌 `apps/api/test/openapi.test.ts`의 라우트 수(77 · 75 → 78)는 조정자가 단순 충돌로 풀었다.
  - api-client 생성물은 api:export · api:generate로 다시 만들었다(operation 78개).
- 101 계약의 ApprovalDetail `batch` 시험은 이번 G4에서 실패하지 않았다. 103은 통과하면 그대로 합친다.
- audit-partition 통합 실패는 두 번째라 따로 처리한다(F-1085, 계약 작업 — 701 다음 차례).
- 앞으로 작업 지시서에 ‘다른 작업 브랜치를 합치지 않는다(main만 합친다)’를 넣는다.

## 되돌리는 방법
- 병합 커밋 74694a28을 되돌리면 된다(push 전이면 reset).
