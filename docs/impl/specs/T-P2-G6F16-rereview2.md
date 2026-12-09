역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F16-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F16-fix2.md
작업: T-P2-G6F16 재리뷰 2 — 수정 커밋 `0af4053c`만 본다(`git show 0af4053c` — apps/api/src/approvals/doc-impact.ts + apps/api/test/integration/dict.usage.test.ts). worktree t-p2-g6f16.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 TPG6F16-R1-01이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(3건 이내). R1-02 · F-731은 다시 적지 않는다.
## 중점
- `ent`를 볼 수 있는 모든 버전(u.all — 01의 원본 일치 조건 포함)에서 세는지, 건수(use · 작업본 · 결재 중 · 확정본)는 컬럼만인지(04가 다시 깨지지 않았는지). 새 시험이 리뷰가 적은 경우(최신 작업본엔 없음 · 이전 확정본에만 엔터티 참조)를 결과(warn · use 0)로 단언하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 25줄 이내(접두 TPG6F16-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
