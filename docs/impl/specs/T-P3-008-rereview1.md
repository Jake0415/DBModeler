역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-008-review.md(리뷰 1과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-008-fix1.md, 목업 docs/ux/mockups/dictionary.html 284 · assets/app.js 1648
작업: T-P3-008 재리뷰 1 — `git diff 1106c4b7..7d82f8e6`(수정 1만). worktree t-p3-008.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3008-01: dict.sql.ts 자리표시 값 + SQL 형 분리 — q와 fcha · flen · since가 같은 값이어도 오류 없음, 경계 통합 시험.
- TP3008-02: 검사와 decomp가 같은 최종 행 · 묶음(finalItems · checkDecomps) — 원본 합침 결과 일치.
- TP3008-03: fdom 판정이 사용 중 도메인(dd.status='active') 기준, fdom=y · n 두 쪽 시험.
- TP3008-06: approvals-apply.test.ts 353 오류 목록 전체 정확 일치 — 기대 순서 · 내용이 근거 있는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. 04 · 05는 이미 followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3008-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
