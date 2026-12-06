// T-P1-11c — 시나리오 DB 초기화(scripts/e2e-db-reset-lib.mjs) 판정 · 실행 순서
// 허용 이름: worktree = worktree-env.ps1 배정 기록의 그 worktree DB(.env 와 같아야) · 그 _tpl / main = neodb_gate · neodb_gate_tpl.
// 개발 DB neodb · 다른 worktree DB · 빈 이름 · 따옴표 섞인 이름은 거부. 실행 순서는 가짜 exec 가 받은 명령으로 확인한다(실제 Docker 없음).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertResetDb, dbNameFromUrl, parseResetArgs, registryDb, registryKey, resetScenarioDb, resetSteps, resetTargets, runReset, TPL_SUFFIX,
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
} from '../e2e-db-reset-lib.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const pgRequire = createRequire(createRequire(path.join(ROOT, 'packages', 'db', 'package.json')).resolve('pg'));
const realParse = (pgRequire('pg-connection-string') as { parse: (s: string) => Record<string, unknown> }).parse;

const WT = 'neodb_jake_t_x_0123456789ab';
const OTHER = 'neodb_jake_t_y_ba9876543210';
const envText = (db: string, extra = '') => [
  `DATABASE_URL=postgres://neodb_app:app-pw@localhost:55432/${db}`,
  `DATABASE_OWNER_URL=postgres://neodb_owner:owner-pw@localhost:55432/${db}`,
  'API_PORT=4634', extra, '',
].join('\r\n');
const REG_KEY = 'c:\\wt\\t-x';
const regText = (db = WT) => `\uFEFF${JSON.stringify({ [REG_KEY]: { name: 'Jake/t-x', db, apiPort: 4634 }, 'c:\\wt\\t-y': { name: 'Jake/t-y', db: OTHER } })}`;
const slash = (p: string) => p.split(String.fromCharCode(92)).join('/');

type Call = { cmd: string; args: string[] };
type Over = { refreshed?: string; tempPlan?: () => Promise<unknown>; worktree?: boolean; env?: string | null; reg?: string | null; tplExists?: boolean; failOn?: (c: Call) => boolean; ports?: string; createFails?: number; procEnv?: Record<string, string>; branch?: string | null; exists?: Record<string, boolean> };
function harness(over: Over = {}) {
  const calls: Call[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const wt = over.worktree ?? true;
  const files: Record<string, string> = {};
  if (over.env !== null) files['C:/wt/t-x/.env'] = over.env ?? envText(wt ? WT : 'neodb_gate');
  if (over.reg !== null) files['C:/main/.git/neodb-worktrees.json'] = over.reg ?? regText();
  let createFails = over.createFails ?? 0;
  const exec = (cmd: string, args: string[]) => {
    const c = { cmd, args };
    calls.push(c);
    if (over.failOn?.(c)) return { code: 3, stdout: '', stderr: '실패 사유 password=hunter2' };
    if (cmd === 'git' && args.includes('symbolic-ref')) {
      // 현재 브랜치 — null 이면 분리된 HEAD(symbolic-ref 종료 1)
      const b = over.branch === undefined ? 'refs/heads/main' : over.branch;
      return b === null ? { code: 1, stdout: '', stderr: '' } : { code: 0, stdout: `${b}\n`, stderr: '' };
    }
    if (cmd === 'git') {
      const v: Record<string, string> = wt
        ? { '--show-toplevel': 'C:/wt/t-x', '--git-dir': 'C:/main/.git/worktrees/t-x', '--git-common-dir': 'C:/main/.git' }
        : { '--show-toplevel': 'C:/wt/t-x', '--git-dir': 'C:/wt/t-x/.git', '--git-common-dir': 'C:/wt/t-x/.git' };
      return { code: 0, stdout: `${args.filter((a) => a in v).map((a) => v[a]).join('\n')}\n`, stderr: '' };
    }
    if (cmd === 'docker' && args[0] === 'inspect') return { code: 0, stdout: 'true\n', stderr: '' };
    if (cmd === 'docker' && args[0] === 'port') return { code: 0, stdout: over.ports ?? '0.0.0.0:55432\n[::]:55432\n', stderr: '' };
    const sql = args.join(' ');
    if (cmd === 'docker' && sql.includes('pg_database')) {
      const name = /datname = '([^']+)'/.exec(sql)?.[1] ?? '';
      const has = over.exists?.[name] ?? (name.endsWith('_new') ? false : name.endsWith(TPL_SUFFIX) ? over.tplExists !== false : true);
      return { code: 0, stdout: has ? '1\n' : '', stderr: '' };
    }
    if (cmd === 'docker' && sql.includes('UPDATE iam.users')) return { code: 0, stdout: over.refreshed ?? 'tdatmp\n', stderr: '' };
    if (cmd === 'docker' && /CREATE DATABASE .* TEMPLATE/.test(sql) && createFails > 0) { createFails--; return { code: 1, stdout: '', stderr: 'source database "x" is being accessed by other users' }; }
    return { code: 0, stdout: '', stderr: '' };
  };
  const deps = {
    cwd: 'C:/wt/t-x', scriptRoot: 'C:/wt/t-x', realpath: (p: string) => p, loadPgParse: () => realParse, platform: 'win32',
    env: (over.procEnv ?? {}) as Record<string, string | undefined>, exec,
    readFile: (raw: string) => { const p = slash(raw); if (!(p in files)) throw Object.assign(new Error('없음'), { code: 'ENOENT' }); return files[p]; },
    log: (s: string) => out.push(s), error: (s: string) => err.push(s),
    sqlFile: 'C:/wt/t-x/infra/postgres/initdb/20-database.sql',
    sleep: async () => {},
    ...(over.tempPlan ? { loadTempPwPlan: over.tempPlan } : {}),
  };
  const sqls = () => calls.filter((c) => c.cmd === 'docker' && c.args.includes('psql')).map((c) => c.args.join(' '));
  const changes = () => sqls().filter((s) => /DROP DATABASE|CREATE DATABASE|ALTER DATABASE|-f /.test(s));
  return { deps, calls, out, err, sqls, changes, all: () => [...out, ...err].join('\n') };
}

