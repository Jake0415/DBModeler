역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P0-03 재리뷰 1 — 수정 1(TP003-01 · TP003-02) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P0-03-fix1.md(조정자 판정 포함) · 원래 지시서 docs/impl/specs/T-P0-03.md · docs/impl/03-test-plan.md §0-2 · §0-7 · §2 G6 ⑥
검토 대상: worktree t-p0-03(브랜치 Jake0415/t-p0-03) · 범위 e8b3e8e..e7edb0d(직전 검토 SHA e8b3e8e)
바뀐 파일: scripts/trace-lib.mjs · scripts/trace-check.mjs · scripts/test/trace-check.test.ts
명령: `git diff e8b3e8e..e7edb0d -- scripts`
추적 ID: 없음 — 도구 작업

앞 회차 지적:
- [TP003-01] 높음 — 동적 제목 it.fails 놓침. 구현자: vitest 5 JSON에는 fails 표시가 없음을 확인 → trace-lib testDecls(주석 · 문자열 · 템플릿 · 정규식 내용을 가린 사본에서 it/test 사슬 수집, 줄 번호 포함) · scanTestFiles(CLI의 유일한 수집 경로)로 제목을 정적으로 알 수 없는 .fails/.fail 선언을 ‘제목 확인 불가’로 end 실패. 실제 수집 경로 회귀 시험 · 직접 확인(임시 동적 it.fails → end P1 실패).
- [TP003-02] 높음 — 근거 없는 제외 판정 함수 ↔ CLI 불일치. 조정자 판정: exempt-no-decision은 어느 단계든 start · end 실패, 범위 판정은 exempt-pending만. 구현자: gateVerdict(rows, {gate, phase}) 한 함수로 모으고 CLI는 그 결과만 사용, CLI의 사본 규칙 삭제.
- [TP003-03] 중간(후속 F-068) — 고치지 않음.

볼 것: ① 두 지적 해결 여부 ② 고친 부분의 새 문제 — 특히 새 어휘 분석기(testDecls)가 **진짜 선언을 놓쳐 거짓 통과**를 만드는 경로(별칭 import, 정규식 판별 오류, 템플릿 제목 처리, 줄바꿈 · 주석 안의 선언), 예전 정규식에서 바뀐 수집 동작(문자열 속 it/test · re.test 호출 제외)이 행 태그 집계(nonPassingTags)에 영향을 주는지, gateVerdict가 이전 CLI 행 판정과 같은지(구현자 보고: CLI 행 판정 결과 자체는 이전과 같음) · start 관문 동작 유지. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · trace:test · trace:check --report 실행. 읽기 · git diff · git show · `npx vitest run scripts/test/trace-check.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
