역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-005.md, 계약 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-004.md · T-P3-004-fix1.md, 결정 D-097, docs/arch/01-backend-architecture-v1.md §13, docs/impl/followups.md의 F-690 · F-828 · F-642 · F-729 · F-741 · F-437 · F-724 · F-718 행, 목업 docs/ux/mockups/approvals.html(820 ~ 860 · 940 ~ 960) + assets/app.js(결재 부분)
작업: T-P3-005 리뷰 — git diff 5acde728..079311c7 -- apps/api packages/api-client/src/generated (004 계약 병합분을 뺀 이 작업만). worktree t-p3-005. apps/api(결재 · 감사 · 사전 · 모델 버전 · 멱등).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 실행 취소: 한 트랜잭션 · If-Match + rev 조건 · 판정 순서 · 효과(결재선 · 예약 복원 · 항목 복원 · 모델 version_review · 판정 투영 stale) · 충돌이면 전부 롤백 · 이력을 지우지 않음 · 감사 · outbox. ‘결정 뒤 rev’ 계산(이력 행 수)이 맞는지, 경쟁(동시 두 번 · 결정과 동시) 구멍.
- 반려 재검사 · 클라이언트 사건 감사: 권한 가드 + 서비스 재검사(지금 DB 계정) · 범위 403 · 횟수 제한(권고 잠금) · 서버가 이름을 채움(입력 이름 거절) · 열람 못 하는 문서 404.
- docVisible(canUserSeeDoc) · 멱등 재생 열람 재확인(F-724) · sysCode(F-718)가 F 행대로인지, 정보가 새는 곳이 없는지.
- 시험이 실제 실패를 잡는지(통합 시험이 실제 DB · HTTP로 403 · 404 · 409를 단언하는지).
- 조정자 판단(지적하지 않음): F-754 값 채우기(재추가 · 엔터티 전 값) 미구현은 수정 회차에서 넣는다. 004 재리뷰 1 남은 2건(위임 자격 · 처리 id 묶기)은 004 수정 2 → 005가 다시 반영. exportsRenderInput 관련 실패 · 생성물 임시 허용 목록은 502 몫. 감사 목록 종류 칩은 followup. typecheck는 main 옛 dist 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3005-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
