// 미완료 영역 이동의 원본 복구 — 이어서 처리(T-P5-103 수정 2 · 재리뷰 1 TP5103-01).
// 저장: 새 표 없이 빼기 묶음 행(change_batches kind move · request_key move:<이동 키>:out — 원본 영역 · 판 · 묶음 id · 실행자 · 본문 지문)이 근거다.
//   그 이동 키의 넣기(:in) · 되돌리기(:revert) 행이 없고 원본 버전이 편집 중이면 ‘미완료 복구’. 빼기와 같은 트랜잭션에서 남으므로 복구 직전 DB가 끊기거나
//   collab이 멈춰도 기록이 빠지지 않는다(실패 뒤 따로 적는 표시는 바로 그 실패 — DB 503 — 때문에 못 남길 수 있다).
// 처리: ① 같은 키 재요청(move-run.ts — 실행자 권한 검사 전) ② 주기 처리(sweep — 시작 때 · COLLAB_MOVE_RECOVER_MS마다, 빼기 뒤 COLLAB_MOVE_RECOVER_AGE_MS가 지난 것)
//   ③ 원본 문서를 적재할 때(onOpen). 이 프로세스가 처리 중인 이동(begin)은 건너뛴다. 넣기와 되돌리기는 같은 시스템 행 잠금(tx.ts) 아래 서로의 행을 보고 하나만 커밋된다.
// 복구가 끝나기 전에는 원본 엔터티의 이동 막기를 기한 없이 붙든다(MoveHolds.keep) — 되돌리기 커밋(move_revert moveHold release)으로만 풀린다.
import * as Y from 'yjs';
import { sql, type SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient } from 'pg';
import {
  BATCH_HTTP, attrsOf, docName, entitiesMap, isLive, moveRequestKey, relationsMap, MOVE_REQUEST_KEY_PREFIX,
  type BatchRequest, type MoveRevertPayload,
} from '@neodb/model-doc';
import { insertAudit, schema, updatesAfter, type AuditRowInput, type Db, type DbTx } from '@neodb/db';
import type { Ctx } from '../doc-ctl.js';
import type { RpcReply } from '../rpc/server.js';
import { judgeMoveActorDb } from './kinds/move.js';
import { rowsOf } from './kinds/shared.js';
import { BatchError } from './types.js';
import { notifyMoveHold, runBatch, type BatchDeps, type MoveRecoveryPort, type MoveTurn, type MoveWrite, type PendingMove, type RecoverOutcome } from './run.js';

export { freezeVoidSql } from './tx.js';
export type { PendingMove, RecoverOutcome } from './run.js';

/** 원본 되돌리기 시도 횟수 — 잠시 실패(503)면 다시(runMove · 이어서 처리 공통) */
export const REVERT_TRIES = 3;

const OUT_SUFFIX = ':out';
const FAILURE_ACT = '엔터티 영역 이동 복구 대기';

export interface PendingFilter {
  moveKey?: string;
  /** (F-1617) 이 이동 키들 가운데 아직 미완료인 것 */
  moveKeys?: readonly string[];
  areaId?: string;
  ver?: number;
  /** (F-1609) 이 원본 문서들(영역 · 판)의 미완료 이동 */
  docs?: ReadonlyArray<{ areaId: string; ver: number }>;
  olderThanMs?: number;
  /** (F-1616) 빼기 뒤 이만큼 지났는지를 DB 시계로 함께 읽는다(aged) */
  agedMs?: number;
  /** (TP6301-02 · F-1617) 쪽 넘김 — 있으면(null = 첫 쪽) 빼기 묶음 id 순으로 이 id 다음부터 PENDING_PAGE건 */
  afterId?: string | null;
}

/** 미완료 복구 조회 한 쪽의 건수 */
export const PENDING_PAGE = 100;

