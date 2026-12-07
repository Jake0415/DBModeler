역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-102.md, 결정 docs/impl/decisions/D-032-dict-search-ranking.md · D-030-dict-search-extra-index.md
작업: T-P2-102 리뷰 — 범위 `2bbfb10...ae28304`(worktree t-p2-102, apps/api/src/dict/* 구현 · 시험). 15ca604 · 2bbfb10(껍데기 · 계약 생성물)은 이미 main에 병합됨 — 그 범위는 보지 않는다(단 구현이 계약과 맞는지는 본다).
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- SQL 안전성: 검색어 · 정렬 · 페이지 값이 모두 자리표시(매개변수)로 들어가는지, 문자열 이어 붙이기 주입 위험이 없는지(dict.sql.ts).
- 검색 규칙: 1,000건 상한(1,000 / 1,001 경계 · 상한 뒤 쪽 빈 목록) · 2글자 이하 앞부분 일치 · 초성 · 앞 5단어 자르기(F-302) · 순위(금칙어 → 정확 → 앞부분 → 부분, D-032) · 검색어 + cursor = 400 · 빈 검색 키셋 cursor(이름 · id) 정확성(같은 이름 · 다른 표 · 경계에서 행이 빠지거나 겹치지 않는지).
- 빈 검색의 `SET LOCAL enable_sort = off`가 읽기 전용 트랜잭션 안에만 적용되고 연결 풀에 새지 않는지.
- 권한: @Can(dict.view) 가드 + 서비스 재검사, 임시 비밀번호 403 · 미로그인 401, 상세의 열람 범위(기관 출처 · 다른 기관 자료가 보이지 않는지).
- 응답이 계약 조각(dict.openapi.json)과 맞는지, dict-schemas.ts · dict-ops.ts 사본과 대조 시험이 어긋남을 잡는지.
- 통합 시험이 실제 DB · 공통표준 적재로 규칙을 검증하는지(모의로 대신하지 않는지).
- 성능 p95 재측정은 T-P2-104 몫 — 지적하지 않는다. rules planSearch · planPage 정정(F-303)도 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만(필요하면 `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/dict`).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2102-). outcome: 막는 실패 0이면 succeeded. 보고 전송
