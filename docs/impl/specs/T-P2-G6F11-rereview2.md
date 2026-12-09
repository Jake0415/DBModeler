역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F11-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F11-fix2.md, 설계 docs/arch/01-backend-architecture-v1.md §13.2(열람 범위)
작업: T-P2-G6F11 재리뷰 2 — worktree t-p2-g6f11. **수정 커밋 2건만 본다**: `git show 22e897a`(R1-01 · R1-02 — apps/api/src/dict/dict-usage.ts · apps/api/src/approvals/approvals.service.ts + 시험) · `git show a0032af`(R1-03 — packages/domain/src/std-align.ts `JUDGE_RULES_VER` 3 → 4 + 기대 시험 줄). 그 뒤의 병합 커밋 3ae175b(main → 브랜치)는 **생성물만** 본다(아래 마지막 항목) — main에서 들어온 다른 변경은 리뷰 범위가 아니다.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- 이전 지적 3건(R1-01 치명 · R1-02 · R1-03 높음)이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R1-04 · R1-05는 followups(F-711)로 보냈으니 다시 적지 않는다.
## 중점
- **R1-01(치명) 판정과 읽기가 같은 스냅샷**(dict-usage.ts `loadUsageRows` — `inSnapshot` 읽기 전용 REPEATABLE READ 트랜잭션 + 투영 SQL의 ‘판정한 그 상태 그대로인 버전’ 조건):
  - 열람 판정(visibleVersions — snapshotDocAccess 그대로)과 투영 읽기가 **같은 트랜잭션 연결**로 나가는지(트랜잭션을 열고도 풀의 다른 연결로 읽는 질의가 섞이지 않았는지), 건수(usageTotal) · 50건 자르기 · docImpact 집계도 같은 길인지.
  - 트랜잭션이 예외 · 조기 반환에서 닫히는지(연결 누수), 읽기 전용이 지켜지는지, 부른 쪽이 이미 트랜잭션(DbTx)이면 새로 열지 않는 갈래가 격리 수준이 낮은 트랜잭션에서 스냅샷 보장을 잃지 않는지(지금 그런 호출자는 없다고 보고함 — 있으면 근거 줄).
  - 상태 조건(model_versions.state = 판정 때 상태)이 **정상 행을 빼는 회귀**를 만들지 않는지(상태 값 표기 · NULL).
  - 작업자가 정한 것: 스냅샷 안에서는 ‘판정 시점에 작업본이던 버전의 그때 내용’이 보인다 — §13.2와 어긋나는지 의견 한 줄.
- **R1-02 섞인 막음의 400 detail.items**(approvals.service.ts create ⑥): 규칙 막음이 있어 400을 낼 때 예약만 겹친 항목이 `RESERVED_CLASH_MSG`로 합쳐지는지(입력 순서), 충돌뿐이면 그대로 409인지, 예약 잠금 순서 · 409를 먼저 내는 조건이 바뀌지 않았는지, 합친 항목 때문에 **볼 수 없는 다른 사람의 신청 정보**(문서 번호 · 신청자)가 응답에 실리지 않는지.
- **R1-03 판 올림**(packages/domain/src/std-align.ts): 바뀐 것이 그 상수 한 줄 + 주석 + 기대 시험 줄뿐인지 — **그 밖의 packages/* 변경이 수정 커밋 2건에 있으면 막는 실패**. 판이 다른 fresh 머리가 훑기에서 전체 재구축되는지(worker 통합 시험이 그 길을 확인하는지).
- **병합 커밋 3ae175b의 생성물**: apps/api/openapi/openapi.json · packages/api-client/src/generated/* · apps/api/src/dict/dict-check-context-contract.ts가 **명령으로 다시 만든 결과**로 보이는지(손으로 고친 흔적 — 조각과 다른 설명 · 빠진 operation). dict-check-context-contract.ts를 다시 옮긴 것이 조각(dict-check-context.openapi.json)과 같은지 한 줄.
- 조정자가 아는 것(지적하지 않음): 새 칸(impact · recheck · approveBlock · handledAny · 의견) 구현은 G6F16 · 판 4로 모든 판정 머리가 한 번 전체 재구축됨(의도) · E2E는 돌리지 않음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F11-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
