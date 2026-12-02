역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P0-03 재리뷰 2 — 수정 2(예상된 실패를 실행 사실로 판정) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 2 지시서 docs/impl/specs/T-P0-03-fix2.md(조정자 방향 — 실행 리포터) · 수정 1 지시서 · 원래 지시서 · docs/impl/03-test-plan.md §0-2 · §0-8 · §2 G6 ⑤
검토 대상: worktree t-p0-03(브랜치 Jake0415/t-p0-03) · 범위 e7edb0d..9de548b(직전 검토 SHA e7edb0d). 59b62ba는 main(14cf645) 병합 커밋 — 그 안의 main 변경(T-P0-05 · T-P0-06)은 이미 리뷰됨, 보지 않는다.
바뀐 파일(이 작업분): scripts/vitest-task-reporter.mjs(새) · scripts/trace-lib.mjs · scripts/trace-check.mjs · scripts/trace-test.mjs · scripts/test/trace-check.test.ts · scripts/test/vitest-task-reporter.test.ts(새) · docs/impl/test-runs/20261202-1600_T-P0-03_수정2.json · .md
명령: `git diff 59b62ba..9de548b -- scripts docs/impl/test-runs` (병합 뒤 이 작업분만) · 필요하면 `git diff e7edb0d..59b62ba --stat`로 병합분 확인
추적 ID: 없음 — 도구 작업

앞 회차 지적: [TP003-01] 미해결 · [TP003-04] 별칭 import · [TP003-05] 같은 줄 나눗셈을 정규식으로 오인 · [TP003-06] 보간 ID를 태그로 오인 — 모두 정적 어휘 분석의 거짓 통과. [TP003-02] 해결됨(다시 보지 않음). [TP003-03] 후속 F-068(구현자: 이번에 위치 키로 풀렸다고 보고 — 확인).
구현자 처리: vitest 사용자 리포터(onTestRunEnd · testModule.children.allTests() · TestCase.options.fails · location, CLI `--includeTaskLocation`)가 실행 폴더에 vitest-tasks.json을 남기고, trace-check end 관문이 그 실행 사실로 판정. 기록 없음 · 읽을 수 없음 · version 다름 · vitest.json과 파일별 시험 수 다름 = end 실패. 정적 수집은 실행 사실 없는 파일의 보조로만. **조정자가 받아들인 새 규칙**: 시험 파일인데 최근 실행에 결과가 없으면 end 실패(‘실행 사실 없음’ — 시험 계획 §0-2).

볼 것: ① 네 지적 해결 여부와 F-068 해결 여부 ② 새 문제 — 리포터 결과와 vitest.json을 맞추는 방식이 거짓 통과 · 거짓 실패를 만드는지(파일 경로 정규화 · 같은 제목 · only 모드 · 불러오기 실패 파일 · 중단(interrupted)), ‘실행 사실 없음’ 규칙이 시험이 아닌 파일(fixture · 도우미)이나 Playwright 대상(e2e/)을 잘못 잡는지, 리포터 오류가 vitest 종료 코드 · T-P0-01 러너 판정 · T-P0-05 Allure 연결을 흐리는지, 일반 `npm test`에 영향이 없는지, start 관문 동작 유지 ③ 커밋된 G1 요약(20261202-1600_*)에 비밀 값 · 사용자 이름 · 홈 경로 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · trace:test · trace:check --report · test:record 실행. 읽기 · git diff · git show · `npx vitest run scripts/test/trace-check.test.ts scripts/test/vitest-task-reporter.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
