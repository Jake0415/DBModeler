역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-705-review.md(조정자 판정 포함), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-705-fix1.md, 결정 D-094(6 · 덧붙임 1) · D-056, docs/ux/behaviors/_shell.json
작업: T-P3-705 재리뷰 1 — `git diff 67a4f0f1..b315cfad`(수정 1과 결재함 시험 한 줄 고침). worktree t-p3-705.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. 06 ~ 08 → F-956 ~ F-958 — 다시 지적하지 않는다)
- TP3705-01: shell/prefs.ts 51 ~ 67 — 옛 키 dbm-single-keys를 지우지 않고 새 키와 같은 값으로 유지(끄기 · 켜기).
- TP3705-02: shell-p3.spec 041 — 주소 단언 유지 + 탭 선택 · 내용은 test.fixme(이유 = 마이페이지 탭 없음, 703 · F-959). 조정자가 정한 범위 축소이므로 탭 구현 요구는 지적하지 않는다.
- TP3705-03: session/actor.ts 70 ~ 80 · shell/crossTab.ts 59 — 다른 탭 변경 알림이 실제 변경 작업 기준인지(엑셀 업로드 성공 알림, naming-preview · ddl download 알리지 않음, 중복 알림 없음).
- TP3705-04: shell/ShellWatch.tsx 50 ~ 72 — 같은 id라도 역할 · 담당 시스템 변경 감지 → 알림 + 세션 재확인(BH-_shell-062 · D-056).
- TP3705-05: shell-p3.spec 009 · 010 — page.clock으로 기한 넘김 점 · 툴팁 · 읽기 이름 · 승인 뒤 갱신 단언, 앞 시험이 남긴 문서를 API로 승인해 정리한 것이 다른 시험을 흐리지 않는지.
- 덧붙여: shell/TopBar.tsx 55(결재 역할이 없으면 대기함을 묻지 않음 — PERMS 판정인지) · apps/web/test/approvals-page.test.ts 280 ~ 284(BH-approvals-035 — Escape + 선택 행 초점 복귀, 단언 그대로인지).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만(브라우저로 목업 열기 허용). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3705-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 12줄 이내. outcome: 치명 · 높음 0이면 succeeded.
