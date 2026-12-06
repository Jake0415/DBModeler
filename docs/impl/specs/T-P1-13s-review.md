역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13s 리뷰 — 시험 계정 시드 보완(가짜 전화번호 · 시험 DB 임시 비밀번호 기한 새로 고침 · Playwright workers 1)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P1-13s.md · docs/impl/03-test-plan.md §4(계정 표 · 초기화) · docs/ux/mockups/settings.html 584 · 590줄(전화번호 필수 · 형식) · apps/api/src/iam/user-input.ts:23 · apps/api/src/iam/users.service.ts:96
검토 대상: worktree t-p1-13s(브랜치 Jake0415/t-p1-13s) · 범위 `819ad9b..Jake0415/t-p1-13s`
명령: `git diff 819ad9b..Jake0415/t-p1-13s --stat` 뒤 필요한 파일만
추적 ID: T-P1-13s · S-09 · S-13 · R-05

구현자 요약: TestAccount.phone 필수(010-0000-0001 ~ 0014) · TEMP_PASSWORD_HOURS를 packages/domain/src/password.ts 한 곳에 · seed가 phone · 기한 사용. e2e:db:reset(복제 뒤 마지막 단계) · e2e:db:prepare(neodb_gate 복제 직후)가 pwTemp 계정(tdatmp)의 pw_temp_until만 now+24h로 UPDATE — 대상 DB 이름 재검사(neodb_[a-z0-9_]+, 개발 DB neodb · _tpl 거부) + 기존 assertResetDb · assertAllowedDb 선행, @test.localhost 메일 조건. 정의 읽기는 별도 node 프로세스. playwright.config.ts workers: 1(병렬 경합 — 조정자 판정). G1 통과 2292 · 실패 0.
조정자 답(지적하지 않음): workers: 1은 조정자 판정. apps/api TEMP_PASSWORD_HOURS 중복은 F-239.

중점: 기한 새로 고침이 시험 DB 밖(개발 DB · TEMPLATE · 운영 경로)에 닿을 수 있는지(이름 검사 우회 · SQL 조립 · 주입), 보안 약화 여부(앱 쪽 임시 비밀번호 검사 · 발급 동작 불변인지), 바뀌는 열이 pw_temp_until 하나인지, 시드 · 전화번호가 목업 형식 · 앱 검사와 맞는지, 시험이 실제로 잡는지(약한 단언), workers: 1 외 설정 변화 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP113S-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
