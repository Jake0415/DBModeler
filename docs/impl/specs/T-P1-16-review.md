역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-16 리뷰 — 목업 상태 전수 E2E 틀(생성기 · 기대 역할 · 생성 시험)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: docs/impl/specs/T-P1-16.md · docs/impl/03-test-plan.md §0-7 · §0-8 · §2(G1 · G3 · G6 — 미래 단계 MS fixme 예외) · §4 · docs/impl/screen-manifest.json · docs/impl/trace/requirements.json(kind MS) · scripts/trace-check.mjs(기대 역할 읽기) · docs/ux/mockups/assets/app.js(사용자 · 역할)
검토 대상: worktree t-p1-16(브랜치 Jake0415/t-p1-16) · 범위 `9ed5749..Jake0415/t-p1-16`
명령: `git diff 9ed5749..Jake0415/t-p1-16 --stat` 뒤 필요한 파일만(생성물 e2e/states/*.spec.ts는 표본만)
추적 ID: T-P1-16 · MS-*

구현자 요약: 79행에서 84건 생성(P1 활성 9 · P2~P6 fixme 27 · 22 · 11 · 10 · 5). 대응 kim→tmulti(RQMS는 ERP 등가 — 조정자 결정, F-238) · park→tmod · lee→tadm/tda · hyun→town · choi→town/tmodin · jung→tbiz, 근거 e2e/states/README.md. 생성기 단위 시험 5건(RED 뒤 GREEN) · 줄 커버리지 90.74%. P1 결과 오류 1~6 · 로그인 1~2 통과, 오류 7 실패(오류 ID · 복사 버튼 없음 — 구현 결함). 콘솔 오류 0. G1 통과 2277 · 실패 1 · 미실행 0 · fixme 75.
조정자 답(지적하지 않음): MS-error-7 실패는 구현 몫(T-P1-16f로 배정). 조정자 결정(질문 답): 로그인 상태는 빈 storageState, 403 오류는 그 권한이 없는 계정, 명시 없는 오류는 tmulti. changedDuringRun은 F-233.

중점: 시험이 실제로 상태를 확인하는가(약한 단언 · 오류 화면이 떠도 통과 · 핵심 요소 표가 목업과 다름), 권한별 숨김/흐리게 확인이 권한표(packages/rules PERMS) 기준인가, 미래 단계 fixme가 requirements.json phase에서 읽히는가(하드코딩 · P1 상태가 fixme로 숨는 경우), 생성기 결정성 · 재생성 시 차이, trace-check · ci:e2e(scripts/ci-e2e-lib.mjs) 판정과 제목 · fixme 이유 형식이 맞는가, 대응표 근거가 목업 줄과 맞는가, playwright.config 변경이 다른 시험을 바꾸지 않는가.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP116-, 01부터). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