/** 미완료 복구 조회 — 빼기 행이 있고 넣기 · 되돌리기 행이 없으며 원본 버전이 편집 중(확정 · 결재 중이면 되돌리기도 423이라 대상이 아니다) */
export function pendingMovesSql(f: PendingFilter): SQL {
  const conds: SQL[] = [
    sql`o.kind = 'move'`,
    sql.raw(`o.request_key like '${MOVE_REQUEST_KEY_PREFIX}%${OUT_SUFFIX}'`),
    sql`v.state = 'edit'`,
    sql`not exists (select 1 from model.change_batches x where x.request_key in (left(o.request_key, -3) || 'in', left(o.request_key, -3) || 'revert'))`,
  ];
  if (f.moveKey !== undefined) conds.push(sql`o.request_key = ${moveRequestKey('move_out', f.moveKey)}`);
  if (f.areaId !== undefined) conds.push(sql`o.area_id = ${f.areaId} and o.ver = ${f.ver ?? 0}`);
  if (f.moveKeys !== undefined) conds.push(sql`o.request_key = any(${sql.param(f.moveKeys.map((k) => moveRequestKey('move_out', k)))}::text[])`);
  if (f.docs !== undefined) {
    conds.push(f.docs.length === 0 ? sql`false` : sql`(o.area_id, o.ver) in (${sql.join(f.docs.map((d) => sql`(${d.areaId}::uuid, ${d.ver}::int)`), sql`, `)})`);
  }
  if (f.olderThanMs !== undefined) conds.push(sql`o.at <= now() - ${f.olderThanMs}::int * interval '1 millisecond'`);
  if (f.afterId) conds.push(sql`o.id > ${f.afterId}::uuid`);
  const aged = f.agedMs !== undefined ? sql`, (o.at <= now() - ${f.agedMs}::int * interval '1 millisecond') as aged` : sql``;
  const order = f.afterId !== undefined ? sql.raw('o.id') : sql.raw('o.at');
  return sql`select o.id, o.area_id, o.ver, o.by, u.name as by_name, o.file_hash, o.request_key, o.at${aged}
    from model.change_batches o join model.model_versions v on v.area_id = o.area_id and v.ver = o.ver left join iam.users u on u.id = o.by
    where ${sql.join(conds, sql` and `)} order by ${order} limit ${sql.raw(String(PENDING_PAGE))}`;
}

/**
 * (TP6301-03 · F-1616) 이동 키별 DB 잠금 — 실행 중인 이동(runMove · begin)이 끝까지 쥐고, 다른 인스턴스의 복구(주기 처리 · 문서 열기)는 한 번만 시도해
 * 못 잡으면 되돌리지 않는다(막기만). 나이(COLLAB_MOVE_RECOVER_AGE_MS)는 실행 중인지 알려주지 않는다 — 실행 지연이 나이를 넘어도 잠금이 진행 중 이동을 지킨다.
 */
export interface MoveLocks {
  /** 잡으면 놓는 함수(여러 번 불러도 한 번만), waitMs 안에 못 잡으면 null(0 = 한 번만 시도). DB 오류는 던진다 */
  acquire(moveKey: string, waitMs: number): Promise<MoveLease | null>;
}

/** 쥔 이동 키 잠금 — 부르면 놓는다. (TP6301-RR1-01) lost · held로 쓰기 경계에서 아직 쥐었는지 본다(없으면 쥔 것으로 본다 — 시험용 잠금) */
export interface MoveLease {
  (): Promise<void>;
  /** 이동의 각 쓰기 트랜잭션은 세션 잠금을 쥔 바로 그 연결에서 실행한다. */
  db?: Pick<Db, 'transaction'>;
  /** 잠금 연결이 끊겼다(error 이벤트) — 세션 잠금은 DB가 이미 풀었다 */
  lost?(): boolean;
  /** 이 트랜잭션에서 본 DB(pg_locks)에 잠금 연결이 아직 이 키를 쥐었는지 */
  held?(tx: DbTx): Promise<boolean>;
}

/** pgMoveLocks가 빌리는 연결(pg PoolClient의 일부) */
export interface LockClient {
  query(text: string, params: unknown[]): Promise<{ rows: Array<{ ok?: boolean; pid?: number }> }>;
  release(err?: Error | boolean): void;
  on(event: 'error', fn: (e: Error) => void): unknown;
  removeListener(event: 'error', fn: (e: Error) => void): unknown;
}

/** pgMoveLocks가 쓰는 연결 풀(pg Pool의 일부) — options.max · idleCount · totalCount가 있으면 꽉 찼는지 미리 본다 */
export interface LockPool {
  connect(): Promise<LockClient>;
  options?: { max?: number };
  idleCount?: number;
  totalCount?: number;
}

export const MOVE_LOCK_NS = 'neodb:move:';

/** (TP6301-RR1-02) waitMs 0(복구 즉시 시도)이어도 풀에 빈자리가 있으면 새 연결을 맺는 데 이만큼은 기다린다 */
export const LOCK_CONNECT_MS = 2_000;

/**
 * pg 세션 advisory lock(hashtextextended(neodb:move:<이동 키>)) — 잡은 연결을 놓을 때까지 쥔다. 프로세스가 죽거나 연결이 끊기면 DB가 푼다(만료 관리 불필요).
 * 이동 전용 풀의 한 연결로 빼기 · 넣기 · 되돌리기를 각각 커밋한다. 연결을 잃으면 진행 중인 쓰기도 함께 중단된다.
 * (TP6301-RR1-01) 빌린 동안 pg는 풀의 error 리스너를 떼므로 직접 단다 — 끊기면 잃음 표시 + release(err) 한 번(그 뒤 놓기는 아무것도 안 함).
 * (TP6301-RR1-02) 연결 획득부터 잠금 조회까지 waitMs 하나의 기한. 0이면 풀이 꽉 찼을 때 줄 서지 않고 바로 null. 기한 뒤 늦게 온 연결은 바로 돌려준다.
 */
