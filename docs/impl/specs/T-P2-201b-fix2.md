# T-P2-201b 수정 2 (재리뷰 1 판정, 2026-12-07)

> 모델: Opus 5.5 · medium. worktree t-p2-201b, 기준 59f79f3. 01 · 02 · 04는 해결됨. 수정 1이 만든 회귀 1건만 고친다.

## 고칠 것
- **[TP2201b-R1-01 높음 · 회귀]** 변경 내역 검색(packages/db/src/dict-changes.ts:74)이 검색어만 정규화(NFC · 전각 → 반각 · 소문자)하고 비교 칸은 그대로 비교한다. 처리자 이름이 `ＡＢＣ`처럼 전각으로 저장된 행은 이제 `ＡＢＣ`로도 `abc`로도 못 찾는다.
  - 목업(app.js:3870 normQ)처럼 **비교 칸에도 같은 정규화**를 적용한다(SQL에서 normalize(.., NFC) · translate로 전각 영숫자 · 전각 공백 → 반각 · lower, 또는 같은 결과를 내는 방식). 칸의 공백 지운 값 비교도 정규화 뒤에.
  - DB 통합 시험: 전각으로 저장된 처리자 이름(또는 표시 이름)을 전각 입력 · 반각 입력 둘 다로 찾는다.

## 고치지 않음
- 재리뷰 후속 후보(기존 중복 검사에서 충돌 확인과 문서 선택의 항목 종류 조건이 다름) → F-362, 202b에서 서버 조립 때 확인.

## 검사(G1)
`npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/db packages/rules` · `npm run test:integration`. 통과 · 실패 · 건너뜀 수 · RED → GREEN. 커밋 후 worker_done.
