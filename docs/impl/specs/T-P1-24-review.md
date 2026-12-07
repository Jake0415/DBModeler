역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-24 리뷰 — 홈 · 마이페이지 · 설정 · 감사 로그 E2E와 trace 수집의 seed.spec 제외
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-24.md · 목업 docs/ux/mockups/*.html + assets/app.js · docs/impl/trace/behaviors/*.json · requirements.json · docs/impl/03-test-plan.md §2(G6 — 태그 관례 · 건너뜀 금지)
검토 대상: worktree t-p1-24(브랜치 Jake0415/t-p1-24) · 범위 f30a787..6c053ae
명령: `git diff f30a787..6c053ae`
추적 ID: SC-42 · 51 · 55 · 58

조정자 답(지적하지 않음): 기대와 구현이 달라 **일부러 실패로 둔 시험**(없음)은 지적하지 않는다(조정자가 FE/BE 수정 작업으로 처리) · 작업자가 ‘배정 재검토’로 뺀 행은 조정자가 assign.json으로 처리 · vitest에서 release-bundle 시험 제외 · scripts 시험 시간 초과는 환경.

중점:
1. 시험이 행 문장(behaviors · requirements의 그 행)을 실제로 증명하는가 — 거짓 통과(항상 참인 단언 · 너무 느슨한 선택자 · 존재만 확인하고 동작은 확인 안 함) 없는가. 기대 근거가 목업 · 사양인가(구현을 그대로 베낀 기대 아닌가).
2. 제목 태그 [행 ID]가 trace-lib 정적 수집 · 실행 결과 양쪽에서 잡히는 형태인가(템플릿 문자열 제목은 정적 수집에서 빠짐) · 태그를 단 행과 시험 내용이 맞는가(내용 없는 행에 태그만 붙인 것 없는가).
3. 병렬 · 반복 실행 안전 — 계정 상태 · DB를 바꾸는 시험이 되돌리는가, 다른 시험에 영향 없는가, 고정 대기(waitForTimeout) 대신 상태 대기인가 · 범위 밖 파일 없음.
4. trace-lib seed 제외 — Playwright 설정(baseIgnore)과 같은 규칙인가, 다른 태그 없는 시험을 빠뜨려 관문을 약하게 만들지 않는가(관문 기준을 낮추는 변경이면 높음), 단위 시험이 설정 변경을 잡는가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP124-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done).
