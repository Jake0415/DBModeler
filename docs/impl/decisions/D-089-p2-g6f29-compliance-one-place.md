# D-089 G6F29 준수율 한 곳 — rules · api 범위 예외

- 날짜: 2026-12-09 · 결정: 조정자(위임 모드) · 사후 검토 대상
- 관련: F-780 · D-074(판정은 한 곳) · 설계 30-metadata MD-54 · T-P2-G6F29

## 배경
G6F28 시험 ST-R08에서 모델 화면 준수율 50% · 산출물 요약 25%로 화면마다 값이 달랐다. G6F29 작업자가 원인을 확인했다.
1. API outputs `judgeOf`(outputs.service.ts 194)가 작업본 스냅샷(`toSnapshot` — extra 없음)의 `model.extra.attrs[].s`만 읽어 속성 판정이 비어, 속성이 모두 미준수로 셈.
2. rules `complianceOf`(compliance.ts 33)에 MD-54 엔터티 판정(엔터티 용어 미지정 · 테이블명 ≠ 엔터티 용어 물리명 · 분류어 접미)이 없음.
3. 모델 화면 CompBar `compOf`가 목업 옛 식으로 따로 계산.

## 선택지
- (A) FE만 rules 함수로 바꾸고, rules · api는 따로 배정 — 그때까지 두 화면 값이 계속 다름.
- (B) 모델 화면이 서버 값을 그대로 표시 — 값은 같아지지만 틀린 판정이고 실시간 갱신 없음.
- (C, 채택) 이번 작업에서 rules · api도 고쳐 판정을 rules `complianceOf` 한 곳으로 모은다.

## 결정
(C)를 택했다. G6F29에 범위 예외를 준다: packages/rules/src/compliance.ts(+ 시험) · apps/api/src/outputs(basis.ts · outputs.service.ts + 시험).
- 계약 조각 · 생성물 · 잠금 파일 · PERMS · 마이그레이션은 바꾸지 않는다. 필요해지면 작업자가 멈추고 묻는다.
- 지금 다른 계약(공용 패키지) 작업이 돌지 않아 ‘계약은 하나씩’ 규칙과 부딪치지 않는다.

## 되돌리기
G6F29 병합 커밋을 revert한다.
