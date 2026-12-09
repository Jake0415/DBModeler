# D-088 — 가져오기 취소 응답 edited[]에 entityName(계약) · G6F25 범위 예외

- 날짜: 2026-12-09 · 결정: 조정자(위임 모드) · 사후 검토용
- 대상: T-P2-G6F25 수정 2(재리뷰 1 R1-02 — 취소 창 엔터티 이름)

## 문제
- 목업 import-excel.html 734는 취소 창에 엔터티 행 이름(r.name)을 보인다. 속성만 고친 경우 FE가 가진 응답(ModelImportUndoResult · CommitResult · Plan)에는 엔터티 id → 이름이 없어, 이름 문자열을 잘라 추측하면 마침표 든 엔터티명에서 다른 엔터티 이름을 보인다(R1-02), 자르지 않으면 ‘엔터티.속성 지우기’가 되어 목업과 E2E 078이 어긋난다.

## 결정
- (A) 계약 ModelImportUndoResult.edited[] 항목에 **선택 칸 `entityName`**(서버 live 엔터티 이름 — model-imports.service.ts의 이름 맵) 추가. BE가 채우고 FE는 entityName > id로 찾은 응답 안 엔터티 행 이름 > 자르지 않은 원래 이름 순으로 쓴다. 이름 추측(접두 자르기)은 하지 않는다.
- G6F25 수정 2 작업자에게 범위 예외: packages/api-client(조각 model-imports · 생성물 — 명령으로) · packages/domain(필요할 때만) · apps/api/src/model-imports + 대조 사본 · 시험. 잠금 파일 · PERMS · 마이그레이션 제외. 다른 계약 작업(G6F26 리뷰 중)과 생성물이 겹치면 병합 때 api:generate로 다시 만든다.
- B(시험 기대를 원래 이름으로)는 목업과 다르므로 채택하지 않는다.

## 되돌리는 방법
- entityName은 선택 칸 — 빼도 옛 화면 · 옛 응답과 호환(FE는 원래 이름으로 물러남).
