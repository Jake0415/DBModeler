역할: qa (역할 시나리오)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, docs/impl/specs/T-P1-13-fix4.md, 재리뷰 4 지시서 docs/impl/specs/T-P1-13-rereview4.md, **결정 docs/impl/decisions/D-013-t-p1-13-rereview4.md**
작업: T-P1-13 수정 5(마지막) — 재리뷰 4 높음 TP113-10 · TP113-06(D-013 범위 축소분) + 함께 고칠 중간 TP113-11
난이도: L2
모델 · effort: claude-opus-5-5 · high   회차: 수정 5
이어받기: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 직전 SHA f864784. DB · 포트는 이 worktree 것만(`npm run db:up` 금지). 시작할 때 main에 T-P1-13s가 병합돼 있으면 `git merge main` 먼저(playwright.config.ts 충돌은 둘 다 살림, 다른 충돌은 멈추고 ask).
권한 영향: 없음.
추적 ID: T-P1-13 · T-P1-13c · TP113-06 · 10 · 11

지적과 요구:
1. **TP113-10 높음** — e2e/fixtures/db-lock.spec.ts:151. 회귀 시험이 시험용 키를 넘기지만 초기화 명령은 실제 worktree DB를 대상으로 실행 → 유실 차단이 회귀하면 시험이 실패를 확인하기 전에 같은 DB를 쓰는 다른 시험 상태를 덮을 수 있음.
   - 요구: (가) run/resetDbUnder가 **초기화 대상 DB 이름과 잠금 키(DB 이름에서 만든 키)가 같은지** 검사 — 다르면 명령 실행 전에 던짐. (나) 회귀 시험은 실제 DB를 건드리지 않는 **무해한 명령**(예: 표시 파일만 쓰는 node 자식 · sleep)이나 시험 전용 DB(만들고 끝에 지움 — 이 worktree DB 이름에 접미사)를 쓴다. 키 불일치 → 던짐 시험 추가.
2. **TP113-06(D-013 범위 축소분)** — (가) scenario-db.ts:89 최종 지문을 읽은 **뒤**에도 assertHeld, 유실이면 afterAll 실패. (나) 초기화 자식(scripts/e2e-db-reset.mjs를 부르는 쪽)이 부모 종료를 감지(부모와 연결된 stdin 닫힘 · IPC disconnect 중 하나)하면 다음 명령 전에 종료 — scripts/e2e-db-reset.mjs를 고쳐야 하면 **이번에 한해 그 감지 몇 줄만**(쓰기 범위 추가). 시험: 부모를 강제 종료 → 자식이 다음 단계 표시를 남기지 않음. 남는 한계는 db-lock.ts 머리 주석에 D-013 링크와 함께.
3. **TP113-11 중간** — scripts/test/scenario-db-lock.test.ts:88. 정리 훅이 실제 결과 폴더에서 시험 중 추가된 파일을 모두 지우고 목록을 되돌림 → 동시에 다른 실행이 쓴 요약도 지울 수 있음.
   - 요구: 기존 CLI 시험처럼 **임시 저장소(임시 폴더에 필요한 파일 복사)**에서 test:record 거부 · 기록 생성을 검사하고, 실제 docs/impl/test-runs는 건드리지 않는다.

함께 확인: 전체 e2e(DB 충돌 0 · 전역 오류 0, 13s 병합 뒤면 실패 0).
하지 않을 것: SQL 문마다 잠금 소유 묶기(D-013), 앱 코드 · 목업 · 권한표 수정, e2e/rbac(F-242).

할 일 순서: 시험 먼저(RED) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → 전체 e2e → trace:test → test:record(회차 `수정5`).
쓰기 범위: e2e/fixtures/* · e2e/scenarios/* · scripts/test/*(시험) · scripts/e2e-db-reset.mjs(부모 종료 감지만, 이번에 한해) · playwright.config.ts(병합 충돌 정리만) · docs/impl/test-runs/(기록만).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · e2e 결과(통과 · 실패 · 미실행 · DB 충돌 · 전역 오류) · G1 요약 · main 병합 여부 · 커밋 SHA.
