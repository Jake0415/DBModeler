# D-095 T-P3-501 산출물 계약 — 조정자 결정 3건

- 날짜: 2026-12-11 · 결정: 조정자(위임 모드) · 사후 검토 대상(progress ‘확인 필요’)
- 근거: T-P3-501 완료 보고(브랜치 Jake0415/t-p3-501, fda125a3)의 ‘조정자에게’ 3건

## 결정
1. **501은 502와 함께 main에 병합한다.** 501만 병합하면 apps/api 계약 사본(outputs-contract.test.ts 2건)이 G4에서 빨강이 된다(101 단독 병합 실패와 같은 경우). 502가 501을 먼저 합쳐 apps/api 사본 · api:verify를 맞추고, 리뷰를 통과하면 둘을 함께 병합한다(G4I=1).
2. **개인정보 산출물 역할 제한은 domain 상수 `PII_EXPORT_ROLES`(da · owner · auditor) + `canExportKind`로 둔다** — 새 권한 id 없음, PERMS · rbac-matrix 변경 없음(29-rbac-r2 R-14 · 목업 secBlocked · PERMS out.export 설명 그대로). 권한을 한 곳에 두는 원칙에서 벗어나므로 `packages/rules`로 옮기는 일은 followup(P6).
3. **렌더 입력 API(`GET /api/v1/exports/{id}/render-input?rt=`)는 계약에 넣는다** — 503(web 인쇄 화면)이 타입 있는 클라이언트로 부르므로 내부 경로로 숨기지 않는다. 501 리뷰 뒤 수정 회차(없으면 보강 회차)에 함께 넣는다. 토큰: HMAC 서명 { exportId, exp } · 120초 · 그 export가 running일 때만 유효(501 추천안 채택).

## 되돌리는 방법
- 2: PERMS에 `out.export.pii` 같은 권한 id를 새로 두고 `canExportKind`가 그것을 보게 바꾸면 된다(rbac:matrix 재생성).

## 덧붙임 (2026-12-11, 501 수정 1)
- 렌더 입력 API `GET /api/v1/exports/{id}/render-input?rt=`는 `x-perm @public` · `security []`로 둔다. docs/arch 05-api-contract §1-1의 ‘@public = 로그인 전 흐름만’과 다르지만, 이 경로는 세션 대신 **일회 서명 토큰**(HMAC { exportId, nonce, exp } · 120초 · running일 때 render_nonce 원자 소비)으로 보호되는 worker 전용 경로라 예외로 채택한다. 문서 §1-1에 ‘일회 토큰 경로’ 예외 한 줄을 다음 계약 작업(502)에서 넣는다.
- 되돌리는 방법: 내부 서비스 계정 세션을 worker에 주고 x-perm을 out.export로 바꾸면 된다.
