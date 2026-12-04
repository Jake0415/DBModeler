역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-10 재리뷰 1 — 수정 1(TP110-01 치명 · 02 높음 + 함께 고친 03 · 04(UX-1)) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-10-fix1.md · 원래 리뷰 지시서 T-P1-10-review.md · 목업 docs/ux/mockups/audit.html · assets/app.js · assets/app.css · docs/impl/trace/behaviors/audit.json · docs/ux/22-list-standard.md(L-6 · L-7)
검토 대상: worktree t-p1-10(브랜치 Jake0415/t-p1-10) · 범위 935e213..aa9ac48(a376501 RED · 4e381fd GREEN · 6d0d8c6 RED · e036c96 GREEN · aa9ac48 G1)
명령: `git diff 935e213..aa9ac48 --stat` 뒤 필요한 파일만 `git diff 935e213..aa9ac48 -- <파일>`
추적 ID: TP110-01 ~ 04 · BH-audit-001 · 003 · R-15 · L-6 · L-7

구현자 요약:
- 01: 질의 키 = ['audit','events', 사용자 id | 조회 범위(all · auditor) | 시스템, 질의], placeholderData는 이전 키의 '누구'가 같을 때만. 실제 서버에서 찾은 길(떠났다 돌아오면 같은 키 캐시의 이전 계정 행)을 gcTime 0으로 막음.
- 02: 커서(다음 페이지) 요청 실패에도 authRedirect(401 · 403 4종 시험).
- 03: 이어 받기 오류가 보이는 동안 감시 행 감시를 멈추고 [다시 시도]로만.
- 04(UX-1): 건수 줄은 결과가 있으면 건수, 요청 중이면 '불러오는 중', 첫 요청 실패면 건수만 비우고 칩 · 기간 · 순서는 남김.
- audit 시험 61건 · AuditPage 줄 100% · ci 0 · G1 통과 1392.

조정자 답(지적하지 않음):
- UX-2(감리 빈 목록의 머리줄 숨김 · '+' 상자)는 목업 app.css 567 · 586줄이 같은 모양 → 목업과 같음, 고치지 않음.
- 다른 탭의 로그인 · 로그아웃을 이 탭이 모르는 것(Me 동기화)은 SessionGate 범위 → 후속 F-204. 서버가 범위로 거르므로 다른 계정 행이 새지 않는 것은 확인한다.
- F-201(403 화면 버전 줄) · F-191(글꼴)은 다시 올리지 않는다.

중점:
1. 01: 사용자 · 범위가 바뀌는 모든 길(같은 탭 로그아웃 → 다른 계정, 임시 로그인, 떠났다 돌아오기, 필터만 바뀜)에서 이전 계정의 행이 한 프레임이라도 그려지지 않는가. gcTime 0이 다른 화면 캐시 · 무한 스크롤 상태에 부작용이 없는가.
2. 02 · 03: 커서 실패 → 이동(401/403) · [다시 시도](그 밖) 갈래가 첫 요청과 같은가, 실패 뒤 자동 요청 0인가.
3. 04: 목업 apply() · L-6과 맞는가.
4. 새 결함 · 범위 밖 파일 없음 · 시험이 모의 객체로 거짓 통과하지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run apps/web/test/audit-page.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP110-, 05부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
