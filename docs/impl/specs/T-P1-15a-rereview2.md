역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-15a 재리뷰 2 — 수정 2가 TP115A-02 · 04 · 07 · 08 · 09를 고쳤는지 + 새 결함
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-15a.md · T-P1-15a-fix1.md · T-P1-15a-fix2.md · docs/arch/03-infrastructure-design-v1.md §11.2 · §14(I-05) · §17.3
검토 대상: worktree t-p1-15a(브랜치 Jake0415/t-p1-15a) · 수정 범위 `1b24c7b..Jake0415/t-p1-15a`(084ae95 · 301f58d · 3ae21cb), 전체 `origin/main...Jake0415/t-p1-15a`
명령: `git diff 1b24c7b..Jake0415/t-p1-15a --stat` 뒤 필요한 파일만
추적 ID: T-P1-15(I-08) · I-05 · TP115A-02 · 04 · 07 · 08 · 09

구현자 요약: 07 neodb.sh:185-230 real_path · is_under · 사전 점검(TLS 원본이 설치 홈 · 비밀 폴더 안이거나 같은 파일이면 종료 1, 사본 자리가 폴더 · 링크면 거부), :390-398 고정 .new 삭제 제거 → 실행마다 비밀 폴더 안 mktemp -d(0700), 그 폴더만 정리(cleanup :55). 02 :253 DIGESTS 플랫폼 linux/amd64만, :292-312 엔진 플랫폼 = 명세 = linux/amd64 · 참조별 이미지 ID 고정, :388 · :402 보조 컨테이너 "$API_ID"로 실행, :317-336 compose config 서비스 → 참조 → 검증 ID 1:1 대조. 04 :340-376 neodb.env를 .incoming에서 준비, 게시는 마지막, 게시 전 실패면 이 실행이 만든 것만 되돌림(MADE_*). 08 release-install-check-lib.mjs 새로(snapScript set -e · parseSnap 완전성 · sameSnap · secretOwners 이름 11개 · UID · 0400). 09 :109-119 check_tmp_space(여유 < 묶음 × 2 + 64MiB면 종료 1), INSTALL.md:11.
실행 결과(구현자): 단위 43/43(RED 8 실패 재현), 망 분리 흉내 49/49(새 7건), G1 2010 통과 · 실패 0.
조정자 답(지적하지 않음): D-8 서명 방식 · Q-8 취약점은 사람 결정 대기. 게시 뒤 단계 실패 흔적은 upgrade 몫(지시서 범위 밖).

중점: 07 원본 보존이 링크 · 하드 링크 · 상대 경로 · 경로 정규화 우회에서도 막히는가, cleanup이 이 실행이 만든 것만 지우는가(trap 시점 · 변수 비어 있을 때 rm 위험), 02 보조 컨테이너 · 서비스 대조가 빠짐없는가(compose 서비스 추가 · 이름 바뀜), 04 되돌림이 기존 설치를 건드리지 않는가, 09 df 못 읽을 때 경고만으로 진행이 안전한가, busybox ash · GNU 양쪽에서 문법이 맞는가.

금지: 파일 수정 · 커밋 · npm install · docker 실행 · 설치 확인 · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 앞 지적은 `[TP115A-0n] 고쳐짐 | 남음(이유)`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP115A-, 10부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
