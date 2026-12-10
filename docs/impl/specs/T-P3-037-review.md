역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-037.md, 결정 D-091(단언 약화 금지) · D-094 6, followups F-721 · F-923 · F-924 · F-929 · F-930 · F-931 · F-933
작업: T-P3-037 리뷰 — 브랜치 Jake0415/t-p3-037(끝 커밋 229407b3). 볼 범위: `git diff main...Jake0415/t-p3-037`. worktree t-p3-037.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- 각 F 행이 요구한 대로 단언이 **정확해졌는지**(약화 · 범위 축소 없음), 태그가 맞는지.
- F-721 fixme 해제 시험이 실제로 서버 409(SESSION_ACTOR_MISMATCH) · 쓰기 안 됨 · 첫 화면 · 바뀐 계정 안내를 확인하는지.
- F-929 collabFake가 실제 apps/collab(doc-ctl.ts 97 · 660 ~ 665 MAX_BATCH · server.ts 502 enqueueAck)과 같게 동작하는지 — 가짜를 바꿔 다른 시험이 거짓 통과하지 않는지.
- F-930: 지시서 범위 목록 밖 파일(apps/web/test/model-confirm-wire.test.ts)을 고쳤다 — 시험 코드이고 F-930 대상이 거기 있다고 함, 타당한지만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3037-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
