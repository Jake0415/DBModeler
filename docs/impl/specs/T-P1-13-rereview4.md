역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13 재리뷰 4 — 수정 4가 TP113-06 · 08 · 09를 고쳤는지 + 새 결함(시나리오 시험 · fixture 자체의 결함만 — 앱 구현 결함은 지적 대상 아님)
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 4
기준 문서: docs/impl/specs/T-P1-13-fix3.md · T-P1-13-fix4.md · docs/impl/03-test-plan.md §2 · §4
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 수정 범위 `git diff cefa64c..Jake0415/t-p1-13`(4499763 · f864784), 전체 `origin/main...Jake0415/t-p1-13`
명령: `git diff cefa64c..Jake0415/t-p1-13 --stat` 뒤 필요한 파일만
추적 ID: T-P1-13 · T-P1-13c · TP113-06 · 08 · 09

구현자 요약:
- 06: db-lock.ts — 잠금 접속 error · end 감시 → 유실 표시(:99-100), 유실 시 실행 중 자식 명령 트리째 종료(killTree :70), assertHeld(:102) 같은 접속으로 pg_locks에서 내 pid · 키 확인, run(:115) 명령 직전 · 직후 확인. scenario-db.ts — 초기화를 자식 프로세스로 잠금 아래(resetDbUnder :83), 지문 읽기 잠금 아래(:89), restoreSeed(:108) 잠금 없으면 던짐, beforeEach(:126) 잠금 확인.
- 09: seed-teardown.ts checkSeedAtEnd(:26) 같은 DB 잠금 5초 대기, 못 잡으면 ‘다른 실행이 사용 중 — 확인 못 함’ 실패, 단계마다 확인 · finally 해제.
- 08: 판정 규칙을 e2e/fixtures/e2e-guard-rules.mjs 한 곳으로, scripts/test-record.mjs:14 · :22 기록 전 거부.
- 실행: db-lock.spec 8건(RED 5 실패 → GREEN, 3회 반복 24 통과), 실제 s13 실행 중 접속 끊기 → 다음 시험 ‘초기화 잠금 유실’ · 종료 정리 초기화 안 함. e2e 129 · 통과 128 · 실패 1(S-13 전화번호 — T-P1-13s 몫) · DB 충돌 0 · 전역 오류 0. G1 2378 통과 · 실패 1.
조정자 답(지적하지 않음): 남은 실패 1건은 T-P1-13s 몫. changedDuringRun은 F-233. e2e/rbac/permissions.spec.ts:166-168의 직접 resetScenarioDb()는 권한 감사 몫 F-242. 컨테이너 안에서 이미 보낸 SQL 한 문이 끝까지 도는 것은 알려진 한계(그 뒤 단계는 실행 안 함).

중점: 유실 감지가 놓치는 경로(접속은 살아 있는데 잠금만 풀린 경우 · 확인과 명령 사이 · 자식 프로세스가 고아로 남는 경우), killTree가 남의 프로세스를 죽일 위험, beforeEach · afterAll 확인이 실패를 통과로 보이게 하는 경로, teardown 대기 실패가 관문에서 실패로 세지는지, test:record 거부가 모든 진입(직접 node 실행 포함)에서 기록 전에 일어나는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 TP113-10부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
