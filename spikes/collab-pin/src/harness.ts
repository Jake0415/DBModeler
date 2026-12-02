// 시험 도구 — collab 서버를 자식 프로세스로 띄우고(종료 → 재시작 시험), API · iam 쪽을 흉내 낸다.
// 서버 프로세스와 시험은 DB(spike_collab)와 내부 RPC(HTTP)로만 이어진다 — 제품의 API ↔ collab 경계와 같다.
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import * as Y from 'yjs';
import { SCHEMA, SESSION_CHANNEL, SPIKE_DIR } from './env.ts';
import { SCHEMA_VER, buildModel, stateHash } from './model.ts';

export interface RpcResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

/** 회수 한 번의 시각(performance.now()) — 요청 시작 · COMMIT을 보낸 때 · COMMIT 응답을 받은 때 */
export interface RevokeTimes {
  startedAt: number;
  commitSentAt: number;
  commitAckAt: number;
}

export interface ServerHandle {
  wsUrl: string;
  rpcUrl: string;
  wsPort: number;
  rpcPort: number;
  pid: number;
  /** 기동(프로세스 시작 → 접속 받을 준비)까지 걸린 시간 */
  bootMs: number;
  stderr: string[];
  rpc<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<RpcResult<T>>;
  /** 강제 종료(Windows TerminateProcess · POSIX SIGKILL) — 정리 코드가 돌지 않는다 */
  kill(): Promise<void>;
  /** 정상 종료(대기 갱신 저장 → 연결 닫기 → 프로세스 끝) */
  shutdown(): Promise<void>;
}

const children = new Set<ChildProcess>();
process.on('exit', () => {
  for (const c of children) c.kill('SIGKILL');
});

export interface ServerEnv {
  wsPort?: number;
  rpcPort?: number;
  maxUpdateBytes?: number;
  checkpointEvery?: number;
  /** 회수 알림을 받으면 그 세션의 연결을 바로 끊는다(끄면 다음 메시지 수신 때 끊는다) */
  revokeSweep?: boolean;
}

export async function startServer(env: ServerEnv = {}): Promise<ServerHandle> {
  const t0 = performance.now();
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server-main.ts'], {
    cwd: SPIKE_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      WS_PORT: String(env.wsPort ?? 0),
      RPC_PORT: String(env.rpcPort ?? 0),
      MAX_UPDATE_BYTES: String(env.maxUpdateBytes ?? 262_144),
      CHECKPOINT_EVERY: String(env.checkpointEvery ?? 500),
      REVOKE_SWEEP: env.revokeSweep === false ? '0' : '1',
    },
  });
  children.add(child);
  const stderr: string[] = [];
  child.stderr!.setEncoding('utf8').on('data', (s: string) => stderr.push(s));
  const exited = new Promise<void>((resolve) => child.once('exit', () => (children.delete(child), resolve())));

  const ready = await new Promise<{ wsPort: number; rpcPort: number; pid: number }>((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error(`서버 기동 시간 초과\n${stderr.join('')}`)), 20_000);
    child.stdout!.setEncoding('utf8').on('data', (s: string) => {
      buf += s;
      const m = buf.match(/^READY (.+)$/m);
      if (m) {
        clearTimeout(timer);
        resolve(JSON.parse(m[1]));
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`서버가 준비 전에 끝남(code ${code})\n${stderr.join('')}`));
    });
  });
  const bootMs = performance.now() - t0;
  const rpcUrl = `http://127.0.0.1:${ready.rpcPort}`;

  const rpc = async <T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<RpcResult<T>> => {
    const res = await fetch(rpcUrl + path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as T };
  };

  return {
    wsUrl: `ws://127.0.0.1:${ready.wsPort}`,
    rpcUrl,
    wsPort: ready.wsPort,
    rpcPort: ready.rpcPort,
    pid: ready.pid,
    bootMs,
    stderr,
    rpc,
    async kill() {
      child.kill('SIGKILL');
      await exited;
    },
    async shutdown() {
      await fetch(rpcUrl + '/shutdown', { method: 'POST' }).catch(() => undefined);
      await exited;
    },
  };
}

/** API · iam 흉내 — 세션 · 열람 범위를 DB에 쓰고, 회수는 NOTIFY로 알린다(설계 §13.6). */
export class Api {
  readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /** 세션 발급. ttlMs가 음수면 이미 만료된 세션. */
  async session(userId: string, ttlMs = 3_600_000): Promise<string> {
    const token = `s_${userId}_${randomBytes(6).toString('hex')}`;
    await this.pool.query(
      `INSERT INTO ${SCHEMA}.sessions (token, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' milliseconds')::interval)`,
      [token, userId, String(ttlMs)],
    );
    return token;
  }

  /**
   * 세션 회수: 행 갱신과 알림을 한 트랜잭션에(NOTIFY는 커밋 때 나간다).
   * 돌려주는 시각으로 '요청 시작부터'와 '커밋부터'를 나눠 잴 수 있다 — 요청 시작에는 DB 연결 획득 · BEGIN · UPDATE · NOTIFY가 들어 있다.
   */
  async revoke(token: string): Promise<RevokeTimes> {
    const startedAt = performance.now();
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(`UPDATE ${SCHEMA}.sessions SET revoked_at = now() WHERE token = $1`, [token]);
      await c.query(`SELECT pg_notify($1, $2)`, [SESSION_CHANNEL, `revoke:${token}`]);
      const commitSentAt = performance.now();
      await c.query('COMMIT');
      return { startedAt, commitSentAt, commitAckAt: performance.now() };
    } catch (e) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  async grant(userId: string, doc: string, scope: 'view' | 'edit'): Promise<void> {
    await this.pool.query(
      `INSERT INTO ${SCHEMA}.access (user_id, doc, scope) VALUES ($1, $2, $3) ON CONFLICT (user_id, doc) DO UPDATE SET scope = EXCLUDED.scope`,
      [userId, doc, scope],
    );
  }

