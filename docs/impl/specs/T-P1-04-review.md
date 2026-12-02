역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-04 리뷰 — iam 회수 전파(sess_rev 원자적 증가 · 같은 트랜잭션 pg_notify · LISTEN 수신 + 메모리 표) · 세션 ID 교체 · 임시 비밀번호 원자적 소비
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-04.md · docs/arch/01-backend-architecture-v1.md §13.6(회수 전파) · §6(오류 응답) · docs/impl/03-test-plan.md §0-2 · 작업 목록 T-P1-04 행(ARCH-13.6 · R-05)
검토 대상: worktree t-p1-04(브랜치 Jake0415/t-p1-04) · 범위 7552f27..4d8fecd
바뀐 파일: apps/api/src/common/sess-rev.listener.ts(새) · common/db.provider.ts · auth/session.service.ts · auth/session.sweeper.ts(새) · auth/auth.controller.ts · app.module.ts · health.controller.ts(조정자 승인 범위 확장 — 주입 한 줄 · readyz `sessRev` 필드 하나) · apps/api/test/**(단위 3 · 통합 3 + 도우미 api.ts · ear.ts · tcp-proxy.ts) · docs/impl/test-runs/20261202-1941_T-P1-04_처음.*
명령: `git diff 7552f27..4d8fecd`
추적 ID: ARCH-13.6(시험 54건) · R-05(4건). 구현자 보고: R-05의 화면 표시 · 결재 금지는 T-P1-08 몫(여기선 서버 가드 403까지).

중점:
1. **창 없음 주장**: ‘메모리 표는 거부에만 쓰고 통과는 언제나 DB 검사가 정한다’가 코드에서 참인가 — 표가 비었거나 수신이 끊긴 동안 회수된 세션이 한 번이라도 통과하는 경로(캐시 · 순서 · 놓친 알림 메우기 경쟁)가 없는가.
2. **지어낸 NOTIFY**: 다른 DB 사용자가 `pg_notify('iam_sess_rev', …)`로 가짜 payload를 보내 정상 세션을 거부하게 만들 수 있는가(구현자가 찾아 고쳤다고 보고 — 고친 방식이 payload를 믿지 않고 DB로 확인하는지).
3. **원자성**: revokeAll `sess_rev = sess_rev + 1 RETURNING` + 같은 트랜잭션 NOTIFY(롤백 때 알림 없음) · 로그인 · 비밀번호 변경의 세션 ID 교체가 한 트랜잭션인지 · 임시 비밀번호 동시 소비 한 번만 · 재발급 뒤 옛 것 불가 · 24시간.
4. **중지 · 기한 지남 · 삭제된 사용자** 경로가 모두 회수를 거치는가 · sweeper(60초)가 여러 인스턴스에서 겹쳐도 안전한가.
5. 수신 연결: 다시 붙기 · 하트비트 · 연결 누수 · 앱 종료 때 정리 · 풀 인스턴스별 분리로 연결 수가 늘어나는지(DB 최대 연결).
6. readyz: 503 조건 유지 · 응답에 사용자 id · 비밀 값 없음 · 범위 확장분이 승인 내용(주입 한 줄 · 필드 하나)을 넘지 않는가.
7. 오류 응답 형식(401 · 403 문구) 유지 · 보안 약화(만료 · 회수 검사 완화) 없음 · 권한표 파일 무변경.
8. 시험이 실제로 단언하는가(전파 측정이 ‘revokeAll 시작 → B 표 반영’인 것과 보고 이름이 맞는가 · 불안정 · TCP 중계 시험이 진짜 끊김을 만드는가) · 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 변경 없음.
- 조정자가 이미 후속으로 받은 것(다시 올리지 않음): F-110(apps/api package.json에 pg 선언 없음) · F-111(로그인 실패 횟수 fails 경합).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 통합 시험(컨테이너) · dev:api 실행. 읽기 · git diff · git show · `npx vitest run apps/api/test --exclude '**/integration/**'`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP104-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
