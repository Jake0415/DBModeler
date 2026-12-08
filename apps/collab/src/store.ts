// 모델 저장 표 읽기 · 쓰기(§13.1 ‘작업본 시점 · 되돌리기’). 넣기는 덧붙이기만(앱 계정에 UPDATE · DELETE 없음 — 0007).
// 갱신 · 항목 변경 · (있으면) 체크포인트를 한 트랜잭션으로 넣는다 — 커밋 뒤에만 저장 ACK.
import type { Pool } from 'pg';
import { appendYdocUpdates, latestCheckpoint, schema, updatesAfter, type Db, type YdocCheckpoint, type YdocUpdate } from '@neodb/db';
import type { ModelCheckpointKind } from '@neodb/domain';
import type { DocTarget } from './access.js';

/** 한 갱신 행 — keys = 그 갱신이 바꾼 항목의 안정 id(item_changes) */
export interface UpdateRow { seq: number; userId: string | null; batchId: string | null; update: Uint8Array; keys: readonly string[] }
export interface CheckpointRow { seq: number; kind: ModelCheckpointKind; label: string | null; by: string | null; state: Uint8Array; schemaVer: number }

/** item_changes 한 문장에 넣는 최대 행(매개변수 6개 × 5,000 < 65,535) */
const ITEM_CHUNK = 5_000;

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

  async load(areaId: string, ver: number): Promise<{ cp: YdocCheckpoint | null; ups: YdocUpdate[] }> {
    const cp = await latestCheckpoint(this.db, areaId, ver);
    const ups = await updatesAfter(this.db, areaId, ver, cp?.seq ?? 0);
    return { cp, ups };
  }

  /** 갱신 여러 행 + 항목 변경 + (있으면) 체크포인트를 한 트랜잭션으로. 같은 순번이 이미 있으면 예외(seqConflict로 가린다) */
  async saveBatch(areaId: string, ver: number, rows: readonly UpdateRow[], cp?: CheckpointRow): Promise<void> {
    await this.db.transaction(async (tx) => {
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
    return { areaId, ver, seq: cp.seq, kind: cp.kind, label: cp.label, by: cp.by, state: Buffer.from(cp.state), schemaVer: cp.schemaVer };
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
