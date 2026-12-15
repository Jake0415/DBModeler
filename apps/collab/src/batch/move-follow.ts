import { sql } from 'drizzle-orm';
import { insertAudit, type DbTx } from '@neodb/db';
import { docName, moveRequestKey, parseBatchRequest, type BatchRequest, type MoveInPayload } from '@neodb/model-doc';
import type { Ctx, DocCtl } from '../doc-ctl.js';
import { rowsOf } from './kinds/shared.js';
import type { BatchDeps, planBatch } from './run.js';
import { runBatchTx } from './tx.js';
import { BatchError, type ExtraDocRef } from './types.js';

type Area = { areaId: string; name: string };
type Candidate = Area & { ver: number; baseSeq: number };

export interface MoveRefs {
  versions: ExtraDocRef[];
  end(): void;
  prepare(entityId: string, build: typeof planBatch): (tx: DbTx) => Promise<void>;
  publish(): void;
  invalidate(): void;
}

/** 대상 버전 잠금을 참조 결과 감사까지 유지한다. 다음 이동의 API도 이 잠금을 얻은 뒤 참조를 읽는다. */
export async function beginMoveIn(deps: BatchDeps, target: DocCtl, req: BatchRequest, deadline: number): Promise<MoveRefs> {
  const { moveKey, outBatchId, source, entityId } = req.payload as MoveInPayload;
  const [plan] = rowsOf<{ candidates: Candidate[]; later: Area[] }>(await deps.store.db.execute(sql`
    select o.after->'refsFollow' as candidates, o.after->'refsLater' as later from audit.events o
     where o.actor_id = ${req.actor.id} and o.after->>'changeBatchId' = ${outBatchId} and o.after->>'move' = 'out'
     limit 1`));
  if (!plan) throw new BatchError('unavailable');
  const docs = new Map<string, DocCtl>([[target.name, target]]);
  const release: Array<() => void> = [];
  const end = () => { for (const close of release.reverse()) close(); };
  try {
    // DB 잠금을 잡기 전에 적재하고, 서로의 대상이 참조 영역인 두 이동도 같은 순서로 쓰기 문을 닫는다.
    for (const { areaId, ver } of plan.candidates) {
      const name = docName(areaId, ver);
      if (docs.has(name) || areaId === source.areaId || areaId === target.areaId) continue;
      const t = await deps.store.readTarget(areaId, ver);
      if (t?.state !== 'edit' || t.systemCode !== target.systemCode) continue;
      const conn = await deps.openDoc(name, { areaId, ver, ...t } as Ctx);
      release.push(() => { void conn.disconnect().catch(() => undefined); });
      const ctl = deps.ctls.get(name);
      if (ctl && !ctl.dead) docs.set(name, ctl);
    }
    for (const name of [...docs.keys()].sort()) {
      release.push(await docs.get(name)!.batchBegin(deadline, deps.signal));
    }
  } catch (e) {
    end();
    throw e;
  }

  const written: Array<{ ctl: DocCtl; applied: () => void }> = [];
  return {
    versions: [...docs.values()].map(({ areaId, ver }) => ({ areaId, ver })),
    end,
    publish() { for (const doc of written) doc.applied(); },
    invalidate() { for (const doc of written) doc.ctl.invalidate('이동 커밋 결과 불명'); },
    prepare(newId, build) {
      const handler = deps.kinds.get('move_follow')!;
      const steps = plan.candidates.map(({ areaId, ver, baseSeq, name }) => {
        const ctl = docs.get(docName(areaId, ver));
        const area = { areaId, name };
        if (!ctl || ctl === target || ctl.isFrozen) return { area };
        const follow = parseBatchRequest({
          kind: 'move_follow', requestKey: moveRequestKey('move_follow', moveKey, areaId), baseSeq,
          expect: req.expect, actor: req.actor, origin: req.origin,
          audit: { ...req.audit, after: { outBatchId, requestKey: req.audit.after?.requestKey, areaId } },
          payload: { moveKey, from: { areaId: source.areaId, entityId }, to: { areaId: target.areaId, entityId: newId } },
        });
        if (!follow) return { area };
        const step = build(deps, ctl, handler, follow, areaId, ver, deadline, deps.now ?? Date.now, `[collab] 이동 ${moveKey} 참조 ${areaId}`);
        if ('status' in step || !step.input.built.applied) return { area };
        return { area, ctl, step };
      });
      return async (tx) => {
        const followed: Area[] = [], later = [...plan.later];
        for (const { area, ctl, step } of steps) {
          if (!step) { later.push(area); continue; }
          try {
            // 저장점에서 버전 · 작업 완료 · 동료 편집을 다시 검사한다. 실패한 영역만 다음으로 남긴다.
            const result = await runBatchTx({ ...step.input, db: tx });
            if (result.kind === 'done') written.push({ ctl, applied: step.applied });
            followed.push(area);
          } catch (e) {
            if (e instanceof BatchError && e.code === 'audit_failed') throw e;
            if (e instanceof BatchError && e.extra.ownerConflict) ctl.ownerConflict();
            deps.log(`[collab] 이동 ${moveKey} 참조 ${area.areaId} 반영 실패: ${(e as Error).message}`);
            later.push(area);
          }
        }
        try {
          await insertAudit(tx, { act: '엔터티 이동 참조 결과', target: outBatchId, actor: req.actor, sysCode: req.audit.sysCode, ip: req.origin.ip,
            after: { move: 'refs', refsFollowed: followed, refsLater: later } });
        } catch {
          throw new BatchError('audit_failed', {}, '엔터티 이동 참조 결과 감사 저장 실패');
        }
      };
    },
  };
}
