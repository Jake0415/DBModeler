역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F16-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F16-fix1.md(조정자 판정 표 — 01 ~ 04 고침, 07은 02 시험에 함께, 05 · 06 넘김)
작업: T-P2-G6F16 재리뷰 1 — 수정 커밋 `ef280a5b`만 본다(`git show ef280a5b` — apps/api/src/dict/dict-usage.ts · approvals/doc-impact.ts · approvals/approvals.service.ts · apps/worker/src/judge/scan.ts · plan.ts + 시험). main 받기 커밋 `d065fc4c`는 보지 않는다(충돌 없음). worktree t-p2-g6f16.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 ~ 04(+ 07 단언)가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내). 05 · 06(F-731)은 다시 적지 않는다.
## 중점
- **01**: 투영 머리 원본(edit = work, review · confirmed = snap + 지금 snapshot_id 해시)이 버전의 유효 원본과 맞을 때만 세는 조건이 `use` · `usageTotal` · `usages` · `impact` **네 값 모두**에 걸리는지(조건을 빠뜨린 집계가 남았는지), 맞지 않는 버전을 빼면서 더 옛 버전으로 대신 세지 않는지. 회귀: 정상(맞는 투영) 경우 건수가 바뀌지 않는지, 작업본(edit) 투영의 원본 판정이 collab 저장 뒤에도 맞는지(작업본은 해시가 없어 늘 빠지는 길).
- **02**: `markIfUnchanged`가 계획 때 본 state · updated_at과 같을 때만 mark하는지, 잠금 순서(버전 FOR SHARE → 머리 FOR UPDATE)가 결재 쓰기(judge-stale.ts의 순서)와 **거꾸로**여서 교착이 생기는 길, updated_at 글자 비교의 정밀도(마이크로초) 손실, 계획에 시각이 없을 때 mark를 건너뛰면 영원히 짓지 않는 머리가 생기는지.
- **03**: 상세 approveBlock과 실행 거부가 같은 `approveBlockOf` 결과를 쓰는지, 지적한 조건(최종 승인 권한만 가진 신청자 · DA 단계)과 기존 경우(자기 승인 비허용 · no_final)의 문구 · 코드가 회귀하지 않는지.
- **04**: 영향 건수가 속성(컬럼) 행만 세는지, 엔터티 행 수(ent)가 ‘아직 쓰는 곳이 있음’ 판정에만 쓰이는지.
- **시험**: 새 단언이 결과(4개 값 · 머리 상태 · 상세/실행 문구 · use 0)를 직접 확인하는지, 고친 기존 단위 시험(approvals-unit) · openapi 수(72 → 73)가 main 받기 · 함수 모양 변경 때문인지(기대를 약하게 만든 곳).
- 조정자가 아는 것(지적하지 않음): 합격 E2E 미실행(메모리 — 병합 뒤 main에서) · 05 · 06(F-731).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F16-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
