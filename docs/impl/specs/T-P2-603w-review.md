역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-603w.md · T-P2-603.md(꽂는 자리 계약), 목업 docs/ux/mockups/model.html 45 · 162 ~ 184줄 · approvals.html 912 · 917 · 919 · 952 ~ 953줄(필요한 줄만)
작업: T-P2-603w 리뷰 — 범위 `a639e92...9f8eef4`(worktree t-p2-603w, 브랜치 Jake0415/t-p2-603w). FE L2: 603 부품을 /model 화면에 꽂음(머리 #confirm-btn · 잠금 띠 #ban-lock · #ver 배지 · ⋯ 확정본 보기 · 오른쪽 패널 PN-38) · 포트를 602 생성물 · api.call로 · 승인 토스트 인원 수(stepApprovers).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 권한: #confirm-btn은 model.submit 있는 사람만(없으면 DOM 없음 — R-17 · F-014), 잠금 · 저장 안 됨이면 흐리게+이유. /model?snap= 열람 판정.
- 꽂음이 406w 세션 상태(저장 확인 순번 · unsaved · 잠금)와 맞는지 — 저장 안 된 편집이 있는데 신청이 열리지 않는지(host.ts).
- 포트 전환: 생성물 형 · Idempotency-Key 필수 헤더 · 오류 응답(422 VALIDATION_MODEL_CHECK · 409 · 403 · 404) 처리가 이전과 같은지.
- 토스트: n명 · 0명(멈춤 danger) · null 문구가 목업과 같은지.
- 시험 강도: 새 시험이 실제 동작을 단언하는지(숨은 skip · 통과만 하는 시험 없음).
- 조정자 결정(지적하지 않음): /model?snap= 캔버스가 아직 작업본을 그림(사본 그리기는 406 몫 — 후속). 모델 검증 operation이 생성물에 없어 modelCheckPort null(D-036). 실제 화면 확인은 병합 뒤 606 S-25.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2603w-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
