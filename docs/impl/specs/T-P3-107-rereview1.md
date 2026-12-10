역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-107-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-107-fix1.md, 목업 docs/ux/mockups/uploads.html + assets/app.js(BH-uploads-018 · 028 · 029 · 030 · 031)
작업: T-P3-107 재리뷰 1 — git diff a6307208..5c91a914(수정 1만). worktree t-p3-107. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3107-01 · 02 · 04 · 05 · 06이 고쳐졌는지(각각 고쳐짐 / 남음): 01 맞는 행 0개여도 다음 쪽이 남으면 감시 행 · [다시 시도] 유지, 02 주소 변경 → 링크 대상 상세, 04 가짜 서버 권한 반영(남의 묶음 404 · 상세 403 안내), 05 POST 전 공용 recheckActor · 계정 바뀌면 POST 없이 안내 + [새로고침], 06 409 detail로 028 · 029 구분.
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): 03(F-1025) · 07 · 08(F-1026 · F-1027). revalidate 409 detail 모양({holds, ready} · {status})이 계약에 적혀 있지 않은 것은 F-1030(계약 보강). typecheck 실패는 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3107-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