export function pgMoveLocks(pool: LockPool, pollMs = 50, connectMs = LOCK_CONNECT_MS): MoveLocks {
  const full = (): boolean => {
    const max = pool.options?.max;
    return max !== undefined && pool.idleCount === 0 && (pool.totalCount ?? 0) >= max;
  };
  const before = async <T>(pending: Promise<T>, until: number): Promise<T | null> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((res) => { timer = setTimeout(() => res(null), Math.max(0, until - Date.now())); });
    try {
      return await Promise.race([pending, late]);
    } finally {
      clearTimeout(timer);
    }
  };
  return {
    async acquire(moveKey, waitMs) {
      const key = MOVE_LOCK_NS + moveKey;
      const until = Date.now() + (waitMs > 0 ? waitMs : connectMs);
      if (waitMs <= 0 && full()) return null;
      const got = pool.connect();
      const client = await before(got, until);
      if (!client) {
        void got.then((x) => x.release(), () => undefined);
        return null;
      }
      let released = false, lost = false;
      const drop = (err?: Error): void => {
        if (released) return;
        released = true;
        if (err) { client.release(err); return; } // 끊긴 연결은 버린다 — 리스너는 남겨 늦은 오류도 삼킨다
        client.removeListener('error', onError);
        client.release();
      };
      const onError = (e: Error): void => { lost = true; drop(e); };
      client.on('error', onError);
      let pid: number | undefined;
      try {
        for (;;) {
          if (Date.now() >= until) { drop(); return null; }
          const r = await before(client.query('select pg_try_advisory_lock(hashtextextended($1, 0)) as ok, pg_backend_pid() as pid', [key]), until);
          // 타이머보다 늦은 성공 응답이 먼저 처리될 수도 있다. 잠금을 잡았을지 모르는 세션은 풀에 남기지 않는다.
          if (!r || Date.now() >= until) { drop(new Error('이동 잠금 조회 기한을 넘김')); return null; }
          if (lost) throw new Error('이동 잠금 연결이 끊김');
          if (r.rows[0]?.ok === true) { pid = r.rows[0].pid; break; }
          if (waitMs <= 0) { drop(); return null; }
          await new Promise((res) => setTimeout(res, Math.min(pollMs, until - Date.now())));
        }
      } catch (e) {
        drop(e as Error);
        throw e;
      }
      let done = false;
      const lease: MoveLease = Object.assign(async () => {
        if (done) return;
        done = true;
        if (released) return;
        try {
          await client.query('select pg_advisory_unlock(hashtextextended($1, 0)) as ok', [key]);
          drop();
        } catch (e) {
          drop(e as Error); // 연결을 버리면 세션 잠금도 풀린다
        }
      }, {
        db: drizzle({ client: client as PoolClient, schema }),
        lost: () => lost || released,
        async held(tx: DbTx): Promise<boolean> {
          if (lost || released || pid === undefined) return false;
          const [row] = rowsOf<{ ok: boolean }>(await tx.execute(sql`select exists (select 1 from pg_locks l
            where l.locktype = 'advisory' and l.granted and l.objsubid = 1 and l.pid = ${pid}
              and l.classid = ((hashtextextended(${key}, 0) >> 32) & 4294967295)::oid and l.objid = (hashtextextended(${key}, 0) & 4294967295)::oid) as ok`));
          return row?.ok === true && !lost;
        },
      });
      return lease;
    },
  };
}

type PendingRow = { id: string; area_id: string; ver: number | string; by: string; by_name: string | null; file_hash: string | null; request_key: string; at: Date | string; aged?: boolean | null };
const pendingOf = (r: PendingRow): PendingMove => ({
  moveKey: r.request_key.slice(MOVE_REQUEST_KEY_PREFIX.length, -OUT_SUFFIX.length), areaId: r.area_id, ver: Number(r.ver), outBatchId: r.id,
  by: r.by, ...(r.by_name ? { byName: r.by_name } : {}), fp: r.file_hash, at: new Date(r.at), ...(typeof r.aged === 'boolean' ? { aged: r.aged } : {}),
});

