역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-301-fix2.md
작업: T-P2-301 재리뷰 2 — 범위 `3f1ae6a...9939c88`(worktree t-p2-301)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- R1-01: viewPlan 응답에 범위 밖 엔터티 정보(차이 · 관계 · 일치)가 남지 않는가. 차이 대상 고르기가 목업 import-excel.html:357(대상 영역 · 같은 물리명 우선 → 볼 수 있는 첫 대상)과 같은가.
- R1-02: planSignature가 목업 planSig(434 ~ 435줄)와 같은 범위인가 — add · out(일치 대상 전체) · link(new · take 관계 키 = 자식 | 영역/종류 | 부모 물리명 | 연결 컬럼 + 부모 id) · rev(출처/id | new).
- 조정자 추가: 0008 제자리 수정으로 outbox.events.topic CHECK에 intake.read, OUTBOX_TOPICS_DB · domain · worker 값 일치, 스냅샷 · journal 정합.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. TP2301-07(F-385) · 08 · F-386은 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2301-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
