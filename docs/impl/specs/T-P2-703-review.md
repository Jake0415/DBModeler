역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-703.md(맨 끝 ‘조정자 결정’ 포함), 결정 docs/impl/decisions/D-041-p2-703-port-before-702.md
작업: T-P2-703 리뷰 — 범위 `9c4596c...60e83f8`(worktree t-p2-703, 브랜치 Jake0415/t-p2-703)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 화면 동작이 목업 docs/ux/mockups/ddl.html · outputs.html + assets/app.js와 맞는지: 기본 기준 = 최신 확정본, 작업본은 미리보기만(M-7 — 작업본 내려받기 막힘), 제출 사본 열람 범위(신청자 · 결재선만), 게이트 B 차단이면 복사 · 내려받기 흐리게 + 이유, 409 · 403 처리(다시 읽기 + 알림).
- 권한: out.export · model.view(packages/rules PERMS · canUser)와 역할별 허용, 숨김 · 흐리게+이유 · 403 → /error 이동.
- 보안: 파일 받기 fetch(같은 출처 · 쿠키 · expectedHash 확인), Content-Disposition 파일 이름 처리, 서버 SQL을 화면에 넣을 때 HTML 주입 없음.
- 포트(pages/ddl/outputsPort.ts)가 조각 outputs.openapi.json 스키마와 맞는지(임시 손 타입은 D-041로 허용 — 이름 · 모양이 틀리면만 지적), 계약 밖 선택 칸이 없을 때 화면이 깨지지 않는지.
- 가짜 서버(apps/web/test/outputsServer.ts)가 실제 계약과 다른 응답을 만들어 시험이 거짓 통과하는지.
- 이미 넘긴 것(지적하지 않음): E2E 없음(704) · 계약에 없는 칸(F-434 · 601 · 702) · 임시 손 타입(F-433) · DBMS 비교(P5) · 이전 확정본 목록(601 뒤).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2703-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
