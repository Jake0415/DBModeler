역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18 리뷰 — 운영 compose · 이미지(I-01 · I-04): infra/compose.prod.yml · api/postgres Dockerfile · 진입 스크립트 · 비밀 파일 · 이미지 빌드/SBOM/스캔 · 기동 점검 스크립트
난이도: L3
모델 · effort: gpt-6.2-astra · high (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-18.md(조정자 판정 포함) · docs/arch/03-infrastructure-design-v1.md §5 · §6 · §14(I-01 · I-04) · §17.3 · docs/arch/01-backend-architecture-v1.md §13 · docs/arch/02-dev-setup.md
검토 대상: worktree t-p1-18(브랜치 Jake0415/t-p1-18) · 범위 b58c570..83123e2(996e55d RED · 9d82136 GREEN … 83123e2)
명령: `git diff b58c570..83123e2 --stat` 뒤 필요한 파일만 `git diff b58c570..83123e2 -- <파일>`. 기동 점검 기록: docs/impl/test-runs/20261203-1423_T-P1-18_prod-compose-check.md
추적 ID: 없음(시험 제목 [T-P1-18])

조정자 답(지적하지 않음):
- 이미지 스캔 고위험(api 74 · postgres 110, 모두 기반 이미지 Debian wont-fix, npm 0)으로 I-04 '고위험 0' 미충족 — 기준 처리(예외 목록 · 기반 이미지 교체 · CI I-09)는 사람 확인(Q-8). 스캔이 실제로 돌았고 결과가 정직하게 기록됐는지만 본다.
- 비밀 파일 0400 enforce 실제 기동은 이 PC(Docker Desktop 마운트) 한계로 warn 기동 + 진입 스크립트 시험 — 리눅스 enforce 기동은 T-P1-15. ⑥ 호스트 접속 불가는 Windows 기준.
- 지시서에 없는 강화 2건(POSTGRES_INITDB_ARGS --auth-local=peer --auth-host=scram-sha-256 · pull_policy: never) · gosu 제거는 받아들인다(강화 방향).
- package.json 스크립트 등록 · 02-dev-setup 문안 · F-173 설계 문구 · trustProxy(T-P1-19) · readyz 마이그레이션 버전(F-174)은 범위 밖.

중점:
1. **망 분리 · 비노출** — compose에 게시 포트 0, net-data/net-app internal, postgres가 net-data에만, api가 두 망에 맞게 붙는가. 정책 표(scripts/prod-lib.mjs PROD_POLICY)가 실제 compose를 빈틈 없이 판정하는가(표에 없는 키 · 서비스 · extends · profiles · 환경 변수 보간으로 정책을 비껴가는 길).
2. **비밀값** — 비밀이 환경 변수 · 이미지 층 · 로그 · inspect · 진입 스크립트 오류 출력에 남지 않는가. 진입 스크립트의 %XX 인코딩 · 파일 권한 검사(enforce 기본) · 종료 78 경로가 맞는가, warn이 운영 기본값으로 새지 않는가. SCRAM 검증값 · 평문 분리가 맞는가(postgres는 평문 super만, api는 app만, db-migrate는 owner만).
3. **컨테이너 강화** — 비루트(PID 1 포함) · read_only · cap_drop ALL · no-new-privileges · 자원 제한 · tmpfs · init. postgres user 999로 공식 진입점이 깨지는 경로(초기화 실패 · 볼륨 소유) · healthcheck TCP가 초기화 중 거짓 healthy를 막는가.
4. **이미지 · 공급망** — FROM 다이제스트 고정(index 다이제스트 + --platform) · `npm ci --ignore-scripts` 뒤 네이티브 모듈(argon2) 동작 · 실행 이미지에 개발 도구 · .env · 소스 · seed-test 없음 · .dockerignore 허용 목록 · SBOM · 스캔 결과 파일 형식.
5. **점검 스크립트 안전** — prod-compose-check가 개발 DB(neodb-dev-postgres) · 다른 프로젝트를 건드리지 않는가(프로젝트 이름 고정 · down -v 범위 · 임시 비밀 폴더 삭제 · 저장소 안 폴더 거부), 실패 시에도 정리하는가, 시험이 실제 판정을 덮는가(가짜 docker 20가지).
6. 범위 밖 파일 없음 · package.json/lock 무변경 · G1 · 점검 기록에 비밀 값 · 사용자 이름 · 홈 경로 없음 · .gitattributes eol 규칙이 기존 파일을 깨지 않는가.
금지: 파일 수정 · 커밋 · npm install · docker 실행(빌드 · up · 스캔 포함) · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run scripts/test/compose-prod.test.ts`(쓰기 · docker 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP118-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
