역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F02-fix2.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-057-p2-407-ended-request-block.md(없으면 `ls docs/impl/decisions | grep D-057`로 찾는다), 목업 docs/ux/mockups/model.html 1508 ~ 1517(확정 신청 실행 순서)(목업 = 사양)
작업: T-P2-G6F02 재리뷰 2 — 범위 `ffed275...1450af4`(worktree t-p2-g6f02, 7파일 — apps/web/src/pages/model-confirm/confirmRules.ts · useConfirmCtl.ts · ConfirmPanel.tsx · CheckPanel.tsx + 시험 3). 수정 2가 TPG6F02-R1-01 · R1-02 · R1-05(높음) · R1-07(순서)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 4건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- R1-06은 followups(F-707)로, 06 · 08은 F-688로 보냈으니 다시 적지 않는다.
## 중점
- **R1-01 끝난 문서 막음 근거**(confirmRules.ts `reqEnded`): 그 문서에 **이 속성과 이름이 같은 term 항목**이 있을 때만 막음 근거인지(문서 반려 · 회수 또는 그 항목 모두 반려) — 서버 std-judge linkState · D-057과 같은 조건인지. ffed275의 단어 신청 갈래와 `passes` 인자가 남지 않았는지. 일치 항목이 없는 문서를 원인으로 표시하지 않는지.
- **R1-02 판정 대상 = 제출 대상**(useConfirmCtl.ts `judgeNow(alive)` · ConfirmPanel.tsx `go()`):
  - 시작할 때 영역 · 버전 · 저장 순번 · 캐시 키를 고정하고 읽기 앞뒤로 견주는지 — **견준 뒤 ~ POST 사이**에 await가 끼어 대상이 바뀔 수 있는 틈, 캐시를 고정한 키가 아닌 지금 키에 쓰는 길.
  - POST 직전 ‘판정 대상(areaId · ver · seq) = 제출 대상(submitTarget)’ 확인이 **모든 제출 길**(패널 [확정 신청] · 검증 패널 [확정 신청 계속] · 간직한 신청 다시 보내기)에 있는지.
  - 판정이 pending · failed · moved · stopped일 때 신청이 나가는 길이 없는지, 그 뒤 버튼 잠금 · 진행 표시가 남지 않는지(다시 누를 수 있는지).
  - [확정 신청 계속]의 ‘판정 없음’ 흐림이 aria-disabled + 이유 안내(D-070 2 패턴)인지 — 이전 판정 건수를 신청 가부에 쓰지 않는지.
- **R1-05 결과를 모르는 신청 다시 보내기**(ConfirmPanel.tsx `unsettled`): 처리 중 409 · 응답 유실 뒤 입력이 그대로면 **실제 보낸 본문 · 키**를 그대로 보내는지, 입력(영역 · 버전 · 사유 · 참조자)이 바뀌면 새 본문 · 새 키인지, 참조자 기본값이 늦게 와도 같은 입력으로 보는 판정(ccPick = null)이 **사용자가 참조자를 직접 비운 경우**와 헷갈리지 않는지, 결과가 확정(성공 · 4xx 확정 실패)되거나 대상이 바뀌면 비우는지.
  - 작업자가 정한 것: 간직한 신청을 다시 보낼 때 판정 · 막음 · 연결 문서 확인을 건너뛴다(보류 · 권한 · 잠금 확인은 먼저) — **권한이 그 사이 회수됐거나 다른 계정으로 바뀐 경우**(D-056)에 앞 계정의 본문 · 키가 새 계정으로 나가는 길이 있는지. 서버가 같은 키를 같은 본문으로만 받는지는 조정자가 안다(지적하지 않음).
- **R1-07 안내 순서**: go()가 보류 · 권한 · 잠금 → 판정 → 막음 안내 + [모델 검증 열기] → 끝난 연결 문서 → 대상 확인 → POST 순서인지(목업 1508 ~ 1517).
- 시험 도우미(modelConfirmHarness.tsx `#bump-seq`)는 시험 전용 — 제품 묶음에 들어가지 않는지만 한 줄.
- 조정자가 아는 것(지적하지 않음): 합격 E2E 실패 343 · 453 · 525(알려진 실패 — F-689 · 시험 고침) · 361(단어 신청 회수 뒤 화면은 막지 않고 서버가 422 — 서버 투영 몫 F-704, G6F16). 머리 [확정 신청 n] 배지는 화면 표시 판정 건수 그대로(손대지 않음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F02-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
