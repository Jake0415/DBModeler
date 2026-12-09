역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 4 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F03-rereview4.md, 수정 5 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix5.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md
작업: T-P2-G6F03 재리뷰 5(마지막) — 범위 `047363c...e54b006`(worktree t-p2-g6f03, 커밋 1건 — apps/web/src/pages/dictionary/DictionaryPage.tsx · request/RequestPanel.tsx · request/late.ts(설명 한 줄) + apps/web/test/dict-request-fix8.test.ts(새 파일) · dict-request-fix7.test.ts · panelHarness.tsx). 수정 5가 TPG6F03-R4-01(치명)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · high (수정 5 회차)
## 규칙(속도 규칙 1)
- 이전 지적 1건이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R3-02 · R3-03은 followups(F-710)이니 다시 적지 않는다.
## 중점
- **길 1 — 늦은 다시 신청 응답**(DictionaryPage.tsx 180 ~ 182 · 200 · 203 · 223): 조회를 시작할 때 `lateGuard`로 계정 epoch를 잡고 **반영 전에** 확인하는지(`if (!fresh() || !r || !stillMine()) return;`) — 확인 뒤 반영까지 사이에 await가 끼는지, 버린 응답이 바구니 · 초안 · 띠 · 알림 · 주소 어느 것도 건드리지 않는지. late.ts의 조건을 따로 다시 적은 곳이 없는지.
- **길 2 — 여는 값에 ‘만든 계정’**(RequestPanel.tsx 57 ~ 58 `PanelOpen.by` 필수 · 100 ~ 103 `openForAccount(o, uid)` · 1427, DictionaryPage.tsx `rq`를 넣는 8곳 — 64 ~ 69 · 145 ~ 146 · 164 · 217 · 457 · 594 · 692 · 1021 ~ 1022):
  - `rq`를 만드는 곳이 **빠짐없이** `by`를 넣는지(8곳 밖에 여는 값을 만드는 곳), `by`에 넣는 `me.id`가 **값을 만든 순간의 계정**인지 — 비동기 뒤에 만드는 곳([변경 담기] 일괄의 상세 조회 594 · 다시 신청 217)에서 **응답 시점의 새 계정 id**가 들어가 앞 계정이 받은 자료가 새 계정 것으로 표시되는 길(있으면 치명). 작업자는 594에 epoch 확인을 넣지 않았다고 보고했다(‘값은 by가 앞 계정이라 패널이 뺀다’) — 그 말이 맞는지 줄로 확인한다.
  - 패널이 `o.by === uid`가 아니면 chg · copy · name · redo를 빼는지, 이 네 값 밖에 앞 계정 것이 넘어가는 칸이 없는지. 첫 렌더부터 걸러지는지(effect 뒤가 아니라 렌더 중 판정).
  - **정상 열기가 빈 폼으로 열리는 회귀**: 같은 계정의 [다시 신청] · [변경 담기] · [복사] · 주소(?req · ?basket)로 연 값이 `by` 불일치로 빠지는 경우 — `me`가 아직 안 온 첫 렌더에 만든 값(145 ~ 146 처음 값 · reqOf)의 `by`가 비어 있거나 임시 값이라 로그인 확인 뒤에도 계속 불일치인 길.
  - 작업자가 정한 것: 계정이 바뀌어도 상위의 `rq`는 비우지 않는다(값의 소유자만으로 막음 · A로 돌아오면 A의 값으로 다시 열림). 조정자는 받을 생각이다 — 이 선택으로 남는 노출 길만 본다.
- **시험**(dict-request-fix8.test.ts 11건): DictionaryPage를 그리고 /auth/me 응답을 바꿔 계정을 바꾸는 방식 · MutationObserver로 ‘한 번도 그려지지 않음’을 확인하는 단언이 실제로 패널 영역을 지켜보는지(관찰 대상이 비어 항상 통과하는 시험이 아닌지). fix7에서 `openForAccount` 시험 3건을 새 인자에 맞춘 것이 기대를 느슨하게 바꾼 것이 아닌지.
- 조정자가 아는 것(지적하지 않음 — followups로 올림): 버린 다시 신청의 주소 `?redo=`가 남고 새 계정으로 다시 묻지 않음(낮음) · [변경 담기] 일괄 뒤 새 계정에 빈 패널이 열리고 고른 항목이 풀림(낮음, 값 노출 없음) · 앞 계정 때 뜬 공용 토스트.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F03-R5-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
