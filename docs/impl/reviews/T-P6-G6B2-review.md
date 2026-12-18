# T-P6-G6B2 리뷰 · 판정

- 처음(opus medium, t-p3-102 — cb933d93 · a4209531 · 3f9c2e7f · 038ba52c · 1d4fc5e5): ① 5(F-743 · 745 · 783 · 950 · 987 일부) · ② 2(F-457 시험 · F-720 dict-grid 판별) · ③ F-1837(프로토콜) · F-987 남은 타입 → D-198.
- 리뷰 1(Sol medium): 치명 0 · 높음 1(TP6G6B2-01 F-783 PH-R04 aria-invalid · 포커스 없음 — ① 판정 불가) · 중간 1(02 F-987 tmod 건수 단언 — 수정 1에 포함).
- 판정: 수정 1(opus medium, t-p3-102) — 01 · 02.
- 수정 1(opus medium — fab065a7 RED · 7da34a7b GREEN): 01 DefInput 분리 · 실패 시 복원 + aria-invalid + 포커스 복귀 · 성공 시 해제(단위 3 · E2E PH-R04 통과) · 02 excel-import-p3 [F-987] tmod 건수 · 행 상태(25 통과 · 230행 #map-ok 단독 재실행 통과 = 불안정). AttrTab.tsx 파일 커버리지 7.7%(E2E 전용 화면 — 새 부분은 단위로 지나감). 재리뷰 1(Sol medium) 진행.
- 재리뷰 1(Sol medium): 치명 0 · 높음 0 · 중간 2(RR1-01 값 안 바뀐 blur에도 검사 → F-1917 · RR1-02 편집 가드 차단 때 오류 표시 해제 → F-1918) — 통과. 01 · 02 고쳐짐. 병합.
