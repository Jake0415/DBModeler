치명 0 · 높음 1 · 중간 0 · 낮음 0

**T-P2-503c 재리뷰 2** · `c45aa37...94f17c1` · `failed`

**TP2503c-R1-01 안 고침.** 시험 전용 걸쇠가 최종 세대 확인 뒤 커밋 전에 작동하고, 양방향 모두 `pg_blocking_pids()`를 조건 폴링해 시간 초과 시 실패한다. 제품 코드나 환경 변수 분기 변경은 없다. 실패 시 걸쇠 해제가 보장되지 않는 경로가 남았다.

**[TP2503c-R2-01] 높음 · [batch.bulk.test.ts:267](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503c/apps/collab/test/integration/batch.bulk.test.ts:267)**  
문제: bulk가 걸쇠에서 멈춘 뒤 `pool.connect()`가 실패하면 `finally`에 진입하지 않는다. 걸쇠가 풀리지 않아 열린 저장 트랜잭션이 종료 정리를 막을 수 있다.  
근거: `T-P2-503c-rereview2.md` 6행의 실패 시 정리 요구. 걸쇠 해제는 280행의 `finally`에 있고 연결 획득은 그 밖에 있다.  
제안: 걸쇠를 설치하는 시점부터 `try/finally`로 감싸고, 요청이 걸쇠에 도달하기 전에 끝나는 경우에도 즉시 실패하도록 한다.

지정 문서와 diff를 읽어 검토했다. 시험은 실행하지 않았다.