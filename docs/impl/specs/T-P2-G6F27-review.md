역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F27.md, followups F-755(docs/impl/followups.md), 결정 D-084 · D-070
작업: T-P2-G6F27 리뷰 — `git diff main...Jake0415/t-p2-g6f27`(커밋 1df12095까지). worktree t-p2-g6f27.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(시험 도구 작업 — 시험이 목업 · 결정을 바르게 단언하는지)
- 행마다 적은 목업 근거 줄(app.js · model.html · model.css)이 실제로 그 기대를 말하는지. 기대를 약하게 한 곳(단언 삭제 · 느슨한 정규식 · 빈 목록 통과)이 있는지 — 특히 514 ‘빈 목록’ 통과, 413 줄바꿈 `\s*`, S-07 화면 · 카탈로그 · 403 세 겹 단언.
- 흐린 항목 dispatchEvent 단언(406 · 108b)이 ‘반응 없음’을 실제로 확인하는지(아무것도 안 해도 통과하는 시험이 아닌지).
- 준비 도우미(ensureDeleted · makeEntityTerm · screenMoved · SC-31 · login-018 준비)가 DB 직접 insert 없이 API로만 준비하는지, 다른 시험과 이름 · 상태가 섞이지 않는지.
- 194: 작업자가 목업 syncUk(model.html 2935) pkOnly 결함 의심을 보고 — 시험 기대가 목업 결함에 기대는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F27-, 파일:줄 · 문제 · 근거 · 제안. 40줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
