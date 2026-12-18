# T-P6-G6B8 리뷰 · 판정

- 처음(opus medium, t-p3-107 — 5f8bec02 RED · 579ccbbb GREEN): F-1125 judge-store fold 글자 하나씩(ς → σ) + DB ~* 단어 정규식 [σςΣ]. 단위 packages/db 263 통과 · 통합 judge 28 통과 · 바꾼 줄 커버리지 100%. typecheck 때 F-1902 접합 4개 잠시 뗌(복구).
- 리뷰 1(Sol medium) 진행.
- 리뷰 1(Sol medium): 치명 0 · 높음 1(TP6G6B8-01 locale C DB에서 ~*가 그리스 대소문자를 못 접어 두 경로 모두 놓침) · 낮음 1(02 시험 제목 [F-1125] 형식). 판정: 수정 1(opus medium, t-p3-107) — 01 · 02.
- 수정 1(opus medium — 2e0c615c RED · d800e5db RED 보정 · 6f34ad82): 01 wordRe 글자마다 접기 변형 묶음(BMP 표, ASCII 포함 한 규칙) · 통합에 locale C DB를 만들어 같은 결과 집합 단언(RED 재현 [G0, G3, G6]) · 02 제목 [F-1125]. packages/db 264 · 통합 judge 29 통과. ß ↔ ss는 범위 밖(기존과 같음). 재리뷰 1(Sol medium) 진행.
- 재리뷰 1(Sol medium): 치명 0 · 높음 0 · 중간 2(RR1-01 BMP 밖 글자 한 방향 → F-1919 · RR1-02 큰 사전 경로 단어별 정규식 반복 생성 · 패턴 크기 → F-1920) — 통과. 01 · 02 고쳐짐. 병합.