/** 빼기 묶음(grp)으로 뺀 엔터티와 막을 키(엔터티 · 살아 있는 속성 · 같은 묶음으로 뺀 관계) — 없으면 null */
export function movedOutOf(doc: Y.Doc, outBatchId: string): { entity: string; name: string; keys: string[] } | null {
  const grpOf = (m: unknown): string | null => (m instanceof Y.Map ? ((m.get('del') as { grp?: string } | undefined)?.grp ?? null) : null);
  let found: { entity: string; name: string; keys: string[] } | null = null;
  entitiesMap(doc).forEach((e, id) => {
    if (found || grpOf(e) !== outBatchId) return;
    const keys = [id];
    attrsOf(doc, id)?.forEach((a, aid) => { if (isLive(a)) keys.push(aid); });
    relationsMap(doc).forEach((r, rid) => { if (grpOf(r) === outBatchId) keys.push(rid); });
    found = { entity: id, name: String((e as Y.Map<unknown>).get('name') ?? id), keys };
  });
  return found;
}

/** 열린 문서(ctl) 메모리에서 빼기 묶음으로 뺀 엔터티와 막을 키 */
function outIn(ctl: { encodeState(): Uint8Array }, outBatchId: string): ReturnType<typeof movedOutOf> {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, ctl.encodeState());
    return movedOutOf(doc, outBatchId);
  } finally { doc.destroy(); }
}

type Step = typeof runBatch;
type Verdict = 'revoked' | 'forbidden' | null;

export interface MoveRecoveryOptions {
  run?: Step;
  query?: (f: PendingFilter) => Promise<PendingMove[]>;
  judge?: (areaId: string, actor: BatchRequest['actor']) => Promise<Verdict>;
  /** 원본 문서(적재한 상태의 복제)와 그 시스템 코드 — 영역 · 판이 없으면 null */
  readDoc?: (areaId: string, ver: number) => Promise<{ doc: Y.Doc; systemCode: string } | null>;
  committed?: (p: PendingMove) => Promise<RecoverOutcome>;
  now?: () => number;
  /** (TP6301-03) 이동 키별 DB 잠금 — 없으면(null) 프로세스 안 차례만(시험용) */
  locks?: MoveLocks | null;
  /** 이동(begin)이 잠금을 기다리는 기한 — 기본 묶음 기한(cfg.batchTimeoutMs) */
  lockWaitMs?: number;
  /** (TP6301-01) 열린 문서의 내구 순번 뒤 갱신(DB) — 기본 updatesAfter */
  readUpdates?: (areaId: string, ver: number, afterSeq: number) => Promise<Array<{ update: Uint8Array; seq: number }>>;
}

/** (TP6301-03) 같은 이동 키를 다른 곳(인스턴스)이 처리 중 — 잠금을 기한 안에 잡지 못함 · 잠금 조회 실패 */
export class MoveBusyError extends Error {}

export type SweepResult = { found: number; recovered: number; failed: number };

