역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F13-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F13-fix1.md(01 ~ 05 고침)
작업: T-P2-G6F13 재리뷰 1 — 수정 커밋 `e9895464`만 본다(`git show e9895464` — scripts/states-gen.mjs · scripts/test/states-gen.test.ts · e2e/states/state-check.ts · mock-data.ts · mockup-states.spec.ts(생성물)). worktree t-p2-g6f13.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차) · 도구 작업(수정 2회까지)
## 규칙(속도 규칙 1)
- 이전 지적 01 ~ 05가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 01: 결재 패널 안 aria-current="step"이 정확히 1개이고 그 안에 단계 이름이 있는지 — 패널 밖 · 비활성 단계 글로 통과하는 길이 남았는지.
- 02: ‘확정 신청’ 버튼이 보이는지 먼저 단언하고 흐림을 확인하는지(0개면 실패).
- 03 · 04: 도메인 폼 입력란 · 결과 표(열 머리로 찾기) · #from-import 띠 안 확인이 다른 표 · 다른 곳의 글로 통과하지 않는지, 행 0개일 때 통과하는 길(모든 행 조건이 빈 표에서 참).
- 05: risk v2 재사용 조건 · 실패 이유가 그 시험에만 걸리는지.
- 생성물(mockup-states.spec.ts)이 생성기와 맞는지(`npm run e2e:states:gen` 결과와 차이 없음).
- 조정자가 아는 것(지적하지 않음): model-4 화면 결함(예시 상태 미구현 — G6F09 몫) · approvals-4 @town 콘솔 403(구현 몫, F-743).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F13-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
