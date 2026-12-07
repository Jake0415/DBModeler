# T-P2-201b 수정 1 (Sol 리뷰 72ad93c 판정, 2026-12-07)

> 모델: Opus 5.5 · medium. 같은 worktree(t-p2-201b)에서 고치고 새 커밋으로 제출한다. 공용 패키지 작업 — 범위는 아래 4건만.

## 고칠 것(막는 실패)
1. **[TP2201b-01 치명] 못 보는 문서 번호 노출.** 미리 검사(checkItems) 결과 문구 · 필드에 신청자가 열람할 수 없는 진행 중 문서의 신청번호가 나오지 않게 한다.
   - 충돌 판정(막힘)은 그대로 둔다. 문서 번호는 `canUserSeeDoc`(202 `pendingForItem`과 같은 기준 — 못 보면 `visible:false · docId:null`)을 통과한 문서만 넣는다. 못 보는 문서는 일반 문구(‘다른 신청이 진행 중입니다’).
   - 계약 조각(`dict-changes.openapi.json`) 응답 스키마 설명과 예시도 같은 규칙으로 고친다. 문서 정보에서 파생된 다른 검사 결과(신청자 · 단계 등)도 같은 기준.
   - 단위 시험: 보이는 문서 / 못 보는 문서 두 경우.
2. **[TP2201b-02 높음] 변경 내역 페이지 방식.** 목업(dict-history.html)이 페이지 번호 방식이라 `page`를 유지한다(조정자 판정). 대신 계약에 예외를 명시한다: operation 설명에 ‘05-api-contract §1 커서 규칙의 예외 — 목업 페이지 번호 · 최대 page×limit 10,000건, 넘으면 VALIDATION_FORMAT(또는 기간 필터로 좁히라는 안내)’을 적고, 그 상한을 구현 · 시험에 반영한다. 커서 추가는 P6(followups).
3. **[TP2201b-03 높음] 변경 내역 검색.** 목록 표준 L-2 · dict-history.html:60 기준으로 검색어를 공백으로 나눈 낱말별 AND, 낱말마다 여러 칸(표시 이름 = 반영 뒤 이름 포함 · 약어 · 신청번호 등 목업이 찾는 칸) 중 하나에 있으면 일치. 전각 · 연속 공백 정규화. 통합 시험에 ‘이름 바뀐 행을 새 이름으로 찾기’ · ‘두 낱말이 다른 칸’ 사례.
4. **[TP2201b-04 높음] 목업 대조 범위.** 대조 실행기에 목업 원본 `mergedOf` · `FIELD`(app.js:1247 · 1632 부근)를 포함하고, 입력 변환에서 바구니의 변경 값을 목업 `chg` 형태로 만든다. 같은 바구니에서 단어 이름 · 약어를 바꾼 뒤 그 단어로 용어를 분해 검사하는 사례를 몇 건 더한다(목업 결과와 같아야 함).

## 고치지 않음(followups)
- TP2201b-05(직접 반영 dict-direct 권한 · 감사 분류) → F-360, 직접 반영 구현 작업(202b · 205 SC-16)에서.
- TP2201b-06(건수 · 페이지 같은 스냅샷, done_at 색인) → F-361, P6(성능 조정).

## 검사(G1, 속도 규칙 6)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/domain packages/db packages/api-client`(바뀐 패키지만) · `npm run test:integration`(DB 쿼리 바뀜) — 통과 · 실패 · 건너뜀 수를 보고. worktree typecheck 접합 문제가 남으면 그 사실을 적는다(조정자가 병합 뒤 main에서 확인). 고친 사례마다 RED → GREEN.
