역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F06-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F06-fix2.md(조정자 판정 — R1-02 · 04 · 08 · 09 고침)
작업: T-P2-G6F06 재리뷰 2 — 수정 커밋 `2f18dee8`만 본다(`git show 2f18dee8` — apps/web/src/pages/import-excel/Done.tsx · standardize/StandardizePage.tsx + 시험). worktree t-p2-g6f06.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R1-02 · R1-04 · R1-08 · R1-09가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). 재리뷰 1의 다른 지적 · F-739는 다시 적지 않는다.
## 중점
- R1-02: 다시 세기(계획 재조회) 실패면 armed를 비우고 실행을 막는지, [다시 시도] 뒤 새 계획 seq로만 실행하는지, DoneCard · 이력 행 두 경로 모두.
- R1-04: 버전 목록 조회 실패면 사본 · 칩을 보이지 않고 오류 + [다시 시도]인지, 정상(볼 수 있음) 경로에서 목록이 늘 숨는 회귀가 없는지.
- R1-08 · R1-09: 기본 영역 고르기 — inScope 전체 범위, model.edit면 편집 가능 영역 우선, 조회 전용은 볼 수 있는 첫 영역, 후보가 있으면 뒤 조회 실패 무시, 후보 없고 실패면 오류 + 다시 시도(404로 보내지 않음).
- 조정자가 아는 것(지적하지 않음): 타입 검사 46건(범위 밖 시험 고정값 — main에서는 고쳐져 있음) · E2E 미실행 · 계획 첫 조회 실패 토스트(옛 계획 없음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F06-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
