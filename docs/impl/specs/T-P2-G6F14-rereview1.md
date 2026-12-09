역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F14-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F14-fix1.md
작업: T-P2-G6F14 재리뷰 1 — 범위 `25f6a60...eeab0b1`(worktree t-p2-g6f14). 수정 1이 TPG6F14-01(치명) · 02 · 03(높음)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 3건이 고쳐졌는지 건마다 ‘고쳐짐 / 안 고쳐짐(근거)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다.
- 중간 04 ~ 06은 followups(F-680)로 보냈으니 다시 적지 않는다.
## 중점
- 01: doc null 항목 스키마가 kind · name · abbr만 받는지(additionalProperties false · oneOf가 실제로 둘을 가르는지 — 보이는 항목 스키마로 숨긴 항목이 통과할 길이 없는지), 보이는 항목에 내부 칸(scopeRaw) 금지, 금지 칸 시험.
- 02: 모든 종류 open 명시 · 예시 고정.
- 03: rules openForKind가 서버 openFor(apps/api/src/dict/dict-check.ctx.ts 216 · 292)와 같은 결과인지 · 같은 이름 두 종류 사례 시험.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(막는 것만) 또는 통과. 이전 지적 표 + 새 지적(접두 TPG6F14-R1-). 30줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
