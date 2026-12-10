역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-022.md, 결정 D-091(단언 약화 금지) · D-092 덧붙임 5(R-17), docs/ux/15-rbac.md
작업: T-P3-022 리뷰 — 브랜치 Jake0415/t-p3-022(끝 커밋 46a750fc). 볼 범위: `git diff main...Jake0415/t-p3-022`. worktree t-p3-022. 목업 · UX 문서 · followups F 행.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **F-858 권한**: [확정 신청] 숨김이 PERMS 판정(model.submit)으로만 되는지(역할 이름 비교 없음), 담당 밖 · 기한 · 임시 비밀번호의 흐리게 + 이유가 그대로인지, 6계정 시험이 맞는지.
- **공동 편집**: collabFake 배치 경계 · ACK가 실제 서버(apps/collab) 동작과 맞는지 — 가짜를 바꿔 시험을 통과시키는 것이 아닌지. 기존 시험 4곳 변경이 단언 약화가 아닌지. heldUpdate(pendingDs · pendingStructs) · keep.ts touched 계산 · checkpointPort canonicalize의 정확성.
- **F-747 · F-744**: 재조회 실패 알림 · 404 [다시 시도] 흐름이 목업 문구와 맞는지. **StandardizePage.tsx · ddl/AreaHead.tsx는 지시서 범위 밖**(standardize는 동시 작업 T-P3-018 범위) — 변경이 꼭 필요했는지, 018과 충돌 위험.
- **F-665**: SystemView data-sys + model.css 숨김 규칙이 되살린 기존 규칙(.cv-banner · #lodsel · #lp · #vw 숨김)이 목업(model.html 시스템 전체 ERD)과 맞는지 — 의도치 않은 화면 변화가 없는지.
- F-859 · F-728 · F-789 ‘이미 처리됨 / 제품 정상’ 판단이 맞는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3022-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
