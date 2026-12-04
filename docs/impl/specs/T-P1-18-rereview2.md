역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18 재리뷰 2 — 수정 2(재리뷰 1 높음 TP118-13 · 14 · 15) 확인
난이도: L3
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 뒤 재리뷰 (2026-12-04 모델 규칙 — 수정 3 전까지 Sol medium)
기준 문서: 수정 지시서 docs/impl/specs/T-P1-18-fix2.md · 재리뷰 1 지시서 T-P1-18-rereview1.md · docs/arch/03-infrastructure-design-v1.md §5 · §6 · §14
검토 대상: worktree t-p1-18(브랜치 Jake0415/t-p1-18) · 범위 acea1df..7835eb6(67fadea RED · 41d726d GREEN · 7ba6b4b 기동 기록 · 7835eb6 G1)
명령: `git diff acea1df..7835eb6 --stat` 뒤 필요한 파일만 `git diff acea1df..7835eb6 -- <파일>`. 기동 점검 기록: docs/impl/test-runs/20261204-0846_T-P1-18_prod-compose-check.md
추적 ID: 없음(시험 제목 [T-P1-18])

구현자 요약:
- 13: trapSignals(SIGINT · SIGTERM · SIGHUP 기본 종료 막고 첫 신호 기록) · docker 호출 감싸기(자식이 신호 · 130 · 143 · 0xC000013A로 끝나면 중단으로 봄 → Interrupted로 남은 단계 건너뜀) · finally에서 started일 때만 down, 임시 비밀 폴더는 항상 지움.
- 14: 원본별 표 대신 (원본, 대상) 쌍 목록 전체 정렬 대조.
- 15: oneShotSecret()로 ⑦ 일회용 평문 · SCRAM 검증값을 만들자마자 마스킹 목록에 등록, 돌려주는 info 전체 · 기록 머리말에 같은 마스킹.
- 시험 177건(두 파일) · ci 0 · G1 통과 1214 · 기동 점검 132건.

조정자 답(지적하지 않음):
- spawnSync 구조라 node에만 보낸 SIGTERM은 진행 중 docker 호출이 끝난 뒤 반영되는 한계 — 자원이 남지 않으면 받아들임, 비동기 전환은 후속 F-202.
- TP118-16(F-200), F-186 ~ F-189, 이미지 스캔 I-04(Q-8), Docker Desktop warn 방식은 다시 올리지 않는다.

중점:
1. 13: 중단이 어느 단계(기동 전 · 기동 중 · 정리 중)에 와도 이 실행이 띄운 프로젝트만 내리고 남의 자원을 지우지 않는가. 정리 중 두 번째 신호에 정리가 끊기지 않는가. 시험이 up 다음 호출이 down임을 실제로 단언하는가.
2. 14: 같은 원본이 허용 대상과 허용 밖 대상에 동시에 붙는 모든 순서에서 위반이 나는가, 허용 쌍만 있을 때 거짓 위반이 없는가.
3. 15: 일회용 값이 콘솔 · 결과 · 기록 파일 · 참고 어디에도(인코딩된 형태 포함) 남지 않는가, 등록 전에 출력되는 경로가 없는가.
4. 새 결함 · 범위 밖 파일 없음 · 기록 파일에 비밀 값 · 홈 경로 없음.

금지: 파일 수정 · 커밋 · npm install · docker 실행 · 서버 실행 · trace:test · test:record. 읽기 · git diff · git show · `npx vitest run scripts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결됨 | 안 됨 — 근거 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP118-, 17부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 막히면 마지막 출력에 같은 형식으로 남긴다.
