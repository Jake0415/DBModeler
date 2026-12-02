역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-14 재리뷰 2 — 수정 2(TP114-12 늦은 거부 묶음 저장 · 방송 · ACK 0 · TP114-02 참가자당 활성 연결 하나 · TP114-05 DDL 대상 대조를 배정 기록으로) 확인
난이도: L4
모델 · effort: gpt-6.2-astra · xhigh (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-14-fix2.md · 원래 지시서 T-P1-14.md · 설계 docs/arch/01-backend-architecture-v1.md §13.1 · §13.6
검토 대상: worktree t-p1-14(브랜치 Jake0415/t-p1-14) · 범위 16826f9..f9e4ae8(8351f71 RED · 987e0f5 GREEN · fc2c12b 측정 · README · f9e4ae8 README)
바뀐 파일(모두 spikes/collab-pin/): README.md · result.json · src/{bench,client,collab,db,protocol,scenario,verify}.ts · test/{concurrency,db-safety,partial,pin,restart,verify}.test.ts
명령: `git diff 16826f9..f9e4ae8 -- spikes/collab-pin` · `git diff --name-only 16826f9..f9e4ae8`
추적 ID: 없음(스파이크)

구현자 요약: 12 — 쓰기 묶음을 실제 문서에 적용하기 전에 문서마다 둔 작업용 사본에 통째로 적용해 보고, 보류가 남으면 묶음을 거부하고 사본을 실제 문서에서 다시 만든다(저장 0 · 방송 0 · ACK 0, late 알림 · revokedKeys 제거). 02 — 복구 사본 보관 뒤 편집하던 연결을 닫고 같은 세션으로 새로 받음(replace), 클라이언트 쪽 열린 연결 수와 서버 상태 RPC connectionsByUser를 따로 세어 둘 다 1 · 서버 문서 연결 수 = 참가자 수일 때 해시 검산. 05 — dropSchema · createSchema · assertAssignedDatabase가 DB 이름을 인자로 받지 않고 배정 기록(.env · neodb-worktrees.json)을 읽어 current_database()와 대조. 함께: F-133(거부 키 → 복구 사본) · F-135(시험 DB 이름 가상화). 비용: 작업용 사본 적재 +31 ~ 141ms · 걸린 묶음마다 동기 26ms · 문서 한 벌 메모리. 시험 111 · 3회 연속 · bench 0.

볼 것: ① 12 · 02 · 05 해결 여부 — 특히 작업용 사본이 실제 문서와 어긋나는 경로(동시 묶음 · 사본 재생성 중 도착한 묶음 · 고정 중 · 재시작 뒤 적재 순서)에서 사본 판정과 실제 적용이 달라 거짓 반영 · 거짓 거부가 나는지, 사본 적용과 실제 적용 사이에 다른 묶음이 끼어드는 경쟁 ② 02 검산이 스스로 거짓 통과할 길(서버 수를 클라이언트 값으로 채우는지 · 닫힌 연결이 서버 수에 남는 시간) ③ 05 배정 기록을 읽지 못할 때 · 기록이 둘일 때 실패로 멈추는지 ④ README 결론 · 비용 숫자가 result.json과 맞는지, 제품(T-P2-602)으로 옮길 때 작업용 사본 방식의 위험(문서 두 벌 메모리 · 큰 문서)이 적혀 있는지 ⑤ spikes/collab-pin 밖 변경 0.
- 이전 회차 후속(F-129 ~ F-135, F-130 포함)은 다시 올리지 않는다(단 이번 변경이 그것을 악화시키면 지적).
금지: 파일 수정 · 커밋 · npm install · npm test · bench 실행(이 worktree DB에 스키마를 만든다). 읽기 · git diff · git show · `npx tsc --noEmit -p spikes/collab-pin`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적(12 · 02 · 05)마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP114-, 19부터). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
