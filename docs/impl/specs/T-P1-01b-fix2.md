역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 처음 지시서 docs/impl/specs/T-P1-01b.md, 수정 1 지시서 docs/impl/specs/T-P1-01b-fix1.md, 재리뷰 지시서 docs/impl/specs/T-P1-01b-rereview1.md
작업: T-P1-01b 수정 2 — 재리뷰 1 높음 TP101B-01 · 04 · 05(남음) · 07(새) + 함께 고칠 중간 TP101B-08
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-01b(브랜치 Jake0415/t-p1-01b) · 직전 SHA 7dbcd9a. DB · 포트는 이 worktree 것만.
권한 영향: 없음.
추적 ID: T-P1-01b · TP101B-01 · 04 · 05 · 07 · 08

지적(재리뷰어 원문 요약 — scripts/ci-e2e-lib.mjs):
1. **TP101B-01 남음 높음** — :383. 프로세스 표를 읽은 뒤 포트의 PID를 조회 → 그 사이 PID가 재사용되면 이전 프로세스의 시작 시각으로 소유를 인정해 남의 프로세스를 끌 수 있다.
   - 요구: 끄기 **직전에** 그 PID의 시작 시각(과 부모)을 다시 읽어 기록과 같을 때만 끈다(가능하면 핸들을 연 뒤 확인 → 그 핸들로 종료). 다시 읽은 값이 다르거나 못 읽으면 끄지 말고 보고 · 실패. 시험: 표 기록 뒤 같은 PID 다른 시작 시각 → 끄지 않음.
2. **TP101B-04 남음 높음** — :474. `pg_stat_activity`가 실행 이름을 공유하는 세션을 API 요청 풀과 구분 못 함 → API 풀이 늦게 연결하거나 URL의 `application_name`이 덮으면 다른 자식 세션만 보고 통과.
   - 요구: 서버 프로세스마다 **고유** 이름(예 `ci-e2e-<실행 ID>-api`, `…-web`)을 주고, URL에 `application_name`이 있으면 거부하거나 그 값을 고유 이름으로 바꿔 넘긴다. 러너가 API에 DB를 쓰는 요청(예 `/readyz` — DB 조회 포함)을 보낸 **뒤** 그 고유 이름 세션이 기대 DB에 있는지 확인(없으면 실패, 다른 DB면 실패). 시험: 이름 덮임 · 늦은 연결 · 다른 DB.
3. **TP101B-05 남음 높음 · 보안** — :485. Playwright는 `PLAYWRIGHT_JSON_OUTPUT_FILE`을 설정 `outputFile`보다 우선 → 프로세스 환경이나 `.env`에 이 값이 최종 경로를 가리키면 원본이 직접 게시된다.
   - 요구: 자식 환경에서 JSON 출력 관련 변수(`PLAYWRIGHT_JSON_OUTPUT_FILE` · `PLAYWRIGHT_JSON_OUTPUT_DIR` · `PLAYWRIGHT_JSON_OUTPUT_NAME` 등 1.65 리포터가 읽는 것 — 패키지 소스에서 확인)를 임시 경로로 **명시**해 덮는다. 실제 리포터로 확인(모의 아님): .env · 환경에 최종 경로를 넣어도 최종 경로에는 가린 결과만.
4. **TP101B-07 새 높음** — :508. 깨끗한 체크아웃(git이 무시하는 `playwright-report/` 없음)에서 가린 결과 게시 때 ENOENT — 게시 코드가 상위 폴더를 만들지 않고, 모의 writeFile은 폴더 없이도 성공해 시험이 못 잡음.
   - 요구: 게시 직전 상위 폴더 생성. 시험은 **실제 파일 시스템**(임시 폴더)에서 폴더 없는 상태 첫 게시를 확인.
5. **TP101B-08 중간(함께 고침, 회차 안 셈)** — :171. `phase`만 있고 `tasks`가 빈 MS도 미래 단계 fixme로 허용 — trace-check 끝 관문(trace-check.mjs:148)은 같은 행을 미배정으로 실패.
   - 요구: 배정(tasks)이 있는 MS만 예외. trace-check와 같은 판정을 가져다 쓴다. 시험: 미배정 MS fixme → 실패.

할 일 순서: 시험 먼저(RED 확인) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → **`playwright-report/`를 지운 상태에서** `npm run ci:e2e` 실제 실행 → trace:test → test:record(회차 `수정2`).
쓰기 범위: 루트 scripts/* · playwright.config.ts · package.json(잠금 파일은 바꾸지 않음).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · ci:e2e 실제 실행(폴더 없는 상태 · 고유 이름 세션 확인 결과) · G1 요약 · 커밋 SHA.
