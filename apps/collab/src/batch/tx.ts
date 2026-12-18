// 서버 묶음의 DB 트랜잭션 하나(T-P2-403b 할 일 2 · F-422 · §13.5 — 트랜잭션 주인 = collab).
// 전역 잠금 순서(api writeTx와 같은 앞부분 — 뒤집힘 없음):
//   (묶음이 타입을 새로 쓰면) types.rules 공유 자문 잠금(수정 1 TP6G7B-03 — api 타입 쓰기 · 매핑 수정과 같은 방향) →
//   catalog.systems(그 시스템 행, FOR NO KEY UPDATE) → 가져오기 묶음 행(FOR UPDATE) → iam.users(실행자, FOR SHARE) →
//   catalog.areas(FOR SHARE, deleted_at) → model.model_versions(FOR NO KEY UPDATE — FOR UPDATE 금지: 외래 키 확인 FOR KEY SHARE와 충돌하지 않게) →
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
import { notifyOutbox } from '@neodb/domain';
import { putOutbox } from '../outbox.js';
import { ITEM_CHUNK, lockTypeKeys, retiredAbs } from '../store.js';
import { TYPE_RETIRED_ISSUE, typeAbsOf, typeUseKey, type TypeUse } from '../type-guard.js';
import { AuditFailedError, lockVersion, recordWork } from '../work.js';
import { rowsOf } from './kinds/shared.js';
import { secAuditInputs, type SecChange } from '../sec-audit.js';
import { BatchError, CommitUnknownError, type BatchCtx, type BatchKindHandler, type BuildResult, type ExtraDocRef } from './types.js';

/**
 * 실행자 재검사 판정(api recheckActor와 같은 답 — 시험 표로 고정): 사용자 없음 · 중지 · 사용 기한 지남 · 세션 rev 다름 → revoked(api SESSION_REVOKED),
 * model.edit(그 시스템) 없음 → forbidden(api FORBIDDEN_STALE_PERMISSION). 통과면 null.
 */
export function judgeBatchActor(
  user: UserRow | null, sessRev: number, systemCode: string, today: string, perm: 'model.edit' | 'area.manage' = 'model.edit',
): 'revoked' | 'forbidden' | null {
  if (!user || userRevoked(user, today) || user.sessRev !== sessRev) return 'revoked';
  // T-P6-303: 영역 옮기기 · 복제 작업본 묶음(area_*)은 api와 같은 권한 area.manage(조직 범위)로 다시 본다
  if (perm === 'area.manage') return canUser(rulesCtx(today), toActor(user), 'area.manage') ? null : 'forbidden';
  return canUser(rulesCtx(today), toActor(user), 'model.edit', { system: systemCode }) ? null : 'forbidden';
}

/**
 * (수정 2 TP5103-06 · §13.1) 판 고정 중 시스템 복구가 문서를 바꾸면 그 고정은 더는 문서를 대표하지 않는다 — 같은 트랜잭션에서 버전 rev를 올려 고정을 무효화한다.
 * api는 고정 기록(recordFreeze — rev = expectedRev 조건)과 확정 신청 커밋(commitSubmit — rev 대조)에서 rev가 다르면 409 CONFLICT_STALE_REVISION으로 멈추고
 * 고정을 푼다(다시 고정 = 다시 신청). 고정 칸을 직접 비우지 않는다 — 비우면 api 해제(키 조건)와 다른 사용자의 새 고정 사이에 틈이 생긴다.
 */
export const freezeVoidSql = (areaId: string, ver: number) =>
  sql`update model.model_versions set rev = rev + 1, updated_at = now() where area_id = ${areaId} and ver = ${ver}`;

export interface BatchTxInput {
  db: Pick<Db, 'transaction'>;
  /** 이동 대상과 제3영역을 함께 커밋한다. 참조마다 같은 트랜잭션 안에 저장점을 둔다. */
  moveRefs?: { versions: ExtraDocRef[]; write(tx: DbTx): Promise<void> };
  areaId: string;
  ver: number;
  req: BatchRequest;
  handler: BatchKindHandler;
  ctx: BatchCtx;
  built: BuildResult;
  update: Uint8Array;
  /** 갱신이 바꾼 항목 키(item_changes) */
  keys: readonly string[];
  /** 묶음 전후로 보안 값이 바뀐 속성(수정 1 TP5407-02 — 속성마다 보안 감사) */
  sec?: readonly SecChange[];
  /** 묶음이 새로 쓰는 타입(type · dom 칸 — 수정 1 TP6G7B-03). 있으면 트랜잭션 첫 잠금으로 types.rules 공유 잠금 뒤 중지 타입이면 rejected(type_retired) */
  typeUses?: readonly TypeUse[];
  /** 묶음 갱신의 순번(= 지금 마지막 순번 + 1) · 시점 체크포인트 순번(= 지금 마지막 순번) · 그 상태 */
  seq: number;
  cpSeq: number;
  cpState: Uint8Array;
  /** 시점 체크포인트 상태의 요약 수(0015 stats) */
  cpStats?: { entities: number; attrs: number; relations: number } | null;
  /** 지금 그 문서에 접속한 사람 id(중복 없음) — 전체 되돌리기 알림용 */
  editors?: () => string[];
  deadline: number;
  now?: () => number;
  /** 정상 종료 기한을 넘겨 묶음을 취소한다(TP2403b-08) — 단계 사이에 보고 되돌린다 */
  signal?: AbortSignal;
  /** (TP5103-06) 문서 메모리 고정 중(collab pin 뒤 · api 고정 칸 기록 전 포함) — 시스템 복구면 DB 칸이 비어 있어도 고정을 무효화한다 */
  memFrozen?: boolean;
}

