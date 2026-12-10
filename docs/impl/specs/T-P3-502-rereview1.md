역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-502-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-502-fix1.md, 503 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-503-fix1.md(§6 약속), 목업 docs/ux/mockups/outputs.html(43 · 46 · 89 · 172), packages/rules/src/model-diff.ts · model-check.ts
작업: T-P3-502 재리뷰 1 — git diff 24ae7d86..3bc7de80(수정 1만). worktree t-p3-502. apps/api · apps/worker.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3502-01 ~ 04와 F-1035가 고쳐졌는지(각각 고쳐짐 / 남음): 01 ERD 옵션 자체 키만 허용(상속 키 → 400), 02 개인정보 직접 지정 · 도메인 상속 구분 · 암호화 방식, API 집계와 같은 판정, 03 전체 사본으로 모델 검토 뒤 결과 행 거르기, 04 안정 id 짝 + 공용 비교(기본값 포함), F-1035 __erdError 객체 · __erdReady.pages · svg[data-erd-root].
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): 중간 05 ~ 07(F-1047 ~ F-1049). typecheck는 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3502-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
