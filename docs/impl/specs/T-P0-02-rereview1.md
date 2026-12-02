역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P0-02 재리뷰 1 — 수정 1(TP002-01) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P0-02-fix1.md · 원래 지시서 docs/impl/specs/T-P0-02.md 할 일 1 · docs/impl/03-test-plan.md §0-5 · §8
검토 대상: worktree t-p0-02(브랜치 Jake0415/t-p0-02) · 범위 6a17f93..c710eed(직전 검토 SHA 6a17f93)
바뀐 파일: scripts/trace-lib.mjs · scripts/test/trace-lib.test.ts
명령: `git diff 6a17f93..c710eed -- scripts`
추적 ID: 없음 — 도구 작업

앞 회차 지적:
- [TP002-01] 높음 · scripts/trace-lib.mjs:42 — git 목록 조회 실패 시 조용한 폴더 순회 → 무시 파일이 든 지문. 구현자 처리: 순회를 없애고 .git 없는 폴더 · git 실패(종료 코드 ≠ 0 · ENOENT)면 명령 · 종료 코드 · stderr 앞 300자를 담은 오류를 던짐. 시험 fixture는 git init으로 정상 경로를 탐. requirements.json 지문은 6a17f93과 같음(f8e94ee08aff…).

볼 것: ① TP002-01이 해결됐는가 ② 고친 부분에서 새 문제(정상 경로 회귀 · worktree의 .git 파일 처리 · 상위 폴더 저장소를 잘못 집는 경로 · 오류 메시지의 비밀 값 노출)가 있는가. 새 중간 · 낮음은 ‘후속’ 표시. 그 밖의 부분은 다시 보지 않는다.
금지: 파일 수정 · 커밋 · trace:extract · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
