역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-302c.md
작업: T-P2-302c 리뷰 — 범위 `33b05d9..f69ab9b` 중 브랜치 커밋만(`git log main..HEAD`, worktree t-p2-302c). BE L1 작은 결함 수정.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 새 영역 설명이 목업 docs/ux/mockups/import-excel.html:633 `엑셀 ‘${FILE}’에서 가져옴`과 같은지(따옴표 ‘ ’), 파일 이름 출처가 올린 원래 파일 이름인지(경로 · 서버 저장 이름이 새지 않는지), 1000자 자르기가 글자(코드포인트) 단위로 안전한지, 감사 after.description과 같은지.
- 통합 · 단위 시험이 실제로 그 값을 단언하는지.
금지: 파일 수정 · 커밋 · npm install · 시험 실행 · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2302c-). 보고 전송.