  /** 편집 권한 + 세션을 한 번에 */
  async editor(userId: string, doc: string): Promise<string> {
    await this.grant(userId, doc, 'edit');
    return this.session(userId);
  }

  async viewer(userId: string, doc: string): Promise<string> {
    await this.grant(userId, doc, 'view');
    return this.session(userId);
  }

  /** 새 작업 버전 = 확정 스냅샷에서 새 Y.Doc — 순번 0의 체크포인트로 심는다. 돌려주는 값은 심은 상태 해시 · 크기. */
  async seedDoc(doc: string, entities = 300): Promise<{ hash: string; bytes: number }> {
    const y = new Y.Doc();
    buildModel(y, entities);
    const state = Buffer.from(Y.encodeStateAsUpdate(y));
    await this.pool.query(`INSERT INTO ${SCHEMA}.doc_state (doc) VALUES ($1) ON CONFLICT (doc) DO NOTHING`, [doc]);
    await this.pool.query(
      `INSERT INTO ${SCHEMA}.ydoc_checkpoints (doc, seq, kind, state, schema_ver) VALUES ($1, 0, 'periodic', $2, $3)`,
      [doc, state, SCHEMA_VER],
    );
    return { hash: stateHash(y), bytes: state.byteLength };
  }

  /**
   * collab과 독립인 검산: 심은 상태(순번 0) + 갱신 로그를 uptoSeq까지 새 Y.Doc에 재생한다.
   * 중간 체크포인트는 쓰지 않는다 — "갱신 로그만으로 그 순번의 상태가 나온다"를 확인하려는 것.
   * markSeq = 표식마다 그것이 들어온 행의 순번(키 ↔ 순번 대조용), rowsWithoutOneMark = 표식을 정확히 하나 더하지 않은 행 수.
   */
  async replay(doc: string, uptoSeq?: number): Promise<{ ydoc: Y.Doc; rows: number; lastSeq: number; bytes: number; markSeq: Map<string, number>; rowsWithoutOneMark: number }> {
    const y = new Y.Doc();
    const seed = await this.pool.query(`SELECT state FROM ${SCHEMA}.ydoc_checkpoints WHERE doc = $1 AND seq = 0`, [doc]);
    if (seed.rows[0]) Y.applyUpdate(y, seed.rows[0].state);
    const markSeq = new Map<string, number>();
    let seq = 0;
    let added = 0;
    let rowsWithoutOneMark = 0;
    y.getMap('marks').observe((ev) => {
      for (const key of ev.keysChanged) {
        if (markSeq.has(key)) continue;
        markSeq.set(key, seq);
        added++;
      }
    });
    const ups = await this.pool.query(
      `SELECT seq, update FROM ${SCHEMA}.ydoc_updates WHERE doc = $1 AND ($2::bigint IS NULL OR seq <= $2) ORDER BY seq`,
      [doc, uptoSeq ?? null],
    );
    let bytes = 0;
    for (const r of ups.rows) {
      seq = r.seq;
      added = 0;
      Y.applyUpdate(y, r.update);
      if (added !== 1) rowsWithoutOneMark++;
      bytes += r.update.byteLength;
    }
    return { ydoc: y, rows: ups.rows.length, lastSeq: ups.rows.length ? ups.rows[ups.rows.length - 1].seq : 0, bytes, markSeq, rowsWithoutOneMark };
  }

  async updateRows(doc: string): Promise<{ count: number; minSeq: number | null; maxSeq: number | null; gaps: number }> {
    const r = await this.pool.query(
      `SELECT count(*)::int AS count, min(seq) AS min, max(seq) AS max FROM ${SCHEMA}.ydoc_updates WHERE doc = $1`,
      [doc],
    );
    const { count, min, max } = r.rows[0];
    return { count, minSeq: min, maxSeq: max, gaps: count === 0 ? 0 : max - min + 1 - count };
  }

  async rowsAfter(doc: string, seq: number): Promise<number> {
    const r = await this.pool.query(`SELECT count(*)::int AS n FROM ${SCHEMA}.ydoc_updates WHERE doc = $1 AND seq > $2`, [doc, seq]);
    return r.rows[0].n;
  }

  async docState(doc: string): Promise<{ status: string; pin_seq: number | null; pin_hash: string | null; pin_key: string | null } | null> {
    const r = await this.pool.query(`SELECT status, pin_seq, pin_hash, pin_key FROM ${SCHEMA}.doc_state WHERE doc = $1`, [doc]);
    return r.rows[0] ?? null;
  }
}

let docCounter = 0;
/** 시험마다 다른 문서 이름(업무 영역 · 버전 키 흉내) */
export function docName(prefix: string): string {
  docCounter += 1;
  return `${prefix}-${process.pid}-${docCounter}-v1`;
}
