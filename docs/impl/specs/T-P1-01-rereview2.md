역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-01 재리뷰 2 — 수정 2(통합 시험 예상된 실패 = 실패) 확인
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 2 지시서(origin/main의 docs/impl/specs/T-P1-01-fix2.md — `git show origin/main:docs/impl/specs/T-P1-01-fix2.md`) · docs/impl/03-test-plan.md §0-2
검토 대상: worktree t-p1-01(브랜치 Jake0415/t-p1-01) · 범위 0ba787a..77ab6f6(직전 검토 SHA 0ba787a)
바뀐 파일: scripts/integration-verdict.mjs · scripts/test/integration-verdict.test.ts · docs/impl/test-runs/20261202-1645_T-P1-01_수정2.json · .md
명령: `git diff 0ba787a..77ab6f6`
추적 ID: 없음 — 도구 작업

앞 회차 지적: [TP101-04] 높음 — it.fails 예상된 실패를 통과로 셈. 구현자: collectRun이 TestCase.options.fails를 모으고 judgeIntegrationRun이 passed + fails를 예상된 실패로 세어 실패 판정, fails 표시가 뜻밖에 통과(failed)도 실패. 실제 vitest에서 describe 단위 fails가 시험마다 options.fails로 내려오는 것 확인 보고. [TP101-01 남은 부분] → F-087 · [TP101-02] → F-082 · [TP101-03] 기각(다시 보지 않음).

볼 것: ① [TP101-04] 해결 여부 ② 고친 부분의 새 문제(거짓 실패 포함) ③ 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:integration 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP101-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
