역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F04-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F04-fix1.md
작업: T-P2-G6F04 재리뷰 1 — 범위 `fe58bb6...e90cccc`(worktree t-p2-g6f04, 커밋 5cc62c7 · 625234c · e90cccc). 수정 1이 TPG6F04-02 ~ 08(치명 2 · 높음 5)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 7건이 고쳐졌는지 건마다 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다.
- 01 · 03의 충돌 알림 · 09 · 10은 followups(F-683)로 보냈으니 다시 적지 않는다.
## 중점
- 02: DictGridPage를 겉(계정 id를 key) · 속(DictGridInner)으로 나눈 방식 — 계정이 바뀐 뒤 이전 계정의 상태 · 늦은 응답 · 실행 취소가 새 계정 저장 키에 쓰이는 길이 남지 않았는지(alive 표지가 모든 비동기 뒤 쓰기를 막는지).
- 03: 불러올 때 남긴 행 서명(base · rowSig)과 같은 행은 바구니에 쓰지 않는지, 표에서 지운 행을 빼는 동작은 그대로인지, 약어 자동 채움 멈춤(abbrT)이 새로 만든 행의 자동 채움까지 막지 않는지.
- 04: 편집 세대(gen)가 방식 전환 · 칸 입력 · 붙여넣기에서 빠짐없이 올라가는지, 늦은 응답을 버리는 판정이 ?ids= · [고칠 항목 추가] · 바구니 상세 세 길 모두에 있는지.
- 05: 조회 전용 계정에서 저장 초안을 바꾸는 버튼이 숨김 · 흐리게 + PERMS 이유인지, 권한 없이 dictionaryCheckItems가 나가는 길이 없는지.
- 06: verdict()가 **지금 입력**에 대한 서버 판정만 쓰는지(낡은 판정 재사용 · 실패 뒤 실행 없음), 기다리는 동안 잠금이 실패 · 예외에서도 풀리는지(잠긴 채 남는 길), 두 번 눌러 두 번 담기는 길.
- 07: editable()이 찾기 결과 · ?ids= · [고칠 항목 추가] 세 곳에서 같은 함수인지, 상세 조회 실패 때 ‘고칠 수 있음’으로 넘어가지 않는지.
- 08: ?ids= 뒤에도 ?tab= · ?mode= 가 우선인지.
- 기존 단위 시험 6건의 가짜 서버를 ‘통과’ 답으로 바꾼 것(dict-request-page · fix1 · fix2)이 원래 확인하던 것을 없애지 않았는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F04-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
