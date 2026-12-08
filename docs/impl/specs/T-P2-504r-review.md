역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-504r.md, 결정 docs/impl/decisions/D-064-p2-504-after-fix5.md, 재리뷰 원문 docs/impl/reviews/T-P2-504-rereview5.md(R5-01 ~ 04)
작업: T-P2-504r 리뷰 — 범위 `3d65ea8...524c94d`(worktree t-p2-504r, 브랜치 Jake0415/t-p2-504r). FE: 칸 단위 대조를 ‘흐름 행 고정 규칙’(pin.ts) 하나로 바꿈.
모델 · effort: gpt-6.2-sol · high
## 중점
- R5-01 ~ 04가 고쳐졌는지.
- 규칙이 하나인지: 요청을 보내는 모든 곳(작업자 보고 표 — 신청 문서 조회 · 처음 미리보기 · 적용 시작 · flow ① ~ ④ · 409 자동 재미리보기)이 직전에 pinGate를 지나고 본문을 사본에서 만드는지. 옛 대조(requestOf · rebuild · staleInputs 등)가 남지 않았는지. 결과 불명 재시도(TP2504-04)는 의도한 예외.
- 깊은 비교(sigOf)가 행의 모든 칸 · 입력 칸을 덮는지, 반대로 화면 갱신마다 바뀌는 무관 칸 때문에 정상 흐름이 늘 멈추지 않는지(거짓 stale).
- building(hold): 삭제 표시 · 요청 보류 · 창 유지, building이 풀린 뒤 흐름이 이어지거나 다시 시작할 길이 있는지.
- 권한 · 계약: 요청 모양이 std-align 계약과 같은지(StdAlignPreviewRequest minItems 1 등).
- 시험 강도 · 숨은 skip.
- 지적하지 않음: F-617 · F-618 · F-610 · R3-01(D-060).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2504r-). 보고는 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
