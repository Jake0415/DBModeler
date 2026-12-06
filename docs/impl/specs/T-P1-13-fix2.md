역할: scenario-qa (+ 이번에 한해 계약 몫 playwright.config.ts · e2e/fixtures — T-P1-13c 합침)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/scenario-qa.md, 처음 지시서 docs/impl/specs/T-P1-13.md, 수정 1 지시서 docs/impl/specs/T-P1-13-fix1.md, T-P1-13c.md, 재리뷰 지시서 docs/impl/specs/T-P1-13-rereview1.md
작업: T-P1-13 수정 2 — 재리뷰 1 높음 TP113-01 · 03(남음) · 06(새)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 직전 SHA 494e799. **먼저 `git merge origin/main`**(T-P1-01b ci:e2e · T-P1-12 권한 감사가 main에 들어옴) — playwright.config.ts 충돌은 main의 `ciServerEnv`(webServer env · PGAPPNAME)와 이 브랜치의 chromium-db 프로젝트 구성을 **둘 다** 살린다. 병합 뒤 `worktree-env.ps1 -Seed -TestAccounts` → `npm run e2e:db:reset -- --snapshot`. 서버 · DB는 이 worktree 것만.
권한 영향: 검사만(PERMS · 권한표 · 목업 · 앱 코드 수정 금지).
추적 ID: T-P1-13 · T-P1-13c · TP113-01 · 03 · 06 · S-13 · S-09 · BH-_shell-059

지적(재리뷰어 원문 요약):
1. **TP113-01 남음 높음** — e2e/scenarios/s13-revoke-session.spec.ts:236. 메뉴 클릭 뒤 URL과 안내 띠만 확인 → 결재함을 새 문서로 열고(전체 페이지 이동) 문서 진입 가드가 로그인으로 보내도 통과한다. BH-_shell-059는 **열린 창에서 앱 안 이동**(SPA 경로 이동) 때 세션을 다시 확인하는 동작.
   - 요구: 클릭 뒤 결재함 주 프레임 **문서 요청(navigation request, resourceType document)이 생기지 않음**을 단언(예 `page.on('request')`로 document 요청 수 0 · 또는 클릭 전 window에 표식을 두고 로그인 화면 도착 뒤에도 표식이 남아 있음). 그 위에서 login?revoked=1 · 안내 띠 · 메뉴 없음 · API 401 SESSION_REVOKED.
2. **TP113-03 남음 높음** — s09 :126 · s13 :260. 정리 시험이 afterAll보다 먼저 `restoreSeed()`를 직접 부르고, 다음 파일도 시작 때 DB를 초기화하므로 afterAll을 지워도 지금 정리 시험이 통과한다(afterAll 자체를 검증하지 못함).
   - 요구: **앞 파일의 afterAll 결과**를 독립적으로 확인한다 — 다음 파일(또는 별도 확인 시험 파일)이 **자기 초기화 전에** DB 상태(iam.users · user_roles · user_systems 지문 · tdatmp pw_temp · tmod 상태)가 시드와 같은지 본다. 앞 파일 성공 · 중간 실패 두 경우 모두(중간 실패는 일부러 실패시키는 확인용 설정 · 환경 변수로 재현해 한 번 실행하고 출력 남김 — 관문 실행에는 포함하지 않음). afterAll을 지우면 이 확인이 실패함을 RED로 보인다.
3. **TP113-06 새 높음** — e2e/fixtures/scenario-db.ts:46 claimScenarioDb. `openSync('wx')`로 점유 파일을 만든 직후, 소유자 정보를 쓰기 전에 다른 작업자가 빈 파일을 읽고 ‘끝난 작업자 표시’로 보고 지울 수 있다 → 둘 다 점유에 성공해 같은 DB를 초기화.
   - 요구: 소유 정보를 **원자적으로 게시**(예 임시 파일에 다 쓰고 `link`/`rename`으로 점유 — 이미 있으면 실패, 또는 `mkdir` 잠금 폴더 + 안에 소유 파일), 남은 점유를 거둘 때 같은 파일(내용 · inode/mtime)인지 다시 확인한 뒤만 지움, 빈 · 쓰는 중 파일은 ‘살아 있음’으로 보고 기다림. 단위 시험: 두 작업자 경합(쓰기 전 끼어들기 흉내) → 하나만 점유 · 다른 쪽은 대기 뒤 ‘병렬 초기화’ 오류.

유지: 수정 1에서 고쳐진 TP113-02 · 04 · 05, chromium-db 프로젝트(workers 1 · fullyParallel false), 실패 10건(구현 · 시험 데이터 결함 — 13f 수정 2 · T-P1-13s 몫)은 시험을 고쳐 통과시키지 않는다.
할 일 순서: main 병합 → 시험 먼저(RED — 출력 남김) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → `npm run e2e`(기본 작업자 수 — 전체) → trace:test → test:record(회차 `수정2`).
쓰기 범위: e2e/scenarios/* · e2e/fixtures/* · playwright.config.ts · scripts/test/*(점유 단위 시험이 필요하면) · docs/impl/test-runs/(기록만).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · main 병합 충돌 처리 · e2e 결과(통과 · 실패와 원인 · 미실행 · DB 충돌) · G1 요약 · 커밋 SHA.
