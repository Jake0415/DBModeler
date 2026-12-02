역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P0-02 리뷰 — 추적 입력 지문에 목업 파일(docs/ux/mockups/**) 포함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/03-test-plan.md §0-5 · §8 둘째 줄 · docs/impl/00-orchestration-plan.md §15 · docs/impl/01-task-list.md T-P0-02 행 · 지시서 docs/impl/specs/T-P0-02.md
검토 대상: worktree t-p0-02(브랜치 Jake0415/t-p0-02) · 범위 fbc2f7a..6a17f93
바뀐 파일: scripts/trace-lib.mjs · scripts/test/trace-lib.test.ts(새) · vitest.config.ts · docs/impl/trace/requirements.json(inputsHash 한 줄)
명령: `git diff fbc2f7a..6a17f93 -- scripts vitest.config.ts docs/impl/trace/requirements.json`
추적 ID: 없음 — 도구 작업

중점:
1. 목업 폴더 전체(하위 폴더 포함)가 지문에 들어가는가. 목록 = `git ls-files -co --exclude-standard`(git 무시 파일 제외 · 커밋 전 새 파일 포함) — trace-extract · trace-check · trace-test가 같은 지문을 얻는가. Windows 경로 구분자 · 정렬 순서가 환경과 무관하게 고정되는가.
2. 글 파일 CRLF→LF · 이진 파일 바이트 그대로 — 확장자 목록 판단이 맞는가, 이진을 utf8로 읽어 깨뜨리는 곳이 없는가.
3. git이 없거나 실패할 때의 대체 경로(폴더 순회)가 조용히 다른 지문을 만들어 관문을 거짓 통과/실패시키지 않는가(위험이면 심각도와 근거).
4. 기존 함수(inputFiles · inputsHash · taskIds · decisionStatus · rd)에 기준 폴더 인자를 붙인 것 — 인자 없는 기존 호출의 동작이 같은가(trace-extract · trace-check · trace-test 호출처).
5. requirements.json은 inputsHash 한 줄만 바뀌었는가(행 수 2821 그대로).
6. 시험이 허용 · 거부 · 경계 사례를 실제로 확인하는가(빈 단정 금지). vitest.config.ts include 줄이 지시서 문자열과 정확히 같은가. 범위 밖 파일 변경 없음.
7. 구현자 보고(조정자 확인): npm test 64 통과 · 실패 0 · trace-lib.mjs 줄 100% · 목업 공백 한 칸 → start 관문 ‘추적표가 오래됨’ 실패 → 되돌리면 통과 · build는 조정자 환경 수정 뒤 exit 0.

금지: 파일 수정 · 커밋 · trace:extract · trace:test 실행(쓰기). 읽기 · git diff · git show · `npx vitest run scripts/test`(쓰기 없이 가능할 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
결과 대기(조정자): check --wait 30분, 완료 메일이 없으면 worker-read로 확정.
Placement: this machine (local), the user named it.
