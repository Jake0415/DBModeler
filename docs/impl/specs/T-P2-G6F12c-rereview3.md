역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview2.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-078-p2-g6f12c-focus-recheck-no-hold.md, 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix3.md
작업: T-P2-G6F12c 재리뷰 3 — 수정 커밋 `71184b78`만 본다(`git show 71184b78` — apps/web/src/pages/model/ModelPage.tsx · test/model-work.test.ts). worktree t-p2-g6f12c.
모델 · effort: gpt-6.2-sol · high (수정 3 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R2-01 ~ R2-04(+ R2-05)가 D-078 결정대로 처리됐는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. R2-01 · 02 · 03은 ‘보류 경로가 없어져 그 문제가 생길 수 없음’이면 고쳐짐.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖은 ‘참고’(5건 이내).
- D-078이 받아들인 위험(재확인 응답 전 짧은 틈의 편집은 화면이 아는 상태로 판정 — F-736)은 지적하지 않는다.
## 중점
- 보류 코드가 남김없이 빠졌는지(되돌린 곳의 끌기 범위 검사 TPG6F01-R4-01 · 미리보기 · 메모 경로가 877b23e9 이전 동작과 같은지), guard()가 확인 중에 막지 않는지.
- R2-04: 캐시 비교(버전 · rev)가 applyWork와 같은 규칙인지, rev가 없는(null) 응답 처리.
- R2-05: PUT 성공 · 409 응답이 applyWork를 지나면서 정당한 상태 변경(같은 rev · work null)이 버려져 화면이 낡는 길.
- 회귀: model- 시험 843 통과 보고.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F12C-R3-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
