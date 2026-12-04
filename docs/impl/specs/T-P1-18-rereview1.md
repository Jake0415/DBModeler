역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18 재리뷰 1 — 수정 1(TP118-01 ~ 08 막는 지적 8건 + 함께 고친 TP118-09 · 11 · 12) 확인
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 뒤 재리뷰 (2026-12-04 모델 규칙 — 수정 3 전까지 Sol medium)
기준 문서: 수정 지시서 docs/impl/specs/T-P1-18-fix1.md · 원래 리뷰 지시서 T-P1-18-review.md(중점) · docs/arch/03-infrastructure-design-v1.md §5 · §6 · §14(I-01 · I-04)
검토 대상: worktree t-p1-18(브랜치 Jake0415/t-p1-18) · 범위 83123e2..acea1df(b87986c RED · a81d1d3 GREEN · e16898b 기동 기록 · acea1df G1)
명령: `git diff 83123e2..acea1df --stat` 뒤 필요한 파일만 `git diff 83123e2..acea1df -- <파일>`. 기동 점검 기록: docs/impl/test-runs/20261203-2324_T-P1-18_prod-compose-check.md
추적 ID: 없음(시험 제목 [T-P1-18])

구현자 요약: 프로젝트 이름 실행마다 <접두사>-<UTC시각>-<난수6> · 이름 충돌 검사 · started 표시 없으면 down -v 안 함(01) · SBOM 실행별 mkdtemp 폴더만 지움(02) · 정책 위반 · 필수 변수 실패면 기동 안 함(03) · --profile '*' config로 정책 검사 + secretsDir(04) · 진입 스크립트가 매 기동 소유 UID · 모드 정확히 400 확인, NEODB_PERMS_CHECK enforce · warn(05) · realpath 기반 isInside(06) · maskSecrets로 원문 · JSON 이스케이프 · URL 인코딩 · %XX · Base64 가림, 가린 뒤 자름(07) · 비밀값 규칙 통일(끝 LF 하나만 뗌, CR · 비ASCII · 빈 값 거부, 세 쪽 같은 판정)(08). 시험 3파일 211건 · ci 0(단위 1073 · 통합 134) · G1 통과 1207 · 기동 점검 132건(Docker Desktop이라 권한 방식은 warn으로 돎, enforce는 진입 스크립트 시험으로 확인).

조정자 답(지적하지 않음):
- 이미지 스캔 고위험(Debian wont-fix)으로 I-04 미충족 — 사람 확인 Q-8. 스캔 기준은 바꾸지 않는다.
- Docker Desktop에서 기동 점검의 권한 방식이 warn인 것 — 환경 한계, enforce는 단위 시험으로 본다.
- G1 요약 모델 칸 'claude-opus-5-5 · medium'(이어서 맡은 모델) — 맞음.

중점:
1. 8건이 실제로 고쳐졌는가 — 시험이 고친 동작을 실제로 단언하는가(모의 객체로 거짓 통과하지 않는가). 특히 01 정리 경로(충돌로 멈춘 경우 · 기동 중 실패 · 신호 중단)에서 남의 자원을 지우지 않는가, 07 가린 뒤 자르기에서 잘린 조각에 비밀 일부가 남지 않는가.
2. 05 진입 스크립트: sh 분기에서 우회(심볼릭 링크 · 다른 소유 · 0400이지만 디렉터리 쓰기 가능) · warn 기본값이 운영에서 쓰이지 않는가(기본 enforce인가).
3. 08 세 쪽(Node · api sh · postgres sh) 판정이 정말 같은가 — 시험 표의 값이 셋 모두에 들어가는가.
4. 새 결함 · 범위 밖 파일 없음 · 기록 파일(test-runs)에 비밀 값 · 홈 경로 없음.
- 후속 F-186 ~ F-189(TP118-10 등)는 다시 올리지 않는다.

금지: 파일 수정 · 커밋 · npm install · docker 실행 · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run scripts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP118-, 13부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
