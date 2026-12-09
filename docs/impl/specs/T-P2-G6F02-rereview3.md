역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-rereview2.md, 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F02-fix3.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md, 목업 docs/ux/mockups/model.html 1508 ~ 1517(확정 신청 실행 순서)(목업 = 사양)
작업: T-P2-G6F02 재리뷰 3 — 범위 `1450af4...c116732`(worktree t-p2-g6f02, 커밋 1건 3파일 — apps/web/src/pages/model-confirm/ConfirmPanel.tsx + apps/web/test/modelConfirmHarness.tsx · model-confirm-g6f02-fix3.test.ts(새 파일)). 수정 3이 TPG6F02-R2-01 · R2-03(높음)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · high (수정 3 회차)
## 규칙(속도 규칙 1)
- 이전 지적 2건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R2-02는 조정자가 기각했다(본문이 같으면 같은 멱등 키가 맞음 — 시험 한 건으로 고정). R2-04는 R2-01에 묶었다. R2-05는 followups(F-712). 다시 적지 않는다.
## 중점
- **R2-01 간직한 신청을 쓰기 전 확인**(ConfirmPanel.tsx `go()`의 간직본 사용 앞): 지금 제출 대상(submitTarget — areaId · ver · expectedSeq · expectedRev)과 간직본을 견주고, 간직할 때의 계정 epoch(`identityEpochNow()` → Sent.epoch)와 지금 epoch를 견준다. 다르거나 지금 제출 대상이 없으면 간직본과 멱등 키를 버리고 새 흐름.
  - 견준 뒤 ~ POST 사이에 await가 끼어 대상 · 계정이 바뀔 수 있는 틈이 남았는지.
  - **앞 계정의 본문 · 멱등 키가 새 계정으로 나가는 길**이 남았는지(D-056) — 버릴 때 키도 함께 버리는지, 버린 뒤 새 흐름이 판정 · 막음 · 연결 문서 확인을 처음부터 다시 타는지.
  - 반대로 **정상 재전송이 막히는 회귀**: 대상 · 계정이 그대로인데(처리 중 409 · 응답 유실 뒤 같은 입력) 간직본을 버려 새 키로 두 번 신청되는 길 — expectedRev를 비교에 넣은 것(작업자가 정함)이 재전송 사이에 저절로 바뀌는 값이라 항상 ‘다름’이 되지 않는지.
  - ‘지금 제출 대상이 없으면 다름’(cur가 edit 아님)의 안내가 ‘작업 버전이 바뀌었습니다’로 맞게 나오는지, 버튼 잠금 · 진행 표시가 남지 않는지.
- **R2-03 POST 바로 앞 재확인**(`refused()`): 보류 · 권한 · 잠금 확인을 한 함수로 묶어 맨 앞 · 판정 뒤 · POST 바로 앞(본문 확정 뒤, **간직본 재전송 길 포함**)에서 부르는지. 세 곳이 같은 함수인지(조건을 따로 적은 곳), 거절 안내 글자가 길마다 같은지, 안내 순서(R1-07 — 보류 · 권한 · 잠금 → 판정 → 막음 안내 → 끝난 연결 문서 → 대상 확인 → POST)가 그대로인지.
- **시험**(model-confirm-g6f02-fix3.test.ts 10건): 결과(나간 요청 수 · 본문 · 멱등 키 · 안내 글자)를 확인하는 단언인지. 시험 도우미에 더한 `ConfirmLive`(setHost · setMe)가 시험 전용인지 — 제품 묶음에 들어가지 않는지 한 줄.
- 조정자가 아는 것(지적하지 않음): 합격 E2E 343 · 453 · 525(F-689 · 시험 고침) · 361(F-704, G6F16) · E2E는 이번 회차에 돌리지 않음 · ConfirmPanel.tsx 줄 커버리지 96.77%(조정자 측정).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F02-R3-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
