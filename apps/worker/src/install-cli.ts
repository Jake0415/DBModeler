// 설치 명령 — npm run worker:install (소유 계정 DATABASE_OWNER_URL, 권한 받을 계정 = DATABASE_URL의 사용자). 다시 실행해도 안전하다. 본체는 cli.ts
import { runInstall } from './cli.js';
import { createLogger } from './log.js';

process.exitCode = await runInstall({ env: process.env, log: createLogger() });
