// [T-P6-702] 설치 묶음 시험 도구 — 시간 초과 정리(F-335: 비Windows 자손 프로세스 그룹까지) · PID 재사용(F-336: 끝난 자식은 끝내지 않음)
import { spawn } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { killTree, spawnOpts } from './release-bundle-proc';

type Kid = { pid?: number; exitCode: number | null; signalCode: NodeJS.Signals | null };
const kid = (o: Partial<Kid> = {}): Kid => ({ pid: 4242, exitCode: null, signalCode: null, ...o });
const deps = () => {
  const calls: string[] = [];
  return {
    calls,
    run: (cmd: string, args: string[]) => { calls.push(`${cmd} ${args.join(' ')}`); },
    kill: (pid: number, sig: string) => { calls.push(`kill ${pid} ${sig}`); },
  };
};

describe('[T-P6-702] 시험 자식 프로세스 정리(killTree)', () => {
  it('[T-P6-702][F-336] 이미 끝난 자식(종료 코드 · 신호 있음)은 끝내지 않는다 — PID가 다른 프로세스에 다시 쓰였을 수 있다', () => {
    for (const [platform, k] of [['win32', kid({ exitCode: 0 })], ['linux', kid({ exitCode: 1 })], ['linux', kid({ signalCode: 'SIGTERM' })], ['win32', kid({ pid: undefined })]] as const) {
      const d = deps();
      expect(killTree(k, { platform, ...d })).toBe(false);
      expect(d.calls).toEqual([]);
    }
  });
  it('[T-P6-702][F-335] 실행 중 — Windows는 taskkill /T /F(자손 포함), 그 밖은 프로세스 그룹(-pid)에 SIGKILL', () => {
    const w = deps();
    expect(killTree(kid(), { platform: 'win32', ...w })).toBe(true);
    expect(w.calls).toEqual(['taskkill /T /F /PID 4242']);
    const l = deps();
    expect(killTree(kid(), { platform: 'linux', ...l })).toBe(true);
    expect(l.calls).toEqual(['kill -4242 SIGKILL']);
  });
  it('[T-P6-702][F-335] 그룹이 이미 없으면(ESRCH) 자식만 다시 끝내 본다 — 예외를 밖으로 내지 않는다', () => {
    const calls: string[] = [];
    const kill = (pid: number, sig: string) => { calls.push(`kill ${pid} ${sig}`); if (pid < 0) throw Object.assign(new Error('x'), { code: 'ESRCH' }); };
    expect(killTree(kid(), { platform: 'darwin', run: () => {}, kill })).toBe(true);
    expect(calls).toEqual(['kill -4242 SIGKILL', 'kill 4242 SIGKILL']);
  });
  it('[T-P6-702][F-335] 자식은 비Windows에서 자기 프로세스 그룹의 우두머리로 띄운다(detached) — 그룹째 끝낼 수 있게', () => {
    expect(spawnOpts('linux')).toEqual({ detached: true });
    expect(spawnOpts('win32')).toEqual({});
  });
  it('[T-P6-702] 실제 자식 — 끝난 뒤에는 killTree가 아무것도 하지 않는다', async () => {
    const p = spawn(process.execPath, ['-e', ''], { stdio: 'ignore', ...spawnOpts(process.platform) });
    await new Promise((res) => p.on('exit', res));
    const d = deps();
    expect(killTree(p, { platform: process.platform, ...d })).toBe(false);
    expect(d.calls).toEqual([]);
  });
});
