역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-11a.md, 리뷰 지시서 docs/impl/specs/T-P1-11a-review.md
작업: T-P1-11a 수정 1 — e2e:db:prepare 실행 위치 · 접속 대상 확인 · 임시 비밀번호 숨김 · --write-env 안전 변환(리뷰 TP111A-01 ~ 04)
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (L2 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 원래 지시서 항목 5 · docs/impl/03-test-plan.md §2 G6 ① · §4 · docs/arch/02-dev-setup.md(DB 역할 · 주소 규칙)
범위(쓰기 허용 경로): 원래 지시서와 같음(scripts/e2e-* · scripts/test/e2e-* · docs/impl/test-runs/ 등). packages/db/** 는 고치지 않는다.
의존 · 이어받기: 같은 worktree t-p1-11a · 브랜치 Jake0415/t-p1-11a · 직전 검토 SHA c02b108.
권한 영향: 없음
추적 ID: 없음

고칠 것(막는 지적 — 높음 4):
1. **TP111A-01** (scripts/e2e-db-prepare-lib.mjs:117 근처) — 실행 허용 판정: ① 상속된 Git 환경 변수(GIT_DIR · GIT_WORK_TREE · GIT_COMMON_DIR 등)를 지운 환경으로 git을 부른다. ② 스크립트의 실제 경로(realpath)가 기본 체크아웃(worktree 아님)에 속한다. ③ 현재 브랜치가 `main`이다. 셋 중 하나라도 아니면 아무것도 바꾸지 않고 종료 2 + 이유 한 줄. --dry-run 출력은 지금처럼 어디서나 보이되 '실제 실행은 거부된다' 이유에 위 판정 결과를 적는다.
2. **TP111A-02** (lib:145 근처) — 첫 DB 변경(어떤 docker exec SQL보다도 먼저) 전에 앱 · 소유자 두 주소를 `pg-connection-string`과 같은 규칙(쿼리의 host · port · user 우선 포함)으로 풀어 ① 호스트가 localhost/127.0.0.1/::1 이고 포트가 개발 컨테이너(neodb-dev-postgres)의 게시 포트와 같은지 ② 앱 주소 사용자가 neodb_app, 소유자 주소 사용자가 neodb_owner 인지 ③ DB 이름이 neodb_gate_tpl(준비 단계) · neodb_gate(복제 단계)인지 확인. 다르면 종료 2 + 이유(비밀번호는 출력하지 않음).
3. **TP111A-03** (scripts/e2e-db-prepare.mjs:15) — db:seed · db:seed:test 의 표준 출력에서 최초 관리자 임시 비밀번호가 터미널 · 로그에 나오지 않게 한다(관문 실행용: 출력을 받아 비밀번호 줄을 가리거나 버림 — seed.ts는 고치지 않는다). 실패하면 원인 줄(비밀번호 가림)과 종료 코드는 그대로 전달. 시험: 가짜 seed 출력에 비밀번호 줄이 있을 때 화면 출력에 그 값이 없음.
4. **TP111A-04** (lib:63 근처) — --write-env: Node `util.parseEnv`가 받아들이는 표기(따옴표 · `=` 주변 공백 · 인라인 주석 · CRLF)를 보존하며 두 주소의 DB 이름만 바꾼다. 변환 결과를 **첫 DB 변경 전에** 만들어 검증(바꾼 뒤 parseEnv로 다시 읽어 두 주소의 DB 이름만 달라졌는지 · 다른 키 값 동일)하고, 실제 쓰기는 백업 성공 뒤에만. 시험에 각 표기 사례를 넣는다.

고치지 않는 것(중간 — 후속 F-181): TP111A-05(--check 범위) · TP111A-06(참고본 실패 시 루트 .mcp.json 복원). 손대도 되지만 회차 판정에는 넣지 않는다.

시험(RED 먼저): 위 1 ~ 4 각각 실패 사례를 먼저 넣고 RED 확인 → 고친 뒤 GREEN. 1은 GIT_DIR을 다른 저장소로 준 경우 · main 체크아웃의 다른 브랜치 · worktree 세 경우. 2는 쿼리 host 덮어쓰기 · 포트 다름 · 사용자 바뀜 · DB 이름 다름.
완료 기준: 원래 지시서와 같음 — npm test · lint · build · ci 통과(건너뜀 0) · npm run e2e 통과 · 바뀐 scripts 줄 커버리지 80% · G1 요약(--round 수정1 --model "claude-opus-5-5 · xhigh") 커밋.
금지: 원래 지시서와 같음 + e2e:db:prepare 실제 실행(worktree라 거부되는 것 확인만) · packages/db 수정 · main 병합/push · 루트 .mcp.json 커밋.
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 처리(파일:줄 · 시험 이름) + 새 SHA.
Placement: this machine (local), the user named it.
