역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 수정 1 지시서 docs/impl/specs/T-P1-F138-fix1.md, 재리뷰 1 지시서 T-P1-F138-rereview1.md, docs/ux/14-user-account-auth.md §8(98 ~ 101줄)
작업: T-P1-F138 수정 2 — 재리뷰 1 높음 TPF138-01(안 됨) · 함께 고칠 중간 TPF138-08
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
이어받기: worktree t-p1-f138(브랜치 Jake0415/t-p1-f138) · 직전 SHA 7a6d92a. 서버 · DB는 이 worktree 것만.
권한 영향: 없음.
추적 ID: TPF138-01 · TPF138-08

지적:
1. **TPF138-01 높음(안 됨)** — apps/api/src/auth/auth.controller.ts:63. UX §8은 실패 응답의 처리 시간을 같게 맞추라고 한다. 남은 차이 두 가지:
   - ① 더미 해시를 첫 요청 때 만든다 → 서버가 뜬 뒤 첫 '없는 ID' 요청은 해시 생성 + 검증을 모두 기다린다. → 기동 때(요청을 받기 전) 미리 만든다(준비 실패면 기동 실패 또는 준비될 때까지 로그인 503 — 고른 쪽과 이유 보고).
   - ② 실제 로컬 계정 실패에만 실패 횟수 UPDATE + 감사 INSERT 비용이 붙는다. → 차이를 줄인다. 방법은 고른다(예: 실패 응답 전체에 최소 응답 시간 바닥(floor)을 두고 그 안에서 끝나게 — 바닥 값은 설정 · 측정 근거와 함께, 또는 없는 ID에도 같은 형태의 DB 왕복). 감사 행을 없는 ID에 새로 남기지는 않는다(재리뷰 확인: 요구 없음).
   - 시험(먼저 RED): ① 기동 직후 첫 없는 ID 요청이 해시 생성을 기다리지 않음(해시 생성 함수 호출이 요청 전에 끝났음을 단언) ② 고른 방법의 단위 시험(바닥이라면 가짜 시계로 실패 세 갈래 — 없는 ID · 틀린 비밀번호 · SSO/비밀번호 없음 — 응답 시각이 같음). 통합 시험에서 실제 측정(각 갈래 n회 중앙값 · 차이)을 보고에 — 판정은 단위 시험으로, 측정은 참고.
2. **TPF138-08 중간(함께 고침)** — apps/api/src/common/error.filter.ts:14. `Error.name` · 생성자 이름을 그대로 로그에 쓴다(사용자 정의 예외 · cause 이름에 값이 섞일 수 있음). → 알려진 오류 유형만 고정 이름으로, 나머지는 `Error`. 시험: 이름에 비밀 문자열을 넣은 사용자 정의 오류 · cause → 로그에 그 문자열 없음.

완료 기준:
- TDD: RED(실패 이유 발췌) → GREEN. 바뀐 파일 줄 커버리지 80% 이상
- `npm run lint` 0 · `npm run build` 0 · `npm test` 실패 0 · 건너뜀 0 · `npm run ci` 0(api:verify 생성물 줄 끝 차이는 확인 뒤 되돌림)
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-F138 --gate G1 --round 수정2 --model "claude-opus-5-5 · medium"` → 커밋
금지: 목업 · packages/*(생성물 제외) · apps/web · 마이그레이션 · 범위 밖 파일 · main 병합/push · worktree에서 `npm run db:up`
보고: 완료 보고 형식(_common.md §3) + TDD 증거 + 지적별 처리(파일:줄 · 시험 제목) + 응답 시간 측정 발췌.
