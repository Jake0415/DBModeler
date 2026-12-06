// 시나리오 DB 초기화 잠금(T-P1-13c · TP113-06 수정 3) — 같은 DB를 두 작업자가 동시에 다시 만들지 않게 Postgres 가 직렬화한다.
// - 세션 advisory lock: pg_try_advisory_lock(<DB 이름에서 만든 고정 bigint 키>). 키가 DB 이름별이라 다른 worktree DB와 섞이지 않는다.
// - 잠금 접속은 늘 있는 관리 DB(postgres)에 연다 — 초기화는 대상 DB를 DROP · CREATE … TEMPLATE 으로 다시 만들므로(scripts/e2e-db-reset-lib.mjs)
//   대상 DB 접속은 그때 끊긴다. 관리 DB 접속은 DROP … WITH (FORCE) 의 대상이 아니다.
// - 못 잡으면 정한 시간(waitMs)만큼 재시도한 뒤 PARALLEL_RESET 오류. 접속이 끊기면(작업자가 죽으면) Postgres 가 잠금을 풀어 주므로
//   버려진 점유 처리가 없다. 실제 동작 시험: e2e/fixtures/db-lock.spec.ts · 키 · 주소 단위 시험: scripts/test/scenario-db-lock.test.ts
// - 잠금 유실(TP113-06 수정 4): 관리 DB 접속만 끊겨도 Postgres 는 잠금을 푼다 — 그러면 다른 작업자가 잡을 수 있으므로, 잠금 접속의
//   error · end 를 감시해 유실 표시(lost)를 세우고 실행 중인 자식 명령(초기화 — node · docker exec · psql)을 프로세스 트리째 끝낸다.
//   DB 를 바꾸거나 읽어 판정하는 단계는 그 직전마다 assertHeld()(같은 잠금 접속으로 pg_locks 에서 내 backend pid · 키 확인 — 접속이
//   죽었으면 실패)를 거치고, 유실이면 LOCK_LOST 로 던진다 — 그 파일의 시험 실패로 기록되고 다음 단계는 실행하지 않는다.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import pg from 'pg';

export const PARALLEL_RESET = '병렬 초기화 — 설정 확인: chromium-db 프로젝트 workers 1';
/** 잠금을 잃은 뒤 DB 단계를 멈출 때 오류 문구 머리 */
export const LOCK_LOST = '초기화 잠금 유실';
const KEY_NS = 'neodb-scenario-db-reset:';

/** 잠금을 다른 접속이 쥐고 있어 waitMs 안에 못 잡았다 — holder 는 쥔 접속(pid · 이름) 설명 */
export class LockBusyError extends Error {
  constructor(
    message: string,
    readonly holder: string,
  ) {
    super(message);
  }
}

/** DB 이름에서 만든 고정 잠금 키 — sha256 앞 8바이트(부호 있는 64비트, Postgres bigint) */
export function lockKey(db: string): bigint {
  return createHash('sha256').update(KEY_NS + db).digest().readBigInt64BE(0);
}

/** 같은 서버 · 계정으로 관리 DB(postgres)에 여는 주소 */
export function adminUrl(url: string): string {
  const u = new URL(url);
  u.pathname = '/postgres';
  return u.toString();
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}
export interface RunOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** 자식 프로세스가 뜨면 그 pid 로 부른다 */
  onSpawn?: (pid: number) => void;
}

export interface DbLock {
  /** 잠근 DB 이름 */
  readonly db: string;
  /** 잠금을 쥔 서버 접속 pid */
  readonly pid: number;
  /** 잠금을 잃은 이유(잠금 접속 error · end · 확인 실패) — 잃지 않았으면 null */
  readonly lost: string | null;
  /** 이 단계 직전 — 잠금이 아직 내 것인지 같은 잠금 접속의 pg_locks 로 확인한다. 유실 · 해제 뒤 · 접속이 죽었으면 LOCK_LOST 로 던진다. */
  assertHeld(step: string): Promise<void>;
  /** 잠금을 확인한 뒤 자식 명령을 실행한다. 실행 중 유실되면 프로세스 트리째 끝내고 LOCK_LOST 로 던진다. 끝난 뒤에도 한 번 더 확인한다. */
  run(step: string, cmd: string, args: string[], opts?: RunOptions): Promise<RunResult>;
  /** 잠금을 풀고 접속을 닫는다(두 번 불러도 된다) */
  release(): Promise<void>;
}

/** 자식 프로세스와 그 아래(docker · psql 등)까지 끝낸다 — Windows 는 taskkill /T, 그 밖은 프로세스 그룹 */
export function killTree(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  } else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  }
}

const HELD_SQL = `SELECT count(*)::int AS n FROM pg_locks
  WHERE locktype = 'advisory' AND granted AND objsubid = 1 AND pid = pg_backend_pid() AND pid = $2::int
    AND ((classid::bigint << 32) | objid::bigint) = $1::bigint`;
const lostMessage = (db: string, step: string, why: string) =>
  `${LOCK_LOST} — DB ${db} 의 초기화 잠금을 잃어(${why}) ‘${step}’ 단계를 멈춘다. 다른 작업자가 같은 DB 를 잡았을 수 있다 — 이 파일의 나머지 DB 단계는 실행하지 않는다`;

