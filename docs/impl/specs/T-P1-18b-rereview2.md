역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18b 재리뷰 2 — 수정 3이 TP118B-01 · 03 잔여 · 06을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 3
기준 문서: docs/impl/specs/T-P1-18b.md · T-P1-18b-fix2.md · T-P1-18b-fix3.md · docs/impl/decisions/D-019-q8-image-scan-high.md · 앞 리뷰 D:/project/r18b.txt · D:/project/r18brr1.txt
검토 대상: worktree t-p1-18b(브랜치 Jake0415/t-p1-18b) · 수정 범위 `git diff 5ca0403..Jake0415/t-p1-18b`(3ccc4c3 · 72adc67), 전체 `origin/main...Jake0415/t-p1-18b`
명령: `git diff 5ca0403..Jake0415/t-p1-18b --stat` 뒤 필요한 파일만

구현자 요약: 입력 검증을 scan-verdict-lib validateScanInput 한 곳으로 모음 — judgeScans(expected 필수) · makeExceptions(--init-exceptions)는 통과한 입력만 사용, 그 밖은 미실행(종료 2). 01: 선언 형식 refs → images[].ref → sbom[].image별 비어 있지 않고 겹치지 않는 대상 목록, 대상 ↔ 결과 파일 일대일(같은 파일 · 경로 별칭 · 폴더 밖 경로 미실행). 03: matches 원소 null · 객체 아님 · id/severity/name/type 없음 · fix 꼴 틀림 → 미실행, 판정 중 throw 없음. 06: 대상 · 결과 0개나 깨진 원소면 init도 종료 2 · 예외 파일 그대로. RED 9 → GREEN 28/28, 우회 경로 표 18행(docs/impl/test-runs/20261206-1436_T-P1-18b_scan-수정3.md). 실데이터 기본 통과 · 엄격 실패.
조정자 답(지적하지 않음): TP118B-04 · 05는 F-253. G1 ‘건너뜀 75’ · changedDuringRun은 F-251 · F-233(도구 작업 예정).

중점: validateScanInput을 거치지 않고 판정 · 예외 생성에 닿는 경로가 남았는지(모든 호출처), 우회 경로 표에 빠진 입력 종류(예: 결과 json 최상위가 배열 · source.target 불일치 · severity 대소문자 · 알 수 없는 severity), 경로 별칭 판정이 윈도우 · 리눅스 모두에서 맞는지, 종료 2와 1의 경계.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker 빌드 · 스캔 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP118B-07부터). outcome: 막는 실패 0이면 succeeded.
