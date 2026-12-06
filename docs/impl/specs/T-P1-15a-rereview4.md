역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-15a 재리뷰 4 — 수정 4가 TP115A-07(치명) · 04(높음) · 08 · 09(중간)를 고쳤는지 + 새 결함
난이도: L3
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 4
기준 문서: docs/impl/specs/T-P1-15a.md · T-P1-15a-fix4.md · 인프라 03 §11.2 · §17.3 · D-020(서명 방식 확정 — openssl 키 쌍) · 앞 재리뷰 지시서 T-P1-15a-rereview3.md
검토 대상: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 수정 범위 `git diff b584a33..Jake0415/t-p1-15a`(1960c67 · 9561c6f · 346554d), 전체 `origin/main...Jake0415/t-p1-15a`
명령: `git diff b584a33..Jake0415/t-p1-15a --stat` 뒤 필요한 파일만

구현자 요약: 07 — install은 root만(neodb.sh:668), NEODB_HOME · NEODB_SECRETS_DIR · --tls-cert · --tls-key와 모든 조상(/까지) 칸마다 root 소유 · 그룹/기타 쓰기 불가(check_trust :288, 링크 따라가기 40번, sticky root 폴더는 그 아래 칸이 root 소유일 때만 통과), 설치 홈 · 비밀 폴더 umask 077 생성 뒤 재검사, TLS 원본 root 소유 일반 파일. 경합 구간은 좁히지 않고 신뢰 경계로 막음(조정자 방침). 04 — PUBLISHED 플래그 한 번 할당(:563), publish 전 장치:inode 기록, rm_own은 장치:inode 같을 때만 삭제, cleanup은 PUBLISHED≠1일 때만 되돌림. 08 — glob `..?*` 추가. 09 — 원본은 head -c 크기+1로 한 번만 읽고 판정은 복사본으로. RED 8 실패 → GREEN 63/63, 망 분리 확인 78/78(신뢰 경계 거부 9 · 바꿔치기 지우지 않음 등 14 새 항목), G1 2030 통과.
조정자 답(지적하지 않음): TP115A-10은 F-240 후속. 단위 시험의 소유 · 권한 가짜 stat은 플랫폼 한계(실제 판정은 망 분리 확인). D-8은 D-020으로 결정됨(실제 키 발급은 F-249).

중점: 신뢰 경계가 root가 아닌 공격자의 바꿔치기를 실제로 막는지 — 검사하지 않은 경로(작업 임시 폴더 · STAGE · .incoming · 묶음 원본 위치 · releases/), sticky 예외의 빈틈, 링크 해석 순서(검사와 사용이 같은 실제 경로인지), 재검사 뒤 쓰기 사이 경로. PUBLISHED 경계에서 신호가 오면 어느 쪽도 손상 없이 끝나는지. 장치:inode 대조가 빈 폴더 · 이미 없는 경로에서 안전한지. 새 거부 규칙이 정상 설치(기본 경로 /opt · /etc 꼴)를 막지 않는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP115A-11부터). outcome: 막는 실패 0이면 succeeded.
