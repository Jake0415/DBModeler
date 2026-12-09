역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F02-fix1.md
작업: T-P2-G6F02 재리뷰 1 — 범위 `8d1d922...ffed275`(worktree t-p2-g6f02, 커밋 d088793 · ffed275, 14파일 — apps/web/src/pages/model-confirm/** + ModelPage.tsx 한 줄 + 시험). 수정 1이 TPG6F02-01 ~ 05(높음 5) · 09 · 07을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 7건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- 06 · 08(F-688) · 525 · 450 · 370 · 343(F-689)은 followups로 보냈으니 다시 적지 않는다.
## 중점
- 01(stdJudgePort.ts overlayDoc · confirmRules.ts reqLinks · reqEnded · ConfirmPanel go): 신청 가부가 **검증된 항목 판정**으로만 정해지는지 — 문서 번호(reqDoc)만으로 막음을 풀거나 만드는 길이 남았는지. 보정 ffed275(‘끝난 연결 문서가 그 속성 이름의 단어 신청을 품으면 막음’)이 서버(packages/rules std-judge)보다 **넓게** 막는다 — 서버가 허용하는 정상 신청을 화면이 잘못 막는 경우(관계없는 끝난 문서 · 같은 글자가 든 다른 단어)가 생기는지.
- 02(judgeStateOf · fetchJudge · useConfirmCtl judgeNow): 지금 영역 · 버전 · 저장 순번과 맞는 끝까지 읽은 판정만 신청 가부에 쓰는지, 이전 판정을 ‘참고로 보이는’ 표시가 신청 가부나 막음 건수에 새는 길이 없는지, 신청 직전 다시 읽기(4회 × 1.5초)가 패널 닫힘 · 영역 바뀜 뒤에도 계속 돌거나 늦게 반영하는지.
- 03: 화면 검사에 넘기는 DBMS가 서버(apps/api model-versions.service.ts 267)와 같은 값 · 같은 기본값인지(시스템에 DBMS가 없을 때).
- 04(ConfirmPanel go): 실행 잠금이 실패 · 예외 · 이른 반환 모든 길에서 풀리는지(다시 누를 수 없게 남는 길), POST 직전 다시 확인이 최신 값(live ref)을 보는지, 패널을 닫은 뒤 늦은 응답이 화면 · 알림을 바꾸지 않는지.
- 05(submitOutcome): `idempotency_in_progress`에서 같은 키 · 같은 본문을 유지하는지, `idempotency_key_reused`와 실제 버전 중복을 가르는 기준이 서버 응답 칸(apps/api의 409 detail)과 같은지.
- 09 · 07: [관계 열기]에서 작업 패널이 정리되는지, 편집할 수 없는 사용자에게 [입력] · [예외…]가 숨겨지는지(목업 model.html 1262 ~ 1269 · 1474).
- 신청 직전 확인 순서를 목업(1508 ~ 1517 — 막음 → 끝난 문서)과 다르게(끝난 문서 → 막음) 둔 것이 사용자에게 틀린 안내를 내는 경우가 있는지는 참고로.
- 조정자가 아는 것(지적하지 않음): 453은 시험이 판정 투영 worker를 띄우지 않아서다(시험 고침). 사전 신청 회수 · 반려 뒤 서버 투영이 다시 만들어지지 않는 것은 BE 몫(G6F16). docView.ts는 model-doc 읽기 함수가 나올 때까지 둔다. 엔터티 쪽 ‘엔터티 용어 신청 중’(stdJudgePort 60)은 그대로 둔다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F02-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
