역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-06 재리뷰 1 — 수정 1(TP106-01 커서 값 검증 + 필터 지문 · TP106-02 기간 하한 KST 0시 · 상한 없앰 · TP106-03 검색 정규화 양쪽 · TP106-04 문자열 bigint id · TP106-05 NUL 400) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-06-fix1.md · 원래 리뷰 지시서 T-P1-06-review.md(중점 1 ~ 6) · 목업 docs/ux/mockups/assets/app.js 3870 근처(normQ) · docs/ux/15-rbac.md · 29-rbac-r2.md(감리 audOnly)
검토 대상: worktree t-p1-06(브랜치 Jake0415/t-p1-06) · 수정 범위 2c0c602..b933be9(f477111 수정 · b933be9 G1). 2c0c602는 origin/main을 합친 커밋이라 그 안의 main 변경은 보지 않는다.
명령: `git diff 2c0c602..b933be9 --stat` · `git diff 2c0c602..b933be9 -- apps/api packages/api-client docs/impl/test-runs`

조정자 답(지시서 문구보다 우선 — 지적하지 않는다):
① 커서 at은 timestamptz 범위 · 유한 · 실제 있는 시각만 확인하고 '서버 시각 + 허용 오차 이하' 조건은 두지 않는다(TP106-02에서 기간 상한을 없앴으므로 미래 시각 행도 목록에 나오고 이어 받기가 되어야 함). 커서 서명은 요구하지 않는다 — 대신 범위 밖 행의 at · id로 만든 커서여도 응답에 범위 밖 행이 0건이어야 한다.
② EXPLAIN 시험은 '하한보다 오래된 파티션 0 · 기간 안 정확히 2 · 그 밖은 서버 시각 뒤 파티션뿐'으로 단언한다(상한이 없어 미래 빈 파티션을 읽는 것은 받아들임).
③ 기간 경계 기준 시간대는 Asia/Seoul 상수 한 곳(설정값 분리는 후속). 미래 시각 행은 숨기지 않는다.

구현자 요약: 커서 = {at, id, f}. at 연 0001 ~ 9999 실제 시각만, id 1 이상 bigint 최댓값 이하 문자열, f = 기간 · 종류 · 정규화 검색 단어의 sha256 앞 16자 — 요청 필터와 다르면 400 field cursor. 기간 하한 = KST (오늘 − N일) 0시, 상한 없음. search-norm.ts 한 곳이 JS 정규화와 SQL 조각 translate(lower(translate(normalize(칸, NFC), 표)), 공백, '')을 같은 표로 만듦(JS ↔ PostgreSQL 13개 표본 대조). 목록 id ::text. q의 NUL만 400, 공백 제어 문자는 단어 구분. 단위 29 · 통합 24 · ci 0 · G1 807 통과.
구현자가 남긴 것(다시 올리지 않아도 됨): 검색이 칸마다 normalize · translate · lower를 계산해 인덱스를 못 탐(표현식 인덱스는 계약 후속) · JS toLowerCase ↔ PG lower의 그리스 끝 시그마 · 터키어 İ 차이 · 시간대 설정값 분리 · 공용 Cursor · Limit 매개변수 정의 · 가드 소문자 오류 코드(F-138).

중점:
1. 5건이 실제로 고쳐졌는가 — 특히 감리(audOnly)가 위조 커서 · 다른 필터 커서 · q · kind로 범위 밖 기록의 존재 · 수(counts 포함)를 알아낼 수 없는가, 지문 f가 정규화 전 검색어 차이(전각 · NFD)로 같은 검색을 다른 지문으로 만들어 정상 이어 받기를 깨지 않는가.
2. 경계: KST 0시 계산이 서버 시간대 · 여름 시간과 무관한가 · counts(inPeriod · matched · older)가 목록과 같은 조건(하한 · 정규화 · 범위)인가 · all에서 older = 0.
3. 정규화: SQL 조각이 칸 값을 매개변수 없이 문자열로 이어 붙이지 않는가(주입 경로 0) · LIKE 이스케이프가 정규화 뒤 값에 적용되는가 · JS와 SQL 표가 정말 한 곳에서 오는가.
4. 시험이 실제로 단언하는가(RED가 옛 코드에서 의도한 이유로 실패했다는 보고가 시험 내용과 맞는가) · 새 결함 · 범위 밖 파일 없음 · 생성물 2개(openapi.json · types.gen.ts)는 api:export → api:generate 결과와 같은가 · G1 요약(20261203-1222_T-P1-06_수정1.*)에 비밀 값 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:integration · 서버 실행. 읽기 · git diff · git show · `npx vitest run apps/api/test/audit`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP106-, 06부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
