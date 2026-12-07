역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-103.md, 결정 docs/impl/decisions/D-032-dict-search-ranking.md
작업: T-P2-103 리뷰 — 범위 `main...f03ffed`(worktree t-p2-103, FE 화면 SC-10 · PN-11 · SC-18). 102(사전 API) 생성물은 main에 이미 있다(2bbfb10) — 그 부분은 보지 않는다.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 목업 docs/ux/mockups/dictionary.html · std-common.html(+ assets/app.js 해당 부분)과 화면 동작이 맞는지 — 작업자 보고의 BH 표에서 '구현' · '구현(부분)'으로 적은 행이 실제로 그렇게 되어 있는지(표본 확인).
- 계약(packages/api-client/contract/fragments/dict.openapi.json · 생성 타입)대로 요청하는지: 빈 검색 = cursor, 검색어 = page(D-032), 검색어 + cursor를 보내지 않는지, 150ms 지연 · 2글자 이하 안내 · 1,000건 상한 문구 · '앞 5단어로 찾았습니다'.
- 권한: /dictionary · /std-common이 RequirePerm dict.view로 막히는지, 권한 없는 역할의 숨김 · 흐리게 + 이유가 목업 · packages/rules PERMS와 맞는지.
- 오류 · 빈 상태(BH-211 빈 사전 판정 = 기관 출처 total 0) · 400/403/500 처리, 주소(q · kind · src · sel) 왕복.
- apps/web/test/session-gate · shell · login 시험에서 /dictionary → /dict-history로 옮긴 것이 단언을 약하게 하지 않았는지.
- 계약에 없는 필터 등(F-305)을 미구현으로 둔 것은 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-page.test.ts apps/web/test/dict-units.test.ts`).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103-). outcome: 막는 실패 0이면 succeeded. 보고 전송
