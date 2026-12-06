// 시나리오 DB 초기화 잠금(T-P1-13c · TP113-06 수정 3) — 같은 DB를 두 작업자가 동시에 다시 만들지 않게 Postgres 가 직렬화한다.
// - 세션 advisory lock: pg_try_advisory_lock(<DB 이름에서 만든 고정 bigint 키>). 키가 DB 이름별이라 다른 worktree DB와 섞이지 않는다.
// - 잠금 접속은 늘 있는 관리 DB(postgres)에 연다 — 초기화는 대상 DB를 DROP · CREATE … TEMPLATE 으로 다시 만들므로(scripts/e2e-db-reset-lib.mjs)
//   대상 DB 접속은 그때 끊긴다. 관리 DB 접속은 DROP … WITH (FORCE) 의 대상이 아니다.
// - 못 잡으면 정한 시간(waitMs)만큼 재시도한 뒤 PARALLEL_RESET 오류. 접속이 끊기면(작업자가 죽으면) Postgres 가 잠금을 풀어 주므로
//   버려진 점유 처리가 없다. 실제 동작 시험: e2e/fixtures/db-lock.spec.ts · 키 · 주소 단위 시험: scripts/test/scenario-db-lock.test.ts
import { createHash } from 'node:crypto';
import pg from 'pg';

export const PARALLEL_RESET = '병렬 초기화 — 설정 확인: chromium-db 프로젝트 workers 1';
const KEY_NS = 'neodb-scenario-db-reset:';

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

export interface DbLock {
  /** 잠근 DB 이름 */
  readonly db: string;
  /** 잠금을 쥔 서버 접속 pid */
  readonly pid: number;
  /** 잠금을 풀고 접속을 닫는다(두 번 불러도 된다) */
  release(): Promise<void>;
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
  const c = new pg.Client({ connectionString: adminUrl(url), application_name: appName(owner) });
  // 서버가 접속을 끊어도(pg_terminate_backend 등) 이 프로세스를 죽이지 않는다 — 잠금은 Postgres 가 이미 풀었다
  c.on('error', () => {});
  await c.connect();
  try {
    const pid = (await c.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const until = Date.now() + waitMs;
    for (;;) {
      const got = (await c.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1::bigint) AS ok', [key.toString()])).rows[0].ok;
      if (got) {
        let done = false;
        return {
          db,
          pid,
          release: async () => {
            if (done) return;
            done = true;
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
      if (Date.now() >= until) {
        throw new Error(`${PARALLEL_RESET} — DB ${db} 의 초기화 잠금을 ${waitMs}ms 동안 잡지 못했다(${await holderOf(c, key)}). 잡으려던 쪽: ${owner}`);
      }
      await sleep(Math.min(pollMs, Math.max(0, until - Date.now())));
    }
  } catch (e) {
    await c.end().catch(() => {});
    throw e;
  }
}
