import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, desc, eq, gt, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  CHECKPOINT_AUDIT_ACTS, checkpointChangesFromSeq, freezeStateOf, type Actor, type CheckpointRef, type CheckpointRestoreResult, type CheckpointRestoreSource, type CheckpointStats, type ModelCheckpointListed, type ModelVersionState,
} from '@neodb/domain';
import { SCHEMA_VER } from '@neodb/model-doc';
import { canUser, checkpointRestoreRequestKey, type PermId, type RulesCtx } from '@neodb/rules';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { MODEL_APPLY_PORT, type ModelApplyPort } from '../model-imports/apply.js';
import { parseVer } from '../model-versions/model-versions-input.js';
import { versionRow, type VersionRow } from '../model-versions/model-versions.sql.js';
import { areaFor } from '../outputs/basis.js';
import {
  CHECKPOINT_KIND_LABEL, LISTED_KINDS, buildRestoreRequest, keyReused, restoreFingerprint, itemOf, parseCpId, parseListQuery, parseRestoreBody, restoreFailureError, restoreResultOf,
  snapshotOfState, statsOfBody, statsOfState, storedStats, type CheckpointRow,
} from './checkpoints-core.js';

/** 쓰기 요청 출처 — 감사 IP · 세션 rev · UA · 요청 id(collab RPC X-Request-Id) */
export interface RestoreOrigin { ip: string | null; rev: number | null; ua: string | null; requestId: string | null }

const CP = schema.ydocCheckpoints, IC = schema.itemChanges, YU = schema.ydocUpdates, CB = schema.changeBatches, SNAP = schema.snapshots, U = schema.users, AE = schema.auditEvents;
type Q = Db | DbTx;

/** 마지막 확정본(base_ver 행 state confirmed · snapshot_id) — 없으면 null */
interface ConfirmedRow { baseVer: number; snapshotId: string; at: Date; by: string; body: Record<string, unknown> }

/**
 * 작업본 시점 목록 · 시점 조회 · 변경자 · 시점으로 되돌리기(T-P2-406kb — 계약 조각 model-checkpoints.openapi.json, 406k).
 * 읽기는 API가 DB를 직접(ydoc_checkpoints · item_changes · snapshots — 공통 설계 ‘읽기 경로’), 쓰기는 collab 묶음 checkpoint_restore(403b 내부 RPC)만.
 * 권한: 가드(@Can) + 서비스 재검사 — 읽기 = model.view + 열람 범위(§13.2), 되돌리기 = model.edit + 담당 시스템 · 실행 직전 지금 DB 계정 · 세션 rev.
 * 되돌리기는 DB 트랜잭션 · 풀 연결을 잡은 채 collab을 기다리지 않는다(F-422).
 */
@Injectable()
export class ModelCheckpointsService {
  constructor(@InjectDb() private readonly db: Db, @Optional() @Inject(MODEL_APPLY_PORT) private readonly applyPort: ModelApplyPort | null = null) {}

  /* ---------- 공통 ---------- */

