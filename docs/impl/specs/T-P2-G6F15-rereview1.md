역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F15-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F15-fix1.md
작업: T-P2-G6F15 재리뷰 1 — 범위 `1711d6b...3b72b4b`(worktree t-p2-g6f15, 10파일). 수정 1이 TPG6F15-01 ~ 07(치명 1 · 높음 5 · 중간 1)과 조정자 추가 A · B를 반영했는지 + 고친 부분만 본다. 계약 작업이라 고친 것은 조각의 규칙 문장 · 스키마 · domain 묶음 · 계약 시험이다(BE 구현은 G6F16).
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 7건 + A · B가 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- 08은 followups(F-695)로 보냈으니 다시 적지 않는다.
## 중점
- 01: `APPR_PART_ACTS` · `isApprPartAct`(packages/domain/src/approval.ts)가 comment · submit · 서버 이력을 빼는지, 조각 네 곳(의견 operation · 상세 · 목록 · 이력 act 설명)의 문장이 ‘의견만 남긴 뒤 결재선 권한이 회수된 계정은 상세 404 · 목록 제외’를 BE가 시험으로 옮길 수 있게 빠짐없이 적었는지. 서버 이력(attach_final 등)을 참여에서 뺀 것이 **지금 볼 수 있는 사람을 못 보게 만드는** 경우가 있는지(지금 BE는 act를 가리지 않는다 — access.ts 171 · approvals.sql.ts 31과 견줘).
- 02 · 03: 건수 · 경고 유무 · 다른 신청 번호에 열람 판정을 적용한다는 문장이 스키마 설명에 있고 서로 모순이 없는지.
- 04: approveBlock을 주는 네 조건이 rules approval-flow.ts 156 ~ 172의 판정 순서와 같은지 — 값이 나와야 하는데 안 나오거나, 나오면 안 되는데 나오는 조합.
- 05: `recheck`를 oneOf(ApprovalRecheckDict | ApprovalRecheckModelDoc)로 나눈 스키마가 **기존 응답(칸 없음)** 을 막지 않는지(선택 칸 유지), 두 스키마가 서로 구분되는지(둘 다 맞는 응답이 없는지), 옛 이름 ApprovalRecheck를 지운 것이 다른 조각 · 앱 사본 · 생성 형을 깨지 않는지.
- 06 · 07: n(모델 = 제출 사본의 엔터티 수 · 옛 문서 0) · handledAny(APPR_PART_ACTS 기준) 정의가 목업(approvals.html 272 ~ 273 · model.html 1524)과 같은지.
- A: `apprActLabel('recheck_fail')` 글자가 목업 approvals.html 895 ~ 899와 같은지. 이 라벨 변경이 rules의 단계 판정(NOT_STEP_APPROVAL 등 글자에 기대는 판정)을 바꾸지 않는지.
- B: DictUsage(닫힌 객체 11칸) · usages maxItems 50 · usageTotal(선택 칸) — 기존 응답(빈 배열)을 막지 않는지.
- 생성물(types.gen · openapi.json · 앱 계약 사본)이 조각과 같은지.
- 조정자가 아는 것(지적하지 않음): apps/api/test/approvals/approvals-unit.test.ts 106이 옛 라벨을 기대해 실패한다(한 줄 고침을 따로 지시함). 감사 종류 이름 ‘재검사 실패’(approvals.service.ts · audit/kinds.ts)는 이력 글자와 다른 것이라 그대로 둔다. APPROVALS_OPS 앱 사본 설명 미갱신.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F15-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
