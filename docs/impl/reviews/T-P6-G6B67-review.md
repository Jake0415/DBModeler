# T-P6-G6B6 · G6B7 리뷰 · 판정

- G6B6 처음(opus medium, t-p3-107 — e29f169b RED · 3384efb7): F-1137 syncSig · generators 변경 이력 기본값 a.defaultValue 우선. vitest packages/rules · apps/worker 1779 통과.
- G6B7 처음(opus medium, G6B6 위 — be2e9bdd RED · 27f2c880): F-1140 rowDomainName 기존 ',' · '_' 이름 보존 · F-1907 table-def 기본값. 1781 통과. table-def.ts 파일 커버리지 23%(바꾼 줄은 단위 시험이 덮음 — DB 부분은 통합 몫).
- 리뷰 1(Sol medium, B6 + B7 함께): 치명 0 · 높음 1(TP6G6B67-01 묶음 안 중복 검사 키가 보존 이름과 다름) · 중간 1(→ F-1911).
- 판정: 수정 1(opus medium, t-p3-107) — 01.
- 수정 1(opus medium — 9a1e0899 RED · e54b7107): 01 worker · api 중복 검사 키를 rowDomainName 규칙으로(복제 — export 안 됨) · 02 changeLogSheets 변경 비교에서 defaultValue 있으면 extra def 제외. 시험 데이터 TP3114-02 '금액N15.2'로(자진 보고). vitest 101 통과, typecheck TS2883(F-1902 환경). → 재리뷰 1(Sol).
- 재리뷰 1(Sol medium): 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과(01 · 02 고쳐짐, TP3114-02 단언 유지 확인). 산출물 시험 17개는 리뷰어 환경 임시 폴더 권한으로 본문 미실행 — G4 · G6에서 확인. 병합.
