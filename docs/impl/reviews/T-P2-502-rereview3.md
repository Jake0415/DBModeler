치명 0 · 높음 0 · 중간 1 · 낮음 0  
막는 실패 0 · `outcome` `succeeded`

**TP2502-R1-01(R2-01) · 고침.** 짓기는 워터마크 재조회 전에 `judge.dict` 공유 잠금을 잡아 커밋까지 유지한다. 알림은 같은 키의 배타 잠금을 잡은 뒤 한 트랜잭션에서 머리를 고르고 `stale`로 표시한다. 기존 머리에 새 이름을 추가하는 경우와 첫 구축 모두 알림이 짓기 커밋 후 역참조를 읽는다. [build.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/build.ts:132) · [notify.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:45)

- 짓기와 알림은 권고 잠금 → 버전 `FOR SHARE` → 머리 잠금 순서를 따른다. 기존 `markJudgeHead` 호출처와 전체 다시 짓기 경로에서 새 교착 순환은 확인되지 않았다. [judge-store.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/packages/db/src/judge-store.ts:241)
- 머리 갱신 도중 실패하면 같은 알림의 갱신 전체가 롤백된다. 훑기 전송은 커밋 뒤에 실행되며, 전송에 실패해도 outbox 재시도에서 이미 `stale`인 머리를 `pending`으로 세어 훑기를 다시 깨운다. 제품 호출은 시험 갈고리를 넘기지 않는다. [notify.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/notify.ts:71) · [outbox.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/jobs/outbox.ts:79) · [build.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/src/judge/build.ts:211)
- 시험 ⑤·⑥은 갈고리와 DB 잠금 대기 관측으로 순서를 고정한다. 두 시험 모두 DB에서 `T-WAIT`와 `stale`을 확인하고, 다음 전체 구축 뒤 `fresh`와 `T-COMB`를 단언한다. [judge.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:501)

**[TP2502-R3-01] 중간 · 후속 · [judge.test.ts:494](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-502/apps/worker/test/integration/judge.test.ts:494)**  
문제 — 회수 SQL이나 잠금 대기 확인이 실패하면 짓기 트랜잭션이 열린 채 남는다.  
근거 — `release()`는 정상 경로에서만 호출된다. 앞선 단계가 예외를 던지면 짓기가 갈고리에서 계속 대기해 후속 시험과 연결 풀 종료를 지연시킬 수 있다.  
제안 — `finally`에서 갈고리를 풀고, 시작한 짓기와 알림이 끝날 때까지 기다린다.

`3d6af22...0d78679` 정적 재리뷰와 `git diff --check`를 완료했다. 시험은 실행하지 않았다.