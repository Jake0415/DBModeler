역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, 처음 지시서 docs/impl/specs/T-P1-16.md, 리뷰 지시서 docs/impl/specs/T-P1-16-review.md, docs/impl/followups.md F-238(목업 kim ERP+RQMS 대응 시험 계정 없음)
작업: T-P1-16 수정 1 — 리뷰 높음 TP116-01 ~ 04 + 함께 고칠 중간 TP116-05
난이도: L2
모델 · effort: Codex gpt-6.2-sol · medium(쓰기 가능 터미널)   회차: 수정 1
이어받기: worktree t-p1-16(브랜치 Jake0415/t-p1-16) · 직전 SHA 0c74f2c. DB · 포트는 이 worktree 것만(`npm run db:up` 금지). 시작하면 `git merge main`(충돌 나면 멈추고 ask) → `npm run e2e:db:reset -- --snapshot`.
권한 영향: 검사만(PERMS · 권한표 · 목업 · 앱 코드 수정 금지).
추적 ID: MS-*(해당 행) · T-P1-16 · TP116-01 ~ 05

지적(리뷰어 원문 요약)과 조정자 판정:
1. **TP116-01 높음** — scripts/states-gen.mjs:30. MS-db-catalog-2 · 3 · 9가 항상 보이는 탭 이름만 확인해 `tab` 쿼리가 무시돼도 통과.
   - 요구: 상태마다 **선택된 탭**(aria-selected 등 목업과 같은 의미의 표시)과 **그 패널에만 있는 핵심 요소**를 함께 단언(목업 db-catalog.html 99 ~ 100줄 근처에서 패널별 요소를 골라 생성기 표에). 다른 탭 패널 요소가 보이면 실패.
2. **TP116-02 높음(범위 줄여 고침)** — :78. ERP 치환 뒤 MS-term-wizard-1 · 2가 계정 · 주소 · 단언 모두 같음, MS-db-catalog-1 · 6도 같은 계정 · 주소에 수집 판 유무를 가르는 데이터 준비 없음.
   - 요구: (가) **겹침 검사** — 생성기가 (계정 · 앱 주소 · 단언 묶음 · 데이터 준비)가 같은 상태 둘 이상을 찾으면 생성 실패(단위 시험으로). 의도적으로 겹치는 쌍은 표에 `distinctBy` 근거가 있어야 한다. (나) **MS-db-catalog-1 · 6** — 상태별 데이터 준비(setup) 칸을 생성기 표에 두고 ‘수집 판 없음’ · ‘수집 판 있음’을 각기 준비(시드 · API 등 기존 시험 도구로 — 앱 코드에 시험 전용 경로 만들지 않음, 지금 화면이 P2라 fixme면 준비 코드는 쓰되 실행은 단계가 열릴 때)하고 단언도 서로 다르게(빈 상태 문구 ↔ 판 목록). (다) **MS-term-wizard-1 · 2** — 두 업무 영역을 가진 시험 계정이 없어(F-238, P2 전 사람 결정) 지금은 구분할 수 없다: 두 시험을 `test.fixme`로 두되 이유에 ‘F-238 결정 대기 — 두 업무 영역 계정 필요’를 적고(배정 단계 이유와 함께), 겹침 검사의 `distinctBy`에 F-238을 근거로. README 대응표에도 같은 사정.
3. **TP116-03 높음** — :66. MS-db-catalog-5에서 권한 없는 `town`에게 ‘파일 고르기’가 활성이어도 통과, 설정 ‘사용자 등록’이 `users` 대신 `settings` 권한으로 판정.
   - 요구: ‘파일 고르기’를 `dbcat.collect` 권한 검사 대상에 넣고, ‘사용자 등록’을 `users`에 연결(packages/rules/src/perms.ts 44 · 64 ~ 66줄과 목업 db-catalog.html:128 · settings.html:759 근거). 권한 → 동작 대응을 표 한 곳에 두고, 대응표의 권한 id가 PERMS에 실제로 있는지 생성기 단위 시험으로 확인.
4. **TP116-04 높음** — e2e/states/state-check.ts:144. P1 MS-error-3이 ‘다시 시도’ 링크가 없어도 본문 문구만으로 통과, MS-error-5에 ‘다시 로그인’ 링크 단언 없음.
   - 요구: 두 링크를 `getByRole('link', { name })`(또는 목업이 버튼이면 button)로 단언하고 이동할 곳(href · 클릭 뒤 주소)도 목업 error.html 40 ~ 43줄대로 확인. 다른 P1 MS(error-1 ~ 6 · login-1 · 2)의 핵심 동작 요소도 같은 기준(본문 글자만으로 통과하지 않게)으로 훑어 보강.
5. **TP116-05 중간(함께 고침)** — 처음 지시서 4항의 ‘뒤 단계 화면 참고 실행 결과’와 3항의 ‘스크린샷 차이 상위 목록’이 기록에 없음.
   - 요구: test-runs 기록(회차 `수정1`)에 관문 수치와 **따로** 두 표를 남긴다(참고 실행: 상태 · 계정 · 열림 여부 · 콘솔 오류 / 차이: 상위 10개 상태 · 차이 비율).

함께 확인: 변경한 단언이 실제로 잡는지 — 01 · 03 · 04 각각 일부러 틀리게 만든 상황(다른 탭 강제 · 권한 없는 계정에 활성 버튼 흉내 · 링크 제거한 응답 가로채기 등, 시험 안에서만)에서 **실패하는 것**을 한 번씩 보여 준다(RED 증거).
하지 않을 것: 목업 · 권한표 · 앱 코드 수정, MS-error-7(T-P1-16f 몫), 실패를 fixme · skip으로 덮기(2-다만 예외 — 조정자 판정).

할 일 순서: 생성기 단위 시험 먼저(RED — 겹침 검사 · 권한 id 확인 · 탭 단언 생성) → 생성기 · 단언(GREEN) → 재생성(결정성) → 자체 검사(tsc · lint · vitest) → `npm run e2e -- e2e/states`(P1 MS) → trace:test → test:record(회차 `수정1`).
쓰기 범위: e2e/states/* · scripts/states-gen*.mjs · scripts/test/*(생성기 시험) · docs/impl/test-runs/(기록만).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · 생성 시험 수(활성 · fixme, 변화) · P1 MS 결과 · 참고 실행 · 차이 표 · G1 요약(통과 · 실패 · 건너뜀 · 미실행 — fixme 따로) · 커밋 SHA. 보고 전송(worker_done)이 막히면 같은 보고를 마지막 출력으로.
