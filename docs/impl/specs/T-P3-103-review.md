역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-103.md, 계약 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-101.md · T-P3-101-fix1.md, 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-101-review.md(R1-01 → 103), 102 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-102-review.md(03 기각 — 103이 신청 직전 재판정), docs/ux/07-dict-excel-roundtrip.md, docs/arch/01-backend-architecture-v1.md §13, 권한 packages/rules PERMS
작업: T-P3-103 리뷰 — `git diff 226549b4 f6384886`(103 구현만 — 226549b4는 101 합침). worktree t-p3-103. apps/api(dict-batch 새 모듈 · approvals createDict · dict-check.ctx parts · openapi) + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- 권한: 13개 연산의 가드(x-perm)와 서비스 재검사, 남의 묶음 접근(who=all · excel.viewall), 403 · 보정 권한(dict.request).
- 신청 한 트랜잭션: 묶음 FOR UPDATE · 토큰 재계산(dictRev · checkVer · fixRev) · 409 DICT_BATCH_CHANGED detail · 재판정(parts · curVer — 일괄 판정과 같은 결과인지) · createDict(예약 · 결재선 · 감사 · notify) · holds · 상태 전이, 반려 · 회수 뒤 다시 신청, 중복 신청(Idempotency-Key).
- 파일 업로드: 20MB 한도가 이 경로에만, multipart 파싱 안전성, 파일 이름 처리.
- 편집용 내려받기: 행 서명(_sig = HMAC-SHA256(DICT_ROW_SIG_KEY, dictRowSigBody), 키 없으면 _sig 비움 · 경고 로그 · 키 값 로그 금지), X-Baseline-Id, xlsx 수식 주입(= + - @ 시작 값) 방어.
- toCheckItem parts 전달: 용어 · 엔터티 용어만, 고른 분해와 결재 재검사가 같은 판정인지.
- 결재 목록 · 상세 batch 칸(ApprovalBatchRef) 계약 대조.
- SQL 안전성(매개변수), 10만 행 경로의 쪽 조회(cursor) · 메모리.
- 시험이 실제 실패를 잡는지.
- **조정자 판단(지적하지 않음)**: vitest apps/api 실패 13(dict-contract 2 · dict-changes-contract 1 · approvals-contract 1 — 007 · 008 병합분과 맞추면 풀림, idempotency-heartbeat 9 — 환경)은 병합 뒤 main에서 확인. F-978 · F-966 · F-979 조각 예시는 계약 담당. HeaderColumn 설명 차이는 followup. worktree 접합 환경 문제.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3103-, 파일:줄 · 문제 · 근거 · 제안. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
