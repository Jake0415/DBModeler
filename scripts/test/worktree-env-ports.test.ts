// T-P2-TL1 (F-647) — scripts/worktree-env.ps1 포트 고르기가 Fetch 금지 포트를 피하는지. -PrintPorts 는 git · DB · .env 를 건드리지 않는다.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const script = join(root, 'scripts', 'worktree-env.ps1');

type Ports = { API_PORT: number; WEB_PORT: number; COLLAB_PORT: number; COLLAB_RPC_PORT: number };
type Line = { candidate: number; ports: Ports; blocked: Record<string, number>; skipped: boolean; picked: number; pickedPorts: Ports };

function runPs(...args: string[]) {
  return spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], { cwd: root, encoding: 'utf8', timeout: 60_000 });
}
function printPorts(candidates: string): Line[] {
  const r = runPs('-PrintPorts', '-ApiPort', candidates);
  expect(r.status, r.stderr).toBe(0);
  return r.stdout.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l) as Line);
}

// 스크립트의 $FetchBlockedPorts 상수
function scriptBlockedPorts(): number[] {
  const src = readFileSync(script, 'utf8');
  const m = /\$FetchBlockedPorts = @\(([\s\S]*?)\)/.exec(src);
  if (!m) throw new Error('$FetchBlockedPorts 를 찾지 못했습니다');
  return m[1].split(/[,\s]+/).filter(Boolean).map(Number);
}

describe('worktree-env.ps1 포트 — Fetch 금지 포트 건너뛰기 (F-647)', () => {
  it('금지 목록이 undici(Node fetch · WebSocket) badPorts 와 같다', () => {
    const req = createRequire(join(root, 'package.json'));
    const undiciDir = dirname(req.resolve('undici/package.json'));
    const src = readFileSync(join(undiciDir, 'lib', 'web', 'fetch', 'constants.js'), 'utf8');
    const m = /const badPorts = [^[]*\[([\s\S]*?)\]/.exec(src);
    expect(m).not.toBeNull();
    const undiciPorts = [...m![1].matchAll(/'(\d+)'/g)].map((x) => Number(x[1]));
    expect(scriptBlockedPorts()).toEqual(undiciPorts);
    expect(undiciPorts).toEqual(expect.arrayContaining([6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]));
  });

  it.skipIf(process.platform !== 'win32')('4665(COLLAB 6665) → 건너뜀, 다음 쓸 수 있는 후보 4670 · 4423 → 그대로', () => {
    const [a, b] = printPorts('4665,4423');
    expect(a.candidate).toBe(4665);
    expect(a.skipped).toBe(true);
    expect(a.blocked).toEqual({ COLLAB_PORT: 6665 });
    expect(a.picked).toBe(4670); // 4666 ~ 4669 도 COLLAB 6666 ~ 6669 로 금지
    expect(a.pickedPorts).toEqual({ API_PORT: 4670, WEB_PORT: 5670, COLLAB_PORT: 6670, COLLAB_RPC_PORT: 7670 });
    expect(b).toMatchObject({ candidate: 4423, skipped: false, blocked: {}, picked: 4423 });
    expect(b.ports).toEqual({ API_PORT: 4423, WEB_PORT: 5423, COLLAB_PORT: 6423, COLLAB_RPC_PORT: 7423 });
  });

  it.skipIf(process.platform !== 'win32')('범위 4400 ~ 4899 의 모든 후보: 고른 포트 네 개가 금지 목록 밖이고 오프셋 규칙을 지킨다', () => {
    const blocked = new Set(scriptBlockedPorts());
    const all = Array.from({ length: 500 }, (_, i) => 4400 + i);
    const lines = printPorts(all.join(','));
    expect(lines).toHaveLength(500);
    const skipped = lines.filter((l) => l.skipped).map((l) => l.candidate);
    expect(skipped).toEqual([4566, 4665, 4666, 4667, 4668, 4669, 4679, 4697]); // COLLAB 6566 · 6665 ~ 6669 · 6679 · 6697
    for (const l of lines) {
      const p = l.pickedPorts;
      expect([p.WEB_PORT - p.API_PORT, p.COLLAB_PORT - p.API_PORT, p.COLLAB_RPC_PORT - p.API_PORT]).toEqual([1000, 2000, 3000]);
      for (const v of Object.values(p)) expect(blocked.has(v), `${l.candidate} → ${v}`).toBe(false);
      if (!l.skipped) expect(l.picked).toBe(l.candidate);
    }
  }, 120_000);

  it.skipIf(process.platform !== 'win32')('-ApiPort 는 -PrintPorts 와만, -PrintPorts 는 설정 스위치와 함께 줄 수 없다', () => {
    const r1 = runPs('-ApiPort', '4423');
    expect(r1.status).not.toBe(0);
    const r2 = runPs('-PrintPorts', '-ApiPort', '4423', '-Seed');
    expect(r2.status).not.toBe(0);
    const r3 = runPs('-PrintPorts', '-ApiPort', '5000');
    expect(r3.status).not.toBe(0);
  });
});
