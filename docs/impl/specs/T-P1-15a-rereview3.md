역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-15a 재리뷰 3 — 수정 3이 TP115A-04 · 07 · 08 · 09 · 10을 고쳤는지 + 새 결함
난이도: L3
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 3
기준 문서: docs/impl/specs/T-P1-15a.md · T-P1-15a-fix2.md · T-P1-15a-fix3.md · docs/arch/03-infrastructure-design-v1.md §11.2 · §14(I-05) · §17.3
검토 대상: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 수정 범위 `3ae21cb..Jake0415/t-p1-15a`(05dab97 · 5b7b092 · b584a33), 전체 `origin/main...Jake0415/t-p1-15a`
명령: `git diff 3ae21cb..Jake0415/t-p1-15a --stat` 뒤 필요한 파일만
추적 ID: T-P1-15(I-08) · I-05 · TP115A-04 · 07 · 08 · 09 · 10

구현자 요약:
- 07(치명): neodb.sh:208 path_ok · :214 check_paths(시작 시 :559, 묶음 점검보다 먼저) · :253 check_tls_apart. NEODB_HOME · NEODB_SECRETS_DIR · --tls-cert · --tls-key는 절대 경로 · `.` `..` · 빈 구성 요소 · 줄바꿈 금지(어긋나면 시작 전 종료 1). 비밀 폴더는 기본 위치($NEODB_HOME/secrets)이거나 이미 있는 폴더만. TLS 원본은 설치 홈 · 비밀 폴더 실제 경로 밖 · 같은 파일(-ef) 아님 — :276 사전 · :279 홈 만든 뒤 · :469 비밀 폴더 만든 뒤 세 번 확인. real_path는 조상으로 못 들어가면 실패.
- 04: :440 · :447 되돌릴 것을 먼저 기록 → 옮김(releases는 원래 없을 때만 기록), :61 cleanup은 신호 무시 뒤 기록한 것만 지움, :79 HUP trap, 게시 직전 current · current-version · releases 링크 확인.
- 10: :367 expected_services(compose config 서비스 · deploy.replicas | scale | 1) · :404 compose ps -a 실제 수 대조 · :505 준비 대기도 서비스별 running · healthy = 기대.
- 08: release-install-check-lib.mjs:40 TLS 항목별 `T <이름> <유형> <UID:GID:권한> <해시>`, :53 · :61 이름별 판정.
- 09: neodb.sh:140 묶음은 일반 파일만(링크면 대상), :125 ls -lnL, :146 복사본 크기 대조.
- 실행: RED 12 실패(3ae21cb에 새 시험) → GREEN 54/54, 망 분리 흉내 49 → 64 통과, G1 2021 통과 · 실패 0.
조정자 답(지적하지 않음): D-8 서명 방식 · Q-8 취약점은 사람 결정 대기. Windows 단위 시험의 링크는 MSYS 링크(리눅스 링크는 망 분리 확인에서 실제 ln -s).

중점: 허용 경로 규칙의 빈틈(사전 검사 풀이와 실제 생성 위치가 다를 수 있는 경로 — 링크된 조상 · 경합(검사 뒤 바뀜) · 이미 있는 비밀 폴더가 링크인 경우), 원본 TLS가 여전히 바뀔 수 있는 경로, 되돌리기 기록이 신호 · 오류 어느 시점에도 원래 있던 것을 지우지 않는지, 기대 개수 판정이 compose 설정의 다른 꼴(profiles · scale 0 · 의존 서비스)에서 오판하지 않는지, 새 시험이 실제로 잡는지.

금지: 파일 수정 · 커밋 · npm install · docker 실행 · 서버 실행 · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함이면 같은 ID, 새것은 이어서 — 앞 지적 최대 번호 다음부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
