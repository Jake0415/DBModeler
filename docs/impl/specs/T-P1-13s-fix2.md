역할: contract
먼저 읽기: docs/impl/roles/_common.md §2-1(추적 ID를 시험 제목에), docs/impl/specs/T-P1-13s-fix1.md, 재리뷰 1 지시서 docs/impl/specs/T-P1-13s-rereview1.md
작업: T-P1-13s 수정 2 — 재리뷰 1 높음 TP113S-02(시험 제목 추적 ID) + 함께 고칠 중간 TP113S-03(변경 전 지문 기준)
난이도: L1
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
이어받기: worktree t-p1-13s(브랜치 Jake0415/t-p1-13s) · 직전 SHA fefe528. DB · 포트는 이 worktree 것만.
권한 영향: 없음.
추적 ID: T-P1-13s · S-09 · R-05 · TP113S-01 · 02 · 03

1. **TP113S-02 높음** — e2e/auth/temp-pw-template-expired.spec.ts:111. 시험 제목에 `[T-P1-13s]` · `[TP113S-01]`이 빠짐. 요구: 제목에 지정 ID 모두(`[S-09][R-05][T-P1-13s][TP113S-01]` 등 기존 형식). 수정 1 때 다른 새 시험 · 이 작업의 처음 시험에도 지정 ID가 빠진 곳이 있으면 같이 맞춘다.
2. **TP113S-03 중간(함께)** — :95. 지문 기준이 복제 **뒤의** TEMPLATE이라, 복제 전에 TEMPLATE의 역할 · 감사 행이 바뀌고 복제 DB가 물려받으면 통과할 수 있음. 요구: TEMPLATE을 바꾸기 **전** 지문 네 항목을 저장해 (가) 복제 DB, (나) 정리 뒤 TEMPLATE 각각과 대조.

후속(이번에 하지 않음): TP113S-04(복원 실패 시 마지막 초기화 생략 · 안내) → F-245.
할 일 순서: 고침 → 자체 검사(tsc · lint) → 그 시험 단독 실행 통과 → trace:test → test:record(회차 `수정2`).
쓰기 범위: e2e/auth/* · docs/impl/test-runs/(기록만).
완료 보고: 고친 곳(파일:줄) · 시험 결과 · G1 요약(통과 · 실패 · 건너뜀 · 미실행) · 커밋 SHA.