export class MoveRecovery implements MoveRecoveryPort {
  private readonly run: Step;
  private readonly query: (f: PendingFilter) => Promise<PendingMove[]>;
  private readonly judgeFn: (areaId: string, actor: BatchRequest['actor']) => Promise<Verdict>;
  private readonly readDoc: (areaId: string, ver: number) => Promise<{ doc: Y.Doc; systemCode: string } | null>;
  private readonly committed: (p: PendingMove) => Promise<RecoverOutcome>;
  private readonly locks: MoveLocks | null;
  private readonly lockWaitMs: number;
  private readonly readUpdates: (areaId: string, ver: number, afterSeq: number) => Promise<Array<{ update: Uint8Array; seq: number }>>;
  private readonly busy = new Map<string, Promise<void>>();
  private readonly failures = new Map<string, RpcReply>();
  private readonly inflight = new Map<string, Promise<RecoverOutcome>>();
  private sweeping: Promise<SweepResult> | null = null;
  private syncing: Promise<{ held: number; released: number }> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private syncTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly deps: BatchDeps, o: MoveRecoveryOptions = {}) {
    this.run = o.run ?? runBatch;
    this.locks = o.locks ?? null;
    this.lockWaitMs = o.lockWaitMs ?? deps.cfg?.batchTimeoutMs ?? 0;
    this.readUpdates = o.readUpdates ?? ((areaId, ver, afterSeq) => updatesAfter(deps.store.db, areaId, ver, afterSeq));
    this.query = o.query ?? (async (f) => rowsOf<PendingRow>(await deps.store.db.execute(pendingMovesSql(f))).map(pendingOf));
    this.judgeFn = o.judge ?? ((areaId, actor) => judgeMoveActorDb(deps.store.db as unknown as DbTx, areaId, actor));
    this.readDoc = o.readDoc ?? (async (areaId, ver) => {
      const t = await deps.store.readTarget(areaId, ver);
      if (!t) return null;
      const name = docName(areaId, ver);
      const conn = await deps.openDoc(name, { areaId, ver, ...t } as Ctx);
      try {
        const ctl = deps.ctls.get(name);
        if (!ctl || ctl.dead) return null;
        const end = await ctl.batchBegin(Date.now() + deps.cfg.batchTimeoutMs, deps.signal);
        try {
          // 빼기 커밋 뒤 메모리 반영 전에 실패했을 수 있다. 쓰기 문 안에서 내구 순번까지 재생한다.
          for (const u of await updatesAfter(deps.store.db, areaId, ver, ctl.lastSeq)) ctl.applyServer(u.update, u.seq);
          const doc = new Y.Doc();
          Y.applyUpdate(doc, ctl.encodeState());
          return { doc, systemCode: t.systemCode };
        } finally { end(); }
      } finally { void conn.disconnect().catch(() => undefined); }
    });
    this.committed = o.committed ?? (async (p) => {
      const revertKey = moveRequestKey('move_revert', p.moveKey);
      const [row] = rowsOf<{ request_key: string }>(await deps.store.db.execute(sql`select b.request_key
        from model.change_batches b join model.ydoc_updates u on (u.area_id, u.ver, u.batch_id, u.seq) = (b.area_id, b.ver, b.id, b.seq_to)
        where b.kind = 'move' and ((b.request_key = ${revertKey} and b.area_id = ${p.areaId} and b.ver = ${p.ver})
        or b.request_key = ${moveRequestKey('move_in', p.moveKey)})`));
      return !row ? 'failed' : row.request_key === revertKey ? 'recovered' : 'resolved';
    });
  }

  async begin(moveKey: string): Promise<MoveTurn> {
    const previous = this.busy.get(moveKey);
    let release!: () => void;
    const turn = new Promise<void>((resolve) => { release = resolve; });
    this.busy.set(moveKey, turn);
    await previous;
    // 주기 처리·문서 열기가 먼저 시작한 복구도 커밋 결과를 조회하기 전에 기다린다.
    await this.inflight.get(moveKey)?.catch(() => undefined);
    const done = () => {
      if (this.busy.get(moveKey) === turn) this.busy.delete(moveKey);
      release();
    };
    // (TP6301-03) 다른 인스턴스가 같은 이동 · 복구를 하는 중이면 끝날 때까지(묶음 기한) 기다린다 — 끝까지 쥐어 다른 인스턴스의 복구가 되돌리지 못하게
    let lease: MoveLease | null = null;
    if (this.locks) {
      try {
        lease = await this.locks.acquire(moveKey, this.lockWaitMs);
      } catch (e) {
        done();
        throw new MoveBusyError(`이동 잠금 조회 실패 — ${(e as Error).message}`);
      }
      if (!lease) { done(); throw new MoveBusyError('다른 곳에서 같은 이동을 처리 중'); }
    }
    return Object.assign(() => {
      if (lease) void lease();
      done();
    }, { write: this.writeFor(moveKey, lease) });
  }

  /** 같은 키를 다른 실행이 다시 잡아도 이 실행은 처음 잡은 연결과 잠금만 쓴다. */
  private writeFor(moveKey: string, lease: MoveLease | null): MoveWrite | undefined {
    if (!lease) return;
    return {
      leaseDb: lease.db,
      leaseGuard: async (tx) => {
        if (lease.lost?.() || (lease.held && !(await lease.held(tx)))) {
          this.deps.log(`[collab] 이동 ${moveKey} — 이동 잠금을 잃음 · 커밋하지 않음`);
          throw new BatchError('unavailable', {}, '이동 잠금을 잃음 — 잠시 뒤 다시 시도');
        }
      },
    };
  }

  active(moveKey: string): boolean { return this.busy.has(moveKey); }

  async pending(moveKey: string): Promise<PendingMove | null> {
    let [p] = await this.query({ moveKey, agedMs: this.deps.cfg.moveRecoverAgeMs });
    if (!p) {
      const [row] = rowsOf<PendingRow & { revert_id: string }>(await this.deps.store.db.execute(sql`select o.id, o.area_id, o.ver, o.by, o.file_hash, o.request_key, o.at, r.id as revert_id
        from model.change_batches o join model.change_batches r on (r.area_id, r.ver) = (o.area_id, o.ver)
        join model.ydoc_updates u on (u.area_id, u.ver, u.batch_id, u.seq) = (r.area_id, r.ver, r.id, r.seq_to)
        where o.kind = 'move' and r.kind = 'move' and o.request_key = ${moveRequestKey('move_out', moveKey)} and r.request_key = ${moveRequestKey('move_revert', moveKey)}`));
      if (row) p = { ...pendingOf(row), revertBatchId: row.revert_id };
    }
    if (!p) return null;
    const failure = this.failures.get(moveKey);
    if (failure) return { ...p, failure };
    // 실패 응답은 프로세스가 재시작돼도 같은 빼기 묶음의 감사 행에서 복원한다.
    const [row] = rowsOf<{ failure: RpcReply }>(await this.deps.store.db.execute(sql`select case when result = 'failed' then after else after->'moveFailure' end as failure from audit.events
      where actor_id = ${p.by} and at >= ${p.at.toISOString()} and (
        (result = 'failed' and act = ${FAILURE_ACT} and target = ${p.outBatchId})
        or (result = 'ok' and after->>'changeBatchId' = ${p.revertBatchId ?? null} and after ? 'moveFailure'))
      order by at limit 1`));
    return row ? { ...p, failure: row.failure } : p;
  }

  async rememberFailure(key: string, outBatchId: string, actor: BatchRequest['actor'], failure: RpcReply): Promise<void> {
    try {
      await this.deps.store.db.transaction((tx) => insertAudit(tx, {
        actor, act: FAILURE_ACT, target: outBatchId, result: 'failed', after: { status: failure.status, body: failure.body } as AuditRowInput['after'],
      }));
    } catch (e) {
      this.failures.set(key, failure);
      this.deps.log(`[collab] 이동 ${key} 실패 응답 기록 불가 — ${(e as Error).message}`);
    }
  }

  judge(areaId: string, actor: BatchRequest['actor']): Promise<Verdict> { return this.judgeFn(areaId, actor); }

  keep(moveKey: string): void { this.deps.moveHolds?.keep(moveKey); }

  /**
   * (F-1609 · F-1616) 미완료 이동을 되돌리지 않고 열린 원본 문서에 막기만 건다(기한 없이 — DB 대조 syncHolds · 복구 커밋으로 풀림).
   * 막을 키는 이 프로세스의 원본 문서 메모리에서 빼기 묶음(grp)으로 찾는다 — 문서가 열려 있지 않으면 걸지 않는다.
   * (TP6301-01) 다른 인스턴스가 빼기를 커밋하기 전에 연 문서라 메모리에 빼기 묶음이 없으면, 쓰기 차례 안에서 DB 내구 갱신(빼기 포함)까지 재생해 맞춘 뒤 다시 찾는다.
   * 그래도 없거나 맞추기가 실패하면 걸지 않는다(다음 대조에서 다시). 걸었으면 true
   */
  async hold(p: PendingMove): Promise<boolean> {
    const holds = this.deps.moveHolds;
    if (!holds) return false;
    if (holds.has(p.moveKey)) { holds.keep(p.moveKey); return false; }
    const name = docName(p.areaId, p.ver);
    const ctl = this.deps.ctls.get(name);
    if (!ctl || ctl.dead) return false;
    let out = outIn(ctl, p.outBatchId);
    if (!out) {
      try {
        const end = await ctl.batchBegin(Date.now() + this.deps.cfg.batchTimeoutMs, this.deps.signal);
        try {
          for (const u of await this.readUpdates(p.areaId, p.ver, ctl.lastSeq)) ctl.applyServer(u.update, u.seq);
        } finally { end(); }
      } catch (e) {
        this.deps.log(`[collab] 이동 ${p.moveKey} 막기 — 원본 문서를 DB와 맞추지 못함(${(e as Error).message}) · 다음 대조에서 다시`);
        return false;
      }
      if (ctl.dead) return false;
      out = outIn(ctl, p.outBatchId);
    }
    if (!out) return false;
    if (holds.has(p.moveKey)) { holds.keep(p.moveKey); return false; }
    notifyMoveHold(this.deps, holds.hold(p.moveKey, [{ name, entity: out.entity, keys: out.keys }]));
    holds.keep(p.moveKey);
    return true;
  }

  /** (TP6301-02) 조건에 맞는 미완료 이동 전부 — PENDING_PAGE건씩 다음 쪽까지(빼기 묶음 id 순) */
  private async queryAll(f: PendingFilter): Promise<PendingMove[]> {
    const all: PendingMove[] = [];
    let afterId: string | null = null;
    for (;;) {
      const page = await this.query({ ...f, afterId });
      all.push(...page);
      if (page.length < PENDING_PAGE) return all;
      afterId = page[page.length - 1]!.outBatchId;
    }
  }

  /**
   * (F-1609 · F-1617) 이동 막기를 DB 미완료 기록(빼기 행만 있는 이동)과 맞춘다 — 막기는 프로세스 메모리라 재시작 · 여러 인스턴스에서 어긋난다.
   * ① 이 프로세스의 막기 가운데 처리 중(begin · 복구)이 아닌 것은 DB에서 미완료가 아니면(다른 인스턴스가 넣기 · 되돌리기를 커밋 · 원본 판이 편집을 떠남) 푼다.
   * ② 열린 문서를 원본으로 하는 미완료 이동(다른 인스턴스가 처리 중 · 재시작 전에 남음)은 막기를 건다 — 되돌리지는 않는다(복구는 나이가 찬 뒤 sweep).
   * 대상 쪽 막기는 다른 인스턴스 이동에는 걸지 않는다(대상 키가 DB에 없음) — 그사이 대상 편집은 넣기의 동료 편집 보호 · 참조 검사가 거르고 실패면 원본을 되돌린다.
   * 겹쳐 부르면 진행 중인 것의 결과. 조회 실패는 0건(막기 그대로).
   */
  syncHolds(): Promise<{ held: number; released: number }> {
    if (this.syncing) return this.syncing;
    const job = this.doSync().catch((e: unknown) => {
      this.deps.log(`[collab] 이동 막기 DB 대조 실패 — ${(e as Error).message}`);
      return { held: 0, released: 0 };
    }).finally(() => { this.syncing = null; });
    this.syncing = job;
    return job;
  }

  private busyKey(k: string): boolean { return this.active(k) || this.inflight.has(k); }

  private async doSync(): Promise<{ held: number; released: number }> {
    const holds = this.deps.moveHolds;
    const res = { held: 0, released: 0 };
    if (!holds) return res;
    // T-P6-303 영역 작업본 막기(area:<요청 키>)는 이동 기록과 맞추지 않는다 — 그 묶음 커밋 · api 해제 · 기한이 푼다
    const mine = holds.keys().filter((k) => !k.startsWith('area:') && !this.busyKey(k));
    if (mine.length > 0) {
      const still = new Set((await this.queryAll({ moveKeys: mine })).map((p) => p.moveKey));
      for (const k of mine) {
        if (still.has(k) || this.busyKey(k) || !holds.has(k)) continue;
        this.release(k);
        res.released++;
      }
    }
    const docs = [...this.deps.ctls.values()].filter((c) => !c.dead).map((c) => ({ areaId: c.areaId, ver: c.ver }));
    if (docs.length > 0) {
      for (const p of await this.queryAll({ docs })) {
        if (holds.has(p.moveKey) || this.busyKey(p.moveKey)) continue;
        if (await this.hold(p)) res.held++;
      }
    }
    return res;
  }

  /** 시스템 복구를 이어서 한다 — 같은 이동 키는 하나만 돈다 */
  recover(p: PendingMove, write?: MoveWrite): Promise<RecoverOutcome> {
    const cur = this.inflight.get(p.moveKey);
    if (cur) return cur;
    const job = this.doRecover(p, write).finally(() => this.inflight.delete(p.moveKey));
    this.inflight.set(p.moveKey, job);
    return job;
  }

  private release(moveKey: string): void {
    this.failures.delete(moveKey);
    if (this.deps.moveHolds) notifyMoveHold(this.deps, this.deps.moveHolds.release(moveKey));
  }

  private async doRecover(p: PendingMove, write?: MoveWrite): Promise<RecoverOutcome> {
    const tag = `[collab] 이동 ${p.moveKey} 복구`;
    this.keep(p.moveKey);
    let src: { doc: Y.Doc; systemCode: string } | null;
    try {
      src = await this.readDoc(p.areaId, p.ver);
    } catch (e) {
      this.deps.log(`${tag} — 원본 문서를 읽지 못함(${(e as Error).message}) · 다음에 이어서`);
      return 'failed';
    }
    if (!src) { this.deps.log(`${tag} — 원본 영역 · 판이 없음`); return 'failed'; }
    const out = movedOutOf(src.doc, p.outBatchId);
    src.doc.destroy();
    if (!out) {
      return this.finishIfCommitted(p);
    }
    // 복구가 끝나기 전에는 막기를 풀지 않는다(재시작 뒤라 막기가 없으면 원본에 새로 건다)
    const holds = this.deps.moveHolds;
    if (holds) {
      if (!holds.has(p.moveKey)) notifyMoveHold(this.deps, holds.hold(p.moveKey, [{ name: docName(p.areaId, p.ver), entity: out.entity, keys: out.keys }]));
      holds.keep(p.moveKey);
    }
    const payload: MoveRevertPayload = { moveKey: p.moveKey, entityId: out.entity, outBatchId: p.outBatchId };
    const req: BatchRequest<MoveRevertPayload> = {
      kind: 'move_revert', requestKey: moveRequestKey('move_revert', p.moveKey), baseSeq: 0, expect: { importBatchId: null, importBatchRev: null },
      actor: { id: p.by, name: p.byName ?? p.by, sessRev: 0 }, origin: { ip: null, ua: null, requestId: null },
      audit: {
        act: '엔터티 영역 이동 복구', kind: 'work', target: out.name, why: '미완료 영역 이동의 원본 되돌리기(collab 시스템 복구 — 이어서 처리)', sysCode: src.systemCode,
        before: null, after: { side: 'source', step: 'revert', recovery: true, moveKey: p.moveKey, moveFailure: p.failure ?? this.failures.get(p.moveKey) },
      },
      payload,
    };
    let rv: RpcReply = { status: BATCH_HTTP.unavailable, body: { code: 'unavailable' } };
    for (let i = 0; i < REVERT_TRIES; i++) {
      try {
        rv = await this.run({ ...this.deps, ...write }, p.areaId, p.ver, req, null);
      } catch (e) {
        rv = { status: BATCH_HTTP.unavailable, body: { code: 'unavailable', message: (e as Error).message } };
      }
      if (rv.status !== BATCH_HTTP.unavailable) break;
    }
    if (rv.status === 200 || rv.status === BATCH_HTTP.stale) return this.finishIfCommitted(p);
    this.deps.log(`${tag} — 실패(${rv.status}) · 막기 유지 · 다음에 이어서`);
    return 'failed';
  }

  private async finishIfCommitted(p: PendingMove): Promise<RecoverOutcome> {
    const outcome = await this.committed(p).catch(() => 'failed' as const);
    if (outcome !== 'failed') this.release(p.moveKey);
    return outcome;
  }

  private async recoverAll(rows: readonly PendingMove[]): Promise<SweepResult> {
    const res: SweepResult = { found: rows.length, recovered: 0, failed: 0 };
    for (const p of rows) {
      if (this.deps.isShuttingDown?.()) break;
      if (this.active(p.moveKey)) continue;
      // (F-1616) 나이가 덜 찬 것은 다른 인스턴스가 처리 중일 수 있다 — 막기만(복구는 나이가 찬 뒤 sweep)
      if (p.aged === false) { await this.hold(p); continue; }
      // (TP6301-03) 나이가 찼어도 다른 인스턴스가 그 이동을 실행 중(이동 키 잠금)이면 되돌리지 않고 막기만 — 잠금은 기다리지 않고 한 번만
      let lease: MoveLease | null = null;
      if (this.locks) {
        try {
          lease = await this.locks.acquire(p.moveKey, 0);
        } catch (e) {
          this.deps.log(`[collab] 이동 ${p.moveKey} 복구 — 잠금 조회 실패(${(e as Error).message}) · 막기 유지 · 다음에 이어서`);
          this.keep(p.moveKey);
          await this.hold(p);
          res.failed++;
          continue;
        }
        if (!lease) { await this.hold(p); continue; }
      }
      try {
        const r = await this.recover(p, this.writeFor(p.moveKey, lease));
        if (r === 'recovered') res.recovered++;
        else if (r === 'failed') res.failed++;
      } finally {
        await lease?.();
      }
    }
    return res;
  }

  /** 주기 처리 — 빼기 뒤 ageMs(기본 COLLAB_MOVE_RECOVER_AGE_MS)가 지난 미완료 복구. 겹쳐 부르면 진행 중인 것의 결과 */
  sweep(ageMs: number = this.deps.cfg.moveRecoverAgeMs): Promise<SweepResult> {
    if (this.sweeping) return this.sweeping;
    const job = (async () => {
      try {
        return await this.recoverAll(await this.query({ olderThanMs: ageMs }));
      } catch (e) {
        this.deps.log(`[collab] 이동 복구 주기 처리 실패 — ${(e as Error).message}`);
        return { found: 0, recovered: 0, failed: 0 };
      }
    })().finally(() => { this.sweeping = null; });
    this.sweeping = job;
    return job;
  }

  /**
   * 원본 문서를 적재할 때 — 그 영역 · 판의 미완료 복구(이 프로세스가 처리 중인 이동 제외)를 막고 이어서 처리.
   * (F-1616) 빼기 뒤 나이(COLLAB_MOVE_RECOVER_AGE_MS — DB 시계)가 덜 찬 것은 막기만 건다: 다른 인스턴스가 넣기 · 되돌리기를 하는 중일 수 있다.
   */
  async onOpen(areaId: string, ver: number): Promise<SweepResult> {
    try {
      return await this.recoverAll(await this.query({ areaId, ver, agedMs: this.deps.cfg.moveRecoverAgeMs }));
    } catch (e) {
      this.deps.log(`[collab] 이동 복구(문서 열기 ${docName(areaId, ver)}) 실패 — ${(e as Error).message}`);
      return { found: 0, recovered: 0, failed: 0 };
    }
  }

  /** 시작 때 한 번 + intervalMs마다. syncMs가 있으면 그 주기로 막기 DB 대조(F-1609 · F-1617) */
  start(intervalMs: number, syncMs?: number): void {
    if (this.timer) return;
    void this.sweep();
    this.timer = setInterval(() => { void this.sweep(); }, intervalMs);
    this.timer.unref?.();
    if (syncMs !== undefined) {
      this.syncTimer = setInterval(() => { void this.syncHolds(); }, syncMs);
      this.syncTimer.unref?.();
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.timer = null;
    this.syncTimer = null;
  }
}
