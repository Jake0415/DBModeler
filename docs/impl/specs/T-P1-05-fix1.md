역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 원래 지시서 docs/impl/specs/T-P1-05.md(조정자 판정 포함), 리뷰 지시서 docs/impl/specs/T-P1-05-review.md
작업: T-P1-05 수정 1 — 잠금 뒤 권한 · 세션 재검사 · 로그인 실패가 중지를 덮어쓰지 않기 · 비밀번호 저장 오류 로그 정제 · 첫 기관 담당자 예외 좁히기(리뷰 TP105-01 ~ 04)
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (L2 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 원래 지시서 할 일 2 · 4 · 5 · 6 · docs/arch/01-backend-architecture-v1.md §13.6 · docs/ux/14-user-account-auth.md 49 · 100줄 · docs/ux/29-rbac-r2.md 39줄(R-03 · N-01)
범위(쓰기 허용 경로): 원래 지시서와 같음(apps/api/** · 생성물은 api:export · api:generate 결과만 · docs/impl/test-runs/). 이번 수정에 한해 apps/api/src/auth/auth.controller.ts(로그인 실패 쓰기 조건)도 허용.
의존 · 이어받기: 같은 worktree t-p1-05 · 브랜치 Jake0415/t-p1-05 · 직전 검토 SHA b472588. 뒤에 T-P1-F138(로그인 실패 횟수 원자적 증가 F-111 · 오류 code 전환)이 이 위에서 시작한다 — 2번은 조건만 최소로 넣고 횟수 증가 방식은 바꾸지 않는다.
권한 영향: 있음(users 권한 재검사 · 회수된 세션 쓰기 차단 · 높은 역할 예외). PERMS 변경 없음.
추적 ID: 없음

고칠 것(막는 지적 — 치명 3 · 높음 1):
1. **TP105-01** (users.service.ts:203 · 349) — advisory 잠금을 얻은 **뒤** 실행자를 DB에서 다시 읽어 ① users 권한(역할) ② 계정 상태 active ③ 요청 세션의 sess_rev가 지금 값과 같음 ④ 비밀번호 변경 전용 상태(임시 비밀번호) 아님 을 모두 확인한다. 하나라도 아니면 403(권한) 또는 401(세션 회수 — 지금 쓰는 회수 오류와 같은 형식)로 거절하고 아무것도 쓰지 않는다. **무변경(changed:false) 응답 · 상세 반환 경로도 이 재검사 뒤에만**. 시험: 잠금 대기 중 권한 회수 → 무변경 PATCH · 초기화 · 중지 각각 거절 · 대상 정보 미반환, 잠금 대기 중 sess_rev 올림 → 거절.
2. **TP105-02** (auth.controller.ts:61 · users.service.ts:269) — 로그인 실패 처리의 `locked` 기록이 그사이 커밋된 `stopped`(또는 active가 아닌 다른 상태)를 덮어쓰지 않게 UPDATE에 현재 상태 조건(`WHERE ... AND status = <읽은 상태>` 또는 `status <> 'stopped'`)을 둔다. 0행이면 덮어쓰지 않고 로그인 실패 응답은 지금과 같게. 시험: 로그인 실패와 중지를 경합시켜 최종 상태가 stopped이고, 잠금 만료 뒤에도 다시 사용 없이 로그인되지 않음.
3. **TP105-03** (users.service.ts:332) — 등록 · 초기화의 비밀번호 저장 쿼리 실패(유일 제약 외)에서 DrizzleQueryError(쿼리 파라미터에 해시 포함)가 Nest 로거 · 응답으로 그대로 가지 않게: 잡아서 파라미터를 뺀 정제 오류(원인 code · 제약 이름 정도)로 바꿔 던진다. 전역 로그 정제가 이미 있으면 그 경로를 타는지 확인. 시험: 저장 쿼리를 일부러 실패시켜(가짜 db 또는 제약 위반 외 오류) 로그 출력 · 응답 본문에 해시 · 임시 비밀번호 문자열이 없음.
4. **TP105-04** (user-rules.ts:53) — 첫 기관 담당자 예외는 **잠금 안에서**, 변경 뒤 대상이 '활성 기관 담당자'(status active · 기한 안)로 세어지는 경우에만 허용. 저장 뒤에도 중지 · 만료 상태인 대상에게 owner를 주는 것은 예외 아님(Q-6 임시 거절 409). 시험: 중지 대상 · 기한 지난 대상 · 기한 오늘 경계 · 동시 두 건.

고치지 않는 것(중간 — 후속 F-183): TP105-05(PATCH가 요청에 없는 기존 필수 칸까지 검사). 손대도 되지만 회차 판정에는 넣지 않는다.

시험(RED 먼저): 1 ~ 4 각각 실패 시험을 먼저 넣고 RED 확인 → GREEN. 경합 시험은 잠금 줄을 잠시 빼서 RED 재현한 방식 그대로.
완료 기준: 원래 지시서와 같음 — npm run ci 통과(건너뜀 0) · 바뀐 파일 줄 커버리지 80% · api:verify 결정성 · G1 요약(--round 수정1 --model "claude-opus-5-5 · xhigh") 커밋.
금지: 원래 지시서와 같음 + main 병합/push · packages/* 수정 · 로그인 실패 횟수 증가 방식 변경(F-138 몫) · 오류 code 전환(F-138 몫).
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 처리(파일:줄 · 시험 이름) + 새 SHA.
Placement: this machine (local), the user named it.
