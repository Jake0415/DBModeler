역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-103b-fix1.md
작업: T-P2-103b 재리뷰 1 — 범위 `0d158f5...235bfbc`(worktree t-p2-103b, DictionaryPage.tsx · dict-page.test.ts)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2103b-01: 바깥 닫기가 document click(목업 dictionary.html:770)으로 옮겨졌는지, 바깥 컨트롤 포커스 유지 · 본문/메뉴에 남으면 [저장한 검색]으로 복귀, 메뉴 안 클릭은 닫지 않음, Tab→Enter 활성화 시 닫힘. realClick 도우미가 실제 이벤트 순서를 흉내 내는지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103b-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
