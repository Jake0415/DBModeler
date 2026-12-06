역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18b 재리뷰 3 — 수정 4(D-023 스키마 검증)가 TP118B-01 · 03 · 07 · 08 · 09를 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 4
기준 문서: docs/impl/specs/T-P1-18b.md · T-P1-18b-fix2.md · T-P1-18b-fix3.md · T-P1-18b-fix4.md · docs/impl/decisions/D-023-scan-gate-threat-model.md(위협 모델 — 리뷰 기준) · docs/impl/decisions/D-019-q8-image-scan-high.md · 앞 리뷰 D:/project/r18b.txt · D:/project/r18brr1.txt · D:/project/r18brr2.txt
검토 대상: worktree t-p1-18b(브랜치 Jake0415/t-p1-18b) · 수정 범위 `git diff 72adc67..Jake0415/t-p1-18b`(6c93987 · ae2067a), 전체 `origin/main...Jake0415/t-p1-18b`
명령: `git diff 72adc67..Jake0415/t-p1-18b --stat` 뒤 필요한 파일만

구현자 요약: normalizeScanDoc이 판정 · 예외 생성 · 메시지에 쓰는 모든 칸을 자료형 · 허용 값으로 검사(severity Grype 6등급 대소문자 정확히, fix.state 4값, fix.versions 문자열 배열, artifact.name/version/type, scan.status/reason, source). 통과하면 쓰는 칸만 담은 사본 — judgeScans · makeExceptions는 normalizeScans 사본만 읽음. 09 source.target 대조(userInput = 저장소, manifestDigest = 태그). 07 옵션 지정 여부 분기(빈 값 · --images+--from · 모르는 인자 종료 2). 01 realpath 경계 · dev:ino 중복(하드 링크 · junction 시험, 파일 심볼릭 링크는 이 윈도우에서 EPERM — 기록). RED 9 → GREEN 39/39, 스키마 표 · 우회 경로 표(docs/impl/test-runs/20261206-1455_T-P1-18b_scan-수정4.md). 실데이터 기본 통과 · 엄격 실패.
조정자 답(지적하지 않음): TP118B-10은 F-254. integration audit-partition 1건 불안정은 이 변경 밖(F-256). TP118B-04 · 05는 F-253. G1 ‘건너뜀 75’ · changedDuringRun은 F-251 · F-233(도구 작업 예정).

중점: D-023 위협 모델 안에서 판단한다 — 실수로 ‘통과’가 나는 경로(누락 · 깨짐 · 섞임 · 모르는 값)가 남았는지. 작업 공간 쓰기 권한자가 일부러 조작하는 경로는 위협 모델 밖이라 지적하지 않는다(단 realpath 경계 · 중복은 D-023이 넣은 범위). 판정 · 예외 생성이 정규화 사본 밖의 원본 값을 읽는 곳이 남았는지, 스키마가 Grype 실제 출력(0.122.x)의 정상 값을 거부해 정상 스캔을 미실행으로 만드는 곳(거짓 거부)이 없는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker 빌드 · 스캔 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP118B-11부터). outcome: 막는 실패 0이면 succeeded.
