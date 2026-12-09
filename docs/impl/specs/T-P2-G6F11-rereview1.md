역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F11-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F11-fix1.md, 설계 docs/arch/01-backend-architecture-v1.md §13.2(열람 범위)
작업: T-P2-G6F11 재리뷰 1 — 범위 `819e70a...ce78f5a`(worktree t-p2-g6f11, 커밋 5e264a9 · de0dcb8 · b23e1d7 · ce78f5a — apps/api dict-usage.ts · doc-impact.ts · approvals.service.ts · audit/kinds.ts · std-align-calc.ts · std-align.service.ts, apps/worker judge/rows.ts · build.ts, packages/rules/src/std-align.ts + 시험). 수정 1이 TPG6F11-01(치명) · 02 ~ 05 · 07(높음) · 08(중간) · 06(범위 줄임)을 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 8건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
- 09는 followups(F-697)로 보냈으니 다시 적지 않는다.
## 중점
- **01(치명) 열람 범위**: dict-usage.ts `visibleVersions` → `loadUsageRows`.
  - 결재 중 사본 판정이 모델 버전 조회가 쓰는 함수(model-versions visible-doc `snapshotDocAccess`)를 **그대로** 쓰는지 — 조건을 다시 적은 곳이 있으면 어긋나는 조합(신청자 · 결재선 · 이미 처리한 사람 · 시스템 관리자 · 회수된 문서 · 반려된 문서).
  - 목록 · 건수(usageTotal) · 50건 자르기 · docImpact 집계가 **모두 같은 필터 뒤**인지 — 건수만 필터 전 값이라 숨은 사본의 존재가 숫자로 새는 길, 정렬 · 자르기 순서로 새는 길.
  - 범위 밖 시스템 · 지운 영역 · 남의 작업본(작업본은 누가 볼 수 있는지 — §13.2)이 빠지는지. 확정본이 없는 영역은 열람 계정에게 0건인지.
  - 작업자가 정한 것: 상세 사용처 목록 = 영역마다 ‘볼 수 있는 가장 새 버전’의 행. 이 선택이 §13.2 · 목업(dictionary.html 사용처 표)과 맞는지 의견.
- **07 영향 계산**(doc-impact.ts): 상태별(작업본 · 결재 중 · 확정본) 집계가 01과 같은 필터를 쓰는지, 지금 사용처 0 · 이전 확정본에 남음 → 삭제 주의가 맞게 나오는지, ‘도메인을 참조하는 엔터티 용어’를 넣지 않은 근거(dict.entity_terms에 도메인 칸 없음)가 사실인지.
- **02 엔터티 용어 역참조**(packages/rules/src/std-align.ts `judgeRefs` — 이 작업에 한해 허용한 범위): 내보내는 이름 · 인자 · 반환 형이 그대로인지, 지운 엔터티 · 참조 엔터티를 빼는지, 판정 행(stdJudge) 결과가 바뀌지 않았는지(역참조만 늘어남). 이 파일 밖 packages/* 변경이 있으면 막는 실패.
- **04 섞인 막음**(approvals.service.ts create): 모두 ‘같은 항목 신청 중’일 때만 409, 섞이면 400 — 예약 잠금 순서가 그대로인지(잠금 없이 판정해 경쟁에서 둘 다 통과하는 길), 400 응답의 detail.items가 충돌 항목과 규칙 항목을 모두 싣는지, 충돌 + stale이 함께일 때 409를 먼저 내는 것이 전과 같은지.
- **05 목록 · 건수**(worker rows.ts `countsWithEntities` · build.ts, api std-align-calc.ts `judgeCountsNow` + std-align.service.ts 3곳): 목록 행 수 = 머리 건수인지, api 쪽에 같은 규칙을 다시 쓴 것(중복)이 worker와 어긋날 수 있는 입력(지운 엔터티 · 참조 엔터티 · 예외 표시), 두 구현을 견주는 시험이 그 입력을 덮는지.
- **03 · 08**: 감사 종류 ‘자기 승인’ → self가 다른 분류 칩 · 필터 · 내보내기에 겹쳐 세어지지 않는지. warnAtSubmit을 입력에서 버리는 것이 after의 다른 예약 칸(서버만 채워야 하는 칸)에도 적용되는지.
- **06**: `linkBasisChanged` — 용어 V1이면 사유를 붙이지 않는 조건이 **진짜 변경을 놓치는**(틀린 음성) 경우를 만들지 않는지(용어를 지웠다 다시 만든 경우 · 버전 칸이 없는 옛 자료). 남는 한계 3가지가 주석에 그대로 적혔는지.
- 고친 기존 시험 기대(apps/worker/test/integration/judge.test.ts 건수 · 역참조, packages/rules/test/std-align.test.ts ‘e1 키 있음’, dict.usage.test.ts의 tda 담당 시스템): 02 · 05의 의도된 변화인지, 실패를 감추려 기대를 맞춘 것인지.
- 작업자가 보고한 남은 문제 — 의견만(참고, 심각도 포함): **새 엔터티 사유 행의 ‘처리 판정’** — 목록은 투영 행으로 처리 방법을 보이지만 미리보기 · 적용은 rules stdJudge 행에서 대상을 찾아(alignChanges findRow) 테이블명 있는 엔터티는 ‘gone’ 재검토로 빠진다, 엔터티 예외 표시(extra.entities.ex)가 판정에 반영되지 않는다. 사실인지 · 사용자에게 어떤 결과(자료 손상 · 처리 불가 · 안내만 어긋남)인지 한두 줄.
- 조정자가 아는 것(지적하지 않음): main(G6F15 계약)을 아직 받지 않았다 — 생성물(types.gen · openapi.json · check-context 사본)은 병합 전에 따로 다시 만든다. 이미 만들어진 투영에는 엔터티 역참조가 없다(다음 재판정 때 채워짐). 응답 노출(impact · warnAtSubmit · final_unassigned)은 G6F16.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F11-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
