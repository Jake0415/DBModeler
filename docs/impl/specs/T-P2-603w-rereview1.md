역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-603w-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-603w-review.md
작업: T-P2-603w 재리뷰 1 — 범위 `9f8eef4...239b98a`(worktree t-p2-603w, 수정 1). **속도 규칙 1: TP2603w-01 · 02가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01: 406w 세션 잠금(review · confirmed · next · stale-tab · revoked · area-gone)이 머리 [확정 신청] 흐리게+이유 · 열린 PN-38 제출 막음(제출 직전 검사 포함) · 잠금 전환 때 버전 목록 다시 읽기로 이어지는가. 시험이 POST 0건을 단언하는가.
- 02: `?snap=`에서 406w 읽기 전용 경로(도구 흐리게 · 문서 쓰기 · 단축키 · 붙여넣기 막음)를 그대로 쓰는가, 새 우회 경로가 없는가. 사본으로 옮기면 신청 · 검증 패널이 닫히는가. 작업본으로 돌아오면 편집이 다시 열리는가(회귀).
- 조정자 결정(지적하지 않음): F-582 · F-583 · F-584.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2603w-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
