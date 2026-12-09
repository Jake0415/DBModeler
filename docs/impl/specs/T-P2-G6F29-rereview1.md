역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F29-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F29-fix1.md, 결정 D-089(덧붙임 1)
작업: T-P2-G6F29 재리뷰 1 — 수정 커밋 `df2157e4`만 본다(`git diff 43d017ae df2157e4`). worktree t-p2-g6f29.
모델 · effort: gpt-6.2-sol · medium (수정 회차)
## 규칙(속도 규칙 1)
- 이번에 고치기로 한 02 · 03 · 05가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. 01 · 04는 판정으로 P3(F-788 · F-787) — 다시 지적하지 않는다.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 03: rules complianceOf의 비대상 규칙(policy.naRules · STD_NA_RULES)이 worker stdJudge X-NA-RULE과 같은 순서 · 같은 결과인지. MD-55(평가 대상 없음 = 미산정)가 지켜지는지.
- 03: submitMetaOf 표시용 입력을 complianceJudgeOf(model.extra)로 바꾼 것이 결재 재검사(막기 판정)에 영향을 주지 않는지. 작업자 보고 ‘결재 기록의 gone(사라진 용어) 표시가 빠짐’이 회귀인지(이전에 결재 기록 화면에 보이던 값이 사라졌는지) 판단.
- 02: 사본 화면 CompBar 병합(mergeDdlExtra)이 산출물 judgedModel과 같은 우선순위인지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 30줄 이내(접두 TPG6F29-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
