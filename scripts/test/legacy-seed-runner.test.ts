// 선택 시드 legacy 실행기 — 초기화 잠금 · 부모 종료 감시 연결(T-P5-952 수정 2 · TP5952-RR1-01)
// - e2e/fixtures/legacy-seed-run.mjs: IPC 채널로 띄운 부모(잠금을 쥔 작업자)가 죽으면 시드를 시작하지 않거나(시작 직전 확인) 실행 중에 끝난다
//   (./parent-watch.mjs). 실제 DB 대신 표시 파일만 쓰는 대체 시드 모듈(인자 1)로 시험한다 — 커밋 자리 표시가 남지 않아야 한다.
// - e2e/fixtures/legacy-seed.ts seedLegacyUnder: 시드는 잡은 잠금의 run(대상 DB 확인 · 잠금 유실 시 자식 트리 종료 · IPC)으로만 띄운다.
//   실제 Postgres 잠금 유실 · 불일치 동작은 e2e/fixtures/db-lock.spec.ts([TP5952-RR1-01]).
// - e2e/fixtures/scenario-db.ts 시드 지문: 선택 시드 시스템(LEGACY)이 남으면 지문이 달라진다(종료 정리 · 실행 끝 확인이 드러냄).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DbLock, RunOptions } from '../../e2e/fixtures/db-lock';
import { seedLegacyUnder } from '../../e2e/fixtures/legacy-seed';
import { LEGACY_FP_SYSTEM, seedFingerprint } from '../../e2e/fixtures/scenario-db';
import { LEGACY_FIXTURE } from '../../packages/db/src/test-accounts';

const RUNNER = join(__dirname, '../../e2e/fixtures/legacy-seed-run.mjs');
const OWNER = 'postgres://owner:x@127.0.0.1:5432/neodb_fake_legacy';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (ok: () => boolean, ms: number) => {
  const end = Date.now() + ms;
  while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
  return ok();
};

// 대체 시드 모듈 — 시작 표시 → 1.5초(트랜잭션 진행 자리) → 커밋 표시. 실제 DB 는 쓰지 않는다
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-legacy-seed-'));
  dirs.push(dir);
  const mod = join(dir, 'fake-seed.mjs');
  writeFileSync(
    mod,
    [
      `import { writeFileSync } from 'node:fs';`,
      `import { join } from 'node:path';`,
      `const dir = ${JSON.stringify(dir)};`,
      `export async function seedFixtures(o) {`,
      `  writeFileSync(join(dir, 'started'), JSON.stringify(o));`,
      `  await new Promise((r) => setTimeout(r, 1500));`,
      `  writeFileSync(join(dir, 'committed'), 'ok');`,
      `  return ['legacy'];`,
      `}`,
    ].join('\n'),
  );
  // 잠금을 쥔 작업자 자리 — DbLock.run 과 같은 stdio(IPC 채널 포함)로 실행기를 띄우고 pid 를 알린 뒤 기다린다
  writeFileSync(
    join(dir, 'parent.mjs'),
    [
      `import { spawn } from 'node:child_process';`,
      `const ch = spawn(process.execPath, [process.argv[2], process.argv[3]], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true, env: { ...process.env, DATABASE_OWNER_URL: ${JSON.stringify(OWNER)} } });`,
      `process.stdout.write(String(ch.pid) + '\\n');`,
      `ch.on('exit', (c) => process.exit(c ?? 1));`,
    ].join('\n'),
  );
  return { dir, mod, has: (f: string) => existsSync(join(dir, f)) };
}
async function startParent(dir: string, mod: string) {
  const p = spawn(process.execPath, [join(dir, 'parent.mjs'), RUNNER, mod], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  const childPid = await new Promise<number>((ok, bad) => {
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
      if (out.includes('\n')) ok(Number(out.trim()));
    });
    p.on('exit', () => bad(new Error('부모가 자식 pid 를 알리기 전에 끝났다')));
  });
  return { p, childPid };
}

