// 지운 항목 완전히 지우기(T-P3-013 · F-529 · BH-model-516 · D-107 — 되살릴 수 없다).
// 첫 결과의 근거 = change_batches.request_key(kind purge) + 그 묶음의 감사 after(fp) — 지움과 같은 트랜잭션. 판정은 rules trashPurgeReplay.
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { schema, type AuditRowInput, type DbTx } from '@neodb/db';
import {
  TRASH_PURGE_ACT, trashGroupSame, trashPurgeAudit, trashPurgeRecordOf,
  type CollabPurgeReply, type CollabPurgeRequest, type TrashGroupNow, type TrashPurgedGroup,
} from '@neodb/domain';
import { trashPurgeFingerprint, trashPurgeReplay } from '@neodb/rules';
import { rowsOf } from '../batch/kinds/shared.js';
import { writeAudit } from '../work.js';
import { EditError, checkReplayed, runEdit, type EditDeps } from './run.js';
import { purgeItems, trashGroupOf } from './trash.js';

type AuditRow = NonNullable<AuditRowInput['after']>;
const refuse = (reason: Extract<CollabPurgeReply, { ok: false }>['reason'], group: TrashGroupNow | null = null): CollabPurgeReply => ({ ok: false, reason, group });
const headOf = ({ grp, label, at, by, n }: TrashGroupNow): TrashPurgedGroup => ({ grp, label, at, by, n: { ...n } });

async function replayOf(tx: DbTx, q: CollabPurgeRequest): Promise<CollabPurgeReply | null> {
  const [cb] = rowsOf<{ id: string; kind: string; area_id: string; ver: number; seq_to: string | null; at: string | Date }>(
    await tx.execute(sql`select id, kind, area_id, ver, seq_to, at from model.change_batches where request_key = ${q.requestKey}`));
  if (!cb) return null;
  const [a] = rowsOf<{ after: unknown }>(await tx.execute(sql`select after from audit.events
    where act = ${TRASH_PURGE_ACT} and after->>'changeBatchId' = ${cb.id} order by id limit 1`));
  const r = trashPurgeReplay(trashPurgeRecordOf(a?.after), q);
  if (r.kind === 'reused') return refuse('key_reused');
  if (r.kind === 'unknown' || cb.kind !== 'purge' || cb.area_id !== q.areaId || Number(cb.ver) !== q.ver || cb.seq_to === null) {
    throw new EditError(500, `첫 결과의 기록을 읽을 수 없음(묶음 ${cb.id}) — 지우지 않음`);
  }
  return { ok: true, seq: Number(cb.seq_to), at: new Date(cb.at).toISOString(), changeBatchId: cb.id, group: r.group, replayed: true };
}

export async function purgeTrash(deps: EditDeps, q: CollabPurgeRequest): Promise<CollabPurgeReply> {
  const r = await runEdit<CollabPurgeReply>(deps, q, {
    refuse,
    replay: (tx) => replayOf(tx, q),
    async plan(_tx, doc, lastSeq) {
      // 바뀜 · 없음은 판정한 문서의 저장 순번(lastSeq)과 함께(F-1160) — 화면이 그 순번까지 따라오면 같은 묶음을 본다
      const g = trashGroupOf(doc, q.grp);
      if (!g) return { reply: { ...refuse('group_gone'), seq: lastSeq } };
      if (!trashGroupSame(q.itemKeys, g.now.itemKeys)) return { reply: { ...refuse('group_changed', g.now), seq: lastSeq } };
      purgeItems(doc, g.items);
      const id = randomUUID(), at = new Date(), group = headOf(g.now);
      return {
        write: {
          batchId: id,
          keys: g.items.map((i) => i.id),
          async before(tx, seq) {
            await tx.insert(schema.changeBatches).values({ id, areaId: q.areaId, ver: q.ver, kind: 'purge', by: q.actor.id, at, seqFrom: seq, seqTo: seq, requestKey: q.requestKey });
          },
          async after(tx, sysCode) {
            const audit = trashPurgeAudit({ sysCode, sysName: q.audit.sysName, areaName: q.audit.areaName, ver: q.ver, group, changeBatchId: id, requestKey: q.requestKey, fingerprint: trashPurgeFingerprint(q) });
            await writeAudit(tx, { ...audit, before: null, after: audit.after as AuditRow, actor: { id: q.actor.id, name: q.actor.name }, ip: q.origin.ip });
          },
          reply: (seq) => ({ ok: true, seq, at: at.toISOString(), changeBatchId: id, group, replayed: false }),
        },
      };
    },
  });
  if (r.ok && r.replayed) await checkReplayed(deps, q.areaId, q.ver, r.seq, `[collab] 완전히 지우기 ${q.areaId}:${q.ver}`);
  return r;
}
