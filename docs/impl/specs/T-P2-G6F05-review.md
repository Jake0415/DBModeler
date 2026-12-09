역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F05.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md · D-072-p2-g6-approvals-contract-gaps.md, 목업 docs/ux/mockups/approvals.html + assets/app.js(목업 = 사양)
작업: T-P2-G6F05 리뷰 — 범위 `6934015...ba4a80c`(worktree t-p2-g6f05, 브랜치 Jake0415/t-p2-g6f05, 12파일). FE L3: 결재함 — 검사 결과 포트(checkPort.ts) · 문서 패널 · 카드 · 사유 칸 · 띠 · 막다른 곳 · 알림 문구 · 흐린 [자기 승인] · 모델 문서 부분.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업 일치(줄 근거): 문서 요약 줄 ‘검사 통과/실패 n건’(640 · 644) · 검사 결과 탭 · 반려 창(158 ~ 159) · 처리 뒤 알림 문구(943 ~ 956) · 대기함 막다른 곳 · 이력 줄.
- 권한: 결재 권한(appr.da · appr.biz · appr.final)이 없는 계정의 숨김 · 흐리게 + PERMS 이유, 조회 전용(다른 사람의 신청)에서 처리 버튼이 없는지, 열람할 수 없는 문서가 목록 · 링크 · 알림으로 새지 않는지.
- **흐린 [자기 승인] 추정**(apprRules.ts): ‘DA 단계 + 내가 신청자 + appr.da 있음 + 승인 버튼 없음’으로 추정한다 — 최종 승인자 없음(BH-approvals-108)과 구분하지 못하는 것은 조정자가 안다(D-072 — 계약 칸 `approveBlock` 뒤 고침). 이 추정이 **할 수 있는 승인을 막거나, 막아야 할 승인을 여는** 길이 있는지만 본다.
- 실행 직전 `/auth/me` 다시 확인 · 반려 표시 직전 상세 다시 받기: 늦은 응답 · 연속 클릭 · 문서가 바뀐 뒤 옛 상태로 실행하는 길, 요청이 두 번 나가는 길.
- 검사 포트: `dictionary/request/check.ts`의 읽기 함수만 쓰는지(그 파일을 고치지 않았는지), 검사 결과가 없을 때 ‘통과’로 보이는 길이 없는지, 403 · 실패를 삼키지 않는지.
- 다른 화면 파일 호출(dictionary/request의 basket.ts addRows · redo.ts redoRows · basketStore updateBasketNow): 공개 함수만 부르는지, 결재자 브라우저에서 신청자 바구니 키를 쓰는 길(계정 섞임)이 없는지.
- 시험 강도: 새 단위 시험 28건 · 기대를 바꾼 옛 시험 5곳이 원래 확인하던 것을 없애지 않았는지(문구만 바꾼 것인지).
- 조정자 결정(지적하지 않음): 의견 남기기 · 검사 결과 칸 · 목록 건수 · 막힌 이유는 계약(G6F15) 뒤 연결 회차에서 한다. 실행 취소 · 재추가 종류는 P3(D-072). 대기함에서도 최종 승인 알림에 [확정본 보기] · [이 확정본으로 DDL] 둘 다 다는 것은 합격 시험 기대에 맞춘 것 — 목업(대기함이면 DDL만)과 다른지 줄 근거로 확인만 해 ‘참고’에 적는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 지적마다 [TPG6F05-nn] 심각도 · 파일:줄 · 문제 · 근거 · 제안. 50줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
