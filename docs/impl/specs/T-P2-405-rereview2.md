역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-405-fix2.md
작업: T-P2-405 재리뷰 2 — 범위 `325c597...6a81a4f`(worktree t-p2-405). 속도 규칙 1: TP2405-R1-01 · 02가 고쳐졌는지 + 고친 부분(R1-03 해시 시험 포함)만. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 '참고'.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- R1-01: 설정 페이지 수준 useBlocker · beforeunload가 시스템 초안 · 사용자 탭 미저장을 하나로 다루는지, 어느 탭에서 떠나도 확인 창, 임시 비밀번호 창 동안 숨김 유지, 저장 뒤에는 막지 않음.
- R1-02: settleDraft가 저장 성공 때 제출한 초안만 시스템 코드 기준으로 지우고 요청 중 추가 편집은 남기는지, 실패 때는 초안을 남기는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만.
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2405-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송
