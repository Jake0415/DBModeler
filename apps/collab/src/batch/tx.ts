// 서버 묶음의 DB 트랜잭션 하나(T-P2-403b 할 일 2 · F-422 · §13.5 — 트랜잭션 주인 = collab).
// 전역 잠금 순서(api writeTx와 같은 앞부분 — 뒤집힘 없음):
//   catalog.systems(그 시스템 행, FOR NO KEY UPDATE) → 가져오기 묶음 행(FOR UPDATE) → iam.users(실행자, FOR SHARE) →
//   catalog.areas(FOR SHARE, deleted_at) → model.model_versions(FOR SHARE — FOR UPDATE 금지: 외래 키 확인 FOR KEY SHARE와 충돌하지 않게) →
//   (멱등 재응답 · 업무 상태 확인 · 동료 편집 보호) → 시점 체크포인트 → change_batches → 갱신 · 항목 변경 → 업무 상태 → 감사 → 커밋.
// 어느 하나라도 실패하면 전부 되돌린다(실제 문서에는 아무것도 반영하지 않는다 — 반영은 커밋 뒤 run.ts).
// 묶음 기한: 트랜잭션 문장마다 SET LOCAL statement_timeout · lock_timeout = 남은 시간, 단계 사이에도 기한을 본다(넘으면 되돌리고 503).
import { sql } from 'drizzle-orm';
import { appendYdocUpdates, insertAudit, schema, seqConflict, type AuditRowInput, type Db, type DbTx } from '@neodb/db';
type AuditJsonObject = NonNullable<AuditRowInput['after']>;
import { SCHEMA_VER, type BatchReply, type BatchRequest, type BatchReviewItem } from '@neodb/model-doc';
import { canUser } from '@neodb/rules';
import { rulesCtx } from '../access.js';
import { USER_COLUMNS, todayStr, toActor, userFromRow, userRevoked, type UserRow } from '../auth/session.js';
import { ITEM_CHUNK, touchWork } from '../store.js';
import { rowsOf } from './kinds/shared.js';
import { BatchError, CommitUnknownError, type BatchCtx, type BatchKindHandler, type BuildResult } from './types.js';

/**
 * 실행자 재검사 판정(api recheckActor와 같은 답 — 시험 표로 고정): 사용자 없음 · 중지 · 사용 기한 지남 · 세션 rev 다름 → revoked(api SESSION_REVOKED),
 * model.edit(그 시스템) 없음 → forbidden(api FORBIDDEN_STALE_PERMISSION). 통과면 null.
 */
export function judgeBatchActor(user: UserRow | null, sessRev: number, systemCode: string, today: string): 'revoked' | 'forbidden' | null {
  if (!user || userRevoked(user, today) || user.sessRev !== sessRev) return 'revoked';
  return canUser(rulesCtx(today), toActor(user), 'model.edit', { system: systemCode }) ? null : 'forbidden';
}

export interface BatchTxInput {
  db: Db;
  areaId: string;
  ver: number;
  req: BatchRequest;
  handler: BatchKindHandler;
  ctx: BatchCtx;
  built: BuildResult;
  update: Uint8Array;
  /** 갱신이 바꾼 항목 키(item_changes) */
  keys: readonly string[];
  /** 묶음 갱신의 순번(= 지금 마지막 순번 + 1) · 시점 체크포인트 순번(= 지금 마지막 순번) · 그 상태 */
  seq: number;
  cpSeq: number;
  cpState: Uint8Array;
  /** 시점 체크포인트 상태의 요약 수(0015 stats) */
  cpStats?: { entities: number; attrs: number; relations: number } | null;
  deadline: number;
  now?: () => number;
  /** 정상 종료 기한을 넘겨 묶음을 취소한다(TP2403b-08) — 단계 사이에 보고 되돌린다 */
  signal?: AbortSignal;
}

export type BatchTxResult = { kind: 'done' } | { kind: 'replayed'; reply: BatchReply };

