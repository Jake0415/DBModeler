역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview3.md, 수정 4 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix4.md
작업: T-P2-G6F12c 재리뷰 4 — 수정 커밋 `7ca01d28`만 본다(`git show 7ca01d28` — apps/web/src/pages/model/ModelPage.tsx · test/model-work.test.ts). worktree t-p2-g6f12c.
모델 · effort: gpt-6.2-sol · high (수정 4 회차)
## 규칙(속도 규칙 1)
- R3-01이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(3건 이내). R3-02 · R3-03 · D-078(F-736)은 다시 적지 않는다.
## 중점
- workSeq(화면 작성 상태가 바뀐 횟수)가 화면 상태를 바꾸는 모든 길(applyWork · fromPut · 포커스 GET · workKey 효과)에서 오르는지, PUT을 보낸 뒤 그대로면 409 work null · 성공 응답을 반영하고 바뀌었으면 applyWork 비교로 넘기는지. 동시에 PUT 두 개가 나가는 길에서 먼저 온 응답이 workSeq를 올려 늦은 응답이 버려지거나 반대로 덮는지.
- 회귀: R2-05 시험 · model- 시험 844 통과 보고.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 30줄 이내(접두 TPG6F12C-R4-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
