# T-P6-G6B3 리뷰 · 판정

- 처음(opus-5-5 medium, t-p3-103 — 354fb0db · 3d18a97a · 5258da87 · c3e97820): ① 5(F-1045 · 1067 · 1142 · 1148 · 1173-02) · ② 1(F-1173 04 · 05 — ModelPage · refs) · ③ 2(F-1137 → T-P6-G6B6, F-1160 일부 → D-198 예정).
- 리뷰 1(Sol medium): 치명 0 · 높음 2(TP6G6B3-01 focus 키가 focus 없는 주소에서 안 비워짐 · 02 F-1148 로그아웃이 조회 뒤 커밋되는 순서 미검증) · 중간 2 → F-1908 · F-1909.
- 판정: 수정 1(opus medium, t-p3-103) — 01 · 02.
- 수정 1(opus medium — e4fd7322 RED · c7eda6af, 9e29a6a6 RED · c0dd5377): 01 focus 없는 주소면 처리 키 비움(model-p3-042-page 12/12) · 02 refSources 조회 뒤 적용 전 sessionGone() DB 재확인(p3-041 17/17). → 재리뷰 1(Sol).
- 재리뷰 1(Sol medium): 치명 0 · 높음 0 · 01 · 02 고쳐짐 · 중간 2(→ F-1912 · F-1913) — **통과**.
