역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-18b 재리뷰 4(마지막 회차 뒤) — 수정 5가 TP118B-03 · 07 · 09 · 11을 고쳤는지 + 새 결함
난이도: L2
모델 · effort: gpt-6.2-sol · high (읽기 전용 터미널)   회차: 수정 5
기준 문서: docs/impl/specs/T-P1-18b.md · T-P1-18b-fix2.md · T-P1-18b-fix3.md · T-P1-18b-fix4.md · T-P1-18b-fix5.md · docs/impl/decisions/D-023-scan-gate-threat-model.md(위협 모델 — 리뷰 기준) · docs/impl/decisions/D-019-q8-image-scan-high.md · 앞 리뷰 D:/project/r18b.txt · D:/project/r18brr1.txt · D:/project/r18brr2.txt · D:/project/r18brr3.txt
검토 대상: worktree t-p1-18b(브랜치 Jake0415/t-p1-18b) · 수정 범위 `git diff ae2067a..Jake0415/t-p1-18b`(d2f8325 · 86f1943), 전체 `origin/main...Jake0415/t-p1-18b`
명령: `git diff ae2067a..Jake0415/t-p1-18b --stat` 뒤 필요한 파일만

구현자 요약: 09 — source.type=image에서 userInput · manifestDigest · tags · repoDigests 모두 대조(저장소, 태그 대상은 태그 · 다이제스트 대상은 다이제스트), 칸끼리 충돌 · 대조 칸 없음 · 불완전 참조는 미실행, 선언 대상도 완전한 참조. 11 — artifact.type은 syft v1.57.2 pkg/type.go 45종 허용 목록(대소문자 정확히, grype 0.122.1 go.mod 80행). 07 — parseArgs rejectFlagValue(scan-images만 켬, 기본 꺼짐 — compose-prod 시험 확인). 03 — 미실행 분류 뒤 바깥 catch도 종료 2, verdict.json 기록 실패는 경고. RED 7 → GREEN 177/177, 우회 경로 표 22행 · 남는 위협(docs/impl/test-runs/20261206-1514_T-P1-18b_scan-수정5.md). 실데이터 기본 통과(출처 대조 통과) · 엄격 실패.
조정자 답(지적하지 않음): TP118B-10은 F-254. 구현자가 밝힌 남는 위협 ① source 없는 보고서는 출처 대조 안 함(D-023 ‘있으면’) — 조정자가 판정 시 결정 ② syft v1.57.2 의존(바뀌면 미실행 쪽) ③ 통과 · 실패 판정의 verdict.json 기록 실패는 경고 ④ 파일 심볼릭 링크 윈도우 시험 불가 ⑤ 위협 모델 밖(의도적 조작 · TOCTOU · 취약점 DB 무결성). 이 다섯은 지적하지 말고, 이것들이 실수로 통과를 만드는 구체 경로가 있으면만 지적.

중점: D-023 위협 모델 안에서 판단한다 — 실수로 ‘통과’가 나는 경로(누락 · 깨짐 · 섞임 · 모르는 값)가 남았는지. 작업 공간 쓰기 권한자가 일부러 조작하는 경로는 위협 모델 밖이라 지적하지 않는다(단 realpath 경계 · 중복은 D-023이 넣은 범위). 판정 · 예외 생성이 정규화 사본 밖의 원본 값을 읽는 곳이 남았는지, 스키마가 Grype 실제 출력(0.122.x)의 정상 값을 거부해 정상 스캔을 미실행으로 만드는 곳(거짓 거부)이 없는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · docker 빌드 · 스캔 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(같은 결함은 같은 ID, 새것은 TP118B-12부터). outcome: 막는 실패 0이면 succeeded.
