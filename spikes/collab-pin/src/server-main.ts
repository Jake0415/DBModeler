// collab 서버 프로세스 진입점 — 시험이 자식 프로세스로 띄운다(종료 → 재시작 시험).
// 준비되면 표준 출력에 `READY {wsPort, rpcPort, pid}` 한 줄을 쓴다.
import { startCollab } from './collab.ts';

const num = (name: string, fallback: number) => (process.env[name] === undefined ? fallback : Number(process.env[name]));

const collab = await startCollab({
  wsPort: num('WS_PORT', 0),
  rpcPort: num('RPC_PORT', 0),
  maxUpdateBytes: num('MAX_UPDATE_BYTES', 262_144),
  checkpointEvery: num('CHECKPOINT_EVERY', 500),
  revokeSweep: process.env.REVOKE_SWEEP !== '0',
});

process.stdout.write(`READY ${JSON.stringify({ wsPort: collab.wsPort, rpcPort: collab.rpcPort, pid: process.pid })}\n`);
