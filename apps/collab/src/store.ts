// 모델 저장 표 읽기 · 쓰기(§13.1 ‘작업본 시점 · 되돌리기’). 넣기는 덧붙이기만(앱 계정에 UPDATE · DELETE 없음 — 0007).
// 갱신 · 항목 변경 · (있으면) 체크포인트를 한 트랜잭션으로 넣는다 — 커밋 뒤에만 저장 ACK.
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { appendYdocUpdates, insertAudit, latestCheckpoint, schema, updatesAfter, type Db, type DbTx, type YdocCheckpoint, type YdocUpdate } from '@neodb/db';
import { MODEL_VERSION_STATE_CHANNEL, encodeModelVersionStateNotice, type CheckpointStats, type ModelCheckpointKind } from '@neodb/domain';
import type { DocTarget } from './access.js';

/** 버전 행 + 고정 칸(0009) */
export interface VersionRow {
  systemCode: string; state: DocTarget['state'];
  frozenSeq: number | null; frozenHash: string | null; frozenAt: Date | null; frozenBy: string | null; freezeKey: string | null; freezeExpiresAt: Date | null;
}
/** 만료 정리 후보 */
export interface ExpiredFreeze { areaId: string; ver: number; key: string; seq: number; by: string; systemCode: string }

/** 한 갱신 행 — keys = 그 갱신이 바꾼 항목의 안정 id(item_changes) */
export interface UpdateRow { seq: number; userId: string | null; batchId: string | null; update: Uint8Array; keys: readonly string[] }
/** stats(0015 · T-P2-406kc) = 그 상태의 엔터티 · 속성 · 관계 수(model-doc checkpointStats — 목록에 보이는 시점만 채우고 periodic은 null) */
export interface CheckpointRow { seq: number; kind: ModelCheckpointKind; label: string | null; by: string | null; state: Uint8Array; schemaVer: number; stats?: CheckpointStats | null }

/** 문장 취소(57014 query_canceled — statement_timeout · lock 기다림 취소). drizzle이 감싼 cause도 본다 */
export function statementCanceled(err: unknown): boolean {
  for (const e of [err, (err as { cause?: unknown } | null | undefined)?.cause]) {
    if (e && typeof e === 'object' && (e as { code?: string }).code === '57014') return true;
  }
  return false;
}

/** item_changes 한 문장에 넣는 최대 행(매개변수 6개 × 5,000 < 65,535) */
export const ITEM_CHUNK = 5_000;

/**
 * 첫 저장 = 작업 중(T-P2-G6F39 · D-091 덧붙임 5 — 목업 model.html 416 saveData 끝 workTouch → app.js 719, @neodb/rules workTouch와 같은 판정).
 * 작성 상태 기록이 없을 때만 doing · rev 1 · 시작일(이 트랜잭션 시각)을 만든다. 이미 있으면(작업 중 · 작업 완료) 건드리지 않는다.
 * 목업 workSet과 같이 작업 버전(edit)이고 보관(off) · 삭제되지 않은 영역만(canSetWork). 감사는 남기지 않는다 — 사람이 표시한 것이 아니라 저장에 딸린 기록이다
 * (PUT …/work의 ‘작업 완료 풀기’로 남기면 감사가 틀린다). 동시 저장 두 번이어도 조건(work_st is null)을 잠금 뒤 다시 보므로 기록 하나.
 */
export async function touchWork(tx: DbTx, areaId: string, ver: number): Promise<boolean> {
  const r = await tx.execute(sql`update model.model_versions v set work_st = 'doing', work_rev = 1, work_start_at = now()
    from catalog.areas a
    where v.area_id = ${areaId} and v.ver = ${ver} and v.work_st is null and v.state = 'edit'
      and a.id = v.area_id and a.deleted_at is null and a.off = false`);
  return (r.rowCount ?? 0) > 0;
}

export class Store {
  constructor(readonly db: Db, readonly pool: Pool) {}

  /** 살아 있는 영역 + 그 버전 행(없거나 지운 영역 · 없는 버전이면 null) */
  async readTarget(areaId: string, ver: number): Promise<DocTarget | null> {
    const r = await this.pool.query(
      `select a.system_code, v.state from catalog.areas a join model.model_versions v on v.area_id = a.id
        where a.id = $1 and v.ver = $2 and a.deleted_at is null`,
      [areaId, ver],
    );
    const row = r.rows[0] as { system_code: string; state: DocTarget['state'] } | undefined;
    return row ? { systemCode: row.system_code, state: row.state } : null;
  }

  /** 버전 행 + 고정 칸(T-P2-602c — 알림을 받으면 · 고정 요청 · 적재 때 다시 읽는다). 없거나 지운 영역이면 null */
  async readVersion(areaId: string, ver: number): Promise<VersionRow | null> {
    const r = await this.pool.query(
      `select a.system_code, v.state, v.frozen_seq, v.frozen_hash, v.frozen_at, v.frozen_by, v.freeze_key, v.freeze_expires_at
         from catalog.areas a join model.model_versions v on v.area_id = a.id where a.id = $1 and v.ver = $2 and a.deleted_at is null`,
      [areaId, ver],
    );
    const x = r.rows[0] as Record<string, unknown> | undefined;
    if (!x) return null;
    return {
      systemCode: x.system_code as string, state: x.state as DocTarget['state'],
      frozenSeq: x.frozen_seq === null ? null : Number(x.frozen_seq), frozenHash: x.frozen_hash as string | null,
      frozenAt: x.frozen_at as Date | null, frozenBy: x.frozen_by as string | null, freezeKey: x.freeze_key as string | null,
      freezeExpiresAt: x.freeze_expires_at as Date | null,
    };
  }