export type BatchTxResult = { kind: 'done' } | { kind: 'replayed'; reply: BatchReply };

/** move_in은 잠금 전에 대상 · 참조 버전만 정하고, 잠금 뒤 같은 트랜잭션에서 이동 결과를 읽어 갱신을 만든다. */
type PendingMoveIn = Pick<BatchTxInput, 'db' | 'areaId' | 'ver' | 'req' | 'handler' | 'deadline' | 'now' | 'signal'> & {
  versions?: ExtraDocRef[];
  plan(tx: DbTx): Promise<BatchTxInput>;
};

export async function runBatchTx(start: BatchTxInput | PendingMoveIn): Promise<BatchTxResult> {
  const now = start.now ?? Date.now;
  const left = (): number => {
    if (start.signal?.aborted) throw new BatchError('unavailable', {}, 'collab 종료 중 — 묶음 취소');
    const ms = start.deadline - now();
    if (ms <= 0) throw new BatchError('unavailable', {}, '묶음 기한을 넘김');
    return Math.min(ms, 2_147_483_647);
  };
  const { req, areaId, ver, handler } = start;
  // 본문이 끝난 뒤(COMMIT 중) 난 오류는 결과 불명이다 — 본문 안에서 난 오류는 확실히 되돌려졌다(TP2403b-01)
  let bodyDone = false;
  try {
    return await start.db.transaction(async (tx: DbTx) => {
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
    // F-1176 · 수정 1 TP6G7B-03: 중지 타입 새로 쓰기 판정 — 가장 먼저 types.rules 공유 자문 잠금(api 타입 쓰기 · 매핑 수정 = types.rules 배타 → 시스템 행과 같은 방향).
    // 시스템 행(FOR NO KEY UPDATE)을 쥔 뒤 잡으면 매핑 수정과 교착한다. 중지면 아무것도 넣지 않고 422 rejected(issues type_retired — api가 CONFLICT_STATE · retired로)
    const typeUses = 'plan' in start ? undefined : start.typeUses;
    if (typeUses && typeUses.length > 0) {
      const judged = await lockTypeKeys(tx, typeAbsOf(typeUses));
      const paths = [...new Set(typeUses.filter((u) => judged.get(typeUseKey(u)) != null).map((u) => `entities.${u.entityId}.attrs.${u.attrId}`))].sort();
      if (paths.length > 0) {
        throw new BatchError('rejected', { issues: paths.map((path) => ({ code: TYPE_RETIRED_ISSUE, path })) }, `사용 중지한 타입(${retiredAbs(judged).join(', ')})을 다시 쓰는 묶음이라 거절함`);
      }
      await step();
    }
    // 시스템 코드(잠금 전 읽기 — 잠글 행을 고르기 위해서만)
    const [a0] = rowsOf<{ system_code: string; name: string }>(await tx.execute(sql`select system_code, name from catalog.areas where id = ${areaId}`));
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
    // 시스템 복구(move_revert — TP5103-01)는 실행자를 다시 보지 않는다: 빼기 뒤 권한이 회수돼도 원본을 되살린다(감사 · 기록의 실행자는 그대로)
    const verdict = handler.systemRecovery ? null : judgeBatchActor(u ? userFromRow(u) : null, req.actor.sessRev, a0.system_code, todayStr(), handler.actorPerm);
    if (verdict) throw new BatchError(verdict);
    await step();
    const [area] = rowsOf<{ deleted_at: Date | null }>(await tx.execute(sql`select deleted_at from catalog.areas where id = ${areaId} for share`));
    if (!area || area.deleted_at !== null) throw new BatchError('not_found');
    /*
     * 버전 행은 처음부터 FOR NO KEY UPDATE로 잠근다(TPG6F39-02 · T-P3-013) — 뒤에서 작성 상태를 기록하므로, 공유로 잠근 뒤 올리면 그 행에 FOR UPDATE로
     * 줄 선 PUT …/work와 교착할 수 있다. 기록(recordWork)은 재응답 · 거절이 갈린 뒤에만 — 재응답이 그 뒤의 작업 완료를 풀지 않게.
     */
    const refs = 'plan' in start ? start.versions : start.moveRefs?.versions;
    if (refs) {
      // 다음 이동의 대상도 이번 참조일 수 있다. API의 두 영역 잠금과 같은 순서로 대상과 참조를 먼저 잠근다.
      const versions = refs.map((d) => sql`(${d.areaId}::uuid, ${d.ver}::int)`);
      await tx.execute(sql`select area_id from model.model_versions where (area_id, ver) in (${sql.join(versions, sql`, `)})
        order by area_id, ver for no key update`);
    }
    const v = await lockVersion(tx, areaId, ver);
    if (!v) throw new BatchError('not_found');
    if (v.state === 'confirmed') throw new BatchError('confirmed');
    if (v.state !== 'edit' || (v.frozen && !handler.systemRecovery)) throw new BatchError('locked');

    // 같은 requestKey의 첫 결과(멱등 — DB 근거)
    await step();
    // TP5403-02 수정 2: 사전 조회 뒤 같은 키의 첫 요청이 커밋됐을 수 있다 — 여기서도 이 요청의 영역 · 버전으로 견준다
    const replay = await handler.replay(tx, req, { areaId, ver });
    if (replay) return { kind: 'replayed', reply: replay } as BatchTxResult;
    const o = 'plan' in start ? await start.plan(tx) : start;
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
        throw new BatchError('plan_changed', { review: o.handler.refineReview ? await o.handler.refineReview(tx, req, o.ctx, review) : review });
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
    // (TP5103-06) 고정을 넘어 커밋하는 시스템 복구 — 같은 트랜잭션에서 고정 무효화(rev + 1).
    // (F-1615) 이 인스턴스가 모르는 고정도 있다: 다른 인스턴스가 메모리에 고정한 직후 · api가 고정 칸을 기록하기 전이면 v.frozen · memFrozen 모두 거짓이다.
    // 그래서 시스템 복구 커밋은 언제나 rev를 올린다 — 버전 행 잠금(FOR NO KEY UPDATE) 아래 고정 기록(rev = expectedRev)과 DB 순서로 직렬화돼,
    // 복구보다 먼저 잡은 고정은 기록 · 확정 신청 커밋에서 409 CONFLICT_STALE_REVISION이 된다. 감사의 freezeVoided는 이 인스턴스가 본 고정만 적는다.
    const freezeVoided = !!o.handler.systemRecovery && (v.frozen || !!o.memFrozen);
    if (o.handler.systemRecovery) await tx.execute(freezeVoidSql(areaId, ver));
    // 문서를 바꾸지 않은 묶음(대상이 모두 건너뛰어짐 — applied 0)은 작성 상태를 건드리지 않는다: 작업 완료를 풀지 않고 그 감사 · outbox도 없다(TP3013-04)
    const wrote = o.keys.length > 0 || (o.built.applied ?? 0) > 0;
    if (wrote) try {
      await recordWork(tx, areaId, ver, v, { id: req.actor.id, name: req.actor.name, ip: req.origin.ip });
    } catch (e) {
      throw e instanceof AuditFailedError ? new BatchError('audit_failed', {}, e.message) : e;
    }
    // 전체 되돌리기 알림(T-P3-704 F-811) — 접속자는 이 순간의 것(받는 사람 거르기는 worker)
    if (o.built.restoreAll && (o.built.applied ?? 0) > 0) {
      await putOutbox(tx, notifyOutbox('model.restore_all', {
        areaId, ver, changeBatchId: o.ctx.changeBatchId, by: req.actor.id, label: o.built.restoreAll.label, applied: o.built.applied!, editors: o.editors?.() ?? [],
      }));
    }
    left();
    try {
      await insertAudit(tx, {
        actor: { id: req.actor.id, name: req.actor.name }, ip: req.origin.ip, kind: req.audit.kind === 'admin' ? 'admin' : 'work',
        act: req.audit.act, target: req.audit.target, why: req.audit.why, sysCode: req.audit.sysCode,
        before: (req.audit.before ?? null) as AuditJsonObject | null,
        after: { ...(req.audit.after ?? {}), ...(o.built.auditAfter ?? {}), ...(freezeVoided ? { freezeVoided: true } : {}), changeBatchId: o.ctx.changeBatchId, seqFrom: o.seq, seqTo: o.seq, ...(req.origin.requestId ? { requestId: req.origin.requestId } : {}) } as AuditJsonObject,
      });
    } catch (e) {
      throw new BatchError('audit_failed', {}, `감사 넣기 실패 — ${(e as Error).message}`);
    }
    left();
    // 수정 1 TP5407-02 — 묶음이 보안 값을 바꾼 속성마다 보안 감사(F-1688 — 묶음 감사 행과 같은 거래 · 같은 실행자 · 묶음 순번)
    if (o.sec && o.sec.length > 0) {
      try {
        for (const input of secAuditInputs(o.sec, { areaId, areaName: a0.name, ver, seq: o.seq, sysCode: a0.system_code, actor: { id: req.actor.id, name: req.actor.name } })) {
          await insertAudit(tx, { ...input, ip: req.origin.ip });
        }
      } catch (e) {
        throw new BatchError('audit_failed', {}, `보안 감사 넣기 실패 — ${(e as Error).message}`);
      }
      left();
    }
    if (o.moveRefs) {
      await o.moveRefs.write(tx);
      left();
    }
    return { kind: 'done' } as BatchTxResult;
  }
}