describe('e2e:db:reset — 판정 함수', () => {
  it('인자: --snapshot · --dry-run · --help, 그 밖은 거부', () => {
    expect(parseResetArgs([])).toEqual({ snapshot: false, dryRun: false, help: false });
    expect(parseResetArgs(['--snapshot', '--dry-run'])).toEqual({ snapshot: true, dryRun: true, help: false });
    expect(parseResetArgs(['-h']).help).toBe(true);
    expect(() => parseResetArgs(['--force'])).toThrow(/알 수 없는 인자/);
  });

  it('주소의 DB 이름(경로) — 퍼센트 해석, 없거나 postgres:// 가 아니면 null', () => {
    expect(dbNameFromUrl(`postgres://u:p@localhost:55432/${WT}?sslmode=disable`)).toBe(WT);
    expect(dbNameFromUrl('postgres://u:p@localhost:55432/a%22b')).toBe('a"b');
    expect(dbNameFromUrl('postgres://u:p@localhost:55432/')).toBe('');
    expect(dbNameFromUrl('mysql://x/y')).toBeNull();
    expect(dbNameFromUrl(undefined)).toBeNull();
  });

  it('배정 기록 키 = worktree-env.ps1 Get-NormPath(전체 경로 · 끝 구분자 없음 · 소문자)', () => {
    expect(registryKey('C:/Wt/T-X/', 'win32')).toBe('c:\\wt\\t-x');
    expect(registryKey('/home/u/wt/T-X/', 'linux')).toBe('/home/u/wt/t-x');
  });

  it('배정 기록에서 이 worktree 의 DB — BOM · 없는 키 · 깨진 JSON', () => {
    expect(registryDb(regText(), REG_KEY)).toBe(WT);
    expect(registryDb(regText(), 'c:\\nope')).toBeNull();
    expect(registryDb('{깨짐', REG_KEY)).toBeNull();
    expect(registryDb(null, REG_KEY)).toBeNull();
  });

  it.each([
    ['worktree — .env 와 배정 기록이 같으면 그 DB · _tpl', true, WT, WT, WT, { ok: true, db: WT, tpl: `${WT}${TPL_SUFFIX}` }],
    ['main — neodb_gate', false, 'neodb_gate', 'neodb_gate', null, { ok: true, db: 'neodb_gate', tpl: 'neodb_gate_tpl' }],
  ])('허용: %s', (_t, worktree, app, owner, reg, want) => {
    expect(resetTargets({ worktree, app, owner, registry: reg })).toMatchObject({ ...want, reasons: [] });
  });

  it.each([
    ['개발 DB neodb(worktree)', true, 'neodb', 'neodb', 'neodb', /허용하지 않는 DB 이름/],
    ['개발 DB neodb(main)', false, 'neodb', 'neodb', null, /main 에서는 neodb_gate 만/],
    ['다른 worktree DB(.env 가 다른 worktree 를 가리킴)', true, OTHER, OTHER, WT, /배정 기록.*다르다/],
    ['배정 기록 없음', true, WT, WT, null, /배정 기록에 이 worktree 가 없다/],
    ['빈 이름', true, '', '', WT, /허용하지 않는 DB 이름/],
    ['따옴표 섞인 이름', true, `${WT}"x`, `${WT}"x`, `${WT}"x`, /허용하지 않는 DB 이름/],
    ["작은따옴표 · 공백", true, "neodb_a' b", "neodb_a' b", "neodb_a' b", /허용하지 않는 DB 이름/],
    ['두 주소의 DB 가 다름', true, WT, OTHER, WT, /두 주소의 DB 이름이 다르다/],
    ['TEMPLATE 이름을 직접 가리킴', true, `${WT}_tpl`, `${WT}_tpl`, `${WT}_tpl`, /_tpl/],
    ['worktree 에서 관문 DB', true, 'neodb_gate', 'neodb_gate', 'neodb_gate', /관문 DB/],
    ['main 에서 worktree DB', false, WT, WT, null, /main 에서는 neodb_gate 만/],
  ])('거부: %s', (_t, worktree, app, owner, reg, re) => {
    const r = resetTargets({ worktree, app, owner, registry: reg });
    expect(r.ok).toBe(false);
    expect(r.reasons.join(' · ')).toMatch(re);
  });

  it('assertResetDb: 판정된 두 이름만 — 그 밖 · 따옴표는 던진다', () => {
    const t = { ok: true, db: WT, tpl: `${WT}_tpl`, reasons: [] };
    expect(assertResetDb(WT, t)).toBe(WT);
    expect(assertResetDb(`${WT}_tpl`, t)).toBe(`${WT}_tpl`);
    for (const bad of ['neodb', OTHER, '', `${WT}"`, 'neodb_gate']) expect(() => assertResetDb(bad, t)).toThrow(/허용하지 않는/);
    expect(() => assertResetDb(WT, { ok: false, db: WT, tpl: `${WT}_tpl`, reasons: ['x'] })).toThrow();
  });

  it('단계: 스냅샷 = TEMPLATE 새로(있으면 표시 풀고 지움) → 원본 연결 끊고 복제 → TEMPLATE 표시 / 초기화 = TEMPLATE 확인 → DROP … WITH (FORCE) → 복제 → 20-database.sql', () => {
    const t = { ok: true, db: WT, tpl: `${WT}_tpl`, stage: `${WT}_new`, reasons: [] };
    expect(resetSteps(t, { snapshot: true }).map((s: { id: string }) => s.id)).toEqual(['container', 'check-targets', 'need-source', 'drop-staging', 'create-staging', 'drop-template', 'rename-template', 'mark-template']);
    const tempPw = { ids: ['tdatmp'], hours: 24 };
    expect(resetSteps(t, { snapshot: false, tempPw }).map((s: { id: string }) => s.id)).toEqual(['container', 'check-targets', 'need-template', 'drop-db', 'create-db', 'db-sql', 'refresh-temp-pw']);
    const sql = resetSteps(t, { snapshot: false, tempPw }).map((s: { sql?: string }) => s.sql).filter(Boolean);
    expect(sql).toEqual([`DROP DATABASE IF EXISTS "${WT}" WITH (FORCE)`, `CREATE DATABASE "${WT}" TEMPLATE "${WT}_tpl" OWNER neodb_owner`, TDATMP_SQL]);
    // 초기화는 기한 새로 고침 계획 없이 만들지 않는다(빠뜨린 채 조용히 지나가지 않게)
    expect(() => resetSteps(t, { snapshot: false })).toThrow(/임시 비밀번호/);
    expect(resetSteps(t, { snapshot: true }).find((s: { id: string }) => s.id === 'create-staging').sql).toBe(`CREATE DATABASE "${WT}_new" TEMPLATE "${WT}" OWNER neodb_owner`);
  });
});

