import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as dbIndex from '../src/index.js';
import { appDbUrl, createDb, describeDbTarget, formatDbError } from '../src/index.js';
import { runSeedTest } from '../src/test-accounts.js';

// T-P1-03b 재발 방지 — migrate · seed가 .env를 읽지 않아 개발 DB(neodb)에 붙은 사고. 추적 ID 없음
describe('마이그레이션 · 시드 대상 DB 알림', () => {
  it('DATABASE_URL이 있으면 그 DB · 호스트를 비밀번호 없이 알린다', () => {
    const line = describeDbTarget({ DATABASE_URL: 'postgres://neodb:secret-pw@localhost:55432/neodb_wt_abc' });
    expect(line).toBe('대상 DB: neodb_wt_abc (localhost:55432, DATABASE_URL)');
    expect(line).not.toContain('secret-pw');
  });

  it('DATABASE_URL이 없으면 기본값(개발 DB 슈퍼유저)으로 넘어가지 않고 이유를 보이며 멈춘다(리뷰 TP117-01)', () => {
    expect('DEFAULT_DATABASE_URL' in dbIndex).toBe(false);
    expect(() => describeDbTarget({})).toThrow(/DATABASE_URL이 없습니다/);
  });

  it('migrate · seed 스크립트는 루트 .env를 읽는다(seed:test와 같은 방식)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    for (const name of ['migrate', 'seed', 'seed:test']) {
      expect(pkg.scripts[name], name).toMatch(/node --env-file-if-exists=\.\.\/\.\.\/\.env dist\/scripts\//);
    }
  });
});

// 리뷰 TP117-01 — createDb()가 DATABASE_URL 없이 불리면 개발 DB 슈퍼유저(neodb) 기본값으로 붙어 감사 행 수정 · 삭제 방지(I-03) 밖에서 돌았다.
// 앱(api · worker · collab)은 createDb()를 인자 없이 부른다(apps/api/src/common/db.provider.ts) — 그 경로 그대로 본다.
describe('앱 연결 주소 — 없으면 슈퍼유저 기본값으로 넘어가지 않고 멈춘다(리뷰 TP117-01)', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('createDb(): DATABASE_URL이 없거나 비면 연결 풀을 만들지 않고 한국어 이유로 멈춘다', () => {
    vi.stubEnv('DATABASE_URL', undefined);
    expect(() => createDb()).toThrow(/DATABASE_URL이 없습니다 — 앱\(api · worker · collab\)은 앱 계정\(neodb_app\) 주소로만 붙습니다/);
    expect(() => createDb()).toThrow(/슈퍼유저 기본값으로 넘어가지 않습니다/);
    vi.stubEnv('DATABASE_URL', '   ');
    expect(() => createDb()).toThrow(/DATABASE_URL이 없습니다/);
  });

  it('createDb(): DATABASE_URL이 있으면 그 주소로 풀을 만든다(연결은 첫 질의 때)', async () => {
    const url = 'postgres://neodb_app:app-pw-9@localhost:55432/neodb_wt_x';
    vi.stubEnv('DATABASE_URL', url);
    const { pool } = createDb();
    try { expect(pool.options.connectionString).toBe(url); } finally { await pool.end(); }
  });

  it('appDbUrl: 있으면 그 주소, 없으면 이유, 형식이 틀리면 원문 없이 실패한다', () => {
    expect(appDbUrl({ DATABASE_URL: ' postgres://neodb_app:p@localhost:55432/neodb ' })).toBe('postgres://neodb_app:p@localhost:55432/neodb');
    expect(() => appDbUrl({})).toThrow(/worktree-env\.ps1/);
    let msg = '';
    try { appDbUrl({ DATABASE_URL: 'postgres://neodb_app:bad pw%%@/x' }); } catch (e) { msg = (e as Error).message; }
    expect(msg).toMatch(/DATABASE_URL 형식이 올바르지 않습니다/);
    expect(msg).not.toContain('bad pw');
  });
});

