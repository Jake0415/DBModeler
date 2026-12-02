역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P0-01 리뷰 — trace:test가 러너 종료 코드 ≠ 0이면 실패 · meta에 러너별 결과
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/03-test-plan.md §0-2 · §0-8 · §2 G6 ⑤ · §8 첫 줄 · docs/impl/01-task-list.md T-P0-01 행 · 지시서 docs/impl/specs/T-P0-01.md
검토 대상: worktree t-p0-01(브랜치 Jake0415/t-p0-01) · 범위 fbc2f7a..0240b80
바뀐 파일: scripts/trace-runner.mjs(새) · scripts/trace-test.mjs · scripts/trace-check.mjs · scripts/test/trace-test.test.ts(새) · vitest.config.ts
명령: `git diff fbc2f7a..0240b80 -- scripts vitest.config.ts`
추적 ID: 없음 — 도구 작업

중점:
1. 러너 종료 코드 ≠ 0 · -1 · null · 결과 파일 없음이 모두 trace:test 실패(종료 코드 ≠ 0)가 되는가. meta.json을 다 쓴 뒤에 종료 코드를 정하는가(state=done 기록 순서).
2. trace:check end 관문이 meta의 러너 실패를 실패로 보는가. 예전 meta(runnersOk 없음) · runners 없음 처리. start 관문은 바뀌지 않았는가.
3. Playwright 설정이 없을 때(지금) 오탐 실패가 없는가. Playwright 설정이 생긴 뒤(T-P1-11) playwright 러너 실패 · 결과 없음이 잡히는가.
4. 시험이 허용 · 거부 · 경계 사례를 실제로 확인하는가(태그만 · 빈 단정 금지). trace-test.mjs 본문 줄 커버리지 0%(프로세스를 띄우는 최상위 스크립트) — 판정 로직이 모두 trace-runner.mjs로 옮겨졌는지, 남은 본문에 시험 안 된 판정이 있는지.
5. 범위: 지시서 범위 밖 파일 변경 없음 · vitest.config.ts include 줄이 지시서 문자열과 정확히 같은가.
6. 구현자 보고(조정자 확인): npm test 67 통과 · 실패 0, trace-runner.mjs 줄 100%, 직접 확인 — 임시 실패 시험에서 trace:test exit 1 · runnersOk:false · end 관문 실패. npm run build는 worktree 환경 문제(apps/api/node_modules 미공유)로 실패했다가 조정자가 접합을 만든 뒤 exit 0.

금지: 파일 수정 · 커밋 · 시험 결과 폴더 만들기(trace:test 실행 금지 — 읽기 전용). 읽기 · git diff · git show · `npx vitest run scripts/test`(쓰기 없이 가능할 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
결과 대기(조정자): check --wait 30분, 완료 메일이 없으면 worker-read로 확정.
Placement: this machine (local), the user named it.
