역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-205.md(끝의 ‘조정자 추가(D-036)’ 포함), docs/ux/01-design-guide.md
작업: T-P2-205 리뷰 — 범위 `git diff origin/main...HEAD`(worktree t-p2-205: apps/web/src/pages/approvals/* · settings/org/* · SettingsPage.tsx · App.tsx · pages.css · 시험)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 목업 = 사양: docs/ux/mockups/approvals.html · settings.html(기관 탭) + assets/app.js 해당 부분과 동작 · 문구 · 상태가 같은지. 작업자가 밝힌 ‘목업 · 지시서와 다르게 한 것’ 9가지(tbiz 대기함 · 정책 저장 사유 창 · 탭 기본값 · 건수 열 ‘—’ · 알림 수 생략 · 항목별 반려 sessionStorage 등)가 타당한지.
- 권한: 버튼 표시가 서버 actions · PERMS와 일치하는지(화면이 권한을 넓히지 않음), 숨김 · 흐리게+이유 · 403 화면, 결재선 밖 ?doc= = 404 화면.
- 경합: If-Match rev · 409 · 404 · 403 뒤 다시 받기 · 대기함 처리 뒤 다음 문서, 항목별 반려 → 승인 순서(rev 이어서)가 중간 실패 때 상태를 망가뜨리지 않는지.
- 접근성 · 키보드(J · K · A · R, 창 포커스 가두기 · Esc), F-343 고친 방식.
- 시험이 실제 동작을 단언하는지(거짓 통과).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2205-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