// 리뷰 TP103b-04 — 형식이 틀린 DATABASE_URL을 new URL이 ERR_INVALID_URL로 거부하면, 그 오류의 input 속성에 원문(비밀번호 포함)이
// 담겨 console.error로 찍혔다. 오류 · 로그 어디에도 비밀번호 · 원문이 남지 않아야 한다.
describe('DB 주소 비밀 값 — 오류 · 로그에 남기지 않는다', () => {
  const PW = 'Pw-s3cret-91';
  const BAD = `postgres://neodb:${PW}@local host:55432/neodb_x`; // 호스트에 빈칸 — new URL이 거부한다
  const GOOD = `postgres://neodb:${PW}@db.internal:55432/neodb_x`;
  const everything = (v: unknown) => inspect(v, { depth: 10, showHidden: true, getters: true });
  const thrown = (fn: () => unknown): unknown => { try { fn(); } catch (e) { return e; } throw new Error('던지지 않았습니다'); };

  afterEach(() => { vi.restoreAllMocks(); });

  it('describeDbTarget: 잘못된 주소는 원문 없이 거부한다(메시지 · 스택 · 숨은 속성 · cause 모두)', () => {
    const e = thrown(() => describeDbTarget({ DATABASE_URL: BAD }));
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toMatch(/DATABASE_URL 형식이 올바르지 않습니다/);
    expect(everything(e)).not.toContain(PW);
    expect(everything(e)).not.toContain('local host');
  });

  it('createDb: 잘못된 주소는 연결 풀을 만들기 전에 원문 없이 거부한다', () => {
    const e = thrown(() => createDb(BAD, 1));
    expect((e as Error).message).toMatch(/DATABASE_URL 형식이 올바르지 않습니다/);
    expect(everything(e)).not.toContain(PW);
  });

  it('formatDbError: 오류 · 원인 사슬에 섞인 주소 원문 · 비밀번호를 가리고, 호스트 · DB 이름 · 코드는 남긴다', () => {
    const cause = Object.assign(new Error(`password authentication failed (${PW})`), { code: '28P01', detail: `url=${GOOD}` });
    const e = new Error(`연결 실패: ${GOOD}`, { cause });
    const out = formatDbError(e, { DATABASE_URL: GOOD });
    expect(out).not.toContain(PW);
    expect(out).toContain('postgres://neodb:***@db.internal:55432/neodb_x');
    expect(out).toContain('28P01');
    expect(out).toContain('password authentication failed (***)');
    // 형식이 틀린 주소 — 원문 통째로 · 비밀번호 모두 가린다. 오류의 input 같은 다른 속성은 찍지 않는다
    const bad = Object.assign(new TypeError('Invalid URL'), { code: 'ERR_INVALID_URL', input: BAD });
    const out2 = formatDbError(bad, { DATABASE_URL: BAD });
    expect(out2).not.toContain(PW);
    expect(out2).toContain('ERR_INVALID_URL');
    expect(formatDbError(new Error(`x ${PW} y`), { DATABASE_URL: BAD })).not.toContain(PW);
    expect(formatDbError('문자열 오류', {})).toContain('문자열 오류');
  });

  // T-P1-17: 스크립트는 소유 주소(DATABASE_OWNER_URL)만 읽는다 — 형식이 틀리면 그 이름으로 실패하고, 두 주소의 비밀번호 모두 로그에 없다
  it.each(['migrate', 'seed'])('%s 스크립트: 잘못된 DATABASE_OWNER_URL로 실패해도 로그에 비밀번호가 없다(종료 코드 1)', async (name) => {
    const saved = { u: process.env.DATABASE_URL, o: process.env.DATABASE_OWNER_URL };
    process.env.DATABASE_URL = BAD;
    process.env.DATABASE_OWNER_URL = BAD;
    vi.resetModules();
    const logs: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { logs.push(a); });
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { logs.push(a); });
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      await import(`../src/scripts/${name}.ts`);
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1), { timeout: 10_000 });
    } finally {
      restoreEnv(saved);
    }
    const text = logs.map((a) => a.map((x) => (typeof x === 'string' ? x : everything(x))).join(' ')).join('\n');
    expect(text).toMatch(/DATABASE_OWNER_URL 형식이 올바르지 않습니다/);
    expect(text).not.toContain(PW);
  });

  it.each(['migrate', 'seed'])('%s 스크립트: DATABASE_OWNER_URL이 없으면 DATABASE_URL로 넘어가지 않고 이유를 보이며 실패한다(종료 코드 1)', async (name) => {
    const saved = { u: process.env.DATABASE_URL, o: process.env.DATABASE_OWNER_URL };
    process.env.DATABASE_URL = 'postgres://neodb_app:app-secret-9@localhost:1/neodb_x';
    delete process.env.DATABASE_OWNER_URL;
    vi.resetModules();
    const logs: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { logs.push(a.join(' ')); });
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { logs.push(a.join(' ')); });
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      await import(`../src/scripts/${name}.ts`);
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1), { timeout: 10_000 });
    } finally {
      restoreEnv(saved);
    }
    const text = logs.join('\n');
    expect(text).toMatch(/DATABASE_OWNER_URL이 없습니다 — .*DATABASE_URL\(앱 계정\)로 넘어가지 않습니다/);
    expect(text).not.toMatch(/대상 DB: neodb_x/); // 앱 주소로 붙으려 하지 않았다
    expect(text).not.toContain('app-secret-9');
  });
});

