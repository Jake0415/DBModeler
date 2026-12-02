역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-17b 리뷰 — api:export가 DATABASE_URL 없이 돌게(db.provider 연결을 useFactory 제공자로)
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-17b.md · docs/arch/02-dev-setup.md(DATABASE_URL 없으면 앱 멈춤 — TP117-01) · docs/arch/05-api-contract.md(api:export · api:verify)
검토 대상: worktree t-p1-17(브랜치 Jake0415/t-p1-17) · 범위 ba1754e..9e485f4(ba1754e는 origin/main 병합 — 보지 않는다)
명령: `git diff ba1754e..9e485f4 --stat` · `git diff ba1754e..9e485f4 -- apps/api docs/impl/test-runs`
추적 ID: 없음

구현자 요약: db.provider 모듈 맨 위 `createDb()`를 Nest useFactory 제공자(CONN → DB · POOL)로 옮겨 preview 모드 문서 생성은 제공자를 만들지 않음. 새 시험 apps/api/test/openapi-no-db.test.ts(RED → GREEN). TP117-01 시험(integration/db-url.test.ts)은 import 시점이 아니라 DbModule · AppModule 생성 시점에 같은 문구로 실패하는지로 옮김. G1 647 통과.

중점:
1. **TP117-01 약화 없음**: 앱 시작(main.js · AppModule 생성)이 DATABASE_URL 없을 때 여전히 같은 이유로 멈추는가 · 기본 주소 · 가짜 주소로 넘어가는 길이 생기지 않았는가 · 시험을 옮기면서 단언이 약해지지 않았는가(예: 실패만 확인하고 문구 · 시점을 안 봄).
2. 제공자 수명: 풀이 한 번만 만들어지는가(CONN 공유), 종료 때 pool.end()가 그대로 불리는가(onApplicationShutdown), 제공자를 쓰는 다른 곳(주입 토큰 DB · POOL)이 깨지지 않는가 · 앱 시작 순서에서 DB 오류가 늦게(첫 요청 때) 드러나는 변화가 없는가.
3. 문서 생성물(openapi.json · api-client) 변경 0인가(api:verify).
4. 범위 밖 파일 변경 없음 · G1 요약에 비밀 값 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP117b-). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