  /**
   * 새 작업 버전의 시작 본문(T-P2-602c 할 일 6) — 그 버전이 edit이고 base_ver(없으면 직전 확정 버전)가 확정이면 그 스냅샷 본문. 아니면 null(첫 버전 · 이전 판).
   */
  async baseSnapshot(areaId: string, ver: number): Promise<Record<string, unknown> | null> {
    const r = await this.pool.query(
      `select s.body from model.model_versions v
         join model.model_versions b on b.area_id = v.area_id and b.state = 'confirmed'
          and b.ver = coalesce(v.base_ver, (select max(p.ver) from model.model_versions p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
         join model.snapshots s on s.id = b.snapshot_id
        where v.area_id = $1 and v.ver = $2 and v.state = 'edit'`,
      [areaId, ver],
    );
    return (r.rows[0]?.body as Record<string, unknown> | undefined) ?? null;
  }

  /** 만료된 고정(state edit · freeze_expires_at < now()) — 정리 후보 */
  async expiredFreezes(): Promise<ExpiredFreeze[]> {
    const r = await this.pool.query(
      `select v.area_id, v.ver, v.freeze_key, v.frozen_seq, v.frozen_by, a.system_code from model.model_versions v join catalog.areas a on a.id = v.area_id
        where v.state = 'edit' and v.freeze_expires_at < now() order by v.area_id, v.ver`,
    );
    return r.rows.map((x: Record<string, unknown>) => ({
      areaId: x.area_id as string, ver: Number(x.ver), key: x.freeze_key as string, seq: Number(x.frozen_seq), by: x.frozen_by as string, systemCode: x.system_code as string,
    }));
  }

