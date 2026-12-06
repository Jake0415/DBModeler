역할: qa (+ 이번에 한해 playwright.config.ts 병합 충돌 해소)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, docs/impl/decisions/D-014-t-p1-13-rereview5.md, docs/impl/specs/T-P1-13-fix5.md, docs/impl/03-test-plan.md §4
작업: T-P1-13 병합 전 통합 확인(D-014 조건) — main(T-P1-13s 포함)을 받아 충돌 해소 · e2e 확인
난이도: L2
모델 · effort: claude-opus-5-5 · high (수정 5 뒤 단계)   회차: 수정 5 뒤 통합(회차 세지 않음)
worktree: 기존 t-p1-13(브랜치 Jake0415/t-p1-13, 최신 f2d28e6). 시작하면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` 로 DB · 포트 확인(`npm run db:up` 금지 — 개발 DB 컨테이너는 조정자가 main에서 이미 올림).
권한 영향: 없음.
추적 ID: T-P1-13 · S-13 · T-P1-13s · TP113-*

할 일:
1. `git merge main` — 충돌은 playwright.config.ts 한 곳(main: T-P1-13s가 전역 `workers: 1` 추가 / t-p1-13: 관문 거부 · chromium · chromium-db 프로젝트 분리 · DB 잠금 · globalTeardown).
   - **조정자 판정**: t-p1-13 구조(프로젝트 분리 + chromium-db workers 1 + advisory lock + seed-teardown)를 채택하고 전역 `workers: 1`은 넣지 않는다. 13s 시험(e2e/auth/temp-pw-template-expired.spec.ts)은 auth 폴더라 chromium-db로 들어가는지 확인. 13s 주석의 경합 사유는 새 구조 주석에 한 줄로 합친다.
   - 아래 3에서 DB 충돌 · 전역 오류가 한 번이라도 나면 전역 `workers: 1`을 더한 판으로 바꿔 다시 확인하고 그 사실을 보고한다(스스로 다른 구조를 만들지 않는다).
2. 자체 검사: typecheck · lint · 관련 vitest(e2e-guard · seed-teardown · db-lock · e2e-db-reset · e2e-db-prepare 시험 포함).
3. `npm run e2e:db:reset -- --snapshot` 뒤 **ci:e2e를 두 번** 실행 — 판정: 두 번 모두 S-13 통과 · 13s 시험 통과 · DB 충돌(duplicate key · 잠금 실패 · 병렬 초기화 메시지) 0 · 전역 오류 0 · 실패 0(P2 이후 MS fixme는 예외 규칙대로 따로 셈).
4. trace:test → test:record(회차 `통합`).

하지 않을 것: 시험 · 기능 코드 수정(충돌 해소와 주석 외), 실패를 skip · fixme로 덮기, main 병합 · push.
쓰기 범위: playwright.config.ts(충돌 해소) · 병합 커밋 · docs/impl/test-runs/(기록만).
완료 보고: 충돌 해소 방식(최종 config 요지) · ci:e2e 두 번의 수치(통과 · 실패 · fixme · 전역 오류 · DB 충돌 메시지 수) · S-13 · 13s 시험 결과 · G1 요약 · 커밋 SHA. 실패가 남으면 고치지 말고 그대로 보고한다(D-014: 실패가 남으면 병합하지 않음).
