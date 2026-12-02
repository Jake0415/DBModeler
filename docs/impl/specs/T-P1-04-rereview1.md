역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-04 재리뷰 1 — 수정 1(TP104-01 확인 실패 때 위조 알림 버림 · 02 세션 · 역할 한 스냅샷 · 03 임시 비밀번호 기한 소비 트랜잭션 재확인 · 04 상태 기반 회수 조건부) 확인
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-04-fix1.md · 원래 지시서 T-P1-04.md · 설계 docs/arch/01-backend-architecture-v1.md §13.6 · docs/ux/15-rbac.md(R-05 임시 비밀번호)
검토 대상: worktree t-p1-04(브랜치 Jake0415/t-p1-04) · 범위 4d8fecd..fbaf087(직전 검토 SHA 4d8fecd)
바뀐 파일: apps/api/src/common/sess-rev.listener.ts · apps/api/src/auth/{session.service,auth.controller,session.sweeper}.ts · apps/api/test/{sess-rev.listener,session.revoke}.test.ts · apps/api/test/integration/{api,tcp-proxy,sess-rev.propagation,auth.session,session.race}.ts · docs/impl/test-runs/20261202-2040_T-P1-04_수정1.*
명령: `git diff 4d8fecd..fbaf087`
추적 ID: ARCH-13.6 · R-05

구현자 요약: 01 confirm() 실패 · 시간 초과면 payload 버리고 수신 연결을 새로 붙여 추적 사용자를 DB에서 다시 읽음(resync = DB 값으로 set, 읽기 뒤 오른 값은 큰 쪽, 옛 연결의 늦은 응답 버림) · 02 resolve()가 세션 · 사용자 · 역할 · 담당 시스템을 한 문장으로 · 03 changePassword가 사용자 행 FOR NO KEY UPDATE → 해시 · rev 재확인 → 소비 UPDATE에 ‘임시면 기한 IS NOT NULL AND 기한 > clock_timestamp()’ · 04 revokeIfStill: UPDATE … WHERE id AND sess_rev = 본 값 AND (중지 OR 기한 지남), 0행이면 회수 안 함, sweeper도 같은 조건 · 05 겹친 훑기 한 번만. 조정자가 받아들인 인접 변경: 로그인도 임시인데 기한 NULL = 지남으로 401 · 경계 ‘기한 > 지금’만 유효 · changePassword 반환형 변경 · TP104-02 시험 하나는 403(문장 직후 커밋 = 그 요청은 그 시점 권한, 다음 요청부터 401) · 재활성화가 끼어들어도 무효 상태에서 쓰인 옛 세션 하나는 지움.

볼 것: ① 01 ~ 05 해결 여부 — 특히 01의 다시 붙는 동안 창(재연결 중 도착한 진짜 알림을 놓치지 않는가 · DB 재읽기와 알림 순서 · 큰 쪽 유지가 위조로 올라간 값을 남기지 않는가) · 확인 질의가 계속 실패할 때 무한 재연결 · 부하(200ms 재시도) ② 02 한 문장 조인이 세션 없음 · 사용자 없음 · 역할 없음 · 담당 시스템 0건에서 판정을 넓히지 않는가 ③ 03 · 04 잠금 순서로 교착이 생기지 않는가(비밀번호 변경 · sweeper · 회수 동시) · 조건부 UPDATE가 회수해야 할 경우를 놓치지 않는가 ④ 인접 변경(NULL 기한 거절 · 경계)이 정상 사용자를 막지 않는가 ⑤ 시험 도우미(interleave · trapConfirm)가 제품 코드에 시험용 분기를 만들지 않는가 ⑥ 고친 부분의 새 문제 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
- 환경(보지 않음): 이 worktree의 dev:api 로그인 500은 main 접합 node_modules의 @neodb/db(0001 열)와 worktree DB(0000) 차이 — 병합 전 main 합치기로 정리.
금지: 파일 수정 · 커밋 · npm install · npm test · test:integration · trace:test · test:record 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP104-, 23부터 — 앞 회차 번호와 겹치지 않게). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
