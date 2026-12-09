역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F03-rereview3.md, 수정 4 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix4.md · 덧붙임 D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix4b.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md
작업: T-P2-G6F03 재리뷰 4 — 범위 `a8d1e43...047363c`(worktree t-p2-g6f03, 커밋 41d4a43 · 047363c — apps/web/src/pages/dictionary/request/RequestPanel.tsx · late.ts(새 파일) + apps/web/test/dict-request-fix7.test.ts). 수정 4가 TPG6F03-R3-01(치명)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · high (수정 4 회차)
## 규칙(속도 규칙 1)
- 이전 지적 1건이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R3-02 · R3-03은 followups(F-710)로 보냈으니 다시 적지 않는다.
## 중점
- **R3-01 늦은 응답**(late.ts `lateGuard` + RequestPanel.tsx addRun · chgRun · editRow): 세 곳이 같은 함수를 쓰는지, 요청 시작 때 잡은 계정 epoch와 견주는지, RequestPanel.tsx에 따로 적은 epoch · alive 비교가 남지 않았는지. 버린 뒤 진행 표시 · 잠금이 남지 않는지.
- **덧붙임 — 계정이 바뀌면 남은 폼 상태를 넘기지 않음**(RequestPanel.tsx 89 ~ 100 `openForAccount` · 102 `PanelBody` · 1417 ~ 1427 겉 `RequestPanel`): 작업자는 지시한 방법(DictionaryPage.tsx에 key 한 줄) 대신 **패널 안에서** 해결했다 — 겉 컴포넌트가 ‘이 열기를 연 계정’을 적어 두고 `<PanelBody key={uid} open={openForAccount(…)}>`로 안쪽을 새로 만들며, 연 계정이 아니면 변경 대상(chg) · 복사 값(copy) · 검색어(name) · 다시 신청 띠(redo)를 뺀다. 조정자는 이 방법을 받아들일 생각이다 — 아래만 본다.
  - 앞 계정이 연 변경 폼 · 새 항목 폼 · 다시 신청 띠(앞 계정의 문서 번호 · 반려 의견)가 새 계정 화면에 **한 프레임이라도 그려지는 길**(겉 컴포넌트가 계정을 적는 시점이 렌더 뒤(effect)라 첫 렌더에 앞 계정 값이 넘어가는 경우).
  - ‘열기를 처음 받은 때의 계정’ 기억이 틀어지는 길: 같은 nonce의 열기가 다시 들어올 때, 계정 A → B → A로 돌아올 때(A의 여는 값이 다시 적용되는 것은 작업자가 보고함 — A 자신의 것이라 둠), 패널이 닫혔다 다시 열릴 때 옛 기억이 남아 **새 계정이 정상으로 연 열기의 값을 빼 버리는** 회귀(정상 [변경 담기] · [복사]가 빈 폼으로 열림).
  - 걸러 내는 네 값 밖에 앞 계정의 것이 패널로 넘어가는 다른 prop · 저장소(바구니는 계정별 저장 — basketStore.ts 49)가 있는지.
  - 같은 계정으로 나(/auth/me)를 다시 확인했을 때 key가 그대로라 입력하던 값이 남는지(회귀 방지 시험이 있다고 보고함).
- 고친 앞 회차 시험 2건의 끝 단언(‘버린 뒤 다시 누르면 새 요청’ → ‘변경 폼 없음 · 요청이 더 나가지 않음’ 등)이 **결함을 감추려 느슨하게 바꾼 것인지, 동작이 바뀌어 맞게 고친 것인지**.
- 시험(dict-request-fix7.test.ts 14건)이 결과(폼 닫힘 · 값 없음 · 계정별 바구니 줄 수)를 확인하는 단언인지.
- 조정자가 아는 것(지적하지 않음): 앞 계정 때 뜬 알림(공용 토스트)은 사라질 때까지 남는다 · DictionaryPage의 다른 계정별 상태(고른 행 등)는 범위 밖 · 수정 4 첫 커밋(41d4a43)에서 RequestPanel.tsx 8곳을 node 스크립트로 바꿨다(결과는 diff로 본다).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F03-R4-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
