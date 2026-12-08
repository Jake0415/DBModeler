// 정상 종료와 진행 중인 서버 묶음(T-P2-403b 할 일 2 · TP2403b-08).
// 새 묶음은 이미 막혔다(stopAccepting). 처리기를 시작하기 전(본문 수신 단계)인 요청은 소켓을 닫아 취소한다(TP2403b-R2-01).
// 시작된 처리기(진행 중인 묶음)는 종료 기한 안에 끝나기를 기다리고, 넘으면 취소 신호를 보낸 뒤
// 처리기의 끝(커밋 · 문서 반영 또는 되돌림)이 확인될 때까지 기다린다 — 그 전에는 문서 · 풀을 정리하지 않는다(기한으로 끊지 않음).
// 취소 뒤 남는 일은 끝이 있다: 차례 · 쓰기 문 대기는 취소 신호로 바로 빠지고, DB 문장은 묶음 기한 · 풀 statement_timeout, 적재는 적재 기한으로 끝난다.
import type { RpcServer } from '../rpc/server.js';

export async function stopBatches(
  rpc: Pick<RpcServer, 'drain' | 'inflight' | 'cancelPending'>, abort: () => void, ms: number, log: (m: string) => void, logEveryMs: number,
): Promise<void> {
  // 처리기를 아직 시작하지 않은 요청(본문 수신 단계)은 소켓을 닫아 취소한다 — 기다림은 시작된 처리기에만(TP2403b-R2-01)
  const cut = rpc.cancelPending();
  if (cut > 0) log(`[collab] 종료 — 처리기 시작 전(본문 수신 중) 요청 ${cut}건을 닫았다(적용 없음)`);
  if (await rpc.drain(ms)) return;
  log(`[collab] 종료 — 진행 중인 서버 묶음 ${rpc.inflight}건을 취소하고 되돌림을 기다린다`);
  abort();
  while (!(await rpc.drain(logEveryMs))) log(`[collab] 종료 — 서버 묶음 ${rpc.inflight}건이 아직 끝나지 않음(끝날 때까지 정리하지 않고 기다린다)`);
}
