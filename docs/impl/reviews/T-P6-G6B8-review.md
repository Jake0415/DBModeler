# T-P6-G6B8 리뷰 · 판정

- 처음(opus medium, t-p3-107 — 5f8bec02 RED · 579ccbbb GREEN): F-1125 judge-store fold 글자 하나씩(ς → σ) + DB ~* 단어 정규식 [σςΣ]. 단위 packages/db 263 통과 · 통합 judge 28 통과 · 바꾼 줄 커버리지 100%. typecheck 때 F-1902 접합 4개 잠시 뗌(복구).
- 리뷰 1(Sol medium) 진행.
- 리뷰 1(Sol medium): 치명 0 · 높음 1(TP6G6B8-01 locale C DB에서 ~*가 그리스 대소문자를 못 접어 두 경로 모두 놓침) · 낮음 1(02 시험 제목 [F-1125] 형식). 판정: 수정 1(opus medium, t-p3-107) — 01 · 02.
