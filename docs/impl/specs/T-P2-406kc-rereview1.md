역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406kc-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-406kc-review.md
작업: T-P2-406kc 재리뷰 1 — 범위 `09cd63d...65ef353`(worktree t-p2-406kc, 수정 1). **속도 규칙 1: TP2406kc-01 ~ 07이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 작업자가 중간 08 · 09(F-587 · F-588)도 함께 고쳤다고 보고 — 고쳐졌는지 짧게 적는다(막는 실패 아님).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01 docFromBase 재사용 · submissionOf 본문 통합 시험. 02 서버 lone 규칙 = 화면. 03 엔터티 삭제 때 소속 속성 같은 grp del · 기존 grp 유지. 04 FK 짝 최종 상태 기준 · 순서 무관. 05 defaultPick 고정점. 06 쓰기 차례 뒤 · 계획 전 재응답 조회 · 겹친 두 요청. 07 실제 딸린 행 409 review · 불변 단언.
- 회귀: 04 · 06 변경이 기존 import · restore 묶음과 전체 되돌리기 결과를 바꾸지 않는지.
- 조정자 결정(지적하지 않음): 화면 · API 연결(406kb · 406r) 몫, periodic stats null, 'S:' 행 · ord 제외.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406kc-R1-). 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