const TDATMP_SQL = "UPDATE iam.users SET pw_temp_until = clock_timestamp() + make_interval(hours => 24) WHERE id IN ('tdatmp') AND pw_temp AND lower(mail) LIKE '%@test.localhost' RETURNING id";

describe('[T-P1-13s] e2e:db:reset — 복제 직후 시험 계정 임시 비밀번호 기한 새로 고침', () => {
  const psqlOn = (h: ReturnType<typeof harness>) => h.calls.filter((c) => c.cmd === 'docker' && c.args.includes('psql'));
  it('[S-09][R-05][T-P1-13s] 초기화: 20-database.sql 뒤 그 worktree DB 에서 tdatmp 만 지금 + 24시간 — 다른 열 · 다른 계정은 그대로', async () => {
    const h = harness();
    expect(await runReset([], h.deps)).toBe(0);
    const ps = psqlOn(h);
    const last = ps[ps.length - 1]!;
    expect(last.args[last.args.indexOf('-d') + 1]).toBe(WT);
    expect(last.args.slice(-1)[0]).toBe(TDATMP_SQL);
    const fileAt = ps.findIndex((c) => c.args.includes('-f'));
    expect(fileAt).toBeGreaterThan(-1);
    expect(fileAt).toBeLessThan(ps.length - 1);
    // 바꾸는 열은 pw_temp_until 하나 · 대상은 시험 메일 · 임시 비밀번호 상태인 정의된 계정만
    expect(TDATMP_SQL).toMatch(/SET pw_temp_until = [^,]+ WHERE/);
    expect(h.all()).toMatch(/임시 비밀번호 기한 새로 고침: tdatmp \(24시간, 시험 DB neodb_jake_t_x_0123456789ab\)/);
  });

  it('[S-09][T-P1-13s] main 관문 DB 초기화도 같은 새로 고침(neodb_gate)', async () => {
    const h = harness({ worktree: false });
    expect(await runReset([], h.deps)).toBe(0);
    const ps = psqlOn(h);
    const last = ps[ps.length - 1]!;
    expect(last.args[last.args.indexOf('-d') + 1]).toBe('neodb_gate');
    expect(last.args.slice(-1)[0]).toBe(TDATMP_SQL);
  });

  it('[S-09][T-P1-13s] --snapshot 은 TEMPLATE 을 그대로 복제할 뿐 기한을 바꾸지 않는다', async () => {
    const h = harness();
    expect(await runReset(['--snapshot'], h.deps)).toBe(0);
    expect(h.sqls().filter((s) => s.includes('UPDATE'))).toEqual([]);
  });

  it('[S-09][T-P1-13s] 새로 고친 계정이 정의보다 적으면(TEMPLATE 에서 이미 바꿈) 알린다 — 실패로 치지 않음', async () => {
    const h = harness({ refreshed: '' });
    expect(await runReset([], h.deps)).toBe(0);
    expect(h.err.join('\n')).toMatch(/임시 비밀번호 상태가 아닌 시험 계정: tdatmp/);
  });

  it('[S-09][T-P1-13s] 시험 계정 정의를 읽지 못하면 아무것도 바꾸지 않고 실패(종료 1)', async () => {
    const h = harness({ tempPlan: async () => { throw new Error('없음'); } });
    expect(await runReset([], h.deps)).toBe(1);
    expect(h.changes()).toEqual([]);
    expect(h.err.join('\n')).toMatch(/시험 계정 정의.*읽지 못했다.*아무것도 바꾸지 않았다/);
  });

  it('[S-09][T-P1-13s] 새로 고침 SQL 이 실패하면 종료 1 + 남은 상태', async () => {
    const h = harness({ failOn: (c) => c.args.join(' ').includes('UPDATE iam.users') });
    expect(await runReset([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/남은 상태: .*임시 비밀번호 기한/);
  });

  it('[S-09][T-P1-13s] --dry-run 에도 새로 고침 SQL 이 보인다', async () => {
    const h = harness();
    expect(await runReset(['--dry-run'], h.deps)).toBe(0);
    expect(h.out.join('\n')).toContain(TDATMP_SQL);
  });
});

describe('e2e:db:reset — 실행(runReset)', () => {
  it('worktree 초기화: 접속 대상 확인 → TEMPLATE 확인 → DROP WITH (FORCE) → 복제 → 20-database.sql — 이름은 이 worktree DB 만', async () => {
    const h = harness();
    expect(await runReset([], h.deps)).toBe(0);
    expect(h.changes()).toEqual([
      expect.stringContaining(`DROP DATABASE IF EXISTS "${WT}" WITH (FORCE)`),
      expect.stringContaining(`CREATE DATABASE "${WT}" TEMPLATE "${WT}_tpl" OWNER neodb_owner`),
      expect.stringMatching(new RegExp(`-d ${WT} .*-f /tmp/`)),
    ]);
    const portAt = h.calls.findIndex((c) => c.args[0] === 'port');
    const firstChange = h.calls.findIndex((c) => /DROP DATABASE/.test(c.args.join(' ')));
    expect(portAt).toBeGreaterThan(-1);
    expect(portAt).toBeLessThan(firstChange);
    expect(h.all()).toMatch(new RegExp(`초기화 끝: ${WT} ← ${WT}_tpl`));
    expect(h.all()).not.toMatch(/app-pw|owner-pw/);
    expect(h.calls.every((c) => !c.args.join(' ').includes('owner-pw'))).toBe(true);
  });

  it('TEMPLATE 이 없으면 만들지 않고 실패(종료 1) + --snapshot 안내 — DB 를 지우지 않는다', async () => {
    const h = harness({ tplExists: false });
    expect(await runReset([], h.deps)).toBe(1);
    expect(h.err.join('\n')).toMatch(/--snapshot/);
    expect(h.changes()).toEqual([]);
  });

  it('[TP111C-04] --snapshot: 원본 확인 → 새 이름(_new)으로 복제 → 성공하면 기존 TEMPLATE 표시 풀고 지움 → 이름 바꿔 끼우고 IS_TEMPLATE', async () => {
    const h = harness();
    expect(await runReset(['--snapshot'], h.deps)).toBe(0);
    const ch = h.changes();
    expect(ch[0]).toContain(`DROP DATABASE IF EXISTS "${WT}_new" WITH (FORCE)`);
    expect(ch[1]).toContain(`CREATE DATABASE "${WT}_new" TEMPLATE "${WT}" OWNER neodb_owner`);
    expect(ch[2]).toContain(`ALTER DATABASE "${WT}_tpl" IS_TEMPLATE false`);
    expect(ch[3]).toContain(`DROP DATABASE IF EXISTS "${WT}_tpl" WITH (FORCE)`);
    expect(ch[4]).toContain(`ALTER DATABASE "${WT}_new" RENAME TO "${WT}_tpl"`);
    expect(ch[5]).toContain(`ALTER DATABASE "${WT}_tpl" IS_TEMPLATE true`);
    expect(ch).toHaveLength(6);
    const srcCheck = h.sqls().findIndex((s) => s.includes(`datname = '${WT}'`) && s.includes('pg_database'));
    const firstChange = h.sqls().findIndex((s) => /DROP DATABASE|CREATE DATABASE|ALTER DATABASE/.test(s));
    expect(srcCheck).toBeGreaterThan(-1);
    expect(srcCheck).toBeLessThan(firstChange);
    const term = h.sqls().find((s) => s.includes('pg_terminate_backend'));
    expect(term).toContain(`datname = '${WT}'`);
    expect(h.all()).toMatch(/스냅샷 끝/);
  });

  it('--snapshot: 원본에 연결이 다시 붙어 복제가 실패하면 연결을 끊고 다시(3번까지) — 넘으면 실패', async () => {
    const h = harness({ createFails: 2 });
    expect(await runReset(['--snapshot'], h.deps)).toBe(0);
    expect(h.sqls().filter((s) => s.includes('pg_terminate_backend'))).toHaveLength(3);
    const h2 = harness({ createFails: 3 });
    expect(await runReset(['--snapshot'], h2.deps)).toBe(1);
    expect(h2.changes().some((s) => s.includes('IS_TEMPLATE true'))).toBe(false);
  });

  it('[TP111C-04] --snapshot: 원본 DB 가 없으면 아무것도 바꾸지 않고 실패(종료 1) — 기존 TEMPLATE 은 그대로', async () => {
    const h = harness({ exists: { [WT]: false } });
    expect(await runReset(['--snapshot'], h.deps)).toBe(1);
    expect(h.changes()).toEqual([]);
    expect(h.err.join('\n')).toMatch(new RegExp(`원본 DB ${WT} 가 없다.*${WT}_tpl 은 그대로`));
  });

  it('[TP111C-04] --snapshot: 복제가 끝내 실패하면 기존 TEMPLATE 을 건드리지 않는다(표시 · DB 그대로) + 상태 안내', async () => {
    const h = harness({ createFails: 3 });
    expect(await runReset(['--snapshot'], h.deps)).toBe(1);
    const touchesOld = h.changes().filter((s) => s.includes(`"${WT}_tpl"`));
    expect(touchesOld).toEqual([]);
    expect(h.err.join('\n')).toMatch(new RegExp(`기존 TEMPLATE ${WT}_tpl 은 그대로`));
  });

  it('[TP111C-04] --snapshot: 이름 바꾸기가 실패하면 남은 상태(새 사본 · TEMPLATE 없음)와 복구 명령을 알린다', async () => {
    const h = harness({ failOn: (c) => /RENAME TO/.test(c.args.join(' ')) });
    expect(await runReset(['--snapshot'], h.deps)).toBe(1);
    const e = h.err.join('\n');
    expect(e).toMatch(new RegExp(`${WT}_new`));
    expect(e).toMatch(/npm run e2e:db:reset -- --snapshot/);
    expect(e).not.toMatch(/hunter2/);
  });

  it.each([
    ['CREATE 실패', /CREATE DATABASE/],
    ['20-database.sql 실패', / -f \/tmp\//],
  ])('[TP111C-04] 초기화: DROP 뒤 %s — 남은 상태와 복구 명령을 오류에 적는다', async (_t, re) => {
    const h = harness({ failOn: (c) => re.test(c.args.join(' ')) && !/cp|rm/.test(c.args[0]) });
    expect(await runReset([], h.deps)).toBe(1);
    const e = h.err.join('\n');
    expect(e).toMatch(new RegExp(`TEMPLATE ${WT}_tpl 은 그대로`));
    expect(e).toMatch(/복구: .*npm run e2e:db:reset/);
    expect(e).not.toMatch(/hunter2/);
  });

  it.each([
    ['다른 브랜치', 'refs/heads/feature/x', /main 브랜치가 아니다\(feature\/x\)/],
    ['분리된 HEAD', null, /main 브랜치가 아니다\(HEAD 분리\)/],
  ])('[TP111C-03] main 기본 체크아웃이라도 %s 면 관문 DB 를 바꾸지 않는다(종료 2 · Docker 안 부름)', async (_t, branch, re) => {
    for (const argv of [[], ['--snapshot'], ['--dry-run']]) {
      const h = harness({ worktree: false, branch });
      expect(await runReset(argv, h.deps)).toBe(2);
      expect(h.calls.filter((c) => c.cmd === 'docker')).toEqual([]);
      expect(h.err.join('\n')).toMatch(re);
      expect(h.err.join('\n')).toMatch(/거부/);
    }
  });

  it('[TP111C-03] main 판정은 e2e-db-prepare-lib 의 judgeCheckout 을 가져다 쓴다(복사한 refs/heads/main 판정 없음) · worktree 는 브랜치를 보지 않는다', async () => {
    const src = readFileSync(path.join(ROOT, 'scripts', 'e2e-db-reset-lib.mjs'), 'utf8');
    expect(src).toMatch(/import \{[^}]*\bjudgeCheckout\b[^}]*\} from '\.\/e2e-db-prepare-lib\.mjs'/);
    expect(src).not.toMatch(/refs\/heads\/main|MAIN_REF|symbolic-ref/);
    const h = harness({ branch: 'refs/heads/Jake0415/t-x' });
    expect(await runReset([], h.deps)).toBe(0);
  });

  it('main 체크아웃: neodb_gate 만 — .env 가 neodb_gate 면 그 TEMPLATE 에서 다시', async () => {
    const h = harness({ worktree: false });
    expect(await runReset([], h.deps)).toBe(0);
    expect(h.changes()[0]).toContain('DROP DATABASE IF EXISTS "neodb_gate" WITH (FORCE)');
    expect(h.changes()[1]).toContain('CREATE DATABASE "neodb_gate" TEMPLATE "neodb_gate_tpl"');
  });

  it.each([
    ['main 에서 개발 DB neodb', { worktree: false, env: envText('neodb') }],
    ['worktree 에서 다른 worktree DB', { env: envText(OTHER) }],
    ['worktree 에서 개발 DB neodb', { env: envText('neodb') }],
    ['배정 기록 없음', { reg: null }],
    ['.env 없음', { env: null }],
    ['프로세스 환경 주소가 .env 와 다른 DB', { procEnv: { DATABASE_URL: `postgres://neodb_app:x@localhost:55432/${OTHER}` } }],
  ])('거부(종료 2 · DB 변경 없음 · Docker 안 부름): %s', async (_t, over) => {
    const h = harness(over as Over);
    expect(await runReset([], h.deps)).toBe(2);
    expect(h.calls.filter((c) => c.cmd === 'docker')).toEqual([]);
    expect(h.err.join('\n')).toMatch(/거부/);
    expect(h.all()).not.toMatch(/app-pw|owner-pw/);
  });

  it('접속 대상이 개발 컨테이너가 아니면(게시 포트 다름) 거부 — 첫 DB 변경 전', async () => {
    const h = harness({ ports: '0.0.0.0:5432\n' });
    expect(await runReset([], h.deps)).toBe(2);
    expect(h.changes()).toEqual([]);
    expect(h.err.join('\n')).toMatch(/포트/);
  });

  it('중간 단계 실패는 거기서 멈춘다(종료 1) — 원인 줄의 비밀번호는 가린다', async () => {
    const h = harness({ failOn: (c) => /DROP DATABASE/.test(c.args.join(' ')) });
    expect(await runReset([], h.deps)).toBe(1);
    expect(h.changes().filter((s) => s.includes('CREATE DATABASE'))).toEqual([]);
    expect(h.err.join('\n')).not.toMatch(/hunter2/);
  });

  it('--dry-run: 대상 이름 · SQL 만 출력하고 Docker 를 부르지 않는다 · 비밀번호 없음 / 거부면 이유와 종료 2', async () => {
    const h = harness();
    expect(await runReset(['--dry-run'], h.deps)).toBe(0);
    expect(h.calls.filter((c) => c.cmd === 'docker')).toEqual([]);
    const text = h.out.join('\n');
    expect(text).toMatch(new RegExp(`대상: ${WT} · TEMPLATE ${WT}_tpl`));
    expect(text).toContain(`DROP DATABASE IF EXISTS "${WT}" WITH (FORCE)`);
    expect(text).not.toMatch(/app-pw|owner-pw/);
    const s = harness();
    expect(await runReset(['--dry-run', '--snapshot'], s.deps)).toBe(0);
    expect(s.out.join('\n')).toContain(`CREATE DATABASE "${WT}_new" TEMPLATE "${WT}"`);
    const bad = harness({ env: envText('neodb') });
    expect(await runReset(['--dry-run'], bad.deps)).toBe(2);
    expect(bad.err.join('\n')).toMatch(/거부/);
  });

  it('잘못된 인자는 종료 2 · --help 는 사용법(종료 0)', async () => {
    const h = harness();
    expect(await runReset(['--x'], h.deps)).toBe(2);
    expect(await runReset(['--help'], h.deps)).toBe(0);
    expect(h.out.join('\n')).toMatch(/사용법/);
  });

  it('resetScenarioDb: 성공이면 대상 이름을 돌려주고, 실패면 던진다(fixture 가 시나리오를 멈추게)', async () => {
    const ok = harness();
    await expect(resetScenarioDb({ deps: ok.deps })).resolves.toEqual({ db: WT, template: `${WT}_tpl` });
    const bad = harness({ tplExists: false });
    await expect(resetScenarioDb({ deps: bad.deps })).rejects.toThrow(/시나리오 DB 초기화 실패.*종료 코드 1/);
  });
});

describe('[TP111C-11] DB · TEMPLATE · 새 사본 이름 — PostgreSQL 식별자 63바이트 안에서 서로 달라야', () => {
  // worktree-env.ps1 의 이름 규칙(정리한 이름 40자 + 원래 이름 MD5 앞 6바이트 16진) — 아래 원문 대조가 규칙이 바뀌면 실패시킨다
  const wtDbName = (name: string) => {
    const hex = createHash('md5').update(Buffer.from(name, 'utf8')).digest('hex').slice(0, 12);
    let slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (slug.length > 40) slug = slug.slice(0, 40).replace(/_+$/, '');
    return `neodb_${slug || 'wt'}_${hex}`;
  };
  const bytes = (s: string) => Buffer.byteLength(s, 'utf8');
  const cut = (s: string) => Buffer.from(s, 'utf8').subarray(0, 63).toString('utf8'); // PostgreSQL 이 63바이트 넘는 식별자를 자르는 꼴
  const LONG = wtDbName('Jake0415/t-p1-11c-' + 'x'.repeat(60)); // 가장 긴 이름(정리한 이름 40자)
  const regFor = (db: string) => `${String.fromCharCode(0xfeff)}${JSON.stringify({ [REG_KEY]: { name: 'Jake/long', db, apiPort: 4634 } })}`;

  it('[TP111C-11] worktree-env.ps1 이름 규칙 원문 대조 · 가장 긴 이름은 59바이트 · 한글 등 다바이트 이름도 ASCII 만', () => {
    const ps = readFileSync(path.join(ROOT, 'scripts', 'worktree-env.ps1'), 'utf8');
    expect(ps).toContain("$hex = -join ($hash[0..5] | ForEach-Object { $_.ToString('x2') })");
    expect(ps).toContain("$slug = ($Name.ToLowerInvariant() -replace '[^a-z0-9]+', '_').Trim('_')");
    expect(ps).toContain("if ($slug.Length -gt 40) { $slug = $slug.Substring(0, 40).TrimEnd('_') }");
    expect(ps).toContain('$db = "neodb_${slug}_$hex"');
    expect(bytes(LONG)).toBe(59);
    for (const n of ['한글작업/긴-이름-'.repeat(8), 'Jake0415/작업-한글', '日本語']) {
      const db = wtDbName(n);
      expect(bytes(db)).toBe(db.length); // 다바이트 글자 없음
      expect(db).toMatch(/^neodb_[a-z0-9_]+$/);
      expect(bytes(db)).toBeLessThanOrEqual(59);
    }
    // 한글이 든 DB 이름은 판정에서 거부(ASCII 규칙 밖)
    expect(resetTargets({ worktree: true, app: 'neodb_한글_0123456789ab', owner: 'neodb_한글_0123456789ab', registry: 'neodb_한글_0123456789ab' }).ok).toBe(false);
  });

  it('[TP111C-11] 가장 긴 worktree DB 이름 — 세 이름이 모두 63바이트 안이고 잘라도 서로 다르다', () => {
    const t = resetTargets({ worktree: true, app: LONG, owner: LONG, registry: LONG });
    expect(t.ok).toBe(true);
    for (const n of [t.db, t.tpl, t.stage]) expect(bytes(n)).toBeLessThanOrEqual(63);
    expect(new Set([t.db, t.tpl, t.stage].map(cut)).size).toBe(3);
  });

  it('[TP111C-11] 가장 긴 이름으로 --snapshot — 첫 DROP(새 사본)이 기존 TEMPLATE 을 가리키지 않는다(모든 SQL 식별자 63바이트 안)', async () => {
    const h = harness({ env: envText(LONG), reg: regFor(LONG) });
    expect(await runReset(['--snapshot'], h.deps)).toBe(0);
    const ch = h.changes();
    const idents = ch.flatMap((s: string) => [...s.matchAll(/"(neodb_[a-z0-9_]+)"/g)].map((m) => m[1]));
    for (const n of idents) expect(bytes(n)).toBeLessThanOrEqual(63);
    const firstDrop = /DROP DATABASE IF EXISTS "([^"]+)"/.exec(ch[0])![1];
    expect(cut(firstDrop)).not.toBe(cut(`${LONG}${TPL_SUFFIX}`));
    expect(cut(firstDrop)).not.toBe(cut(LONG));
  });

  it.each([
    ['64바이트 DB 이름(TEMPLATE · 새 사본이 넘침)', `neodb_${'a'.repeat(58)}`],
    ['60바이트 DB 이름(TEMPLATE 이 넘침)', `neodb_${'b'.repeat(54)}`],
  ])('[TP111C-11] %s → 종료 2 · 아무것도 바꾸지 않음', async (_t, db) => {
    const t = resetTargets({ worktree: true, app: db, owner: db, registry: db });
    expect(t.ok).toBe(false);
    expect(t.reasons.join(' ')).toMatch(/63바이트/);
    for (const snap of [['--snapshot'], []]) {
      const h = harness({ env: envText(db), reg: regFor(db) });
      expect(await runReset(snap, h.deps)).toBe(2);
      expect(h.err.join('\n')).toMatch(/63바이트.*아무것도 바꾸지 않았다/);
      expect(h.changes()).toEqual([]);
    }
  });

  it('[TP111C-11] assertResetDb 도 63바이트를 넘는 이름은 던진다(판정이 빠져도 SQL 에 넣지 않음)', () => {
    const db = `neodb_${'c'.repeat(58)}`;
    expect(() => assertResetDb(db, { ok: true, db, tpl: `${db}_tpl`, stage: `${db}_new` })).toThrow(/63바이트/);
  });
});
