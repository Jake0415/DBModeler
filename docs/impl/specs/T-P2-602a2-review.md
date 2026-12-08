역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602a2.md(끝의 조정자 덧붙임 포함)
작업: T-P2-602a2 리뷰 — 범위 `16dad0f...55e60c7`(worktree t-p2-602a2, 브랜치 Jake0415/t-p2-602a2). 계약 L2(domain approval-model · idempotency · collab-rpc / rules model-diff · cc-candidates · model-version startNextModelVersion · std-judge F-483 / db 0012_doc_submit_meta · dbPoolOptions F-493 / api-client 조각 approvals · model-versions).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 0012 마이그레이션: submit_meta 칸 · 제약(type = 'model'만) · 트리거(값 바뀜 = 23001, 같은 값 다시 쓰기 허용)가 맞는지, 데이터 지움 없음, 0009 · 0011 · 601 · 602a 제약과 충돌 없음, journal · snapshot 정합.
- modelVersionsStartNext 계약: 멱등(605 confirm이 만든 ver+1 edit 행 → 200 created false), 409 stale/not_confirmed detail, Idempotency-Key 필수, x-perm model.edit, FORBIDDEN_STALE_PERMISSION. rules startNextModelVersion 분기(create · open · stale · not_confirmed)가 nextModelVersion과 같은 결과인지.
- modelVersionsListCcCandidates: x-perm model.submit · 최대 500 · 이름순 · 범위(FORBIDDEN_SCOPE) — 다른 영역 사용자 정보가 새지 않는지.
- ApprovalDetail 늘린 칸: 사전 문서 · legacy 문서에서 null 처리, stepApprovers 정의(목업 approversFor), 칸이 권한 없는 사람에게 더 많은 정보를 주지 않는지.
- modelDiffCount 골든 = 목업 docDiffCount와 같은지(test/mockup-diff.ts).
- F-483(gone 유지) · F-484(키 1 ~ 128 보이는 ASCII · int4 · 안전 정수) · F-485(422 ModelCheckBlockedError) · F-493(query_timeout 기본 5분 · migrate/seed 0 · 잘못된 env는 한국어 오류로 멈춤 — 기본 5분이 지시 예시 30초와 다른 이유 타당한지).
- 보안: 질의 제한 끔(0) 경로가 운영에서 실수로 켜지지 않는지.
- 조정자 결정(지적하지 않음): ① typecheck · api:check 실패 6건은 F-397(worktree가 main dist를 봄) — 조정자가 main G4에서 확인. ② 생성물(src/generated · apps/api/openapi)은 602가 재생성. ③ 모델 문서 submit_meta not null은 DB가 아니라 602 서비스 규칙. ④ db idempotency 규칙을 domain import 대신 복제 + 같음 시험(F-397 회피).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602a2-). 보고는 60줄 이내로. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
