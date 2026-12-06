역할: be + fe (T-P1-16f와 같은 범위)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 처음 지시서 docs/impl/specs/T-P1-16f.md, 리뷰 지시서 docs/impl/specs/T-P1-16f-review.md
작업: T-P1-16f 수정 1 — 리뷰 높음 TP116F-01 + 함께 할 중간 TP116F-02
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
이어받기: worktree t-p1-16f(브랜치 Jake0415/t-p1-16f) · 직전 SHA 4bbefec. 먼저 `git merge main`(T-P1-13s의 Playwright workers 1 등 반영 — 충돌이 나면 main 쪽 시험 설정을 살리고 보고).
권한 영향: 없음.
추적 ID: T-P1-16f · MS-error-7 · TP116F-01 · TP116F-02

지적:
1. **TP116F-01 높음** — apps/api/src/common/error.filter.ts:55. `AppError`를 바로 반환해 감사 기록 실패(500 SERVER_AUDIT_FAILED) · 준비 점검 실패(503 SERVER_UNAVAILABLE)는 머리 X-Request-Id만 있고 본문 requestId · 필터 오류 로그 reqId가 빠짐. 지시서 11줄: 모든 5xx 본문에 요청 ID.
   - 요구: 상태 5xx인 모든 오류(AppError 포함)에 본문 requestId(머리와 같은 값) + 오류 로그 reqId. 기존 오류 코드 · 사용자 문구 · 4xx 본문은 그대로. 스택 · SQL 노출 없음 유지. 통합 시험 iam.users.test.ts:352 · sess-rev.propagation.test.ts:325의 기대를 머리 = 본문 requestId 일치로 바꾸고, 5xx AppError 단위 시험 추가.
2. **TP116F-02 중간(함께)** — 새 시험의 RED → GREEN 증거. 이번 수정의 새 · 바뀐 시험은 고치기 전 실패 출력(명령 · 실패 이유 한 줄)과 고친 뒤 통과 출력을 완료 보고와 test-runs 기록에 남긴다.

조정자 답(고치지 않음): G1 환경 실패 중 F-219(worktree 웹이 main api-client dist를 읽음)는 병합 뒤 main에서 조정자가 확인. openapi-no-db 부하 시간 초과는 F-244. DB 복제 경합은 main 병합 뒤 다시 보고 — 남으면 원인(로그 줄)만 적는다.

할 일 순서: git merge main → 시험 먼저(RED) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → trace:test → test:record(회차 `수정1`).
쓰기 범위: 처음 지시서와 같음 + 병합 커밋 · docs/impl/test-runs/(기록만).
완료 보고: 고친 곳(파일:줄) · RED/GREEN 증거 · G1 요약(통과 · 실패 · 건너뜀 · 미실행, 실패는 원인별) · 커밋 SHA.
