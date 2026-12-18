// 모델 저장 표 읽기 · 쓰기(§13.1 ‘작업본 시점 · 되돌리기’). 넣기는 덧붙이기만(앱 계정에 UPDATE · DELETE 없음 — 0007).
// 갱신 · 항목 변경 · (있으면) 체크포인트를 한 트랜잭션으로 넣는다 — 커밋 뒤에만 저장 ACK.
import type { Pool } from 'pg';
import { sql } from 'drizzle-orm';
import { appendYdocUpdates, insertAudit, latestCheckpoint, schema, updatesAfter, type Db, type DbTx, type YdocCheckpoint, type YdocUpdate } from '@neodb/db';
import { MODEL_VERSION_STATE_CHANNEL, encodeModelVersionStateNotice, type CheckpointStats, type ModelCheckpointKind } from '@neodb/domain';
import type { DocTarget } from './access.js';
import { loadSessionById, type SessionRow, type UserRow } from './auth/session.js';
import { sourceEntity, type FoundSource, type RefWant } from './ref-source.js';
import { isDoing, touchWork } from './work.js';
import { secAuditInputs, type SecChange } from './sec-audit.js';
import { AreaClosedError } from './area-state.js';
import { TYPE_RULES_LOCK_KEY, TypeRetiredError, retiredOfKeys } from './type-guard.js';

/** 표에 있을 수 있는 축약만(logical_types_ab_ck ^[A-Z]{1,3}$) — 중복 없음 · 정렬 */
/**
 * F-1176 types.rules 공유 자문 잠금(api lockTypeRules = 같은 키 배타) 뒤 판정 키(typeUseKey)마다 중지 타입 축약(아니면 null).
 * 잠금 순서: 이 잠금이 그 트랜잭션의 첫 잠금이어야 한다(api와 같은 방향 — types.rules → 시스템 → 영역 → 버전 · TP6G7B-01). 저장(saveBatch)과 서버 묶음(batch/tx)이 쓴다
 */
