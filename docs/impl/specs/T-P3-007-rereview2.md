역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-007-review.md(‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-007-fix2.md
작업: T-P3-007 재리뷰 2 — `git diff dfc0ec12..51144322`(수정 2만). worktree t-p3-007.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3007-R1-01: packages/rules/src/dict-check.ts 430 ~ 440 — orig가 있을 때만 원본 + 변경값 공통 판정, 없으면 수정 전 판정 그대로(신청 단계 400 회귀가 사라졌는지 — apps/api/test/integration/approvals-apply.test.ts 610 · R1-03). 대상 생략(undefined)과 명시적 비움('' · null) 구분, 비움은 orig 유무와 상관없이 system에서 막힘. 시험 dict-p3-007.test.ts 89 ~ 112.
- 서버 · 클라이언트 호출처가 orig를 넘기는 것은 T-P3-008 몫(범위 밖 — 지적하지 않는다).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3007-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
