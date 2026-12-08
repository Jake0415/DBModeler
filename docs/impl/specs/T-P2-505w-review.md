역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-505w.md, 시나리오 보고 docs/impl/reviews/T-P2-505-worker-report.md
작업: T-P2-505w 리뷰 — 범위 `7bc49fb...ad9ae6e`(worktree t-p2-505w, 브랜치 Jake0415/t-p2-505w). FE L2: 표준 맞추기 진단 문구(BH-standardize-012 · 013) · 미등록 표시(목업 288) · ‘처음 표준화’ 진행 띠(BH-054) · [선택 적용] 보조화(BH-060).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 진단 문구가 목업 docs/ux/mockups/standardize.html(156 · 163 ~ 189 · 288) · assets/app.js와 같은지(코드별 표는 작업자 보고에 있음 — 직접 대조).
- 진행 띠: 보임 조건(확정한 적 없는 영역 · 닫지 않음 · 판정 만드는 중/실패/과거 판 보기면 숨김) · 단계 판정 · 버튼 · 역할 없음 · 결재 중 흐리게 + 이유가 목업 app.js 1860 ~ 1897 · standardize.html 127 ~ 132 · 302 · 357과 같은지. 시험 전용 분기 없음.
- 권한: 버튼 숨김 · 흐리게 + 이유가 PERMS(packages/rules/src/perms.ts)와 같은지.
- [닫기] localStorage 키가 사용자 · 영역별인지, 다른 사용자에게 새지 않는지.
- 시험 강도: 화면 시험이 실제 문구 · 상태를 단언하는지.
- 조정자 결정(지적하지 않음): 행에 없는 값(W-UNREG 단어 · 연결 문서 id · 후보 상태 · 규칙 문구 · 모델 검증 수)은 F-636 · F-637 몫 — 지금은 자리 · 대체 문구. 물리명 제안은 505b 몫. 마이페이지 ‘진행 띠 다시 켜기’ 범위 밖. /term-wizard · /model?check=1 링크 대상 미연결.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2505w-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