export async function runBatchTx(o: BatchTxInput): Promise<BatchTxResult> {
  const now = o.now ?? Date.now;
  const left = (): number => {
    if (o.signal?.aborted) throw new BatchError('unavailable', {}, 'collab 종료 중 — 묶음 취소');
    const ms = o.deadline - now();
    if (ms <= 0) throw new BatchError('unavailable', {}, '묶음 기한을 넘김');
    return Math.min(ms, 2_147_483_647);
  };
  const { req, areaId, ver } = o;
  // 본문이 끝난 뒤(COMMIT 중) 난 오류는 결과 불명이다 — 본문 안에서 난 오류는 확실히 되돌려졌다(TP2403b-01)
  let bodyDone = false;
  try {
    return await o.db.transaction(async (tx: DbTx) => {
      const r = await body(tx);
      bodyDone = r.kind === 'done';
      return r;
    });
  } catch (e) {
    if (bodyDone && !(e instanceof BatchError)) throw new CommitUnknownError(e);
    throw e;
  }

  async function body(tx: DbTx): Promise<BatchTxResult> {
    const step = async (): Promise<void> => {
      const ms = Math.max(1, Math.floor(left()));
      await tx.execute(sql.raw(`set local statement_timeout = ${ms}; set local lock_timeout = ${ms}`));
    };
    await step();
    // 시스템 코드(잠금 전 읽기 — 잠글 행을 고르기 위해서만)
    const [a0] = rowsOf<{ system_code: string }>(await tx.execute(sql`select system_code from catalog.areas where id = ${areaId}`));
    if (!a0) throw new BatchError('not_found');
    await tx.execute(sql`select code from catalog.systems where code = ${a0.system_code} for no key update`);
    if (req.expect.importBatchId) {
      await step();
      const [b] = rowsOf<{ id: string }>(await tx.execute(sql`select id from intake.batches where id = ${req.expect.importBatchId} for update`));
      if (!b) throw new BatchError('not_found', {}, '가져오기 묶음이 없습니다');
    }
    await step();
    await tx.execute(sql`select id from iam.users where id = ${req.actor.id} for share`);
    const [u] = rowsOf<Record<string, unknown>>(await tx.execute(sql`select ${sql.raw(USER_COLUMNS)} from iam.users u where u.id = ${req.actor.id}`));
    const verdict = judgeBatchActor(u ? userFromRow(u) : null, req.actor.sessRev, a0.system_code, todayStr());
    if (verdict) throw new BatchError(verdict);
    await step();
    const [area] = rowsOf<{ deleted_at: Date | null }>(await tx.execute(sql`select deleted_at from catalog.areas where id = ${areaId} for share`));
    if (!area || area.deleted_at !== null) throw new BatchError('not_found');
    /*
     * 첫 편집 = 작업 중(TPG6F39-02) — 버전 행 FOR SHARE 앞에서 조건부 UPDATE로 먼저 배타 잠금을 잡는다(기록이 없을 때만 — 있으면 맞는 행이 없어 잠그지 않음).
     * FOR SHARE 뒤에 UPDATE하면 공유 → 배타 승격이라 그 행에 FOR UPDATE로 줄 선 PUT …/work와 교착할 수 있다. 순서는 기존 그대로(영역 S → 버전).
     * 거부(확정 · 결재 중 · 고정 중)는 아래에서 던져 같은 트랜잭션째 되돌린다.
     */
    if (o.handler.touchWork) await touchWork(tx, areaId, ver);
    const [v] = rowsOf<{ state: string; frozen: boolean }>(await tx.execute(sql`select state, (frozen_seq is not null and freeze_expires_at > now()) as frozen
      from model.model_versions where area_id = ${areaId} and ver = ${ver} for share`));
    if (!v) throw new BatchError('not_found');
    if (v.state === 'confirmed') throw new BatchError('confirmed');
    if (v.state !== 'edit' || v.frozen) throw new BatchError('locked');

    // 같은 requestKey의 첫 결과(멱등 — DB 근거)
    await step();
    const replay = await o.handler.replay(tx, req);
    if (replay) return { kind: 'replayed', reply: replay } as BatchTxResult;
    await o.handler.check(tx, req, o.ctx);

    // 시스템 잠금 아래의 문서 밖 재판정(TP2403b-03 — 예: 같은 시스템 다른 영역에 그사이 커밋된 같은 이름)
    if (o.handler.guard) {
      await step();
      const clash = await o.handler.guard(tx, req, o.ctx);
      if (clash.length > 0) throw new BatchError('plan_changed', { review: [...clash].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)) });
    }

    // 동료 편집 보호(§13.1 316줄) — baseSeq 뒤 대상 키(안정 id)의 변경. 관련 없는 편집은 보지 않는다(baseSeq ≠ 지금 순번만으로 막지 않음)
    const watch = [...o.built.watch.keys()];
    if (watch.length > 0) {
      await step();
      const changed = rowsOf<{ item_key: string }>(await tx.execute(sql`select distinct item_key from model.item_changes
        where area_id = ${areaId} and ver = ${ver} and seq > ${req.baseSeq} and item_key = any(${sql.param(watch)}::text[])`));
      if (changed.length > 0) {
        const review: BatchReviewItem[] = changed.map((c) => ({ id: c.item_key, kind: o.built.watch.get(c.item_key)!, why: o.built.whyOf?.(c.item_key) ?? 'changed' }))
          .sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
        throw new BatchError('plan_changed', { review });
      }
    }

    // 시점 체크포인트(묶음 직전 순번) → change_batches → 갱신 한 행 → 항목 변경
    await step();
    await tx.insert(schema.ydocCheckpoints).values({
      areaId, ver, seq: o.cpSeq, kind: o.handler.checkpointKind, label: o.built.checkpointLabel, by: req.actor.id, state: Buffer.from(o.cpState), schemaVer: SCHEMA_VER, stats: o.cpStats ?? null,
    }).onConflictDoNothing();
    await tx.insert(schema.changeBatches).values({
      id: o.ctx.changeBatchId, areaId, ver, kind: o.handler.batchKind, by: req.actor.id, seqFrom: o.seq, seqTo: o.seq,
      createdIds: o.built.createdIds, linkedRelIds: o.built.linkedRelIds, fileHash: o.built.fileHash,
      requestKey: o.handler.recordRequestKey ? req.requestKey : null,
    });
    try {
      await appendYdocUpdates(tx, [{ areaId, ver, seq: o.seq, userId: req.actor.id, batchId: o.ctx.changeBatchId, update: Buffer.from(o.update) }]);
    } catch (e) {
      if (seqConflict(e)) throw new BatchError('unavailable', { ownerConflict: true }, '다른 쓰기 주인이 같은 순번을 저장함');
      throw e;
    }
    const items = [...new Set(o.keys)].map((itemKey) => ({ areaId, ver, itemKey, seq: o.seq, userId: req.actor.id, batchId: o.ctx.changeBatchId }));
    for (let i = 0; i < items.length; i += ITEM_CHUNK) await tx.insert(schema.itemChanges).values(items.slice(i, i + ITEM_CHUNK));

    // 업무 상태 → 감사(같은 트랜잭션 — §13.5)
    await step();
    await o.handler.businessTx(tx, req, { ...o.ctx, seqFrom: o.seq, seqTo: o.seq });
    left();
    try {
      await insertAudit(tx, {
        actor: { id: req.actor.id, name: req.actor.name }, ip: req.origin.ip, kind: req.audit.kind === 'admin' ? 'admin' : 'work',
        act: req.audit.act, target: req.audit.target, why: req.audit.why, sysCode: req.audit.sysCode,
        before: (req.audit.before ?? null) as AuditJsonObject | null,
        after: { ...(req.audit.after ?? {}), ...(o.built.auditAfter ?? {}), changeBatchId: o.ctx.changeBatchId, seqFrom: o.seq, seqTo: o.seq, ...(req.origin.requestId ? { requestId: req.origin.requestId } : {}) } as AuditJsonObject,
      });
    } catch (e) {
      throw new BatchError('audit_failed', {}, `감사 넣기 실패 — ${(e as Error).message}`);
    }
    left();
    return { kind: 'done' } as BatchTxResult;
  }
}
