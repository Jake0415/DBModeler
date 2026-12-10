역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-503-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-503-fix1.md, infra/nginx/neodb/security-headers.conf(CSP), 계약 packages/api-client/contract/fragments/outputs.openapi.json, 목업 docs/ux/mockups/outputs.html(127 · 164 ~ 167 pickEnt)
작업: T-P3-503 재리뷰 1 — git diff 094bd7b9..4cf36958(수정 1만). worktree t-p3-503. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3503-01 ~ 05와 F-1035가 고쳐졌는지(각각 고쳐짐 / 남음): 01 rt를 읽은 즉시 주소에서 지움 · no-referrer, 02 CSP(style-src 'self')에서 막히는 <style> · 마크업 style 속성 없이 인쇄 스타일 · @page · SVG 표현 속성, 03 2,000 초과 흐리게 + 이유(경계 시험), 04 트리 클릭 = 누른 테이블 하나(A → B = [B]) · 그 시트 표시, 05 개인정보 파일 받기 버튼 · 핸들러 막음(요청 0건) · 403, F-1035 svg data-erd-root.
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): 중간 06 · 07(F-1041 · F-1042). typecheck 실패는 main 옛 dist · 502 전 생성 타입 환경 문제(병합 G4에서 판정).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3503-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
