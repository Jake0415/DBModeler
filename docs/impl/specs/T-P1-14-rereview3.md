역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-14 재리뷰 3 — 수정 3(TP114-19 문서별 쓰기 구간 · TP114-20 연결 id · 탐침 · TP114-21 ~ 23 = F-154 ~ 156) + 이어서 찾은 '닫힌 연결의 남은 쓰기 × 문서 내리기' 수정 확인
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 수정 3 재리뷰(조정자 원인 점검 — 구현자가 '구조 한계 아님'을 Hocuspocus 4.9.0 소스 · 훅 계약 시험으로 보였는지 확인하는 재리뷰)
기준 문서: 수정 지시서 docs/impl/specs/T-P1-14-fix3.md · T-P1-14-fix3-resume.md · 원래 지시서 T-P1-14.md · 설계 docs/arch/01-backend-architecture-v1.md §13.1 · §13.6
검토 대상: worktree t-p1-14(브랜치 Jake0415/t-p1-14) · 범위 f9e4ae8..34b1df4(직전 검토 SHA f9e4ae8, 10커밋 — 8c974a5 · 35ba3a7 RED · e74e2b2 GREEN · 19a5fb3 · cb5b917 RED · 3212c63 GREEN · 9b733a4 훅 계약 시험 · 459c16c · 644c379 측정 · 34b1df4 README)
바뀐 파일(모두 spikes/collab-pin/): src/{collab,section(새),protocol,mux(새),client,scenario,verify,bench,bench-latency(새)}.ts · package.json · test/{serial(새),section(새),hooks(새),verify,concurrency,pin,partial}.test.ts · test/fixtures/onchange-throws.ts(새) · result.json · baseline-f9e4ae8.json(새) · latency-pairs.json(새) · README.md
명령: `git diff f9e4ae8..34b1df4 -- spikes/collab-pin` · `git diff --name-only f9e4ae8..34b1df4`
추적 ID: 없음(스파이크)

구현자 요약: TP114-19 — 쓰기 메시지(SyncStep2 · Update)는 beforeSync에서 문서별 쓰기 구간에 들어가 게이트 · 사전 검사 · 사본 판정을 받고 구간을 쥔 채 적용된 뒤 afterHandleMessage에서 놓는다(Connection.processMessages가 메시지마다 afterHandleMessage를 try/finally로 부름 — 훅 계약 시험 8건, 배포본의 try/finally를 지우면 2건 실패). 고정 · 해제 · review도 같은 구간. 그 밖의 Sync 하위형은 사본에 닿기 전에 unsupported-sync-type으로 끊음. 이어서 찾은 것 — 구간을 쥔 쓰기는 판정 전에 '적용될 문서가 이 문서이고 살아 있는가'를 보고 구간을 놓을 때까지 문서를 붙든다(직접 연결 수 올림 — 내리기 직전 재확인과 destroy가 한 동기 구간). TP114-20 — 서버가 연결마다 id를 붙여 hello로 알리고 connectionList · 탐침이 같은 id(검산 active-connections · active-probe). 변형 6종이 시험에 잡힘. 시험 149건 3회 · bench 0 · 루트 npm test 299.

볼 것:
① TP114-19 해결 여부 — 구간을 놓지 못하는 경로(예외 · 연결 끊김 · 메시지 처리 중 문서 내리기 · 훅이 부르지 않는 하위형)로 문서가 영원히 잠기거나, 구간 밖에서 실제 문서가 바뀌는 경로(인식 · 서버 내부 변경 · 직접 연결) · 문서 붙들기가 풀리지 않아 문서가 내려가지 않는(메모리) 경로 · '받았다고 답한 묶음은 모두 반영' 보증이 남은 엇갈림에서도 성립하는가.
② TP114-20 — 연결 id가 위조 · 재사용되거나 다른 연결의 탐침 응답을 받을 수 있는가 · 검산이 서버 값을 클라이언트 값으로 채우는 거짓 통과 길.
③ 시험이 실제로 단언하는가(변형 보고 표본 1 ~ 2개 따라가 보기) · 훅 계약 시험이 Hocuspocus 버전 고정과 함께 깨지면 알 수 있게 되어 있는가 · README · result.json 숫자가 측정 파일과 맞는가.
④ 새 결함 · spikes/collab-pin 밖 파일 0.
- 이전 회차 후속(F-129 ~ F-135)은 다시 올리지 않는다(단 이번 변경이 그것을 악화시키면 지적). F-154 ~ 156은 이번에 해결로 보고됨 — 해결 여부만 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · npm test · bench 실행(이 worktree DB에 스키마를 만든다). 읽기 · git diff · git show · `npx tsc --noEmit -p spikes/collab-pin`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적(19 · 20 · 21 ~ 23)마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP114-, 24부터). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
