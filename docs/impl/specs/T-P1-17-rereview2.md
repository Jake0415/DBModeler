역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-17 재리뷰 2 — 수정 2(TP117-07 db:roles 대상 대조 = 실제 연결 해석 · TP117-09 0002 끝 상태 점검에 재부여 옵션 · 기본 권한) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-17-fix2.md · 재리뷰 1 지시서 T-P1-17-rereview1.md · docs/arch/02-dev-setup.md(33 · 40줄)
검토 대상: worktree t-p1-17(브랜치 Jake0415/t-p1-17) · 범위 39b8675..8800dff(25791a7 수정 · 8800dff G1 기록)
명령: `git diff 39b8675..8800dff --stat` · `git diff 39b8675..8800dff -- <파일>`
추적 ID: 없음

구현자 요약: 07 — planRoles가 DATABASE_OWNER_URL을 드라이버가 읽는 값(new pg.Client의 host · port · database, 연결 안 함)으로 읽고, 소켓 경로와 허용 목록(sslmode · ssl · application_name · connect_timeout) 밖 쿼리 매개변수(host · port · hostaddr · dbname · user · password · options · 모르는 것)는 docker 호출 · 첫 SQL 전에 거부. PGHOST · PGPORT 환경 변수 대조 포함. 09 — 0002 끝 상태 점검이 is_grantable 비교, 대상 스키마 · 표 · 열 · 시퀀스 · 루틴 + pg_default_acl.
**조정자 받음(지시서 문구와 다른 점)**: 슈퍼유저가 개체에 준 재부여 옵션은 PostgreSQL이 소유 계정 이름으로 기록하므로 멈춤이 아니라 0002의 REVOKE ALL이 회수 후 옵션 없이 다시 준다 — 이것은 결함이 아니다. 멈춤 시험은 ① 다른 역할이 준 재부여 옵션(표 · 스키마 · 시퀀스 · 함수) ② 슈퍼유저가 자기 이름으로 건 기본 권한 WITH GRANT OPTION.

중점:
1. 07 · 09가 실제로 고쳐졌는가 — 우회 길: 허용한 매개변수(sslmode 등)로 대상이 바뀌는가 · `PGHOST` · `PGHOSTADDR` · `PGDATABASE` · `PGSERVICE` · `.pgpass` · `service=` 같은 드라이버 · libpq 입력이 대조를 비켜 가는가 · 0002 끝 상태 점검이 빠뜨리는 종류(타입 T · 대형 객체 L 기본 권한은 F-146 쪽이라 제외) · 열 권한 재부여 옵션.
2. 보안 약화 없음 · 0002가 행을 지우거나 바꾸지 않음 · 실패 때 전체 되돌림(트랜잭션).
3. 새 결함: 정상 주소(개발 .env 모양 · 포트 없는 주소)가 거짓으로 거부되는가 · 문서(02-dev-setup 33 · 40줄)가 실제 동작과 맞는가.
4. 시험이 허용 · 거부를 실제로 단언하는가 · G1 요약(20261203-0827_T-P1-17_수정2.*)에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 없음(apps/api/src 무변경).
- 후속 F-136 · F-137 · F-145 ~ F-147은 다시 올리지 않는다(이번 변경이 악화시키면 지적).

금지: 파일 수정 · 커밋 · npm install · npm test · test:integration · db:roles · migrate · trace:test · test:record 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, `TP117-07 · 09 해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP117-, 12부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
