역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/roles/qa.md(E2E 규칙), 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F36.md, 결정 D-091(덧붙임 2 · 3 · 6 · 8 · 11 · 13 · 14 · 17 · 18)
작업: T-P2-G6F36 리뷰 — `git diff main...Jake0415/t-p2-g6f36`(커밋 3f03c37e까지 — main 병합 커밋 포함이므로 main...브랜치 차이만). worktree t-p2-g6f36.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- **시험 갱신(나)의 근거**: 바뀐 단언마다 근거(목업 줄 · 결정 번호)가 맞는지, 단언이 약해지지 않았는지 — BH-login-018 배지(model.html 332) · 389 검색 칸 선택자 · 453 미등록 단어 이름 · 511 결재 중 머리 표시(model.html 2273) · 514 tda 메뉴 숨김(2458) · 535 workStateOf · 522 동료 화면 · 알림 단언 제외(덧붙임 18 — 주석에 빠진 단언 · F-811이 있는지) · 532 자기 준비.
- **fixme 14건**: 모두 test.fixme 단독 + 제목의 행 태그가 전부 assign.json에서 뒤 단계(P3)인지(D-090 보류 예외 조건), 주석에 결정 번호. P2 행 태그가 섞인 fixme가 없는지.
- **제품 고침(가)**: objTreeRows withJudged · judgedByName(389 · 390), 413 보기 삭제 토스트 · [지운 항목 보기](목업 3182), 515 되살리기 [실행 취소](2477), 470 식별 전환 고리 위험 토스트(3043) — 목업과 같은지, 권한(숨김 · 흐리게) 영향, 단위 시험.
- **대기(라)**: 고정 sleep 없음, poll 한도 · BH-login-018 1초 한도가 판정을 약하게 하지 않는지.
- **순서 의존(다)**: 416 전용 엔터티 · 453이 판정 worker를 파일에서 직접 띄우는 방식이 관문(다른 파일 · 공용 DB)에 부작용이 없는지, DB 직접 insert 없음.
- scripts/states-gen.mjs: MS-ddl 항목만 바뀌었는지(덧붙임 8).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F36-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
