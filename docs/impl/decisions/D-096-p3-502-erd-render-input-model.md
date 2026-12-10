# D-096 T-P3-502가 ErdRenderInput 계약에 model 칸을 직접 추가 — 공용 패키지 예외

- 날짜: 2026-12-11 · 결정: 조정자(위임 모드) · 사후 검토 대상
- 근거: T-P3-502 질문(msg_40bceb2dede5) — ErdRenderInput(501 계약, additionalProperties false)에 모델 본문이 없어, 세션 없이 열리는 인쇄 경로(/print/erd/:id?rt=)가 ERD를 그릴 수 없다.

## 결정
- 선택지 (C): 이번에 한해 BE 작업 502가 계약까지 고친다. 501 · 502는 함께 main에 병합하므로(D-095) 계약과 구현이 같은 병합에 들어간다. 계약 담당은 004를 하고 있어 기다리면 502 · 503이 멈춘다.
- 허용 범위: `outputs.openapi.json`의 ErdRenderInput에 `model`(사본 본문 — entities · relations · views 배치 · extra, 선택 범위로 거르지 않은 원본) · `packages/domain` ErdRenderInput 타입 · 해당 조각 시험 · 생성 타입. 그 밖 packages 변경 · npm install 금지.
- 503에 알림: 인쇄 경로는 render-input의 model을 그리고 entityIds로 거른다.
- 502 리뷰에서 계약 변경 부분을 함께 본다(계약 리뷰 기준).

## 되돌리는 방법
- model 칸을 빼고 인쇄 경로에 사본 조회 전용 토큰 API를 따로 두면 된다(계약 작업 하나).
