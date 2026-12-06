역할: qa (역할 시나리오)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, docs/impl/specs/T-P1-13-fix3.md, 재리뷰 3 지시서 docs/impl/specs/T-P1-13-rereview3.md
작업: T-P1-13 수정 4 — 재리뷰 3 높음 TP113-06(잠금 유실 뒤 계속 실행) + 함께 고칠 중간 TP113-08(test:record 거부) · TP113-09(전역 종료 검사 잠금)
난이도: L2
모델 · effort: claude-opus-5-5 · high   회차: 수정 4
이어받기: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 직전 SHA cefa64c. DB · 포트는 이 worktree 것만(`npm run db:up` 금지). 시작할 때 main에 T-P1-13s가 병합돼 있으면 `git merge main` 먼저(playwright.config.ts 충돌은 둘 다 살림 — 전역 workers: 1 + chromium-db 설정, 다른 충돌은 멈추고 ask). 병합 전이면 그대로 진행하고 보고에 적는다.
권한 영향: 없음.
추적 ID: T-P1-13 · T-P1-13c · TP113-06 · 08 · 09

지적(리뷰어 원문 요약):
1. **TP113-06 높음(남음)** — e2e/fixtures/db-lock.ts:67. 관리 DB 접속만 끊기면 Postgres가 잠금을 풀지만 기존 작업자는 접속 오류를 무시하고 계속 실행 → 두 번째 작업자가 잠금을 얻은 뒤 첫 번째도 scenario-db.ts:92에서 별도 접속으로 종료 초기화(restoreSeed)를 실행할 수 있음.
   - 요구: 잠금 접속의 `error` · `end`를 감시해 **유실 표시**를 세우고, 초기화 · restoreSeed · 지문 비교 등 DB를 바꾸는 단계 **직전마다** 잠금이 아직 내 것인지 확인(같은 잠금 접속으로 `pg_locks`에서 내 backend pid · 키 확인 — 접속이 죽었으면 실패)하고, 유실이면 즉시 던진다(그 파일 시험 실패로 기록, 이후 단계 실행 안 함). 이미 실행 중인 초기화 명령(psql · docker exec 등 자식 프로세스)이 있으면 유실 시 중단(kill)한다. 
   - 시험(실제 Postgres, 시험용 키): **기존 작업자가 살아 있는 상태에서** 잠금 접속을 pg_terminate_backend로 끊음 → 첫 작업자의 다음 DB 변경 단계가 던짐 · 실행 중 명령이 중단됨 · 두 번째 작업자가 잠금을 얻어 진행. RED 먼저(지금 코드에서 첫 작업자가 계속 실행하는 것을 보여 줌).
2. **TP113-08 중간(남음)** — scripts/test-record.mjs:21. test:record는 결과만 읽어 Playwright 설정 검사에 닿지 않음 → 지시서 3항(test:record도 시작 전 거부) 미충족.
   - 요구: test:record 진입점에서 기록을 쓰기 전에 `NEODB_E2E_FAIL_AT`가 있으면 거부(종료 1, 문구는 e2e-guard와 같은 뜻). **쓰기 범위에 이번에 한해 scripts/test-record.mjs(진입점 검사 몇 줄) 추가** — 판정 로직은 e2e-guard.ts의 것을 재사용하거나 같은 규칙을 lib에. 단위 시험.
3. **TP113-09 중간** — e2e/fixtures/seed-teardown.ts:13. 마지막 파일이 잠금을 푼 뒤 전역 종료 검사가 잠금 없이 DB를 읽음 → 같은 DB를 쓰는 다음 실행이 그 사이 초기화하면 오판.
   - 요구: globalTeardown이 같은 DB 잠금을 잡고(짧은 대기 · 못 잡으면 ‘다른 실행이 사용 중 — 확인 못 함’으로 **실패**, 통과로 세지 않음) 대상 DB와 TEMPLATE 지문을 읽어 비교한 뒤 푼다.

함께 확인: 전체 e2e(기본 작업자 수) — DB 충돌 0 · 전역 오류 0, 남는 실패는 T-P1-13s 몫(전화번호)뿐인지(13s 병합 뒤면 0이어야 함).
하지 않을 것: 앱 코드 · 목업 · 권한표 수정, 실패를 fixme · skip으로 덮기.

할 일 순서: 시험 먼저(RED — 잠금 유실 뒤 계속 실행 · test:record 거부 없음 · teardown 잠금 없음) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → 전체 e2e → trace:test → test:record(회차 `수정4`).
쓰기 범위: e2e/fixtures/* · e2e/scenarios/* · scripts/test/*(시험) · scripts/test-record.mjs(진입점 검사만, 이번에 한해) · playwright.config.ts(병합 충돌 정리만) · docs/impl/test-runs/(기록만).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · e2e 결과(통과 · 실패 · 미실행 · DB 충돌 · 전역 오류) · G1 요약(통과 · 실패 · 건너뜀 · 미실행) · main 병합 여부 · 커밋 SHA.
