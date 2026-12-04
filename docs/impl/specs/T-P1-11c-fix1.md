역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 처음 지시서 docs/impl/specs/T-P1-11c.md, 리뷰 지시서 docs/impl/specs/T-P1-11c-review.md, 보안 판정 지시서 docs/impl/specs/T-P1-11c-triage.md
작업: T-P1-11c 수정 1 — 리뷰 높음 TP111C-01 ~ 03 + 보안 판정 confirmed TP111C-S01 + 함께 고칠 중간 TP111C-04 · 06
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1 (2026-12-04 모델 규칙)
이어받기: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 직전 SHA a5c73b6. DB는 이 worktree 것만(개발 DB `neodb` · main 관문 DB · 다른 worktree DB 건드리지 않음).
권한 영향: 없음.
추적 ID: TP111C-01 ~ 04 · 06 · TP111C-S01 · F-078 · F-069 · F-184

지적(리뷰어 · 판정자 원문 요약):
1. **TP111C-01 높음** — scripts/trace-lib.mjs:353. 결과에서 빠진 `test.fail` · `skip` 선언을 다른 describe의 **같은 제목** 또는 **같은 줄**의 다른 시험이 대신 채울 수 있다 → 그 파일을 ‘실행 사실 있음’으로 보고 정적 보조 판정을 건너뜀(F-078 빈틈).
   - 요구: 선언과 결과를 파일 · 호출 위치(줄 · 열) · 제목 경로(describe 사슬 포함)로 **일대일** 대조. 한 결과가 두 선언을 채우지 않는다. 회귀 시험: 다른 describe에 같은 제목 / 한 줄에 시험 두 개 / 중첩 describe.
2. **TP111C-02 높음** — scripts/allure-trace-lib.mjs:13. `*-globals.json`의 전역 trace 첨부가 변환 · 검사에서 빠진다. Allure 3.33.0은 이 파일을 읽고 전역 첨부에도 같은 뷰어를 쓴다(F-069 빈틈 — 판정자는 ‘지금 그 형식으로 만드는 경로는 못 찾음’, 리뷰어는 막을 것으로 봄 → 조정자 판정: 고친다).
   - 요구: globals 파일도 변환 · 남음 검사 대상에 넣는다(Allure가 읽는 결과 파일 종류를 패키지 소스에서 확인해 목록으로 — 하드코딩한 두 종류만이 아니라). 시험: globals에 trace 첨부 → 바뀜 / 남으면 test:report 실패.
3. **TP111C-03 높음** — scripts/e2e-db-reset-lib.mjs:134. 기본 체크아웃(main 폴더)에서는 다른 브랜치 · 분리된 HEAD에서도 관문 DB(neodb_gate)를 바꿀 수 있다(시험 계획 §4 — 관문 DB는 main 전용).
   - 요구: `e2e:db:prepare`의 `refs/heads/main` 판정을 **재사용**(복사하지 말고 lib에서 가져다 씀)해 기본 체크아웃이 main이 아니면 변경 전에 거부(종료 2 · 아무것도 안 바꿈). 시험: 다른 브랜치 · 분리 HEAD → 거부.
4. **TP111C-S01 confirmed(보안)** — scripts/test-record-lib.mjs:494 · 551, Allure Awesome 묶음 app-*.js. 보고서 하단 **Powered by** 링크가 내장 JS로 그려져 HTML src · href 검사를 통과하고, 누르면 `allurereport.org`로 외부 이동(시험 계획 §6-1 — 외부 연결 없이 열람).
   - 요구: 보고서 생성 · 게시 단계에서 그 외부 링크를 없애거나 누를 수 없게 한다(Allure 설정으로 끌 수 있으면 설정, 아니면 게시 후처리 — 판이 바뀌면 실패하도록 검사 포함). 확인: 그려진 보고서에서 외부 이동 경로 0(구현자가 했던 헤드리스 Chromium 확인을 이 링크까지 넓혀 — 링크 수 · 클릭 시 외부 탐색 0, 대조 포함). 다른 외부 링크도 같은 방법으로 세어 보고.
5. **TP111C-04 중간(함께 고침, 회차 안 셈)** — e2e-db-reset-lib.mjs:199. `--snapshot`이 원본 DB 존재 확인 전에 기존 TEMPLATE을 지운다 · 기본 초기화가 DROP 뒤 CREATE 실패면 대상 DB 없이 끝나고 상태 · 복구 방법이 안 나온다.
   - 요구: 원본 먼저 확인 → 새 이름으로 복제 → 성공하면 바꿔 끼우기(또는 실패 시 기존 TEMPLATE 보존). 기본 초기화 실패 시 남은 상태와 복구 명령을 오류에 적는다.
6. **TP111C-06 중간(함께 고침, 비밀 값 누출)** — e2e-db-prepare-lib.mjs:165. 제어 문자가 든 줄을 생략하면 ‘다음 줄 가림’ 상태도 초기화돼 다음 줄 비밀번호가 출력될 수 있다.
   - 요구: 가림 상태를 유지하고, 가림 범위를 판별 못 하는 출력은 그 블록 전체를 생략. 시험 포함.

후속으로 돌린 것(이번에 고치지 않음): TP111C-05 localhost IPv4/IPv6 한쪽 게시(F-212) · TP111C-07 .env 재확인 뒤 동시 편집(F-213).

할 일 순서: 시험 먼저(RED 확인) → 고침(GREEN) → 자체 검사(tsc · lint · vitest) → trace:test → test:record(회차 `수정1`).
쓰기 범위: 루트 scripts/* · playwright.config.ts · package.json(잠금 파일은 바꾸지 않는 것이 원칙 — 바꿔야 하면 보고).
완료 보고: 지적별 고친 곳(파일:줄) · RED/GREEN 증거 · S01 동적 확인 수치(고친 보고서 / 대조) · G1 요약(통과 · 실패 · 건너뜀 · 미실행) · 커밋 SHA.
