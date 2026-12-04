역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-11c 재리뷰 2 — 수정 2(TP111C-08 ~ 11 높음) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-11c-fix2.md · 재리뷰 1 지시서 T-P1-11c-rereview1.md · 처음 · 수정 1 지시서 · docs/impl/03-test-plan.md §4 · §6-1
검토 대상: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 범위 3dfd185..b3943f7(d545054 고침 · b3943f7 G1)
명령: `git diff 3dfd185..b3943f7 --stat` 뒤 필요한 파일만 `git diff 3dfd185..b3943f7 -- <파일>`
추적 ID: TP111C-08 ~ 11 · F-078 · F-069 · TP111C-S01

구현자 요약:
- 08: unescapeJs(\u · \u{} · \x · \0 · 줄 잇기 · 템플릿 CRLF)로 제목을 실제 값으로, 못 풀면 dynamic. 변수 제목 skip · fixme · todo · fail · .only도 선언으로 남겨 호출 위치(파일 · 줄 · 열)로 대조, 안 되면 실행 사실 없음.
- 09: allureFileKind를 allure1 → allure2 read 갈래 순서 그대로. readLikeAllure가 설치된 @allurereport/reader 읽개를 core readResult 순서 · 규칙으로 실제로 돌려 방문자가 받은 형식 필드만 본다. 구조 읽개 대상인데 못 읽으면 실패. neutralizeTraceDir · traceGate async.
- 10: singleFileAssets — 자산 요소를 속성 순서 상관없이 정확히 1개, 부트 스크립트 mainScript.src가 자산에 있고 모두 엄격 base64 · gzip · UTF-8로 풀려야 함. 못 찾거나 못 풀면 던지고 게시 안 함.
- 11: 새 사본 이름 <DB>_new(59바이트 DB도 63 안) + identifierProblems(바이트 63 초과 · 잘린 뒤 같아짐) 첫 변경 전 검사 → 종료 2.
- G1: 통과 1728 · 실패 0 · 건너뜀 0 · 미실행 0.
- 구현자가 남긴 위험: allure-trace-lib가 @allurereport/reader · reader-api를 import(allure 3.33.0의 하위 의존성, package.json 안 바꿈) · 예전 <DB>_tpl_new는 자동으로 안 지움 · 함수 본문 안 조건 test.skip(cond)도 비통과 선언으로 대조.

조정자 답(지적하지 않음): 처음 · 재리뷰 1 ‘조정자 답’ 그대로 · F-212 · F-213 · F-220.

중점:
1. 각 지적이 정말 고쳐졌는가(해결 · 일부 · 안 됨).
2. 하위 의존성 직접 import가 설치 형태(호이스팅 · worktree 접합 F-067 · 오프라인 설치)에서 깨지거나 다른 판을 집을 위험 — 막는 수준인지 판단해 심각도로 적는다.
3. 실제 읽개를 돌리는 방식이 보고서 생성 과정과 다른 결과를 낼 빈틈 · 새 결함 · 범위 밖 파일 없음 · 시험이 모의 객체로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record · e2e:db:reset 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 원래 지적마다 `해결 | 일부 | 안 됨` 한 줄, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP111C-, 12부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
