역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/roles/qa.md(E2E 규칙), 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F34.md, 결정 D-072 · D-091(덧붙임 13 · 22 · 23)
작업: T-P2-G6F34 리뷰 — `git diff main...Jake0415/t-p2-g6f34`(끝 커밋 863b2005 — main 병합 커밋 포함이므로 main...브랜치 차이만). worktree t-p2-g6f34.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- **시험 갱신(나) · 준비 변경(다)의 근거**: 023 dim 글자색(approvals.html 23) · 058 열 이름 · 069/105 ‘적용 범위’ 뺌(덧붙임 13 · F-801 — 그 칸만 빠지고 나머지 단언 유지인지) · 122 ‘명’→‘수’(app.js 1641) · 160 빨강 · 174 계정 변경 · 187 바구니 준비 · 192 문구 · 194/196 · 195 · 201 ?redo 준비(바구니가 브라우저라는 주장 확인, ‘초안 보관 안 함’ 단언 유지) · 213 조사 · perf SC-10 ‘받은 건수’ 기준 변경(성능 기준을 낮추지 않았는지).
- **fixme**: 127 · 174 코드 · 213 · 219 ×2 · MS-approvals-2 · MS-dictionary-1 · 3 — test.fixme 단독 + 제목의 행 태그가 모두 assign.json 뒤 단계(P3)인지, 주석에 결정 번호.
- **제품 고침(가)**: 결재 건수 · 신청일 · 빈 대기함 문구(approvals.html 272 · 273) · 사전 문서 검사 = 상세 recheck(046 — D-072 권한: town이 403 없이 보는지, recheck 없을 때 넘김) · 모델 확정 요약 줄 · 영향 탭(impactOf 480 ~ 510 · 탭 순서 726) · 사전 목록 열 · 진행 중 흐림 · 일괄 편집 칸(EDIT_FIELDS) · 삭제 담기 설명 · 풍선 · 신청 패널 check-context 먼저(137 ~ 142 — 못 받을 때 넘김이 판정을 약하게 하지 않는지) · 자동 용어 행 · 결재선 미리보기. 권한(숨김 · 흐리게 + 이유) 영향과 단위 시험.
- **대기(라)**: 고정 sleep 없음, 062/064 시험 시간 120초 · 판정 투영 기다림 한도.
- **states-gen.mjs**: MS 3항목만(덧붙임 13). DB 직접 insert 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F34-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
