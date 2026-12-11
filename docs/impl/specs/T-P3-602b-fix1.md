역할: be
작업: T-P3-602b 수정 1 (리뷰 1: 치명 5 · 높음 3 · 중간 2)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-015b(38708e6d에 이어서)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다(main도 합치지 않는다 — 조정자가 병합).** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN.
범위: 602b와 같다. packages/** 는 고치지 않는다(필요하면 멈추고 ask).

## 고친다
1. **[01 치명] term-wizard.sql.ts:44** — 논리명 분석에서 볼 수 없는 단어 신청의 약어가 parts[].abbr · 제안 물리명에 실린다. 볼 수 없는 신청은 번호 없이 openHidden(있다는 사실)만 알리고, 약어 · 제안 계산에는 넣지 않는다(물리명 기준에서 이미 빼는 것과 같은 원칙).
2. **[02 치명] std-align/context.ts:58** — name_only 미리보기 · 적용에서 다른 시스템 전용 도메인의 타입 · 길이 · 소수 자릿수가 변경값에 들어간다. 제안 도메인은 공통 + 이 모델 소속 시스템 것만.
3. **[03 치명] std-align.service.ts:258** — wizard의 wait_term이 볼 수 없는 신청 · 다른 시스템 전용 신청에도 이어진다. 미리보기와 적용 모두 문서 열람 권한 + 신청 항목의 시스템 범위를 검사한다(못 보면 없는 것과 같은 응답).
4. **[04 치명] term-wizard.service.ts:46** — 상태 확인과 모델 읽기가 다른 트랜잭션이다. 버전 상태 · 결재 문서 권한 · 모델을 한 읽기 트랜잭션에서.
5. **[05 치명] term-wizard.sql.ts:86** — 정리(만료 지우기)의 바깥 DELETE에도 만료 조건을 넣어 방금 다시 저장된 행을 지우지 않는다.
6. **[06 높음] term-wizard.service.ts:56** — 표준 판정(사전 · 연결 신청)에도 같은 시스템 범위를 적용해, 볼 수 없는 다른 시스템 전용 항목이 있고 없음에 따라 st · code · 미처리 목록 포함 여부가 달라지지 않게 한다. [10] 그 사실을 단언하는 시험(있을 때 · 없을 때 같은 행의 st · code · 포함 여부가 같음)으로 R-28 시험을 보강한다.

## 고치지 않음(조정자 판정)
- 07(엔터티가 다른데 속성 ID가 같은 경우): 앞선 판정(F-1207)과 같은 이유로 후속. 08(3만 단어 · 한 엔터티 3천 컬럼): 실제 규모는 단어 4천 · 용어 2만(D-108), 이미 잰 멈춤 0.23초 → 성능 점검(952)에서. 09(중간) → 후속.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 범위>` · term-wizard · std-align 통합. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record · E2E 금지.**
보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
