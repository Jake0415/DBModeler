역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-15a 재리뷰 1 — 수정 1이 TP115A-01 ~ 08을 고쳤는지 + 새 결함
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1
기준 문서: 처음 지시서 docs/impl/specs/T-P1-15a.md · 리뷰 지시서 T-P1-15a-review.md · 수정 지시서 T-P1-15a-fix1.md · docs/arch/03-infrastructure-design-v1.md §11.2 · §17.3
검토 대상: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 수정 범위 `9625a12..Jake0415/t-p1-15a`(275451d · 37332b8 · e9682a0 · 1b24c7b), 전체 `origin/main...Jake0415/t-p1-15a`
명령: `git diff 9625a12..Jake0415/t-p1-15a --stat` 뒤 필요한 파일만
추적 ID: T-P1-15(I-08) · I-05 · TP115A-01 ~ 08

구현자 요약: 01 묶음을 0700 임시 폴더로 복사해 사본만 검사 · 풀기, tar -tv 첫 글자 -/d만 · 링크 표시 거부 · 정규화 경로 · 허용 문자 · 중복 · 줄 수 일치, 풀린 뒤 find로 파일 · 폴더 외 거부. 02 compose config --images ↔ DIGESTS ↔ tar ↔ RepoTags 대응, 모든 load 뒤 · 기동 직전 다이제스트 · 플랫폼, up 뒤 컨테이너 .Image 확인, docker run 모두 --pull never. 03 docker compose port. 04 설치 잠금 · 기존 설치 흔적이면 종료 1 · 실행별 .incoming 뒤 mv. 05 --pubkey · --require-signature · --tls-cert · --tls-key 인자, INSTALL sudo 예제. 06 TDD 기록 · 커버리지 · neodb.sh 검증 범위 표. 07 비밀 폴더 실패면 종료 1, TLS 원본을 비밀 폴더로 복사 → 사본만 101 · 0400. 08 파일별 기대 UID · 내용 해시 · 메타데이터 전후 비교. 설치 확인 42/42 · G1 1998.

중점: 01 ~ 08이 정말 막혔는가(특히 tar 검사의 busybox · GNU 차이, 검사 → 풀기 사이 교체, compose 이미지 대응의 빈틈, 잠금 경쟁, 비밀 · TLS 사본 권한과 원본 보존), 새 인자 처리의 셸 안전(따옴표 · 경로 공백), 확인 스크립트가 바뀐 기대(UID 0 등)를 거짓 통과로 만들지 않는가, 범위 밖 파일 없음.
조정자 답(지적하지 않음): D-8 서명 방식 · Q-8 취약점(사람 결정), ro · backup 평문 비밀 소비 UID(T-P1-15b 몫), 묶음 사본으로 TMPDIR 공간 300MB 더 씀(INSTALL에 적혀 있으면).

금지: 파일 수정 · 커밋 · npm install · docker 실행 · neodb.sh 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP115A-0n] 고쳐짐 | 남음(이유)`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP115A-, 09부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
