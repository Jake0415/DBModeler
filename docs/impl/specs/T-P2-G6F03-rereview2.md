역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F03-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix2.md
작업: T-P2-G6F03 재리뷰 2 — 범위 `9150f97...32b3193`(worktree t-p2-g6f03 — apps/web/src/pages/dictionary/request/cascade.ts · submit.ts · RequestPanel.tsx + 시험 5). 수정 2가 재리뷰 1의 남은 3건(R1-05 · R1-08 안 고쳐짐 · R1-10 회귀)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 3건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R1-11과 앞 회차에서 followups로 보낸 것은 다시 적지 않는다.
## 중점
- R1-05(cascade.ts `cascadeOf`): 분해 결과가 있을 때 ‘미확인이 아니면서 이름이 그 단어인 조각’만 바꾸는지 — 다른 단어 안의 같은 글자(예: 고객사 안의 고객)를 건드리는 길이 남았는지. 분해 결과가 없는 용어를 자동 변경에서 빼고 ‘직접 확인’으로 안내하는지(글자 바꾸기 갈래가 정말 없어졌는지). 약어 쪽에 남긴 글자 바꾸기(조합 약어가 아닐 때)가 목업 dictionary.html의 연쇄 변경 계산과 같은지 — 약어 일부만 우연히 같은 용어의 약어를 잘못 바꾸는 길.
- R1-08(submit.ts `requestDenyText`): 권한 안내가 PERMS `dict.request`의 이름 · 허용 역할과 ROLE_NAME에서만 만들어지는지(박아 둔 역할 글자가 남았는지), 조회 전용 바구니 · 서버 검사 403 · 신청 403 세 곳이 같은 함수를 쓰는지.
- R1-10(RequestPanel `chgRun`): 버전 조회 · 문맥 대기 뒤 응답을 반영하기 전에 대상(종류 · id · 버전) · 입력값 · 열린 폼이 누를 때와 같은지 확인하는지 — 다르면 바구니를 바꾸지 않는지. 서명을 ‘매 그리기 때’ 잡는 방식이 **같은 값인데도 응답을 버리는** 경우(다시 그리기만 일어난 때)를 만들지 않는지, 잠금(chgBusy)이 실패 · 예외에서도 풀리는지.
- 옛 시험을 반대 기대로 바꾼 곳(‘분해할 수 없을 때도 모든 일치’ → 직접 확인 안내)과 403 글자 시험 3곳이 단언을 느슨하게 만들지 않았는지.
- 조정자가 아는 것(지적하지 않음): 권한 안내 문장 꼴이 목업 780과 다르다(목업 · BH-192 · 198 시험을 이 글 기준으로 고친다 — F-692). 합격 E2E 실패 192(시험 고침) · 177 · 201(BE G6F11 몫). 사전 목록 상세 패널의 조회 전용 안내는 이번 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F03-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
