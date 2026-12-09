역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F24.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-085-p2-g6f24-dict-search-match.md, 목업 docs/ux/mockups/model.html 217 · 1659 부근(목업 = 사양)
작업: T-P2-G6F24 리뷰 — worktree t-p2-g6f24. 커밋 39ec1076(`git diff 00e1f2d0..39ec1076`).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- match 매개변수: 계약 · rules parseSearchFilters(모르는 값 400) · domain 상수 · rules 사본이 같은지, 기본 auto가 기존 검색 결과를 바꾸지 않는지(사전 화면 · 다른 호출처 회귀).
- dict.sql contains: SQL 주입 · like 특수문자(% _ \) 이스케이프, 정렬(정확 → 앞부분 → 포함), 총건수 · 페이지, 약어 포함 여부가 목업과 맞는지.
- web: 모델 화면 자동완성 · 비슷한 용어만 contains, 엔터티 용어 찾기는 auto 유지가 목업과 맞는지.
- 생성물(api-client generated · openapi.json)이 api:export · api:generate 결과와 같은지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 40줄 이내(접두 TPG6F24-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
