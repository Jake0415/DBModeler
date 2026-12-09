역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F26-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F26-fix1.md, 결정 D-086(덧붙임 1 ~ 3 — 특히 3: 같은 속성 id는 첫 엔터티 행만 투영)
작업: T-P2-G6F26 재리뷰 1 — 수정 커밋 `64cc4388`만 본다(`git diff be12fd58 64cc4388`). worktree t-p2-g6f26.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 03 · 04 · 05가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’. 06(F-775) · 둘째 이후 같은 속성 id 행의 서버 판정 없음(F-776, D-086 덧붙임 3)은 다시 적지 않는다.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 01: sig = sha256Hex(JSON) 앞 32자 — 브라우저 · Node 같은 결과인지, 응답 어디에도 문서 ID가 남지 않는지(sig 외 칸 포함).
- 02: 판정 열쇠 (엔터티, 속성) · 첫 엔터티만 투영 — 화면이 서버 행을 다른 엔터티 행에 붙이는 길이 남았는지. 속성 id가 하나뿐일 때 열쇠를 속성 id로 두는 호환 처리의 위험.
- 03: model-doc snapshot.ts의 WeakMap extra 보존이 toSnapshot · 저장 · 해시 · 공동 편집으로 새지 않는지.
- 04 · 05: 실패 · 빈 목록에도 대기 · 시도 수 유지, 첫 응답 안 셈. 작업자가 포커스 뒤 요청 수 단언을 8 → ‘7 이상’으로 완화했다 — 이 완화가 지적 05의 검증을 무력화하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F26-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
