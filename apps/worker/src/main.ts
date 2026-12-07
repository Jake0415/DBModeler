// worker 진입점 — 설정 읽기 → pg-boss 시작(앱 계정) → 등록된 작업 연결 → 신호 대기(정상 종료). 본체는 cli.ts
import { runWorker } from './cli.js';
import { createLogger } from './log.js';

await runWorker({ env: process.env, proc: process, exit: (code) => process.exit(code), log: createLogger() });
