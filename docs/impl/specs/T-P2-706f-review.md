역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-706f.md, 시나리오 보고 docs/impl/reviews/T-P2-706-worker-report.md(결함 1 · 2)
작업: T-P2-706f 리뷰 — 범위 `045b0c3...696ab9d`(worktree t-p2-706f, 브랜치 Jake0415/t-p2-706f). FE L1: 연결 끊김 띠 문구(BH-model-129) · 이동 뒤 토스트 [복구 사본 보기](BH-model-503).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 띠 문구가 목업 model.html 107줄 · BH-model-129와 같은지, ‘이 화면에만’ 분기(미저장 편집 보관 실패)만 남았는지(model.html 382 keptMsg).
- Toast 앱 안 경로 단추(go: {label, to}): 외부 · 프로토콜 상대 주소(//) · javascript: 등이 들어갈 수 없는지, 키보드 · 초점 · 접근성, 다른 토스트 동작 회귀.
- 시험 강도.
- 조정자 결정(지적하지 않음): [버리고 이동] 감사는 D-067로 P3.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2706f-). 보고는 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