export async function lockTypeKeys(tx: DbTx, keys: readonly string[]): Promise<Map<string, string | null>> {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext(${TYPE_RULES_LOCK_KEY}))`);
  const rows = (await tx.execute(sql`select ab, status from types.logical_types`)).rows as Array<{ ab: string; status: string }>;
  return retiredOfKeys(keys, rows);
}
/** 판정 결과의 중지 타입 축약(중복 없음 · 정렬) */
export const retiredAbs = (m: ReadonlyMap<string, string | null>): string[] => [...new Set([...m.values()].filter((x): x is string => x !== null))].sort();

/** 버전 행 + 고정 칸(0009) */
/** 열기 대상 — deleted = 삭제(30일 보관) 영역(held로 읽었을 때만 참일 수 있다 · T-P6-405) */
export type HeldTarget = DocTarget & { deleted: boolean; off: boolean };
/**
 * 영역 행의 정리 상태(T-P6-407 · D-194) — off = 사용 중지(삭제도 off), deleted = 삭제(30일 보관). 둘 다 조회 전용.
 * off에는 그 영역 시스템의 사용 중지 · 삭제도 담는다(T-P6-408 · D-195 — 시스템이 꺼지면 영역 문서도 조회 전용)
 */
export interface AreaState { off: boolean; deleted: boolean }
/** 영역(a) + 시스템(s) 행에서 off 칸(D-195) — 영역 사용 중지 또는 시스템 사용 중지 · 삭제 */
const OFF_COL = `(a.off_at is not null or s.off or s.deleted_at is not null) as off`;
const SYS_JOIN = `join catalog.systems s on s.code = a.system_code`;
export interface VersionRow {
  /** 삭제(30일 보관) 영역 — held로 읽었을 때만 참일 수 있다(T-P6-405) */
  deleted?: boolean;
  /** 사용 중지 영역(T-P6-407 · D-194 ① — 조회 전용) */
  off?: boolean;
  systemCode: string; state: DocTarget['state'];
  frozenSeq: number | null; frozenHash: string | null; frozenAt: Date | null; frozenBy: string | null; freezeKey: string | null; freezeExpiresAt: Date | null;
}
/** 만료 정리 후보 */
export interface ExpiredFreeze { areaId: string; ver: number; key: string; seq: number; by: string; systemCode: string }

/** 한 갱신 행 — keys = 그 갱신이 바꾼 항목의 안정 id(item_changes) */
/** types = F-1176 사람의 갱신이 새로 쓴 논리 타입 축약 — 있으면 저장 트랜잭션이 types.rules 공유 자문 잠금 뒤 중지 여부를 다시 본다 */
export interface UpdateRow { seq: number; userId: string | null; batchId: string | null; update: Uint8Array; keys: readonly string[]; sec?: SecAuditOf; types?: readonly string[] }
/** 사용자 갱신이 바꾼 보안 칸(T-P5-407 F-1688) — 그 갱신과 같은 트랜잭션에 감사 행으로 넣는다 */
export interface SecAuditOf { changes: readonly SecChange[]; actor: { id: string; name: string }; sysCode: string }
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

export class Store {
  constructor(readonly db: Db, readonly pool: Pool) {}

  /**
   * 살아 있는 영역 + 그 버전 행(없거나 지운 영역 · 없는 버전이면 null).
   * o.held = 열기 경로(server.ts 접속 · 재판정 · 적재)만 — 삭제(30일 보관) 영역도 읽고 deleted를 싣는다(T-P6-405 · D-190 — 조회 전용으로 연다). batch · freeze는 지금처럼 살아 있는 영역만
   */
  async readTarget(areaId: string, ver: number, o: { held?: boolean } = {}): Promise<HeldTarget | null> {
    const r = await this.pool.query(
      `select a.system_code, v.state, a.deleted_at is not null as deleted, ${OFF_COL} from catalog.areas a ${SYS_JOIN} join model.model_versions v on v.area_id = a.id
        where a.id = $1 and v.ver = $2${o.held ? '' : ' and a.deleted_at is null'}`,
      [areaId, ver],
    );
    const row = r.rows[0] as { system_code: string; state: DocTarget['state']; deleted: boolean; off: boolean } | undefined;
    return row ? { systemCode: row.system_code, state: row.state, deleted: row.deleted === true, off: row.off === true } : null;
  }

  /**
   * 논리 타입 축약 → 사용 중지인가(F-1176 쓰기 판정 근거 — 잠그지 않음, 최종 판단은 saveBatch). 표에 없는 축약 · 축약 꼴이 아닌 값은 false(중지 아님)
   */
  async retiredTypes(keys: readonly string[]): Promise<Map<string, boolean>> {
    if (keys.length === 0) return new Map();
    // 수정 1 TP6G7B-02: 판정 키 = 축약 또는 dom:도메인명 — 도메인명 해석에 타입 전부(상태 포함)가 필요하다(표는 작다)
    const r = await this.pool.query(`select ab, status from types.logical_types`);
    return new Map([...retiredOfKeys(keys, r.rows as Array<{ ab: string; status: string }>)].map(([k, ab]) => [k, ab !== null]));
  }

  /** 영역 정리 상태(T-P6-407 · D-194 ② — 알림 · 쓰기 때 다시 본다). 행이 없으면(영구 삭제) null */
  async readAreaState(areaId: string): Promise<AreaState | null> {
    const r = await this.pool.query(`select a.deleted_at is not null as deleted, ${OFF_COL} from catalog.areas a ${SYS_JOIN} where a.id = $1`, [areaId]);
    const row = r.rows[0] as { deleted: boolean; off: boolean } | undefined;
    return row ? { deleted: row.deleted === true, off: row.off === true } : null;
  }

  /** 버전 행 + 고정 칸(T-P2-602c — 알림을 받으면 · 고정 요청 · 적재 때 다시 읽는다). 없거나 지운 영역이면 null. o.held는 readTarget과 같음 */
  async readVersion(areaId: string, ver: number, o: { held?: boolean } = {}): Promise<VersionRow | null> {
    const r = await this.pool.query(
      `select a.system_code, v.state, v.frozen_seq, v.frozen_hash, v.frozen_at, v.frozen_by, v.freeze_key, v.freeze_expires_at, a.deleted_at is not null as deleted,
              ${OFF_COL}
         from catalog.areas a ${SYS_JOIN} join model.model_versions v on v.area_id = a.id where a.id = $1 and v.ver = $2${o.held ? '' : ' and a.deleted_at is null'}`,
      [areaId, ver],
    );
    const x = r.rows[0] as Record<string, unknown> | undefined;
    if (!x) return null;
    return {
      deleted: x.deleted === true,
      off: x.off === true,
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

  /**
   * 참조 사본 갱신의 근거(T-P3-041) — 원본 확정본의 그 엔터티 + 원본 영역의 시스템. 지운 영역 · 없는 판 · 확정본 아님 · 그 판에 없는 엔터티는 빠진다.
   * 한 스냅샷에서 세션 ⨝ 사용자의 **지금** 권한 → 영역의 시스템 → 볼 수 있는(canSee) 영역만 본문 순으로 읽는다(TP3041-01 · 04).
   * 볼 수 없는 영역은 없는 영역과 같은 문장만 보낸다 — 본문을 읽지 않는다. 세션 행이 없으면 session = null.
   */
  async refSources(wants: readonly RefWant[], sessionId: string, canSee: (user: UserRow, systemCode: string) => boolean): Promise<{ session: SessionRow | null; found: FoundSource[] }> {
    const c = await this.pool.connect();
    let failed: Error | undefined;
    try {
      await c.query('begin isolation level repeatable read read only');
      const session = await loadSessionById(c, sessionId);
      const sys = new Map<string, string>();
      if (session) {
        const areas = await c.query(`select id, system_code from catalog.areas where id = any($1::uuid[]) and deleted_at is null`, [wants.map((w) => w.area)]);
        for (const a of areas.rows as { id: string; system_code: string }[]) if (canSee(session.user, a.system_code)) sys.set(a.id, a.system_code);
      }
      const see = wants.filter((w) => sys.has(w.area.toLowerCase())); // uuid 칸은 소문자로 돌아온다
      const found: FoundSource[] = [];
      if (see.length > 0) {
        const r = await c.query(
          `select q.area, q.id, q.ver, x.e from unnest($1::uuid[], $2::text[], $3::int[]) as q(area, id, ver)
             join model.model_versions v on v.area_id = q.area and v.ver = q.ver and v.state = 'confirmed'
             join model.snapshots s on s.id = v.snapshot_id
             cross join lateral jsonb_path_query(s.body, '$.entities[*]') as x(e)
            where x.e->>'id' = q.id`,
          [see.map((w) => w.area), see.map((w) => w.id), see.map((w) => w.ver)],
        );
        for (const x of r.rows as { area: string; id: string; ver: number; e: unknown }[]) {
          const entity = sourceEntity(x.e);
          // 영역 id는 문서에 적힌 글자 그대로 돌려준다(검증이 글자로 견준다)
          const want = see.find((w) => w.id === x.id && w.ver === x.ver && w.area.toLowerCase() === x.area);
          if (entity && want) found.push({ systemCode: sys.get(x.area)!, source: { ...want, entity } });
        }
      }
      await c.query('commit');
      return { session, found };
    } catch (e) {
      failed = e as Error;
      throw e;
    } finally {
      c.release(failed); // 실패하면 열린 트랜잭션째로 버린다
    }
  }

  /**
   * D-175 새 참조 사본의 같은 시스템 판정 근거 — 원본 영역 id(uuid 형식만 — DocCtl이 거름) → 시스템. 지운 · 없는 영역은 빠진다(판정에서 거부).
   * 키는 소문자(uuid 칸은 소문자로 돌아온다). 본문 · 권한은 읽지 않는다 — 시스템 코드만.
   */
  async areaSystems(ids: readonly string[]): Promise<Map<string, string>> {
    const r = await this.pool.query(`select id, system_code from catalog.areas where id = any($1::uuid[]) and deleted_at is null`, [[...ids]]);
    return new Map((r.rows as { id: string; system_code: string }[]).map((a) => [a.id.toLowerCase(), a.system_code]));
  }

  /** 만료된 고정(state edit · freeze_expires_at < now()) — 정리 후보. 삭제(30일 보관) 영역은 뺀다 — 조회 전용이라 DB에 쓰지 않는다(TP6405-01 · 되살리면 다음 적재가 정리) */
  async expiredFreezes(): Promise<ExpiredFreeze[]> {
    const r = await this.pool.query(
      `select v.area_id, v.ver, v.freeze_key, v.frozen_seq, v.frozen_by, a.system_code from model.model_versions v join catalog.areas a on a.id = v.area_id
        where v.state = 'edit' and v.freeze_expires_at < now() and a.deleted_at is null order by v.area_id, v.ver`,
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
      // F-1176 타입을 새로 쓴 갱신이 있으면 **가장 먼저** types.rules 공유 자문 잠금 뒤 중지 여부를 본다 — 아무것도 넣기 전(수정 1 TP6G7B-01).
      // api는 types.rules(배타)를 어떤 행 잠금보다 먼저 잡는다(타입 쓰기 · 요청 처리 · 시스템 등록 · 매핑 수정 = types.rules → 시스템 행 FOR NO KEY UPDATE).
      // 저장이 시스템 행(FOR SHARE)을 쥔 채 types.rules를 기다리면 매핑 수정과 교착하므로, 같은 방향(types.rules → 시스템 → 영역 → 버전)으로 잡는다.
      // 사용 중지 · 옮기기가 먼저 잡았으면 커밋까지 기다렸다가 중지를 보고 거절, 저장이 먼저면 중지가 커밋까지 기다린다(그 뒤 쓰는 곳 판정이 이 저장을 본다)
      const typeUses = [...new Set(rows.flatMap((r) => r.types ?? []))].sort();
      if (typeUses.length > 0) {
        const bad = retiredAbs(await lockTypeKeys(tx, typeUses));
        if (bad.length > 0) throw new TypeRetiredError(bad);
      }
      // 영역 행을 FOR SHARE로 잠그고 정리 상태를 본다(TP6407-01 · D-194 ②의 최종 판단) — 사용 중지 · 삭제 · 영구 삭제면 아무것도 넣지 않고 거절(ACK 없음).
      // api 정리(area-life lockArea FOR UPDATE → lockVersions)와 같은 순서(영역 → 버전)라 교착이 없다. 정리가 먼저 커밋되면 여기서 거절, 저장이 먼저면 정리가 커밋까지 기다린다
      // 그보다 먼저 그 영역 시스템 행을 FOR SHARE로 잠그고 본다(T-P6-408 · D-195 — 잠금 순서 시스템 → 영역 → 버전 = api 공통 순서). 시스템 사용 중지 · 삭제면 영역 사용 중지와 같이 거절
      const [s] = (await tx.execute(sql`select off or deleted_at is not null as closed from catalog.systems where code = (select system_code from catalog.areas where id = ${areaId}::uuid) for share`)).rows as Array<{ closed: boolean }>;
      const [a] = (await tx.execute(sql`select deleted_at is not null as deleted, off_at is not null as off from catalog.areas where id = ${areaId}::uuid for share`)).rows as Array<{ deleted: boolean; off: boolean }>;
      if (!a || a.deleted === true || a.off === true || s?.closed === true) throw new AreaClosedError(a ? { deleted: a.deleted === true, off: a.off === true || s?.closed === true } : null);
      // 그다음 버전 행 잠금(잠금 순서) — 작성 상태 기록(work.ts). 사람의 편집이 없는 저장(서버 보정만)은 기록하지 않는다
      const by = rows.findLast((r) => r.userId !== null)?.userId;
      // 이미 작업 중이면 잠그지 않는다(TP3013-05)
      const doing = by ? await isDoing(tx, areaId, ver) : false;
      if (by && !doing) await touchWork(tx, areaId, ver, by);
      await appendYdocUpdates(tx, rows.map((r) => ({ areaId, ver, seq: r.seq, userId: r.userId, batchId: r.batchId, update: Buffer.from(r.update) })));
      // 위에서 본 뒤 갱신을 넣기까지 사이에 작업 완료로 커밋됐으면(넣기가 그 커밋을 기다림) 여기서 돌린다 — 이 뒤로는 커밋까지 바뀌지 않는다
      if (by && doing && !(await isDoing(tx, areaId, ver))) await touchWork(tx, areaId, ver, by);
      const items = rows.flatMap((r) => [...new Set(r.keys)].map((itemKey) => ({ areaId, ver, itemKey, seq: r.seq, userId: r.userId, batchId: r.batchId })));
      for (let i = 0; i < items.length; i += ITEM_CHUNK) await tx.insert(schema.itemChanges).values(items.slice(i, i + ITEM_CHUNK));
      await this.secAudits(tx, areaId, ver, rows);
      if (cp) await tx.insert(schema.ydocCheckpoints).values(this.cpValues(areaId, ver, cp)).onConflictDoNothing();
    });
  }

  /** 보안 직접 지정 · 되돌림 감사(T-P5-407 F-1688) — 갱신과 같은 트랜잭션. 넣기가 실패하면 저장 전체가 실패한다(다시 시도 · ACK 보류) */
  private async secAudits(tx: DbTx, areaId: string, ver: number, rows: readonly UpdateRow[]): Promise<void> {
    const withSec = rows.filter((r) => r.sec && r.sec.changes.length > 0);
    if (withSec.length === 0) return;
    const [a] = (await tx.execute(sql`select name from catalog.areas where id = ${areaId}::uuid`)).rows as Array<{ name: string }>;
    const areaName = a?.name ?? areaId;
    for (const r of withSec) {
      for (const input of secAuditInputs(r.sec!.changes, { areaId, areaName, ver, seq: r.seq, sysCode: r.sec!.sysCode, actor: r.sec!.actor })) await insertAudit(tx, input);
    }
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
