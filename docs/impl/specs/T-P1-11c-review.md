역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-11c 리뷰 — trace-test Playwright 실행 `--forbid-only`(F-078) · Allure Playwright 보고기 · trace 외부 뷰어 제거(F-069) · 시나리오 DB 초기화 `e2e:db:reset`(TEMPLATE 복제) · F-184
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-11c.md · docs/impl/03-test-plan.md §2 G1 · §4(초기화 · main 관문) · §6-1(외부 전송 금지) · §8 · docs/impl/followups.md F-069 · F-078 · F-184 행
검토 대상: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 범위 `origin/main...Jake0415/t-p1-11c`(커밋 e2de2ae · 1a4bd66 · a5c73b6)
명령: `git diff origin/main...Jake0415/t-p1-11c --stat` 뒤 필요한 파일만 `git diff origin/main...Jake0415/t-p1-11c -- <파일>`
추적 ID: T-P1-11(계약 몫) · F-078 · F-069 · F-184

구현자 요약: trace-runner `playwrightRun`이 `playwright test --forbid-only` + 환경 변수로 JSON · Allure 결과 위치 지정(CLI --reporter 안 씀). playwright-reporters.mjs는 NEODB_ALLURE_RESULTS 있을 때만 allure-playwright. trace-lib `runFactFiles({decls})` — Playwright 파일에 .only가 있거나 통과 아닌 선언(skip · todo · fixme · fail · fails)이 결과에 없으면 실행 사실로 안 셈. allure-trace-lib가 Allure 결과의 trace 첨부 형식(application/vnd.allure.playwright-trace)을 application/zip으로 바꿈(trace:test 직후 · test:report 생성 전, 남으면 test:report 실패). e2e-db-reset: 허용 이름(이 worktree 배정 DB · `_tpl`, main은 neodb_gate · neodb_gate_tpl)만, 종료 0 성공 · 2 거부(아무것도 안 바꿈) · 1 실행 실패. --snapshot은 원본 DB 다른 연결을 끊고 복제(3번 재시도). F-184: 게시 주소+포트 함께 대조 · 교체 직전 .env 재확인.

중점:
1. F-078: `.only` · test.fail · skip 섞인 Playwright 파일이 어떤 경로로도 ‘실행 사실 있음’ · 통과로 세지지 않는가(줄 · 제목 대조의 빈틈, describe.only · test.describe.only · 파일 단위 .only, 주석 · 문자열 속 .only 오탐).
2. F-069: 형식 바꾸기가 결과 파일 전부(*-result.json · *-container.json · 중첩 steps · 여러 첨부)를 덮는가, 남으면 test:report가 반드시 실패하는가, 원래 형식이 다시 생길 다른 경로(보고서 재생성 · 다른 첨부 이름)는 없는가.
3. e2e:db:reset: 허용 이름 판정이 개발 DB(`neodb`) · 다른 worktree DB · main 관문 DB를 잘못 건드릴 수 있는 빈틈(.env · 배정 기록 불일치, 대소문자 · 따옴표 · 식별자 이스케이프), 거부(2) 때 정말 아무것도 바꾸지 않는가, 실패 중간 상태(DROP 뒤 CREATE 실패)에서 복구 · 메시지, 비밀번호가 로그 · 출력에 남지 않는가.
4. F-184: 게시 주소+포트 대조 · 교체 직전 .env 재확인이 경쟁 상황에서 맞는가.
5. 잠금 파일: allure-playwright 3.15.0 정확한 판 하나만 추가인가(다른 판 바뀜 없음).
6. 시험이 모의 객체로 거짓 통과하지 않는가 · 새 결함 · 범위 밖 파일 없음.

조정자 답(지적하지 않음): 저장소 바깥 F-067(worktree 루트 node_modules 접합) · `npm run ci` 뒤 생성물 줄 끝(LF/CRLF) 차이(기존 환경 문제) · 진입 스크립트(trace-test.mjs · test-report.mjs · e2e-db-reset.mjs)가 단위 커버리지 밖인 것(실제 실행으로 확인 보고됨).

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record · e2e:db:reset 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP111C-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
