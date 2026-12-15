import { sql } from 'drizzle-orm';
import { insertAudit } from '@neodb/db';
import { moveRequestKey, type MoveReply, type MoveRequest } from '@neodb/model-doc';
import { rowsOf } from './kinds/shared.js';
import type { BatchDeps, runBatch } from './run.js';

type Area = { areaId: string; name: string };
type Candidate = Area & { ver: number; baseSeq: number };

/** 같은 이동 키의 실행 문 안에서 호출한다. 시작 후 프로세스가 멈추면 빼기 감사의 계획과 각 문서의 묶음 키로 이어간다. */
export async function followMoveRefs(deps: BatchDeps, m: MoveRequest, key: string, reply: MoveReply, requestId: string | null, run: typeof runBatch) {
  const outId = reply.out.changeBatchId;
  const [plan] = rowsOf<{ candidates: Candidate[]; later: Area[] }>(await deps.store.db.execute(sql`
    select o.after->'refsFollow' as candidates, o.after->'refsLater' as later from audit.events o
     where o.actor_id = ${m.actor.id} and o.after->>'changeBatchId' = ${outId} and o.after->>'move' = 'out'
       and not exists (select 1 from audit.events f where f.target = ${outId} and f.after->>'move' = 'refs')
     limit 1`));
  if (!plan?.candidates?.length) return;

  for (const ref of plan.candidates) {
    const step = await run(deps, ref.areaId, ref.ver, {
      kind: 'move_follow', requestKey: moveRequestKey('move_follow', key, ref.areaId), baseSeq: ref.baseSeq,
      expect: { importBatchId: null, importBatchRev: null }, actor: m.actor, origin: m.origin,
      audit: { ...m.audit, after: { outBatchId: outId, requestKey: m.requestKey, areaId: ref.areaId } },
      payload: { moveKey: key, from: { areaId: m.from.areaId, entityId: m.entityId }, to: { areaId: m.to.areaId, entityId: reply.entityId } },
    }, requestId);
    if (step.status !== 200) deps.log(`[collab] 이동 ${key} 참조 ${ref.areaId} 반영 응답 ${step.status}`);
  }

  await deps.store.db.transaction(async (tx) => {
    // 결과 불명인 단계도 커밋 여부로 분류한다. 단계와 같은 시스템 잠금 아래에서 실제로 바뀐 참조만 센다.
    await tx.execute(sql`select code from catalog.systems where code = ${m.audit.sysCode} for no key update`);
    const applied = rowsOf<{ area_id: string }>(await tx.execute(sql`select after->>'areaId' as area_id from audit.events
      where actor_id = ${m.actor.id} and after->>'outBatchId' = ${outId} and after->>'move' = 'follow'
        and jsonb_array_length(after->'ids') > 0`));
    const done = new Set(applied.map((a) => a.area_id));
    const followed: Area[] = [], later = [...plan.later];
    for (const { areaId, name } of plan.candidates) (done.has(areaId) ? followed : later).push({ areaId, name });
    await insertAudit(tx, { act: '엔터티 이동 참조 결과', target: outId, actor: m.actor, sysCode: m.audit.sysCode, ip: m.origin.ip,
      after: { move: 'refs', refsFollowed: followed, refsLater: later } });
  });
}