  /** 지금 DB의 실행자 · 판정 입력 — 사용자 행이 없으면 403 FORBIDDEN_STALE_PERMISSION */
  private async who(q: Q, actor: Actor): Promise<{ ctx: RulesCtx; me: Actor & { sessRev: number } }> {
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me) throw fail('FORBIDDEN_STALE_PERMISSION');
    return { ctx, me };
  }

  /** 영역 · 버전 — 권한(범위 밖 403 FORBIDDEN_SCOPE · 역할 없음 403 FORBIDDEN · 영역 없음 404) 뒤 버전 행(없으면 404) */
  private async target(q: Q, actor: Actor, areaId: string, rawVer: string, pid: PermId, action: string) {
    const { ctx, me } = await this.who(q, actor);
    const { area } = await areaFor(q, { ctx, actor: me }, areaId, pid, action);
    const ver = parseVer(rawVer);
    const v = await versionRow(q, area.id, ver);
    if (!v) throw fail('NOT_FOUND');
    return { ctx, me, area, ver, v };
  }

  /** 멱등 키 차지 · 재생 전 범위 검사(@IdempotencyScope) — 지금 DB의 계정으로 그 영역 model.edit */
  async assertScope(actor: Actor, areaId: string): Promise<void> {
    const { ctx, me } = await this.who(this.db, actor);
    await areaFor(this.db, { ctx, actor: me }, areaId, 'model.edit', '되돌리');
  }

  private async confirmedOf(q: Q, v: VersionRow): Promise<ConfirmedRow | null> {
    if (v.baseVer === null) return null;
    const base = await versionRow(q, v.areaId, v.baseVer);
    if (!base || base.state !== 'confirmed' || !base.snapshotId) return null;
    const [s] = await q.select({ id: SNAP.id, at: SNAP.at, by: SNAP.by, body: SNAP.body }).from(SNAP).where(eq(SNAP.id, base.snapshotId));
    return s ? { baseVer: v.baseVer, snapshotId: s.id, at: s.at, by: s.by, body: s.body } : null;
  }

  private async userNames(q: Q, ids: readonly string[]): Promise<Map<string, string>> {
    const uniq = [...new Set(ids)];
    if (!uniq.length) return new Map();
    const rows = await q.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, uniq));
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  private async cpRow(q: Q, areaId: string, ver: number, seq: number, kind: ModelCheckpointListed) {
    const [r] = await q.select({ seq: CP.seq, kind: CP.kind, label: CP.label, by: CP.by, at: CP.at, state: CP.state, schemaVer: CP.schemaVer, stats: CP.stats }).from(CP)
      .where(and(eq(CP.areaId, areaId), eq(CP.ver, ver), eq(CP.seq, seq), eq(CP.kind, kind)));
    return r ?? null;
  }

  /** 지금 작업본 순번 — 마지막 갱신 · 체크포인트 중 큰 것(없으면 0) */
  private async headSeq(q: Q, areaId: string, ver: number): Promise<number> {
    const [u] = await q.select({ n: sql<string | null>`max(${YU.seq})` }).from(YU).where(and(eq(YU.areaId, areaId), eq(YU.ver, ver)));
    const [c] = await q.select({ n: sql<string | null>`max(${CP.seq})` }).from(CP).where(and(eq(CP.areaId, areaId), eq(CP.ver, ver)));
    return Math.max(Number(u?.n ?? 0), Number(c?.n ?? 0));
  }

  /* ---------- 목록(modelCheckpointsList) ---------- */

  async list(actor: Actor, areaId: string, rawVer: string, rawQ: unknown) {
    const { area, ver, v } = await this.target(this.db, actor, areaId, rawVer, 'model.view', '시점 목록을 조회');
    const q = parseListQuery(rawQ);
    const c = q.cursor;
    const rows = await this.db.select({ seq: CP.seq, kind: CP.kind, label: CP.label, by: CP.by, at: CP.at, stats: CP.stats, byName: U.name }).from(CP)
      .leftJoin(U, eq(U.id, CP.by))
      .where(and(
        eq(CP.areaId, area.id), eq(CP.ver, ver), inArray(CP.kind, LISTED_KINDS as ModelCheckpointListed[]),
        ...(c ? [or(lt(CP.seq, c.seq), and(eq(CP.seq, c.seq), lt(CP.kind, c.kind)))!] : []),
      ))
      .orderBy(desc(CP.seq), desc(CP.kind))
      .limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const items: CheckpointRow[] = [];
    for (const r of page) {
      let stats: CheckpointStats | null = storedStats(r.stats);
      if (!stats) {
        // 0015 전에 쓴 행(stats null)만 그 행의 state를 풀어 센다 — 쓰지 않음, 이 페이지 안에서만(지시서 할 일 2 · F-577)
        const s = await this.cpRow(this.db, area.id, ver, r.seq, r.kind as ModelCheckpointListed);
        stats = s ? statsOfState(new Uint8Array(s.state)) : null;
      }
      items.push({ seq: r.seq, kind: r.kind as ModelCheckpointListed, label: r.label, by: r.by, byName: r.byName ?? null, at: r.at, stats });
    }
    const last = page[page.length - 1];
    const conf = c ? null : await this.confirmedOf(this.db, v);
    return {
      versionState: v.state as ModelVersionState,
      items: items.map(itemOf),
      confirmed: conf ? { id: 'confirmed' as const, baseVer: conf.baseVer, at: conf.at.toISOString(), stats: statsOfBody(conf.body) } : null,
      nextCursor: rows.length > q.limit && last ? `${last.seq}-${last.kind}` : null,
    };
  }

  /* ---------- 조회(modelCheckpointGet) ---------- */

  async get(actor: Actor, areaId: string, rawVer: string, rawCp: string) {
    const { area, ver, v } = await this.target(this.db, actor, areaId, rawVer, 'model.view', '시점을 조회');
    const ref = parseCpId(rawCp);
    if (ref.kind === 'confirmed') {
      const conf = await this.confirmedOf(this.db, v);
      if (!conf) throw fail('NOT_FOUND');
      const names = await this.userNames(this.db, [conf.by]);
      const sv = conf.body.schemaVer;
      return {
        id: 'confirmed', seq: null, kind: 'confirmed' as const, label: `v${conf.baseVer} ${CHECKPOINT_KIND_LABEL.confirmed}`, by: conf.by, byName: names.get(conf.by) ?? null,
        at: conf.at.toISOString(), schemaVer: typeof sv === 'number' && Number.isInteger(sv) && sv >= 1 ? sv : SCHEMA_VER, stats: statsOfBody(conf.body), snapshot: conf.body,
      };
    }
    const r = await this.cpRow(this.db, area.id, ver, ref.seq, ref.cpKind);
    if (!r) throw fail('NOT_FOUND');
    const snapshot = snapshotOfState(new Uint8Array(r.state));
    const names = r.by ? await this.userNames(this.db, [r.by]) : new Map<string, string>();
    return {
      id: `${r.seq}-${r.kind}`, seq: r.seq, kind: r.kind as ModelCheckpointListed, label: r.label, by: r.by, byName: r.by ? names.get(r.by) ?? null : null,
      at: r.at.toISOString(), schemaVer: r.schemaVer,
      stats: storedStats(r.stats) ?? { entities: snapshot.entities.length, attrs: snapshot.entities.reduce((n, e) => n + e.attrs.length, 0), relations: snapshot.relations.length },
      snapshot,
    };
  }

  /* ---------- 변경자(modelCheckpointChanges) ---------- */

  async changes(actor: Actor, areaId: string, rawVer: string, rawCp: string) {
    const { area, ver, v } = await this.target(this.db, actor, areaId, rawVer, 'model.view', '시점 뒤 변경자를 조회');
    const ref = parseCpId(rawCp);
    await this.assertSource(this.db, area.id, ver, v, ref);
    const fromSeq = checkpointChangesFromSeq(ref);
    // 이 응답의 toSeq = 화면이 되돌리기 baseSeq로 보낸다 — 변경 행보다 먼저 읽어 그 뒤 편집이 baseSeq 안으로 섞이지 않게(그 뒤 편집은 collab 동료 편집 보호가 본다)
    const toSeq = await this.headSeq(this.db, area.id, ver);
    const rows = await this.db.select({ itemKey: IC.itemKey, userId: IC.userId, first: sql<string>`min(${IC.seq})`, last: sql<string>`max(${IC.seq})` }).from(IC)
      .where(and(eq(IC.areaId, area.id), eq(IC.ver, ver), gt(IC.seq, fromSeq), sql`${IC.seq} <= ${toSeq}`, isNotNull(IC.userId)))
      .groupBy(IC.itemKey, IC.userId);
    const byItem = new Map<string, { users: Array<{ id: string; first: number }>; lastSeq: number }>();
    for (const r of rows) {
      const it = byItem.get(r.itemKey) ?? { users: [], lastSeq: 0 };
      it.users.push({ id: r.userId!, first: Number(r.first) });
      it.lastSeq = Math.max(it.lastSeq, Number(r.last));
      byItem.set(r.itemKey, it);
    }
    const lastSeqs = [...new Set([...byItem.values()].map((x) => x.lastSeq))];
    const ats = lastSeqs.length
      ? new Map((await this.db.select({ seq: YU.seq, at: YU.at }).from(YU).where(and(eq(YU.areaId, area.id), eq(YU.ver, ver), inArray(YU.seq, lastSeqs)))).map((r) => [r.seq, r.at]))
      : new Map<number, Date>();
    const names = await this.userNames(this.db, rows.map((r) => r.userId!));
    const items = [...byItem.entries()]
      .sort((a, b) => b[1].lastSeq - a[1].lastSeq || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([itemKey, x]) => ({
        itemKey,
        users: x.users.sort((a, b) => a.first - b.first || (a.id < b.id ? -1 : 1)).map((u) => ({ id: u.id, name: names.get(u.id) ?? null })),
        lastSeq: x.lastSeq,
        // 갱신 행이 없으면(정리된 구간 — P6 전에는 없음) 그 시점 뒤 마지막 알려진 시각 대신 지금
        lastAt: (ats.get(x.lastSeq) ?? new Date()).toISOString(),
      }));
    return { fromSeq, toSeq, items };
  }

  /** 시점이 있는가 — 없으면 404. 되돌리기 source를 돌려준다 */
  private async assertSource(q: Q, areaId: string, ver: number, v: VersionRow, ref: CheckpointRef): Promise<{ source: CheckpointRestoreSource; at: Date }> {
    if (ref.kind === 'confirmed') {
      const conf = await this.confirmedOf(q, v);
      if (!conf) throw fail('NOT_FOUND');
      return { source: { kind: 'confirmed', baseVer: conf.baseVer, snapshotId: conf.snapshotId }, at: conf.at };
    }
    const [r] = await q.select({ at: CP.at }).from(CP).where(and(eq(CP.areaId, areaId), eq(CP.ver, ver), eq(CP.seq, ref.seq), eq(CP.kind, ref.cpKind)));
    if (!r) throw fail('NOT_FOUND');
    return { source: { kind: 'checkpoint', seq: ref.seq, cpKind: ref.cpKind }, at: r.at };
  }

  /* ---------- 되돌리기(modelCheckpointRestore) ---------- */

  async restore(actor: Actor, areaId: string, rawVer: string, rawCp: string, idempotencyKey: string, rawBody: unknown, origin: RestoreOrigin): Promise<CheckpointRestoreResult> {
    const { me, area, ver } = await this.target(this.db, actor, areaId, rawVer, 'model.edit', '되돌리');
    const ref = parseCpId(rawCp);
    const body = parseRestoreBody(rawBody);
    // 짧은 읽기 트랜잭션 — 실행 직전 재검사(지금 DB 계정 · 세션 rev · 권한) · 버전 상태 · 고정 · 시점. 커밋한 뒤 collab을 부른다(F-422)
    const pre = await this.db.transaction(async (tx) => {
      await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
      const { ctx: c2, me: fresh } = await this.who(tx, actor);
      if (origin.rev === null || fresh.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
      if (!canUser(c2, fresh, 'model.edit', { area: area.id })) throw fail('FORBIDDEN_STALE_PERMISSION');
      const v = await versionRow(tx, area.id, ver, 'share');
      if (!v) throw fail('NOT_FOUND');
      if (v.state === 'review') throw fail('LOCK_HELD', undefined, { detail: { reason: 'review', state: 'review' } });
      if (v.state === 'confirmed') throw fail('CONFLICT_STATE', { action: '되돌리' }, { detail: { reason: 'confirmed', state: 'confirmed' } });
      if (freezeStateOf(v, new Date()) === 'frozen') throw fail('CONFLICT_FROZEN', undefined, { detail: { reason: 'frozen', state: v.state } });
      return this.assertSource(tx, area.id, ver, v, ref);
    });
    const requestKey = checkpointRestoreRequestKey(area.id, ver, me.id, idempotencyKey);
    const fingerprint = restoreFingerprint(ref, body);
    // 공용 멱등 기록이 없는데 같은 요청 키 묶음이 이미 커밋돼 있으면(결과 불명 뒤 재시도) 새로 쓰지 않고 그 묶음으로(replayed true)
    const done = await this.committed(area.id, ver, requestKey, fingerprint);
    if (done) return done;
    if (!this.applyPort) throw fail('CONFLICT_STATE', { action: '되돌리' }, { detail: { reason: 'collab_apply_pending' } });
    const req = buildRestoreRequest({
      areaId: area.id, areaName: area.name, ver, sysCode: area.systemCode,
      actor: { id: me.id, name: me.name, sessRev: origin.rev ?? 0 }, origin: { ip: origin.ip, ua: origin.ua, requestId: origin.requestId },
      idempotencyKey, body, source: pre.source, cpId: rawCp, at: pre.at, fingerprint,
    });
    const o = await this.applyPort.send(area.id, ver, req);
    if (o.kind === 'ok') return restoreResultOf(o.reply, await this.countApplied(area.id, ver, o.reply.changeBatchId));
    if (o.kind === 'unknown') {
      // 결과 불명(시간 초과 · 연결 끊김 · 503 · 모양 틀림) — change_batches.request_key로 확인
      const rec = await this.committed(area.id, ver, requestKey, fingerprint);
      if (rec) return rec;
      throw fail('SERVER_UNAVAILABLE', undefined, { detail: { reason: 'collab_unavailable', why: o.why } });
    }
    throw restoreFailureError(o.status, o.failure, o.status === 409 && o.failure?.code === 'plan_changed' ? await this.headSeq(this.db, area.id, ver) : 0);
  }

  /**
   * 요청 키로 이미 커밋된 묶음(seq_to 있음) — 응답(replayed true) 또는 null. 그 묶음 감사 행 after.fp(같은 트랜잭션에 커밋된 요청 지문)가
   * 이번 요청과 다르거나 없으면 같은 키의 다른 요청 → 409 CONFLICT_DUPLICATE(TP2406kb-01 — 공용 멱등 기록이 없을 때도 같은 규칙)
   */
  private async committed(areaId: string, ver: number, requestKey: string, fingerprint: string): Promise<CheckpointRestoreResult | null> {
    const [cb] = await this.db.select({ id: CB.id, seqFrom: CB.seqFrom, seqTo: CB.seqTo }).from(CB)
      .where(and(eq(CB.requestKey, requestKey), eq(CB.areaId, areaId), eq(CB.ver, ver)));
    if (!cb || cb.seqTo === null) return null;
    const [ev] = await this.db.select({ after: AE.after }).from(AE)
      .where(and(inArray(AE.act, Object.values(CHECKPOINT_AUDIT_ACTS)), sql`${AE.after}->>'changeBatchId' = ${cb.id}`)).limit(1);
    if ((ev?.after as { fp?: unknown } | null | undefined)?.fp !== fingerprint) throw keyReused();
    return { changeBatchId: cb.id, seqFrom: cb.seqFrom, seqTo: cb.seqTo, applied: await this.countApplied(areaId, ver, cb.id), replayed: true };
  }

  /** 바뀐 항목 수 — 그 묶음의 item_changes 항목 키 수 */
  private async countApplied(areaId: string, ver: number, batchId: string): Promise<number> {
    const [r] = await this.db.select({ n: sql<string>`count(distinct ${IC.itemKey})` }).from(IC).where(and(eq(IC.areaId, areaId), eq(IC.ver, ver), eq(IC.batchId, batchId)));
    return Number(r?.n ?? 0);
  }
}
