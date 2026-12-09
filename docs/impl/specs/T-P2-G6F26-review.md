역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F26.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-086-p2-g6f08-adopt-fix3-sig-redesign.md(덧붙임 1 — 추가만 하는 마이그레이션), G6F08 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-rereview3.md
작업: T-P2-G6F26 리뷰 — worktree t-p2-g6f26. 커밋 fedcd906(계약 · BE) · be12fd58(FE) — `git diff 983be261..be12fd58`.
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- sig가 std-judge가 실제로 읽는 칸을 **빠짐없이** 담는지(packages/rules std-judge.ts 대조) — 빠진 칸이 있으면 옛 판정을 ‘신선’으로 받는 길(R3-01 · R3-02 재발). 반대로 판정에 안 쓰는 칸이 들어가 영영 기다리는 길.
- 서버(worker rows.ts — 판정과 같은 model 객체)와 화면(docSigs — toDdlExtra 변환)이 같은 문서에서 **같은 sig**를 만드는지(정규화 · 중복 id(dupA) · 엔터티 이름 키 · 공백 · 대소문자).
- 마이그레이션 0021: 추가만인지 · 기존 행 null 호환 · JUDGE_RULES_VER 4 → 5 전체 재구축의 비용 · 실패 때 영향.
- 화면: sig 없는 행은 수정 3 규칙, sig 있는 행은 지문 일치만 — 섞인 응답 · 재조회 상한(5회) 뒤 멈춤 · focus · 편집 때 다시 · 언마운트 정리.
- 계약 sig 설명 · 생성물이 api:export · api:generate 결과와 같은지 · apps/api/test/openapi.test.ts 같은 목록 시험 영향.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 40줄 이내(접두 TPG6F26-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
