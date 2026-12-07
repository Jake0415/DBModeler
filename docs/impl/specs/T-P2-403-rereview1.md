역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-403-fix1.md
작업: T-P2-403 재리뷰 1 — 범위 `4dd4ffd...4f4e221`(worktree t-p2-403)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2403-01: 로그아웃 · 토큰 교체(세션 행 삭제) 뒤 쓰기는 즉시 거부 · 연결 닫힘(쓰기 메시지마다 세션 행 확인 + COLLAB_SESSION_CHECK_MS 주기). 읽기 연결이 최대 주기만큼 방송을 더 받는 것은 조정자 수용(즉시 NOTIFY는 followups).
- TP2403-02: connected에서 세션 · 사용자(rev · 중지 · 기한 · 역할 · 담당) 재판정 — 인증 ~ 등록 경합 닫힘.
- TP2403-03: 검증 · 보정 모두 양 끝 속성 생존 기준.
- TP2403-04: 사용자 갱신 + 보정 = 한 묶음(같은 트랜잭션 · 연속 seq · ACK는 둘 다 커밋 뒤), 묶음을 나누지 않음.
- TP2403-05: 문서 이름 소문자 정규형만 — 변형은 not-found.
- TP2403-06: 새 엔터티(또는 attrs 맵) 트랜잭션의 하위 속성 색인.
- TP2403-07: 진행 중 저장 기한(COLLAB_SAVE_OP_TIMEOUT_MS) · 결과 불명 시 다시 읽어 판정 · 복구 뒤 seq 연속 · ACK.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. TP2403-08(F-394) · 09(F-395)는 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2403-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
