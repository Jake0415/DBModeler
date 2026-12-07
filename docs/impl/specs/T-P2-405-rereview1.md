역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-405-fix1.md
작업: T-P2-405 재리뷰 1 — 범위 `c1d269c...325c597`(worktree t-p2-405, origin/main 병합분은 제외하고 apps/web 변경만). 속도 규칙 1: 이전 지적 TP2405-01 ~ 05가 고쳐졌는지 + 고친 부분(F-320 safeDecode 포함)만 본다. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 '참고(followups)'.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 01: 비교 기준 · rev 한 스냅샷, 409 뒤 재조회로 기준 갱신 · 사용자가 고친 칸만 유지 · 바뀐 칸만 전송 — 남의 변경이 보존되는지.
- 02: system 없는 ?area=&act=edit에서 areasGet으로 소속 시스템을 찾아 권한 판정 뒤 한 번 처리, 못 찾으면 area · act만 지움.
- 03: 해시 우선 · #system 별칭 · ?tab= 처리, 탭 클릭이 활성 탭 · 주소를 함께 바꿈.
- 04: 시스템별 편집값 drafts 보존, 떠날 때 확인 창, beforeunload — 저장 뒤 drafts가 비워지는지, 확인 창이 저장된 상태에서 뜨지 않는지.
- 05: 전용 클래스 .area-hl, 다른 .hl 규칙과 안 겹침.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만.
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2405-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
