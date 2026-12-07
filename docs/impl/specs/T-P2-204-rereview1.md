역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-204-fix1.md
작업: T-P2-204 재리뷰 1 — 범위 `3fdfa31...94ec2fb`(worktree t-p2-204, 3fdfa31 = origin/main 병합 커밋 — 그 뒤 수정 커밋 510dafe · 94ec2fb만)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2204-01 바구니 경합: basketStore updateBasketNow 함수형 고침 — 담기 검사 응답 뒤 그 행만 더함, 제출 성공은 올린 행 키만 뺌, 바구니를 쓰는 모든 곳이 이것을 쓰는지.
- TP2204-02 제출 이중 누름: 첫 누름 잠금 · 응답 뒤 최신 바구니 서명 비교 · 경고 확인은 경고 배너 뒤 새 누름만(BH-195).
- TP2204-04 401 · 403: 미리 검사 · 제출 401 → 세션 종료 표지 + 로그인 이동, 403 → 막음, 일시 장애(네트워크 · 5xx · 501)만 진행.
- TP2204-06 변경 행 [고치기] · 변경값 복원 · 도메인 변경 폼 물리 타입 · 보안 속성.
- TP2204-07 선택 = 처리 대상(숨은 선택 포함) · [필터에 맞는 전체 n건 고르기].
- TP2204-08 일괄 대상 제한(진행 중 신청 · 참조 남은 항목 제외 + 이유).
- TP2204-09 바구니 표 reflectBasket(고침 · 삭제 · 비움 · 오류 · 새 행).
- TP2204-10 단어 폼 칸 규칙 즉시 표시 · TP2204-11 같은 값 미리보기 규칙 위반 제외.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. TP2204-03(실제 API E2E)은 202b 병합 뒤라 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
