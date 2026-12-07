역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-201b-fix2.md
작업: T-P2-201b 재리뷰 2 — 범위 `59f79f3...b1af3f5`(worktree t-p2-201b)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2201b-R1-01: listDictChanges 비교 칸마다 lower(translate(normalize(칸, NFC), 전각 → 반각 · 전각 공백))을 적용한 뒤 like 비교, 공백 지운 값 비교도 정규화 뒤 — 검색어 쪽 changeSearchNorm · 목업 normQ와 같은 규칙인지, SQL 바인딩 · like 특수문자(% _) 처리, 통합 시험.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2201b-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
