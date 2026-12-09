역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F25.md(할 일 1 ~ 3 — 덧붙임 1은 아직 안 함), 목업 docs/ux/mockups/system.html 67 · 197 · 198 · approvals.html 588 · 605 ~ 632 · import-excel.html 734 · assets/app.js 289(목업 = 사양)
작업: T-P2-G6F25 리뷰 — worktree t-p2-g6f25. 커밋 a525b337(`git diff 983be261..a525b337`).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- 담당 모델러: 후보 API 결과 · 지금 담당 유지 · truncated 안내 · 403 흐리게 + 이유 · 다른 실패 때 지어내지 않음. 새 영역 만들기 경로에 옛 loadEditors를 남긴 판단이 담당 저장 판정(assertOwner)과 어긋나는 후보를 보여 주는지.
- 사본 비교: was 칸만 앞 값 · 취소선 · ‘— v{기준} 값’, was 없는 change 행만 직전 확정본을 읽는지, was와 확정본 사본이 섞일 때 칸이 틀어지지 않는지.
- 가져오기 완료 화면 editedGroups: entityId 묶기 · 이름 · 옛 응답 호환, 취소 요청 본문(서버가 받는 id)이 바뀌지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 40줄 이내(접두 TPG6F25-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
