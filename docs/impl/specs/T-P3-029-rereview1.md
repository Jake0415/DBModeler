역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-029-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-029-fix1.md, 결정 D-094 6
작업: T-P3-029 재리뷰 1 — `git diff aeb985d3..248adb80`(수정 1만). worktree t-p3-029.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만. TP3029-04 ~ 07은 followups — 다시 지적하지 않는다)
- TP3029-01: model-p3cov.spec.ts 198 BH-ddl-024 — 미리보기 SQL(테이블 · 열) · 실제 클립보드 값 = 미리보기 · 복사 토스트 · 내려받기 이유 툴팁을 정확히 단언하는지. CRLF 맞춤이 내용 비교를 약하게 하지 않는지.
- TP3029-02: 296 BH-model-036 — 창이 열린 동안 서버본 그대로 · Esc 뒤 그대로 · 확정 뒤 관계 + FK 짝이 함께 저장되는지 서버본으로 확인하는지.
- TP3029-03: model-g6b02 1230 태그 = BH-model-157만, model-p3cov 358 BH-model-435 = 인덱스 추가 편집 차단 시도(fixme — 제품이 [+ 인덱스]를 숨김, 조정자가 제품 결함으로 받음 F-921). fixme 이유 · 단언이 목업(model.html 1265 · refGuard 550)과 맞는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3029-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
