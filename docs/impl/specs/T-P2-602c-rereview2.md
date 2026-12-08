역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602c.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-602c-rereview1.md
작업: T-P2-602c 재리뷰 2 — 범위 `2a9e69f...ab1b00c`(worktree t-p2-602c, 수정 2 커밋 092f70e RED · ab1b00c GREEN). **속도 규칙 1: 이전 지적 TP2602c-R1-01 · R1-02(치명)가 고쳐졌는지 + 고친 부분만 본다.** 새로 나온 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- R1-01: verifyFresh가 resync 뒤 DB를 다시 읽어 메모리와 맞춘 최신 행으로 판정하는가. review 회차(reviewEpoch) · 접속별 문 admit()이 beforeSync에서 SyncStep1 응답 전 마지막 await 뒤 동기로 확인하는가 — 결재 대상 엔터티가 볼 수 없는 연결에 한 번도 나가지 않는가.
- R1-02: 세션 조회 대기 중 review 전환 · 닫힘이 일어나면 그 메시지가 거부되는가. 다른 연결 영향 없음.
- R1-03(F-542): 다시 시도 타이머를 문서 인스턴스별 하나로 정리한 것이 맞는지(별도 시험 없음 — F-542 닫음 근거로 볼 수 있는지 의견만).
- 기존 연결 · 편집 흐름에 회귀(모든 sync 지연 · 교착)가 없는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n(치명 n · 회귀 높음 n) 또는 통과, 이전 지적마다 고침 / 안 고침 판정 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602c-R2-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