/** 잡은 잠금 — 접속 감시 · 단계 확인 · 자식 명령 감독 */
function heldLock(c: pg.Client, db: string, pid: number, key: bigint): DbLock {
  let lost: string | null = null;
  let released = false;
  const running = new Set<ChildProcess>();
  const markLost = (why: string) => {
    if (lost || released) return;
    lost = why;
    for (const ch of running) killTree(ch);
  };
  c.on('error', (e) => markLost(`잠금 접속 오류: ${e.message}`));
  c.on('end', () => markLost('잠금 접속이 끊김'));

  const assertHeld = async (step: string) => {
    if (released) throw new Error(lostMessage(db, step, '이미 잠금을 풀었다'));
    if (!lost) {
      try {
        const n = (await c.query<{ n: number }>(HELD_SQL, [key.toString(), pid])).rows[0].n;
        if (n !== 1) markLost(`pg_locks 에 내 잠금(pid ${pid})이 없다`);
      } catch (e) {
        markLost(`잠금 확인 실패: ${(e as Error).message}`);
      }
    }
    if (lost) throw new Error(lostMessage(db, step, lost));
  };

  const run = async (step: string, cmd: string, args: string[], opts: RunOptions = {}) => {
    await assertHeld(step);
    const result = await new Promise<RunResult>((resolve, reject) => {
      const ch = spawn(cmd, args, {
        cwd: opts.cwd,
        env: opts.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        // 그 밖의 플랫폼은 프로세스 그룹으로 띄워 killTree 가 손자(docker · psql)까지 끝낸다
        detached: process.platform !== 'win32',
      });
      running.add(ch);
      if (ch.pid) opts.onSpawn?.(ch.pid);
      let stdout = '';
      let stderr = '';
      ch.stdout?.on('data', (d) => (stdout += d));
      ch.stderr?.on('data', (d) => (stderr += d));
      ch.on('error', (e) => {
        running.delete(ch);
        reject(e);
      });
      ch.on('close', (code) => {
        running.delete(ch);
        if (lost) reject(new Error(`${lostMessage(db, step, lost)} — 실행 중이던 명령(pid ${ch.pid})을 중단했다`));
        else resolve({ code: code ?? 1, stdout, stderr });
      });
      if (lost) killTree(ch);
    });
    // 끝난 뒤에도 — 유실이 늦게 알려졌으면 다음 단계로 넘어가지 않는다
    await assertHeld(step);
    return result;
  };

  return {
    db,
    pid,
    get lost() {
      return lost;
    },
    assertHeld,
    run,
    release: async () => {
      if (released) return;
      released = true;
      for (const ch of running) killTree(ch);
      try {
        await c.query('SELECT pg_advisory_unlock($1::bigint)', [key.toString()]);
      } catch {
        // 접속이 이미 끊겼으면 잠금도 이미 풀렸다
      } finally {
        await c.end().catch(() => {});
      }
    },
  };
}

export interface LockOptions {
  /** 이 서버의 아무 DB 주소(보통 .env DATABASE_URL) — 관리 DB 로 바꿔 연다 */
  url: string;
  /** 잠글 DB 이름(키) */
  db: string;
  /** 잠그는 쪽(시험 파일 등) — 접속 이름(application_name)으로 남아 오류 문구에 보인다 */
  owner: string;
  /** 재시도하는 시간(ms) */
  waitMs?: number;
  /** 재시도 간격(ms) */
  pollMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// application_name 은 63바이트까지 — 넘으면 Postgres 가 자른다
const appName = (owner: string) => `neodb-e2e-lock ${owner}`.slice(0, 60);

/** 지금 그 키를 쥔 접속(pid · 이름) — 오류 문구용 */
async function holderOf(c: pg.Client, key: bigint): Promise<string> {
  const r = await c.query<{ pid: number; app: string | null }>(
    `SELECT l.pid, a.application_name AS app FROM pg_locks l LEFT JOIN pg_stat_activity a ON a.pid = l.pid
      WHERE l.locktype = 'advisory' AND l.granted AND l.objsubid = 1
        AND ((l.classid::bigint << 32) | l.objid::bigint) = $1::bigint`,
    [key.toString()],
  );
  return r.rows.length ? r.rows.map((x) => `쥔 접속 pid ${x.pid}(${x.app || '이름 없음'})`).join(', ') : '쥔 접속을 찾지 못함(방금 풀렸을 수 있음)';
}

/** 그 DB의 초기화 잠금을 잡는다 — 못 잡으면 waitMs 동안 재시도한 뒤 PARALLEL_RESET 오류. 잡으면 접속을 열어 둔 채 돌려준다. */
export async function acquireDbLock({ url, db, owner, waitMs = 15_000, pollMs = 250 }: LockOptions): Promise<DbLock> {
  const key = lockKey(db);
  const c = new pg.Client({ connectionString: adminUrl(url), application_name: appName(owner), keepAlive: true });
  // 서버가 접속을 끊어도(pg_terminate_backend 등) 이 프로세스를 죽이지 않는다 — 잡은 뒤에는 heldLock 이 유실로 표시한다
  c.on('error', () => {});
  await c.connect();
  try {
    const pid = (await c.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const until = Date.now() + waitMs;
    for (;;) {
      const got = (await c.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1::bigint) AS ok', [key.toString()])).rows[0].ok;
      if (got) return heldLock(c, db, pid, key);
      if (Date.now() >= until) {
        const holder = await holderOf(c, key);
        throw new LockBusyError(`${PARALLEL_RESET} — DB ${db} 의 초기화 잠금을 ${waitMs}ms 동안 잡지 못했다(${holder}). 잡으려던 쪽: ${owner}`, holder);
      }
      await sleep(Math.min(pollMs, Math.max(0, until - Date.now())));
    }
  } catch (e) {
    await c.end().catch(() => {});
    throw e;
  }
}
