역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F13.md, 장부 docs/impl/g6b-ledger.md(G6B15 결정 행 · TPG6B15-07 ~ 10)
작업: T-P2-G6F13 리뷰 — `git diff 2527ba19..50201876`(scripts/states-gen.mjs · scripts/test/states-gen.test.ts · e2e/states/*). worktree t-p2-g6f13. **도구 작업(수정 2회까지)**.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **시험 데이터 준비**(e2e/states/mock-data.ts): API로만 만드는지(DB 직접 insert 금지), 계정 · 권한 경로가 실제 사용자 흐름과 같은지, 여러 번 돌려도 같은 결과(이미 있으면 다시 쓰기 · 이름 충돌), 실패 때 조용히 넘어가 단언이 빈 데이터로 통과하는 길.
- **단언 강도**(TPG6B15-07 ~ 10): 영역 한정 단언이 목업 MS 화면의 핵심(번호 · 단계 · 상태 · 안내 문구)을 실제로 확인하는지, 페이지 전체 글 검색처럼 다른 곳 글로 통과하는 단언 · 느슨한 정규식.
- **생성기**(states-gen.mjs): fixme를 푼 기준(P2 행만)이 맞는지, P3 이후 · F-238 행이 실수로 실행으로 바뀌지 않는지, 생성된 spec과 생성기 결과가 일치하는지.
- 조정자가 아는 것(지적하지 않음): 남은 E2E 실패 8건(approvals-2 · 4 · ddl-1 · dictionary-1 · 3 · import-excel-2 · model-4 = 구현 몫).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 지적마다 근거 줄 · 실패 상황(접두 TPG6F13-). 보고는 50줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
