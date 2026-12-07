역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식), CLAUDE.md ‘속도 규칙’
작업: T-P1-15a 재리뷰 5(마지막 · 속도 규칙 범위) — 오프라인 설치 묶음 · neodb.sh install 신뢰 경계
난이도: L3
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 5
기준 문서: docs/impl/specs/T-P1-15a.md · docs/impl/specs/T-P1-15a-fix5.md · infra/release/INSTALL.md §3(경로 인벤토리 21항목 · ‘남는 신뢰 가정’)
검토 대상: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 수정 범위 `git diff 346554d..Jake0415/t-p1-15a`(5331bc9 · f59ad4d · bb3199d · 79925af · 14bc6f6). 앞 리뷰 D:/project/r15arr4.txt
명령: `git diff 346554d..Jake0415/t-p1-15a --stat` 뒤 필요한 파일만

**속도 규칙 범위(사용자 지시 2026-12-07)**: 이번 재리뷰는 ① 재리뷰 4 지적(TP115A-04 · 07 · 08 · 09 · 11 · 12)이 고쳐졌는지 ② **이번 수정이 만든 회귀** ③ **치명**만 본다. 그 밖의 새 지적은 심각도를 그대로 적되 ‘새 지적(followups)’ 절에 따로 모은다 — 막는 실패로 세지 않는다. 이 작업은 수정 5 뒤 조정자가 바로 결정한다.

구현자 요약: 인벤토리 21항목을 check_trust 하나로(file · optfile · dir · dirx · make · parent), 시작 전 trust_inventory 8항목, 게시 직전 releases · neodb.env · 같은 장치 다시 검사. mkdir -p 제거 → umask 077 한 칸씩(trust_make). readlink · pwd -P 끝 줄바꿈 보존 · 줄바꿈 · CR 거부. 같은 파일 시스템 rename만(same_fs). make_temp 신호 지연. 묶음 exec 3<> 한 번 열고 /dev/fd/3 일반 파일 · stat -L · 같은 fd head -c. RED 8 → GREEN 71/71, 망 분리 88/88, G1 2038/0.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker · 시험 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음(회귀·미해결) n · 새 지적 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP115A-14부터). outcome: 치명 0 · 회귀 0 · 미해결 0이면 succeeded.
