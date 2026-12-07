// 정상 종료 신호 — 첫 SIGTERM · SIGINT는 stop(새 작업 중지 → 실행 중 작업 대기 → pg-boss 정지) 뒤 종료 코드 0,
// 두 번째 신호는 기다리지 않고 즉시 종료(코드 1).
import type { Logger } from './log.js';
import { errText } from './log.js';

export interface SignalSource { on(event: 'SIGTERM' | 'SIGINT', fn: () => void): unknown }

export interface SignalOptions {
  proc: SignalSource;
  log: Logger;
  stop: (signal: string) => Promise<void>;
  exit: (code: number) => void;
}

export function installSignalHandlers({ proc, log, stop, exit }: SignalOptions): void {
  let stopping = false;
  const onSignal = (signal: 'SIGTERM' | 'SIGINT') => {
    if (stopping) {
      log.warn(`두 번째 신호(${signal}) — 기다리지 않고 즉시 종료합니다`);
      exit(1);
      return;
    }
    stopping = true;
    log.info(`${signal} 받음 — 정상 종료를 시작합니다`);
    stop(signal).then(
      () => exit(0),
      (e: unknown) => { log.error('정상 종료 실패', { err: errText(e) }); exit(1); },
    );
  };
  proc.on('SIGTERM', () => onSignal('SIGTERM'));
  proc.on('SIGINT', () => onSignal('SIGINT'));
}
