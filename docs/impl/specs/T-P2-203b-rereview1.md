역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-203b-fix1.md, 결정 docs/impl/decisions/D-039-t-p2-204-adopt-after-shape.md
작업: T-P2-203b 재리뷰 1 — 커밋 c97b706(worktree t-p2-203b). 변경 보기: `git diff c6c7ec3 c97b706`(앞의 origin/main 병합 커밋은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 막는 지적이 고쳐졌는지만:
  - [TP2203b-01] 사용 중지 · 삭제는 이름 · 약어 · 명명 검사를 돌리지 않음(공통 표준 막음 F-365는 유지) · R1-02 기대 200.
  - [TP2203b-02] 변경은 원본 위에 바꾼 칸만 얹은 최종값으로 검사, 원본에 이미 있던 막음은 이 변경 탓으로 막지 않음(목업 app.js 1332 ~ 1338). 신청 검사와 반영 재검사 양쪽.
  - [TP2203b-03] 최종 잠금 키를 이름 키 · 약어 키로 나눔 — 동명 변경 2건 동시 승인 → 1건만 반영.
  - [TP2203b-04] 코드값 · 의미 공백 정리.
  - 조정자 추가(TP2204b-01): 용어 설명만 변경(after.dom 없음) → 201 · 최종 승인 반영 · domain_id 그대로.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 바꾼 기존 시험 기대값 [TP2203-04] · [R2-01] · 잠금 키 형식이 원래 보호하던 것을 잃었는지 등)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다. 미리 검사(/dictionary/check)가 신청 검사보다 엄격할 수 있는 점은 F-409로 이미 넘겼다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2203b-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
