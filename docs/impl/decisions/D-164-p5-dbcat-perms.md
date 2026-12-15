# D-164 — DB 카탈로그 C3 권한 두 개(`dbcat.import` · `dbcat.archive`) 추가(T-P5-208)

- 날짜: 2026-12-15 · 결정: 조정자(위임 모드) · 상태: 사후 검토 대기 · 권한표 변경

## 문제
C3 계약(docs/ux/review/customer-feedback-1201/12-c3-contract.md §1 · §9 C3-1)은 권한표를 바꾸지 않고 두 권한을 T-P5-208에 넘겼다.
- DB에만 있는 테이블을 업무 영역으로 가져오는 동작에 별도 권한이 필요하다(D-159 ②).
- 영구 삭제한 시스템의 카탈로그 보관은 담당 배정이 없어서 `dbcat.view`(view 범위)로는 감리가 볼 수 없다. `audit.view`는 DA · 기관 담당자에게도 있어서 이 용도로 쓸 수 없다.

## 결정
- `dbcat.import`: 역할은 대상 영역에 `model.edit`가 있는 역할(modeler 등 — PERMS의 model.edit 역할과 같게), scope sys. 서버는 미리보기 · 실행 직전에 대상 영역 `model.edit`와 판 원천 시스템 범위도 함께 다시 검사한다.
- `dbcat.archive`: admin · auditor, scope org, 읽기 전용. 권한 확인은 원천 조회보다 먼저 한다(없으면 원천이 있는지도 알리지 않고 403 `DBCAT_ARCHIVE_FORBIDDEN`).
- 목업 app.js PERMS의 같은 두 행은 208이 맞춘다(이 작업만의 목업 예외 — 권한표 동기화).
- 208이 `npm run rbac:matrix`를 실행한다. 조정자는 병합할 때 그 차이를 이 기록의 '차이'에 붙인다.

## 차이
(208 병합 때 조정자가 붙인다)

## 되돌리기
PERMS에서 두 권한을 빼고 `rbac:matrix`를 다시 돌린다. 가져오기는 `model.edit`, 보관은 admin · auditor 역할로 판정하는 공용 함수의 대체 경로(계약 §1 30줄)로 돌아간다.
