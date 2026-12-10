역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-009-review.md(리뷰 1과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-009-fix1.md, 결정 D-073 · D-094(6), 목업 docs/ux/mockups/dictionary.html(288 · 318 · 322 · 329 · 615 · 649) · assets/app.js(1104)
작업: T-P3-009 재리뷰 1 — `git diff 416b3a69..c16c11f2`(수정 1만). worktree t-p3-009.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3009-01 [모두 지우기] → all=1 전체 사전 · 02 최근 모드 전체 고르기 막음 · 03 코드 변경 폼 · 같은 값 일괄의 적용 범위 · 04 단건 · 일괄 변경 after.groupId · 05 이름을 고치면 현재 분해로 약어 다시 채움 + 엔터티 용어 폼 자동 채움 · 08 영문명 빈 칸 · 09 신규 scope=common · targetSystem=null 명시.
- 09로 바뀐 옛 기대값(dict-request-after 3 · units 1)이 근거 있는지, 화면 · 서버 검사 입력 동등 시험에서 비코드 행 codeScope · sys와 도메인 scope ‘공통’을 비교에서 뺀 것이 서버 toCheckItem(코드만 codeScope · sys 읽음)과 맞는 판단인지 — 단언 약화가 아닌지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. 06 · 07은 이미 followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3009-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
