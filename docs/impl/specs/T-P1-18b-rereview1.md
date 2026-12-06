역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18b 재리뷰 1 — 수정 2가 TP118B-01 · 02 · 03을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2
기준 문서: docs/impl/specs/T-P1-18b.md · T-P1-18b-fix2.md · docs/impl/decisions/D-019-q8-image-scan-high.md · 앞 리뷰 D:/project/r18b.txt
검토 대상: worktree t-p1-18b(브랜치 Jake0415/t-p1-18b) · 수정 범위 `git diff d54a5b0..Jake0415/t-p1-18b`(e00d0b2 · 5ca0403), 전체 `origin/main...Jake0415/t-p1-18b`
명령: `git diff d54a5b0..Jake0415/t-p1-18b --stat` 뒤 필요한 파일만

구현자 요약: 01 — scanInputProblem: matches 배열 없음 · 선언 대상 결과 빠짐 · 2개 이상 · 선언 밖 결과 → not-run(엄격 포함). 02 — 예외 키 id + package + type + image(저장소 전체 이름, 태그 · 다이제스트 제외), type 필수, evil/api · registry.local/neodb/api · neodb/api-old · npm 종류 미적용 시험. 03 — 입력 구간(이미지 조회 · images.json · 결과 파일 · JSON 파싱) 실패 → 종료 2, 출력 폴더 없어도 images.json(not-run) 남김, --init-exceptions는 입력 검사 뒤. 판정 실패만 1. RED 11 실패 → GREEN 18/18, 실제 CLI 종료 코드 시험(scan-images.test.ts). 예외 139건 새 키. 기본 모드 통과 · 엄격 실패 · 결과 하나 빠짐 종료 2.
조정자 답(지적하지 않음): TP118B-04 · 05는 F-253. G1 ‘건너뜀 75’ · changedDuringRun은 F-251 · F-233(도구 작업 예정).

중점: 세 건이 우회 없이 닫혔는지 — 선언 대상 목록 자체가 비거나 조작될 때(예: images 목록 0개 → 통과?), imageRepo 정규화(docker.io/library 접두 · 대소문자 · 포트 있는 레지스트리) 때문에 예외가 넓어지거나 정당한 예외가 빠지는지, 종료 2와 1의 경계가 지시대로인지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker 빌드 · 스캔 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP118B-06부터). outcome: 막는 실패 0이면 succeeded.
