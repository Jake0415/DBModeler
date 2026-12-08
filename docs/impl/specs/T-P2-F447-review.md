역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-F447.md
작업: T-P2-F447 리뷰 — 범위 `132a259...caf6d25`(worktree t-p2-f447, 브랜치 Jake0415/t-p2-f447). 불안정 시험 수정. 시험만 바꿨다: 동기 주소 · 포커스 단언 56곳을 waitFor 안으로 옮기고, render.tsx에 asyncUtilTimeout 3000을 넣었다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 기대값이 바뀌거나 약해진 단언이 없는지(긍정형만 옮겼는지, 부정형 .not을 waitFor에 넣어 바로 통과하는 곳이 없는지).
- waitFor 안의 단언이 다른 부수 효과(클릭 · 입력)를 되풀이하지 않는지.
- asyncUtilTimeout 3000이 시험 한도(5초)와 충돌하거나 진짜 결함을 가릴 위험이 있는지.
- 원인 판단(React Router 전환 지연 → 시험 타이밍 의존, 제품 결함 아님)이 코드와 맞는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2F447-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
