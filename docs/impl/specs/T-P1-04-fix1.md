역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P1-04.md
작업: T-P1-04 수정 1 — 확인 실패 때 위조 알림 거부 · 세션 · 권한을 한 시점에서 판정 · 임시 비밀번호 기한을 소비 트랜잭션 안에서 다시 확인 · 상태 기반 회수를 잠근 뒤 조건 재확인
난이도: L4
모델 · effort: claude-fable-5-2 · max (계획 §5.4 L4 수정 1 = Fable · max)   회차: 수정 1
기준 문서: 설계 §13.6(회수 전파 · 권한 변경 시 세션 ID 교체) · 계정 사양 §8(임시 비밀번호 24시간 · 원자적 소비) · 원래 지시서 할 일 1 ~ 4
범위(쓰기 허용 경로): 원래 지시서 범위(apps/api/src/common/sess-rev.listener.ts · db.provider.ts · apps/api/src/auth/** · app.module.ts · apps/api/test/**) · health.controller.ts는 승인된 두 줄 밖 변경 금지 · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-04 · 브랜치 Jake0415/t-p1-04 · 직전 검토 SHA 4d8fecd. npm install 금지.
권한 영향: 권한표(PERMS) 변경 없음. 401 · 403 응답 형식 · 문구 유지. 보안 약화 금지.
추적 ID: ARCH-13.6 · R-05(원래대로 — 새 시험 제목에도 태그)

앞 회차(리뷰 Astra xhigh — 막는 지적 4건, 모두 채택):
- [TP104-01] 치명 · sess-rev.listener.ts:221 — 알림 확인 쿼리가 실패 · 시간 초과면 `confirm()`이 payload의 `rev`를 표에 넣고 구독자에게 전달 → 위조된 큰 값으로 정상 세션이 계속 401, 재접속 뒤 DB 재동기화도 `raise()`가 낮은 값을 버려 복구 안 됨. 단위 시험 222행은 확인 실패 때 payload 수용을 기대함(시험이 틀림).
  고칠 것: **확인 실패 · 시간 초과 때 표와 구독자를 갱신하지 않는다**(그 사용자는 요청별 DB 검사로). DB 재동기화는 표 값을 DB 값으로 **덮어쓴다**(낮아질 수 있음 — 표는 DB 사본이지 최댓값이 아님) 또는 확인된 값만 표에 들어가 높아질 수 없게. 회귀 시험: 위조 알림 + 확인 오류 · 시간 초과가 겹쳐도 정상 세션 200 유지 · 재접속 뒤 표가 DB 값과 같음. 222행 시험을 바른 기대로.
- [TP104-02] 치명 · session.service.ts:94 — `resolve()`가 세션 · `sess_rev` 검사(73 · 87행)와 역할 · 담당 범위 조회(94 · 107행)를 서로 다른 DB 시점에 함 → 역할 부여 + 세션 회수가 그 사이에 커밋되면 옛 세션에 새 권한을 붙여 허용.
  고칠 것: 세션 유효성과 역할 · 범위를 **한 문장(조인) 또는 한 트랜잭션(REPEATABLE READ 스냅샷)**에서 판정. 회귀 시험: 두 조회 사이에 ‘역할 부여 + 회수’가 커밋되는 경우(시험 훅으로 끼워 넣기)에 401.
- [TP104-03] 높음 · session.service.ts:137 — 기한 확인 뒤 해싱 · 잠금 대기 사이 24시간이 지나도 소비 UPDATE가 해시 · sess_rev만 검사 → 비밀번호 변경 · 일반 세션 발급. 만료 시각 NULL도 통과.
  고칠 것: 소비 트랜잭션에서 사용자 행을 잠근 뒤(또는 UPDATE 조건에) **기한 > now() AND 기한 IS NOT NULL** 재확인. 넘었거나 없으면 기존 401 문구 · 비밀번호 · 세션 그대로. 회귀 시험: 확인 뒤 기한이 지나는 경계(시계 · 훅) · 기한 NULL.
- [TP104-04] 높음 · session.service.ts:82 — 앞선 조회에서 중지 · 기한 만료를 보고 나중에 `revokeAll()`을 무조건 실행 → 그 사이 재활성화 · 기한 연장 + 새 로그인이면 새 정상 세션까지 지움.
  고칠 것: 상태 기반 회수는 사용자 행을 잠근 뒤 **현재 상태 · 기한 · 대상 rev가 여전히 회수 조건일 때만**(조건부 UPDATE … WHERE status = … AND sess_rev = 본 값). sweeper도 같은 경로. 회귀 시험: 조회 뒤 재활성화 + 로그인 → 늦은 회수가 새 세션을 지우지 않음.
- 고치지 않음(후속): [TP104-05] 중간 sweeper 동시 실행 때 rev 증가 · 통지 중복 → F-118 · [TP104-06] 중간 5만 건 상한 퇴출 뒤 dropUser 통지 생략 → F-119 · [TP104-07] 중간 알림 확인 대기열 상한 없음 · 하트비트 밀림 → F-120 · [TP104-08] 중간 하트비트마다 lost Promise 콜백 누적 → F-121 · [TP104-09] 중간 dbHits()가 풀 전체 acquire를 세어 sweeper와 겹치면 흔들림 → F-122. 단, 04를 고치며 sweeper 경로를 바꿀 때 05가 함께 풀리면 막지 않는다.

완료 기준:
- 회귀 시험 RED → GREEN(위 4건 각각 — RED 발췌를 보고에) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · `npm run test:integration` 통과 · 3회 반복 불안정 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 오류 0 · `npm run build` exit 0 · 전파 시간 p50 · p95 다시 측정(악화 여부)
- 직접 확인: `npm run dev:api` 두 개 — 회수 전파 · 위조 NOTIFY(psql `SELECT pg_notify('iam_sess_rev', …)`)로 정상 세션이 끊기지 않음 · 끝나면 서버 끄고 `npm run db:seed:test`
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-04 --gate G1 --round 1 --model "claude-fable-5-2 · max"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run test:integration · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · 루트 package.json · lock · packages/* · 마이그레이션 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
