역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-04 재리뷰 2 — 수정 2(TP104-23 재동기화 중 도착한 실제 회수 알림 잃지 않기) + main 세 번 합치기(02b · 02c · 03b → T-P1-17 → T-P1-17b)의 뜻 충돌 정리 확인
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-04-fix2.md · 원래 지시서 T-P1-04.md · 설계 docs/arch/01-backend-architecture-v1.md §13.6 · T-P1-17b 지시서(db.provider useFactory · TP117-01 — DATABASE_URL 기본값 없음 · 앱 시작 때 이유와 함께 실패)
검토 대상: worktree t-p1-04(브랜치 Jake0415/t-p1-04) · 범위 fbaf087..f7e71ed(직전 검토 SHA fbaf087)
- 손으로 고친 파일만 본다: apps/api/src/common/sess-rev.listener.ts · apps/api/src/auth/auth.controller.ts(@Errors 1개) · apps/api/src/common/db.provider.ts(병합 정리) · apps/api/openapi/openapi.json · apps/api/test/sess-rev.listener.test.ts · apps/api/test/openapi.test.ts · apps/api/test/integration/{tcp-proxy,sess-rev.propagation.test,api,auth.session.test,session.race.test,session.revoke.test,db-url.test}.ts · packages/api-client/src/generated/{operations.gen,types.gen}.ts(생성물 — 조정자 허용, 1줄씩) · docs/impl/test-runs/20261203-0904_T-P1-04_수정2.*
- 명령: `git diff fbaf087..f7e71ed -- <위 파일>` · 병합 정리는 `git show --remerge-diff 13b541f` · `9189078` · `2cf0fc4`(main에서 들어오기만 한 파일은 보지 않는다)
추적 ID: ARCH-13.6 · R-05

구현자 요약(TP104-23): 연결마다 Link.stale(이 연결에서 아직 DB로 다시 확인하지 않은 사용자) — 그 사용자에게 온 알림은 표의 옛 값과 비교하지 않고 언제나 확인 질의. Link.asking(확인 질의가 나가 있는 사용자)은 스냅샷이 건너뛰고 그 응답으로 맞춤(한 연결의 질의는 보낸 순서대로 처리 — 스냅샷 뒤의 확인 응답이 더 새 값이라는 전제). 230행 ‘이미 아는 값’ 지름길은 이 연결에서 확인한 값에만. align이 값을 낮출 때도 확인한 DB 값을 통지(조정자 받음). 병합 2 · 3: db.provider는 17b 구조 그대로 + 풀 'error' 듣기 · SESS_REV_CONNECT 제공자, 통합 시험 API · 귀는 앱 계정(neodb_app), db-url.test는 17b 3건 + 수신 연결 주소 규칙 1건.

볼 것:
① TP104-23 해결 여부 — ‘한 연결의 질의는 보낸 순서대로’ 전제가 pg 드라이버 · 이 코드에서 실제로 성립하는가(다른 풀 연결 · 재연결 뒤 새 연결로 확인 질의가 가면 깨지는지) · stale · asking 집합이 재연결 · 확인 실패 · 사용자 삭제에서 비워지지 않아 쌓이거나(메모리) 영원히 확인 질의를 보내는 경로 · 낮출 때 통지가 위조 알림(확인 전)으로 낮아지는 경로가 없는가(값은 언제나 DB 확인 값인지) · 알림 폭주 때 확인 질의 수(사용자마다 하나로 합쳐지는지).
② 병합 정리 — TP117-01 약화 없음(DATABASE_URL 없을 때 기본 주소로 붙지 않음 · api:export는 DB 없이) · 수신(LISTEN) 연결이 슈퍼유저 · 소유 계정이 아니라 앱 계정으로 붙는가 · 시험이 소유 계정을 쓰는 곳은 트리거 DDL뿐인가 · 17b의 CONN 제공자와 SESS_REV_CONNECT가 연결을 두 번 만들거나 종료 때 닫지 않는 경로.
③ 시험이 실제로 단언하는가(구현자 변이 5종 확인 보고 — 표본으로 1 ~ 2개 따라가 보기) · 통합 시험 tcp-proxy로 순서를 강제하는 방식이 거짓 통과하지 않는가.
④ 새 결함 · 범위 밖 파일 · G1 요약 비밀 값 · 홈 경로.
- 후속 F-140 · F-141 · F-142(TP104-24 ~ 26)는 다시 올리지 않는다.

금지: 파일 수정 · 커밋 · npm install · npm test · test:integration · trace:test · test:record 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적(TP104-23)과 병합 정리에 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP104-, 27부터). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
