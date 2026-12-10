역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/roles/qa.md(E2E 규칙), 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F37.md, 결정 D-091(덧붙임 9 · 16 · 19 · 20 · 21)
작업: T-P2-G6F37 리뷰 — `git diff main...Jake0415/t-p2-g6f37`(끝 커밋 230538e8 — main 병합 커밋 포함이므로 main...브랜치 차이만). worktree t-p2-g6f37.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- **지운 단언**: MD-41(기관 사전 이름 · SMTP 서버 · 발신 주소) · SC-40(결재선 템플릿 · 메일 알림 · 도메인 그룹 · 분류) — 덧붙임 9가 허용한 범위(P2 절 밖)만인지, F-799에 남았는지, 같은 시험이 P2 절 단언으로 여전히 행을 판정하는지.
- **시험 갱신(나)의 근거**: MD-06 결합값 · SC-11 칸 이름 · MD-23 ‘설명: 이전 이후’ · PN-33 보안 탭 · ST-R02 #sr-ok · BH-standardize-054 조합 가능 3 — 목업 줄과 맞는지, 약해지지 않았는지.
- **fixme**: OUT-R04 · BH-standardize-068 · 그 밖 — test.fixme 단독 + 제목의 행 태그가 모두 assign.json 뒤 단계인지(D-090 보류 예외), 주석에 결정 번호.
- **제품 고침(가)**: api approvals.service editState before · apply.sql beforeFields(PN-21 — 권한 · 다른 신청 종류 회귀, 통합 시험), web 기관 · 시스템 탭 저장 알림(settings.html 499), 사전 이력 탭 타임라인(dictionary.html 377), RequestPanel 연쇄 용어 행 dom(MD-51), import-excel StdEst 띠(import-excel.html 99 · 486 ~ 493).
- **BH-import-excel-099**: 웹 403 유지(덧붙임 20) — 두 시스템을 보는 계정으로 같은 단언 + 범위 밖 403 단언이 실제로 있는지.
- **대기(라)**: MD-16 고정 500ms 제거, PN-31G 60초 상태 대기(서버 판정 우선 — 한도가 판정을 약하게 하지 않는지), PN-38 · MD-40 재조회 경합.
- **states-gen.mjs · mockup-states**: MS-import-excel 두 항목만 바뀌었는지(덧붙임 21), 데모 버튼 대신 실제 파일 올리기 · mockData 선준비가 DB 직접 insert가 아닌지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F37-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
