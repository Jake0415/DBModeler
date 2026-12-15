# T-P5-102 리뷰 기록

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 d887c060(브랜치 Jake0415/t-p5-101)
치명 0 · 높음 5 · 중간 3 · 낮음 0 → **막는 실패 5 → 수정 1**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5102-01 | 높음 | apps/api/src/model-imports/model-imports.service.ts:207 | 올리기 뒤 시스템 중지 · 삭제여도 적용 때 상태 재검사 없음 | 수정 1 |
| TP5102-02 | 높음 | apps/api/src/model-cross-area/cross-area.service.ts:210 | 이동 키 · 완료 조회에 판(ver) 없음 | 수정 1 |
| TP5102-03 | 높음 | cross-area.service.ts:127 | 열지 않은 작업 판을 빈 문서로 읽어 이어받은 참조 누락 | 수정 1 |
| TP5102-04 | 높음 | apps/api/src/openapi/routes.ts:22 | 이스케이프로 5 MiB 이하도 거절 · 413 코드가 계약과 다름 | 수정 1 |
| TP5102-05 | 높음 | apps/api/test/integration/model-ddl-move.test.ts:326 | 커밋 뒤 응답 유실 재시도 경로 확정 단언 없음 | 수정 1 |
| TP5102-06 | 중간 | packages/rules/src/ddl-parse.ts:691 | 스키마 · 이름 복합 색인 없음 | F-1611 |
| TP5102-07 | 중간 | apps/api/src/model-imports/ddl-upload.service.ts:179 | 최종 경로에 직접 써서 부분 파일이 완성본으로 보일 수 있음 | F-1612 |
| TP5102-08 | 중간 | apps/api/src/model-imports/ddl-upload.service.ts:72 | 멱등 지문이 알 수 없는 필드 · 잘못된 필드를 다루는 방식 | F-1613 |

- 조정자 판단(followups): 리버스 점검 결과를 저장하지 않음 → F-1614(화면 104가 필요하면 계약 보강).

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 082d2af7
치명 0 · 높음 1 · 중간 0 · 낮음 0 → **막는 실패 1 → 수정 2**

- TP5102-01 · 03 · 04 · 05 고쳐짐. 103 연동(collab stale request_key_reused → 409 CONFLICT_STATE) 확인.
- **TP5102-02 높음(안 고쳐짐)** cross-area.service.ts:243 — 커밋 뒤 응답 유실 + 판 변경이면 같은 Idempotency-Key 재시도가 지금 판으로 키를 다시 만들어 기존 결과를 못 찾음 → 수정 2.

## 재리뷰 2 (2026-12-15, gpt-6.2-sol medium) — 커밋 9171d6e2
치명 0 · 높음 1 · 중간 1 · 낮음 0 → **[D-163](../decisions/D-163-p5-move-key-convention.md)로 통과 판정**

- TP5102-02(api 범위 고쳐짐). 남은 높음 = api(`move:i…` 접두 조회) ↔ collab(requestKey 재해시 `:out` · `:in` 저장) 키 규약 불일치 → 103 병합 때 포트 연결과 함께 맞춤(D-163).
- TP5102-09 중간 cross-area.service.ts:245 — 완료 기록 조회가 정규화한 to 사용, 대소문자만 바꾼 재요청에 기존 결과 재응답 가능 → F-1621.
