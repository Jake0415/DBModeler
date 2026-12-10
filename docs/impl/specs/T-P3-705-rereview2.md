역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-705-review.md(‘재리뷰 1’ 절과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-705-fix2.md, docs/ux/behaviors/_shell.json BH-_shell-062, 결정 D-056
작업: T-P3-705 재리뷰 2 — `git diff b315cfad..7eec7887`(수정 2만). worktree t-p3-705.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3705-R1-01: shell/ShellWatch.tsx 68 — 다른 id 로그인 알림은 토스트만 · 세션 캐시 id(쓰기 행위자 헤더) 옛 계정 유지 · 새로고침 전 쓰기 막힘(서버 409), 같은 id 역할 · 담당 변경만 /auth/me 재확인. 시험 apps/web/test/shell-p3-705-ui.test.ts 216.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. R1-02 → F-964(지적하지 않음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3705-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 6줄 이내. outcome: 치명 · 높음 0이면 succeeded.
