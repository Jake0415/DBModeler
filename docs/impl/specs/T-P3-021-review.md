역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-021.md, 결정 D-091(단언 약화 금지) · D-092, followups F-403 · 404 · 405 · 512 · 513 · 514 · 522 · 605 · 818 · 822 · 824
작업: T-P3-021 리뷰 — 브랜치 Jake0415/t-p3-021(끝 커밋 24732e49). 볼 범위: `git diff main...Jake0415/t-p3-021`. worktree t-p3-021.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **단언 약화 금지(D-091)**: F-514(툴팁 정확 단언 → 관찰 note)가 정당한지 — 관찰로 바꾼 근거(목업 · 제품 불안정 원인)가 주석에 있고, 흐름 단언은 남았는지. F-513 ‘대조 판정’ 시험 삭제 뒤 gap()이 expect.soft로 각 시험에서 실제로 실패하는지(빠짐 없이). F-818 정규식이 너무 넓지 않은지. F-605 진입 경로 변경이 원래 BH 의도(가져오기 → 표준 맞추기)를 그대로 보는지.
- **정리 · 순서**: F-403 removeMarked 제거 뒤 다른 시험 파일에 자료가 새지 않는지(resetScenarioBeforeAll 종료 정리 범위). F-512 afterAll 선언 순서 의존이 Playwright 동작으로 맞는지, worker 종료 실패 때 restoreSeed가 막히지 않는지.
- **대기**: F-404 Promise.race(응답 ‖ 경고 문구)가 둘 다 안 올 때 실패하는지(조용히 통과 없음). F-822 · F-824 전체 경과 제한이 실패를 숨기지 않는지. F-824 DOM 기준 100 → 48(23 §6 #3 ‘약 40개’ · 실측 41 + 20%) 근거가 맞는지.
- **범위**: 바꾼 7 파일만인지, 제품 코드 · 다른 동시 작업 파일(027 · 023 · 025 몫)을 건드리지 않았는지. DB 직접 insert를 늘리지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3021-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
