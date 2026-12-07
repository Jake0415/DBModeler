import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { installSignalHandlers } from '../src/signals.js';
import { createLogger } from '../src/log.js';

function setup(stopImpl: () => Promise<void>) {
  const proc = new EventEmitter();
  const exits: number[] = [];
  const lines: string[] = [];
  const log = createLogger({ write: (s: string) => { lines.push(s); return true; } });
  const stops: string[] = [];
  installSignalHandlers({
    proc, log, exit: (code) => { exits.push(code); },
    stop: async (sig) => { stops.push(sig); await stopImpl(); },
  });
  return { proc, exits, lines, stops };
}

describe('정상 종료 신호', () => {
  it('[T-P2-200] SIGTERM이면 stop을 한 번 부르고 끝난 뒤 종료 코드 0', async () => {
    let release!: () => void;
    const t = setup(() => new Promise<void>((r) => { release = r; }));
    t.proc.emit('SIGTERM');
    await Promise.resolve();
    expect(t.stops).toEqual(['SIGTERM']);
    expect(t.exits).toEqual([]);
    release();
    await new Promise((r) => setImmediate(r));
    expect(t.exits).toEqual([0]);
    expect(t.lines.some((l) => JSON.parse(l).msg.includes('SIGTERM'))).toBe(true);
  });

  it('[T-P2-200] 두 번째 신호는 기다리지 않고 즉시 종료(코드 1)', async () => {
    const t = setup(() => new Promise<void>(() => {}));
    t.proc.emit('SIGINT');
    t.proc.emit('SIGTERM');
    expect(t.stops).toEqual(['SIGINT']);
    expect(t.exits).toEqual([1]);
    expect(JSON.parse(t.lines.at(-1)!).msg).toMatch(/두 번째 신호/);
  });

  it('[T-P2-200] stop이 실패하면 이유를 남기고 종료 코드 1', async () => {
    const t = setup(async () => { throw new Error('boom'); });
    t.proc.emit('SIGINT');
    await new Promise((r) => setImmediate(r));
    expect(t.exits).toEqual([1]);
    const last = JSON.parse(t.lines.at(-1)!);
    expect(last.level).toBe('error');
    expect(last.err).toMatch(/boom/);
  });
});

describe('로그', () => {
  it('[T-P2-200] 한 줄 JSON(at · level · svc · msg · 필드)', () => {
    const lines: string[] = [];
    const log = createLogger({ write: (s: string) => { lines.push(s); return true; } });
    log.warn('경고', { n: 1 });
    log.info('정보');
    const rec = JSON.parse(lines[0]!);
    expect(rec).toMatchObject({ level: 'warn', svc: 'worker', msg: '경고', n: 1 });
    expect(typeof rec.at).toBe('string');
    expect(lines.every((l) => l.endsWith('\n'))).toBe(true);
  });
});
