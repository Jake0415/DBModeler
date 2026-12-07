역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-201b.md, docs/impl/decisions/D-036-dict-check-rules-and-history-contract.md
작업: T-P2-201b 리뷰 — 범위 `git diff origin/main...HEAD`(worktree t-p2-201b: packages/domain · rules · db dict-check/dict-changes · api-client 조각 dict-changes.openapi.json · 시험)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- checkItem이 목업 app.js checkItem(1183줄 부근)과 같은 결과인지 — 대조 시험(목업 원본을 잘라 가짜 window에서 돌림)이 실제로 같은 함수를 대조하는지, 65개 사례가 막음 · 경고 · 문제 없음 · 정책 바꾸기를 고루 덮는지, 목업과 다르게 한 점(knownDomains 고정 목록 제외 · class 판정 추가)이 타당한지.
- 계약 조각: dictionaryCheckItems(POST, dict.request, 읽기만, 1 ~ 500건, docId) · dictionaryListChanges(GET, dict.view, q · act · per · page · limit) — 05-api-contract 규칙(오류 모양 · x-perm · x-errors · 쪽 나눔)과 맞는지, 권한 9계정 표가 PERMS와 같은지.
- db listDictChanges: SQL 주입 · 색인 · 처리자 = 마지막 approve 판정, before/after 원본 그대로.
- 직접 등록 이력 방식(documents key 'dict-direct:' 접두 · 자기 결재 문서)이 감사 · 추적에 문제없는지.
- 공용 패키지 경계(db가 rules를 import하지 않음), 공개 export 이름.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2201b-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