describe('[TP5952-RR1-01] 선택 시드 실행기는 부모(잠금을 쥔 작업자)가 죽으면 멈춘다', () => {
  it('[TP5952-RR1-01] 시드 도중 부모를 강제 종료하면 실행기는 스스로 끝나고 커밋 자리 표시를 남기지 않는다', async () => {
    const { dir, mod, has } = setup();
    const { p, childPid } = await startParent(dir, mod);
    expect(await until(() => has('started'), 10_000), '시드 시작').toBe(true);
    p.kill('SIGKILL'); // 부모만 강제 종료(자식은 건드리지 않는다)
    expect(await until(() => !alive(childPid), 5_000), '실행기가 스스로 끝났다').toBe(true);
    await new Promise((r) => setTimeout(r, 2_000));
    expect(has('committed'), '시드를 끝까지 돌리지 않는다(트랜잭션 커밋 전 끝 = ROLLBACK)').toBe(false);
  }, 30_000);

  it('[TP5952-RR1-01] 대조 — 부모가 살아 있으면 끝까지 넣고 넘긴 소유 주소 · legacy 로 부른다', async () => {
    const { dir, mod, has } = setup();
    const { p } = await startParent(dir, mod);
    expect(await until(() => has('committed'), 15_000), '끝까지 실행').toBe(true);
    expect(await until(() => p.exitCode !== null, 5_000)).toBe(true);
    expect(p.exitCode).toBe(0);
  }, 30_000);

  it('[TP5952-RR1-01] IPC 채널 없이 직접 실행하면 감시하지 않고 그대로 넣는다', () => {
    const { mod, has } = setup();
    const r = spawnSync(process.execPath, [RUNNER, mod], { env: { ...process.env, DATABASE_OWNER_URL: OWNER }, encoding: 'utf8', windowsHide: true, timeout: 15_000 });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('선택 시드: legacy');
    expect(has('committed')).toBe(true);
  }, 30_000);
});

describe('[TP5952-RR1-01] seedLegacyUnder 는 잡은 초기화 잠금의 run 으로만 시드를 띄운다', () => {
  type Call = { step: string; cmd: string; args: string[]; opts: RunOptions };
  const fakeLock = (code: number, calls: Call[]): DbLock => ({
    db: 'neodb_fake_legacy',
    key: 1n,
    pid: 1,
    lost: null,
    assertHeld: async () => {},
    release: async () => {},
    run: async (step, cmd, args, opts) => {
      calls.push({ step, cmd, args, opts });
      return { code, stdout: code ? '' : '선택 시드: legacy\n', stderr: code ? '초기화 잠금 유실 — 시험' : '' };
    },
  });

  it('[TP5952-RR1-01] 대상 DB(잠금 일치 확인용) · 실행기 · 소유 주소를 잠금의 run 에 넘긴다', async () => {
    const calls: Call[] = [];
    const out = await seedLegacyUnder(fakeLock(0, calls), { url: 'postgres://app:x@127.0.0.1:5432/neodb_fake_legacy', owner: OWNER });
    expect(out).toBe('선택 시드: legacy');
    expect(calls).toHaveLength(1);
    expect(calls[0].cmd).toBe(process.execPath);
    expect(calls[0].args).toEqual([RUNNER]);
    expect(calls[0].opts.targetDb).toBe('neodb_fake_legacy');
    expect(calls[0].opts.env?.DATABASE_OWNER_URL).toBe(OWNER);
  });

  it('[TP5952-RR1-01] 실행기가 실패하면(잠금 유실로 끝난 경우 포함) 그 문구로 던진다', async () => {
    await expect(seedLegacyUnder(fakeLock(1, []), { url: 'postgres://app:x@127.0.0.1:5432/neodb_fake_legacy', owner: OWNER })).rejects.toThrow(/선택 시드 legacy 준비 실패.*초기화 잠금 유실/);
  });
});

describe('[TP5952-RR1-01] 남은 선택 시드는 시드 지문이 드러낸다', () => {
  it('[TP5952-RR1-01] 지문은 선택 시드 시스템(@neodb/db LEGACY_FIXTURE.system) 흔적을 포함한다', async () => {
    expect(LEGACY_FP_SYSTEM).toBe(LEGACY_FIXTURE.system);
    const sqls: string[] = [];
    const c = { query: async (q: string) => (sqls.push(q), { rows: [{ fp: 'x' }] }) };
    await seedFingerprint(c as never);
    expect(sqls[0]).toMatch(/FROM catalog\.systems WHERE code = 'LEGACY'/);
  });
});