function restoreEnv(saved: { u?: string; o?: string }) {
  if (saved.u === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved.u;
  if (saved.o === undefined) delete process.env.DATABASE_OWNER_URL; else process.env.DATABASE_OWNER_URL = saved.o;
}

// T-P1-17: seed:test도 소유 주소만. 스크립트(src/scripts/seed-test.ts)는 runSeedTest를 부르기만 한다 — 여기서는 스크립트를 실제로 불러
// 실패 경로를 보고, 판정(runSeedTest)은 함수로 직접 본다. 성공 경로(트랜잭션 본문)는 통합 시험 test/integration/seed-test.integration.ts(리뷰 TP117-06).
describe('seed:test 스크립트 — 소유 주소만', () => {
  async function runSeedTest(env: Record<string, string | undefined>) {
    const keys = ['DATABASE_URL', 'DATABASE_OWNER_URL', 'TEST_PASSWORD', 'NODE_ENV'];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    const argv = process.argv;
    process.argv = [argv[0]!, 'seed-test', '--test-accounts'];
    vi.resetModules();
    const logs: string[] = [];
    vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { logs.push(a.join(' ')); });
    vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => { logs.push(a.join(' ')); });
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    try {
      await import('../src/scripts/seed-test.ts');
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1), { timeout: 10_000 });
    } finally {
      process.argv = argv;
      for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    }
    return logs.join('\n');
  }

  it('DATABASE_OWNER_URL이 없으면 DATABASE_URL로 넘어가지 않고 실패한다', async () => {
    const text = await runSeedTest({ DATABASE_URL: 'postgres://neodb_app:a-pw-7@localhost:55432/neodb_x', TEST_PASSWORD: 'Long-enough-pw-1' });
    expect(text).toMatch(/DATABASE_OWNER_URL이 없습니다/);
    expect(text).not.toContain('a-pw-7');
  });

  it('소유 주소를 비밀번호 없이 알리고, 개발 DB가 아니면 만들지 않는다', async () => {
    const text = await runSeedTest({ DATABASE_OWNER_URL: 'postgres://neodb_owner:o-pw-7@db.example:5432/prod', TEST_PASSWORD: 'Long-enough-pw-1' });
    expect(text).toMatch(/대상 DB: prod \(db\.example:5432, DATABASE_OWNER_URL · 사용자 neodb_owner\)/);
    expect(text).toMatch(/개발 DB가 아닙니다/);
    expect(text).not.toContain('o-pw-7');
  });
});

describe('시험 계정 시드 판정(runSeedTest) — 운영 · 인자 · 비밀번호 · 소유 주소 · 개발 DB(리뷰 TP117-06)', () => {
  const PW = 'Long-enough-pw-1';
  const OWNER_DEV = 'postgres://neodb_owner:o-pw-8@localhost:55432/neodb_wt_seed';
  const argv = ['node', 'seed-test.js', '--test-accounts'];
  const run = (a: string[], env: Record<string, string | undefined>, logs: string[] = []) => runSeedTest(a, env, (l) => { logs.push(l); });

  it('운영(NODE_ENV=production)이면 만들지 않는다', async () => {
    await expect(run(argv, { NODE_ENV: 'production', DATABASE_OWNER_URL: OWNER_DEV, TEST_PASSWORD: PW })).rejects.toThrow(/운영\(NODE_ENV=production\)에서는 시험 계정을 만들지 않습니다/);
  });

  it('--test-accounts 인자가 없으면 만들지 않는다', async () => {
    await expect(run(['node', 'seed-test.js'], { DATABASE_OWNER_URL: OWNER_DEV, TEST_PASSWORD: PW })).rejects.toThrow(/--test-accounts 인자가 있어야/);
  });

  it('TEST_PASSWORD가 없거나 12자 미만이면 만들지 않는다', async () => {
    await expect(run(argv, { DATABASE_OWNER_URL: OWNER_DEV })).rejects.toThrow(/TEST_PASSWORD\(12자 이상\)/);
    await expect(run(argv, { DATABASE_OWNER_URL: OWNER_DEV, TEST_PASSWORD: 'short-pw' })).rejects.toThrow(/TEST_PASSWORD\(12자 이상\)/);
  });

  it('소유 주소가 없으면 DATABASE_URL로 넘어가지 않는다', async () => {
    await expect(run(argv, { DATABASE_URL: 'postgres://neodb_app:a@localhost:55432/neodb_x', TEST_PASSWORD: PW })).rejects.toThrow(/DATABASE_OWNER_URL이 없습니다/);
  });

  it('개발 DB가 아니면(호스트 · 포트 · DB 이름 · 쿼리) 붙기 전에 멈추고, 대상은 비밀번호 없이 먼저 알린다', async () => {
    for (const url of [
      'postgres://neodb_owner:o-pw-8@db.example:55432/neodb_wt_seed',
      'postgres://neodb_owner:o-pw-8@localhost:5432/neodb_wt_seed',
      'postgres://neodb_owner:o-pw-8@localhost:55432/prod',
      'postgres://neodb_owner:o-pw-8@localhost:55432/neodb_wt_seed?host=db.example',
    ]) {
      const logs: string[] = [];
      await expect(run(argv, { DATABASE_OWNER_URL: url, TEST_PASSWORD: PW }, logs), url).rejects.toThrow(/개발 DB가 아닙니다|쿼리 매개변수가 없는 개발 DB 주소만/);
      expect(logs.join('\n')).toMatch(/대상 DB: .*DATABASE_OWNER_URL · 사용자 neodb_owner/);
      expect(logs.join('\n')).not.toContain('o-pw-8');
    }
  });
});
