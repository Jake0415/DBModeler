# D-105 T-P3-033 화면 ERD 내보내기 감사 — 한 작업에서 계약 · BE · FE(조정자 결정)

- 날짜: 2026-12-11 · 결정: 조정자(위임 모드) · 사후 검토 대상(감사 · 범위 예외)
- 근거: BH-model-050 · R-14는 화면에서 바로 만든 ERD 그림도 감사 ‘내려받기 — ERD’를 남기라고 한다. 클라이언트 사건 감사 operation(POST /audit/client-events)은 `model.discard_leave`만 받는다.

## 결정
- T-P3-033 작업 안에서 사건 `model.erd_export`를 더한다(D-100과 같은 방식 — 작고 한 흐름이라 나누면 병합이 세 번 든다).
  - 범위 예외: `packages/domain` client-audit · `packages/api-client` client-events 조각 · 생성물 · `apps/api` client-audit.
  - 701(알림 계약)이 동시에 도는 `packages/db` · notify 파일은 건드리지 않는다. 생성물 충돌은 병합 때 조정자가 다시 만든다.
- 권한은 기존 `out.export` + 서버의 영역 열람 · 담당 범위 재검사. **PERMS는 바꾸지 않는다.**
- 화면은 감사가 성공한 뒤에만 파일을 저장한다(감사 없는 내려받기 없음).

## 되돌리는 방법
- 사건 종류를 빼고 화면 그림 내보내기를 끄면 된다(공식 산출물 경로는 그대로 남는다).
