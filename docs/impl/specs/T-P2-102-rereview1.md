역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-102-fix1.md
작업: T-P2-102 재리뷰 1 — 범위 `ae28304...0ffb3cb`(worktree t-p2-102). 속도 규칙 1: 이전 지적 TP2102-01 · 02가 고쳐졌는지 + 고친 부분만. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 '참고(followups)'.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 01: 금칙어 순위가 목업 match1 필드 차례(이름 → 약어 → 영문 · 설명 → 이음동의어 → 금칙어)와 실제로 맞은 조건(붙여 쓴 말 또는 첫 단어) 기준인지, 여러 단어 · 필드 우선 시험이 의미 있는지.
- 02: 빈 검색 정렬 · cursor 키 (name, id, kind), cursor id 칸 '종류:id' 인코딩 · 해독(위변조 · 모르는 종류 400), 색인 순 (name, id) 창에 '표 수 − 1'건 여유를 두고 잘라 kind로 재정렬하는 방식이 쪽 경계에서 빠짐 · 겹침이 없는지(같은 (name, id) 묶음이 표 수를 넘지 않는다는 전제가 맞는지), OFFSET 쪽.
- 조각 설명 문구 · 생성물 변경이 설명만인지(모양 변경 없음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만.
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2102-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
