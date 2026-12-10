// 물리에 반영(T-P3-013 · F-689 · BH-model-501 · 502) — 지금 모델의 스냅샷을 model.phys_bases에 저장하고 문서 meta.pm이 그것을 가리키게 한다(한 트랜잭션).
// undoTo = 그 영역에 저장된 기준으로 되돌린다(null = 반영 전). 이미 같으면 아무것도 쓰지 않는다.
import { readPhysBasis, savePhysBasis } from '@neodb/db';
import type { CollabReflectReply, CollabReflectRequest, PhysBasisInfo } from '@neodb/domain';
import { canonicalize, metaMap, physBasisOf, physSnapshotOf, reflectToPhys, type PhysBasis } from '@neodb/model-doc';
import { sha256Hex } from '../auth/session.js';
import { EditError, runEdit, type EditDeps } from './run.js';

const infoOf = (p: PhysBasis | null): PhysBasisInfo | null => (p ? { n: p.n, hash: p.hash, at: p.at, by: p.by } : null);
const nothing = async (): Promise<void> => undefined;

export function reflectPhys(deps: EditDeps, q: CollabReflectRequest): Promise<CollabReflectReply> {
  return runEdit<CollabReflectReply>(deps, q, {
    refuse: (reason) => ({ ok: false, reason }),
    async plan(tx, doc, lastSeq) {
      const cur = physBasisOf(doc);
      if ((cur?.hash ?? null) !== q.expectHash) return { reply: { ok: false, reason: 'basis_changed' } };
      const snap = q.undoTo === undefined ? physSnapshotOf(doc) : null;
      const hash = snap ? sha256Hex(canonicalize(snap)) : (q.undoTo ?? null);
      if ((cur?.hash ?? null) === hash) return { reply: { ok: true, seq: lastSeq, basis: infoOf(cur), same: true } };
      if (!snap && hash !== null && (await readPhysBasis(tx, q.areaId, hash)) === null) throw new EditError(400, '이 영역에 저장된 물리 기준이 아닙니다');
      let basis: PhysBasisInfo | null = null;
      if (hash === null) doc.transact(() => { metaMap(doc).delete('pm'); });
      else basis = infoOf(reflectToPhys(doc, { hash, by: q.actor.id }));
      return {
        write: {
          batchId: null,
          keys: [],
          before: snap ? async (t) => { await savePhysBasis(t, { areaId: q.areaId, ver: q.ver, hash: hash!, body: snap as unknown as Record<string, unknown>, by: q.actor.id }); } : nothing,
          after: nothing,
          reply: (seq) => ({ ok: true, seq, basis, same: false }),
        },
      };
    },
  });
}
