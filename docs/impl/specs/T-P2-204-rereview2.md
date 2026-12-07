역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-204-fix2.md
작업: T-P2-204 재리뷰 2 — 범위 `94ec2fb...0fc6817`(worktree t-p2-204)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- R1-01: 제출 성공 시 최신 바구니에서 제출 행 키만 빼고 사유 · 중복 사유 유지, 직접 등록 신규 · 변경 담기 함수형 갱신, 통째 저장 경로 0건.
- R1-02: 모든 대기 뒤 요청 본문 직전 최신 바구니 비교, 서명에 행 사유 · ver 포함.
- R1-03: 진행 = status 0 · 5xx만, 나머지 막음, 자동 미리 검사도 401 · 403 처리.
- R1-04: 전체 고르기 버튼 = 현재 필터 선택만 셈, 10,000 상한까지 이어 받기 · 안내.
- R1-05: 상세 조회 실패 행 제외 · ‘확인 실패’.
- R1-06: reflectBasket — 최신 바구니에 없는 원래 행 되살리지 않음, 같은 키 새 행 건너뜀, 변경 행 규칙 위반이면 앞 값 유지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. TP2204-03(실제 API E2E)은 202b 병합 뒤라 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
