역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/roles/qa.md(E2E 규칙), 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F35.md, 결정 D-091(덧붙임 3 · 7 · 10 · 12)
작업: T-P2-G6F35 리뷰 — `git diff main...Jake0415/t-p2-g6f35`(커밋 b1a79e84 · 73f18a8b 이후 끝 커밋까지 — main 병합 커밋 포함이므로 main...브랜치 차이만). worktree t-p2-g6f35.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- **시험 갱신(나)의 근거**: 바뀐 단언마다 근거(목업 줄 · 결정 번호)가 맞는지, 단언이 약해지지 않았는지 — g6f08 180(/versions/1/next, D-070) · g6b01 028 · 061 · 063 배지 · 062(DA 버튼 없음 — 이유 토스트는 단위 시험이 덮는다는 주장 확인) · 068 머리 글 · 278 · 291 정규식 · 343 · 369/370.
- **041 분리**: 가져오기 화면 부분을 test.fixme ‘P5:’로 뗀 시험의 행 태그가 assign.json에서 P5(뒤 단계)인지 — P2 행 태그가 달린 fixme면 관문에서 건너뜀 실패(D-090 보류 예외 조건). 249 fixme(P3 — 덧붙임 10) 동일 확인. 237 E2E 삭제가 덧붙임 7대로이고 단위 시험이 실제로 덮는지.
- **제품 고침(가)**: 217 bannerH(띠가 캔버스를 밀지 않게) · 043 ‘v<기준> 확정본과 비교’(baseCompare.ts — 목업 model.html 2809 ~ 2813 · app.js 2186 ~ 2191, 권한 · 기준 사본 조회 실패 처리) · 064 termAttrInput s · term · 264 트리 속성 선택 · 265 pages.css .hl 범위 좁힘(#home > .hl — 다른 화면 회귀) · 291 physView consOf UK · FK 제외 행(목업 consRows 1182 · 1184) · 351/361 blockOnlyEnded(덧붙임 12 — 막음이 모두 끝난 연결 신청 속성뿐일 때만) · 369/370 초점.
- **대기(라)**: 351 안내 대기 20초 · 고정 sleep 없음.
- **순서 의존(다)**: 232 startImportWorker를 파일에서 띄우는 방식이 다른 파일 · 공용 DB에 부작용이 없는지, DB 직접 insert 없음(372 준비 포함).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F35-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
