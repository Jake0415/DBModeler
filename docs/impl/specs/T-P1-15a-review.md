역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-15a 리뷰 — 오프라인 설치 묶음(I-08) · `infra/neodb.sh install`
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-15a.md · docs/arch/ 인프라 설계(오프라인 설치 · 망 분리 절) · docs/impl/03-test-plan.md §2 G1 · §6-1 · SECURITY.md
검토 대상: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 범위 `origin/main...Jake0415/t-p1-15a`(커밋 a4eda06 · 3601911 · 38f92ad · 9625a12)
명령: `git diff origin/main...Jake0415/t-p1-15a --stat` 뒤 필요한 파일만 `git diff origin/main...Jake0415/t-p1-15a -- <파일>`
추적 ID: T-P1-15(I-08 몫) · I-05(install만)

구현자 요약: release-bundle(-lib).mjs가 이미지 3개(web · api · postgres) docker save + 설치 파일 · 마이그레이션 · 운영 시드 · SBOM · grype 스캔 · release-manifest.json · SHA256SUMS(NEODB_SIGN_KEY 있으면 openssl 서명)를 tar로 묶는다. neodb.sh install(POSIX sh): tar 경로 점검(절대 · .. · 최상위 하나) → 임시 폴더 풀기 → 서명(있으면 NEODB_SIGN_PUBKEY 필수) → SHA256SUMS 전체 · 목록 밖 파일 없음 — 실패면 docker · 설치 폴더를 건드리지 않고 종료 3 → 사전 점검 → docker load · 다이제스트 대조 → releases/<판> · neodb.env → 비밀 값(prod-secrets, 0400 · 소비 UID, TLS UID 101) → compose up -d --pull never → healthy · readyz 확인. 종료 0/1/2(아직 없음)/3(무결성)/64. 망 분리 흉내는 docker:29-dind `--network none`(안쪽 엔진), 설치 31/31 · 해시 변조 A · B 종료 3.

중점:
1. 무결성: tar 경로 점검의 빈틈(심볼릭 · 하드 링크, 장치 파일, 같은 이름 두 번, 공백 · 줄바꿈 이름, 최상위 폴더 이름 검사), 풀기 전 · 후 검사 순서(풀면서 밖으로 쓰는 경로), SHA256SUMS 파싱(중복 줄 · 경로 · 빈 목록), 목록 밖 파일 검사가 하위 폴더까지 덮는가. 서명: 서명 파일이 없을 때 ‘서명 필수’ 설정 없이 통과하는 것이 지시서대로인가, 공개 키 경로 · openssl 호출 인자.
2. 이미지: docker load 뒤 다이제스트 대조가 compose가 실제로 쓰는 이미지 참조와 같은가(태그 바꿔치기 · 이미 있는 같은 태그), `--pull never`가 모든 서비스에 걸리는가.
3. 비밀 · 권한: 비밀 파일 0400 · 소유, 운영자 TLS 파일을 101 · 0400으로 바꾸는 범위(원본을 바꾸는지 복사본인지), 임시 폴더 권한 · 정리(trap), 비밀 값이 출력 · history · 로그에 남지 않는가, prod-secrets 실행 컨테이너 `--network none`.
4. 셸 안전: 따옴표 · `set -eu` · 변수 확장으로 인한 명령 주입 · 경로 분리, NEODB_HOME 등 환경 변수 검사, busybox ash · dash 호환.
5. 재실행 · 실패 중간 상태: 재설치 종료 1, 중간 실패 시 남는 상태와 메시지.
6. 시험: release-bundle.test.ts가 모의 객체로 거짓 통과하지 않는가(해시 · 목록 밖 검사 변이 확인 보고됨), 설치 확인 기록(docs/impl/test-runs/20261204-1123_T-P1-15a_install-check.md)의 수치가 스크립트(release-install-check.mjs)와 맞는가.
7. .gitattributes eol=lf 범위가 다른 파일에 영향 없는가 · package.json 의존성 변경 없음 · 범위 밖 파일 없음.

조정자 답(지적하지 않음):
- 서명 방식 · 키 관리(D-8)는 사람 결정 대기 — 서명 ‘없음’ 기본은 지적하지 않는다(단, 서명이 있을 때 검증이 틀리면 지적).
- 이미지 고위험 취약점 204건(Q-8)은 사람 결정 대기 — 첨부만.
- 묶음 이미지가 커밋 5cafef2에서 빌드된 것(출고 묶음은 같은 커밋에서 다시 만든다).
- 망 분리 흉내가 Docker Desktop VM 커널 위라는 한계(실제 검증 서버 설치는 사람 몫).
- erd-collab · job-worker · backup · 렌더러 이미지 없음(뒤 작업), upgrade · rollback · backup · restore ‘아직 없음’ 종료 2.

금지: 파일 수정 · 커밋 · npm install · docker 실행 · 묶음 생성 · neodb.sh 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP115A-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
