// 구조화 로그 — 한 줄 JSON(설계 §8 관측). 새 의존성 없이 stdout에 쓴다.
export interface LogSink { write(line: string): unknown }
export type Fields = Record<string, unknown>;
export interface Logger {
  info(msg: string, fields?: Fields): void;
  warn(msg: string, fields?: Fields): void;
  error(msg: string, fields?: Fields): void;
}

export function createLogger(sink: LogSink = process.stdout): Logger {
  const at = (level: 'info' | 'warn' | 'error') => (msg: string, fields: Fields = {}) => {
    sink.write(`${JSON.stringify({ at: new Date().toISOString(), level, svc: 'worker', msg, ...fields })}\n`);
  };
  return { info: at('info'), warn: at('warn'), error: at('error') };
}

export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
