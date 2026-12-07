// 명령 본체 — main.ts(worker) · install-cli.ts(npm run worker:install)가 process를 넘겨 부른다.
import { ConfigError, loadInstallConfig, loadWorkerConfig, type Env } from './config.js';
import { installWorkerSchema } from './install.js';
import { productionRegistry } from './jobs/index.js';
import type { JobRegistry } from './jobs/registry.js';
import { errText, type Logger } from './log.js';
import { createWorker, type Worker } from './runtime.js';
import { installSignalHandlers, type SignalSource } from './signals.js';

export interface RunWorkerOptions {
  env: Env;
  proc: SignalSource;
  exit: (code: number) => void;
  log: Logger;
  registry?: JobRegistry;
}

/** worker — 설정 읽기 → 시작 → 신호 대기. 시작에 실패하면 이유를 남기고 exit(1). 시작된 worker를 돌려준다(실패면 undefined) */
export async function runWorker(o: RunWorkerOptions): Promise<Worker | undefined> {
  try {
    const config = loadWorkerConfig(o.env);
    const worker = createWorker({ config, registry: o.registry ?? productionRegistry(), log: o.log });
    installSignalHandlers({ proc: o.proc, log: o.log, exit: o.exit, stop: async (signal) => { await worker.stop(signal); } });
    await worker.start();
    return worker;
  } catch (e) {
    o.log.error(e instanceof ConfigError ? e.message : errText(e));
    o.exit(1);
    return undefined;
  }
}

/** 설치 명령 — 성공 0, 실패 1(이유 로그) */
export async function runInstall(o: { env: Env; log: Logger; registry?: JobRegistry }): Promise<number> {
  try {
    const { ownerUrl, appRole } = loadInstallConfig(o.env);
    await installWorkerSchema({ ownerUrl, appRole, registry: o.registry ?? productionRegistry(), log: o.log });
    return 0;
  } catch (e) {
    o.log.error(`worker 설치 실패: ${errText(e)}`);
    return 1;
  }
}
