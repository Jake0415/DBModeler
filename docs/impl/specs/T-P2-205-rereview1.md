역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-205-fix1.md
작업: T-P2-205 재리뷰 1 — 범위 `5ef822c...913ef59`(worktree t-p2-205)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2205-01: 정책 409 뒤 고친 칸만 최신 판 위에 다시 얹고, 같은 칸 충돌은 다시 확인.
- TP2205-02: 항목별 반려 성공 응답마다 상세 반영, 불확실한 실패 뒤 다시 받기.
- TP2205-03: 창을 열 때 문서 ID · 단계 · rev 고정, 선택이 바뀌면 창 닫힘.
- TP2205-04: 커서로 끝까지 접근 · 유형 · 단계는 서버 질의, 검색은 계약에 칸이 없어 끝까지 받은 뒤 화면에서 거름(작업자 판단 — 타당한지).
- 함께 고친 06(단축키 끄기) · 07(최종 승인 독립성 사유 문구 — 목업에 없어 PERMS 주석 기준) · 08(초안 키에 계정 ID).
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2205-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
