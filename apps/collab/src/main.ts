// collab 진입점 — 환경 변수(DATABASE_URL · COLLAB_PORT 등, config.ts)로 서버를 띄우고 SIGTERM · SIGINT에 정상 종료한다.
import { describeDbTarget } from '@neodb/db';
import { loadConfig } from './config.js';
import { startCollab } from './server.js';

const cfg = loadConfig();
console.info(`[collab] ${describeDbTarget()}`);
const app = await startCollab(cfg);
// 시험(자식 프로세스)이 실제 포트를 읽는 줄
console.info(`COLLAB_LISTENING ${app.port}`);

let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.info(`[collab] ${signal} — 정상 종료 시작`);
  const r = await app.shutdown();
  console.info(`[collab] 종료 — ${r.ms}ms · 저장 못 한 갱신 ${r.unsaved}건`);
  process.exit(0);
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