  /**
   * 만료 고정 해제(D-040 ③) — 같은 freeze_key이고 아직 만료 · edit일 때만 고정 칸을 비우는 조건부 UPDATE + 감사 ‘고정 만료 해제’ + NOTIFY expired를 한 트랜잭션으로.
   * 여러 collab이 동시에 돌아도 행 잠금 뒤 조건을 다시 보므로 한 번만 바뀐다 — 바꿨으면 참.
   */
  async releaseExpired(f: ExpiredFreeze): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const r = await tx.execute(sql`update model.model_versions set frozen_seq = null, frozen_hash = null, frozen_at = null, frozen_by = null,
          freeze_key = null, freeze_expires_at = null, rev = rev + 1, updated_at = now()
        where area_id = ${f.areaId}::uuid and ver = ${f.ver} and state = 'edit' and freeze_key = ${f.key} and freeze_expires_at < now()
        returning ver`);
      if (r.rows.length === 0) return false;
      await insertAudit(tx, {
        act: '고정 만료 해제', kind: 'work', result: 'ok', actor: null, sysCode: f.systemCode, target: `${f.areaId}:${f.ver}`,
        why: '확정 신청 고정이 만료될 때까지 커밋되지 않음(D-040 ③)', before: { frozenSeq: f.seq, frozenBy: f.by, freezeKey: f.key }, after: null,
      });
      const payload = encodeModelVersionStateNotice({ areaId: f.areaId, ver: f.ver, event: 'expired', state: 'edit', seq: f.seq, hash: null, docId: null, at: new Date().toISOString() });
      await tx.execute(sql`select pg_notify(${MODEL_VERSION_STATE_CHANNEL}, ${payload})`);
      return true;
    });
  }

  /** 서버 묶음이 커밋됐는가(TP2403b-01 — 커밋 결과 불명 확인) — 그 묶음의 change_batches 행이 있으면 참 */
  async batchCommitted(changeBatchId: string): Promise<boolean> {
    const r = await this.pool.query(`select 1 from model.change_batches where id = $1`, [changeBatchId]);
    return r.rows.length > 0;
  }

  /**
   * 마지막 체크포인트 + 그 뒤 갱신(한 읽기 트랜잭션 — 같은 스냅샷). F-495: timeoutMs가 있으면 풀 공통 statement_timeout 대신
   * 시도마다 min(남은 기한, attemptMs)를 SET LOCAL로 두고, 문장 취소(57014 — 긴 표 잠금 등)면 기한이 남는 동안 다시 시도한다. 기한을 넘기면 던진다.
   */
  async load(areaId: string, ver: number, o: { timeoutMs?: number; attemptMs?: number; now?: () => number } = {}): Promise<{ cp: YdocCheckpoint | null; ups: YdocUpdate[] }> {
    const read = async (q: Db | DbTx) => {
      const cp = await latestCheckpoint(q, areaId, ver);
      const ups = await updatesAfter(q, areaId, ver, cp?.seq ?? 0);
      return { cp, ups };
    };
    if (o.timeoutMs === undefined) return read(this.db);
    const now = o.now ?? Date.now;
    const until = now() + o.timeoutMs;
    let tries = 0;
    for (;;) {
      const left = until - now();
      if (left <= 0) throw new Error(`적재가 ${o.timeoutMs}ms 안에 끝나지 않음(시도 ${tries}번 — 문장 취소)`);
      const per = Math.max(1, Math.min(left, o.attemptMs ?? left));
      tries++;
      try {
        return await this.db.transaction(async (tx) => {
          await tx.execute(sql.raw(`set local statement_timeout = ${per}`));
          return read(tx);
        });
      } catch (e) {
        if (!statementCanceled(e)) throw e;
      }
    }
  }

  /** 갱신 여러 행 + 항목 변경 + (있으면) 체크포인트를 한 트랜잭션으로. 같은 순번이 이미 있으면 예외(seqConflict로 가린다) */
  async saveBatch(areaId: string, ver: number, rows: readonly UpdateRow[], cp?: CheckpointRow): Promise<void> {
    await this.db.transaction(async (tx) => {
      // 버전 행 잠금을 가장 먼저 잡는다(기록이 없을 때만 — 있으면 맞는 행이 없어 잠그지 않는다). 묶음 트랜잭션(batch/tx FOR SHARE)과 순서가 뒤집히지 않게
      await touchWork(tx, areaId, ver);
      await appendYdocUpdates(tx, rows.map((r) => ({ areaId, ver, seq: r.seq, userId: r.userId, batchId: r.batchId, update: Buffer.from(r.update) })));
      const items = rows.flatMap((r) => [...new Set(r.keys)].map((itemKey) => ({ areaId, ver, itemKey, seq: r.seq, userId: r.userId, batchId: r.batchId })));
      for (let i = 0; i < items.length; i += ITEM_CHUNK) await tx.insert(schema.itemChanges).values(items.slice(i, i + ITEM_CHUNK));
      if (cp) await tx.insert(schema.ydocCheckpoints).values(this.cpValues(areaId, ver, cp)).onConflictDoNothing();
    });
  }

  /** 체크포인트 하나 — 같은 (순번, 종류)가 이미 있으면 아무것도 안 함 */
  async insertCheckpoint(areaId: string, ver: number, cp: CheckpointRow): Promise<void> {
    await this.db.insert(schema.ydocCheckpoints).values(this.cpValues(areaId, ver, cp)).onConflictDoNothing();
  }

  private cpValues(areaId: string, ver: number, cp: CheckpointRow) {
    return { areaId, ver, seq: cp.seq, kind: cp.kind, label: cp.label, by: cp.by, state: Buffer.from(cp.state), schemaVer: cp.schemaVer, stats: cp.stats ?? null };
  }

  /** 순번 구간의 갱신(오름차순) — 커밋 결과가 불명확할 때 다시 읽어 확인한다 */
  async readUpdates(areaId: string, ver: number, from: number, to: number): Promise<{ seq: number; update: Buffer }[]> {
    const r = await this.pool.query(
      `select seq, update from model.ydoc_updates where area_id = $1 and ver = $2 and seq between $3 and $4 order by seq`, [areaId, ver, from, to]);
    return r.rows.map((x: { seq: string; update: Buffer }) => ({ seq: Number(x.seq), update: x.update }));
  }

  /** 세션 행 가운데 아직 있는 것(로그아웃 · 토큰 교체 · 만료 청소로 지워진 것은 빠진다) — 읽기만 */
  async liveSessions(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const r = await this.pool.query(`select id from iam.sessions where id = any($1::text[])`, [ids]);
    return new Set(r.rows.map((x: { id: string }) => x.id));
  }

  /** 그 버전의 마지막 daily_first 시각(없으면 null) */
  async lastDailyFirst(areaId: string, ver: number): Promise<Date | null> {
    const r = await this.pool.query(`select max(at) as at from model.ydoc_checkpoints where area_id = $1 and ver = $2 and kind = 'daily_first'`, [areaId, ver]);
    return (r.rows[0]?.at as Date | null) ?? null;
  }

  /**
   * 묶음 행이 이 문서(영역 · 버전)의 것인가 — F-379 보완(외래 키가 id만 검사하므로 collab이 넣기 전에 확인). 없는 묶음도 거짓.
   * 403은 batch_id에 null만 쓴다 — 서버 쪽 묶음 경로(301 · 503)가 이 확인을 거쳐 넣는다.
   */
  async batchMatches(batchId: string, areaId: string, ver: number): Promise<boolean> {
    const r = await this.pool.query(`select area_id, ver from model.change_batches where id = $1`, [batchId]);
    const row = r.rows[0] as { area_id: string; ver: number } | undefined;
    return !!row && row.area_id === areaId && Number(row.ver) === ver;
  }

  /** DB 응답 확인(/healthz) */
  async ping(timeoutMs = 2_000): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        this.pool.query('select 1').then(() => true),
        new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); }),
      ]);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
