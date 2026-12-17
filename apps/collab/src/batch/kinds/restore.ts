// 종류 restore — 항목 단위 가져오기 취소(T-P2-403b 할 일 5 · F-427 · F-443 서버 몫).
// collab은 removeIds(api undoRemoveSet이 계산한 최종 삭제 집합 — 미리 보기 · 응답과 같은 집합)만 지운다. alsoRemove는 기록용 — 다시 계산하거나 넓히지 않는다.
// 지우기 = 제자리 지움(같은 grp = 새 restore 묶음 id). 지우는 엔터티에 이어진 관계도 같은 grp로(deleteEntity 규칙).
// 시점 = before_restore · change_batches kind = restore · 업무 상태 = 원래 묶음 undone_by = 새 묶음 id · 가져오기 묶음 행 applied → undone · rev + 1.
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { deleteEntity, entitiesMap, isLive, memosMap, relationsMap, viewsMap, type BatchRequest, type DelMark, type RestorePayload } from '@neodb/model-doc';
import { BatchError, type BatchKindHandler, type ReviewKind } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: BatchRequest): RestorePayload => req.payload as RestorePayload;
type M = Y.Map<unknown>;

/**
 * (TP6302-02) build 전에 DB에서 읽는 근거 — 취소할 가져오기 묶음(change_batches = payload.changeBatchId)이 실제로 쓴 항목 키(item_changes).
 * 보기 지움 대상을 그 묶음이 만든 보기로 한정한다(imp 칸만 보면 사용자가 복제 · 수정한 보기 등 다른 보기의 같은 표지도 지울 수 있다). 없으면 보기를 지우지 않는다.
 */
export interface RestorePrepared { madeKeys: string[] }

/**
 * F-1672 · TP6302-02: 취소로 지울 가져온 테이블 보기 — ① 그 가져오기 묶음이 실제로 만든 보기(item_changes 근거 + imp = 가져오기 묶음 id)
 * ② 살아 있음 ③ 취소 뒤 살아 있는 엔터티가 위치에 하나도 없음 ④ 그 보기에 살아 있는 메모가 없음(메모만 남은 보기를 지우면 메모에 닿을 수 없다).
 * 사용자가 다른 엔터티를 놓았거나 일부만 취소한 보기 · 메모가 있는 보기는 그대로 둔다.
 */
function viewsToDrop(doc: Y.Doc, imp: string | null | undefined, made: ReadonlySet<string>, removedEnts: ReadonlySet<string>): string[] {
  if (!imp || made.size === 0) return [];
  const ents = entitiesMap(doc);
  const liveAfter = (eid: string) => !removedEnts.has(eid) && isLive(ents.get(eid));
  const memoViews = new Set<unknown>();
  memosMap(doc).forEach((m) => { if (m instanceof Y.Map && isLive(m)) memoViews.add(m.get('view')); });
  const out: string[] = [];
  viewsMap(doc).forEach((v, vid) => {
    if (!made.has(vid) || !(v instanceof Y.Map) || v.get('imp') !== imp || !isLive(v) || memoViews.has(vid)) return;
    const pos = v.get('pos');
    if (pos instanceof Y.Map && [...(pos as M).keys()].some(liveAfter)) return;
    out.push(vid);
  });
  return out.sort();
}

export const restoreKind: BatchKindHandler = {
  kind: 'restore',
  checkpointKind: 'before_restore',
  batchKind: 'restore',

  async replay(q, req) {
    const p = payloadOf(req);
    const [b] = rowsOf<{ status: string; rev: string }>(await q.execute(sql`select status, rev from intake.batches where id = ${req.expect.importBatchId}`));
    if (!b || b.status !== 'undone' || Number(b.rev) !== req.expect.importBatchRev! + 1) return null;
    const [cb] = rowsOf<{ undone_by: string | null }>(await q.execute(sql`select undone_by from model.change_batches where id = ${p.changeBatchId}`));
    return cb?.undone_by ? replyOf(q, cb.undone_by) : null;
  },

  async prepare(q, req): Promise<RestorePrepared> {
    const p = payloadOf(req);
    // 그 묶음의 순번 구간 안에서만 찾는다((area_id, ver, seq) 색인 — batch_id만으로는 영역 전체를 훑는다)
    const rows = rowsOf<{ k: string }>(await q.execute(sql`select distinct ic.item_key as k from model.change_batches cb
      join model.item_changes ic on ic.area_id = cb.area_id and ic.ver = cb.ver and ic.seq >= cb.seq_from and ic.seq <= coalesce(cb.seq_to, cb.seq_from)
        and ic.batch_id = cb.id
      where cb.id = ${p.changeBatchId}`));
    return { madeKeys: rows.map((r) => r.k) };
  },

  build(doc, req, ctx, prepared) {
    const p = payloadOf(req);
    const ents = entitiesMap(doc), rels = relationsMap(doc);
    const remove = new Set(p.removeIds);
    const mark: DelMark = { at: ctx.at, by: req.actor.id, grp: ctx.changeBatchId };
    // 지울 엔터티 · 그 엔터티의 속성 · 그 엔터티에 이어진 관계 = 동료 편집 보호 대상
    const watch = new Map<string, ReviewKind>();
    const entOfAttr = new Map<string, string>();
    ents.forEach((e, id) => {
      const am = e instanceof Y.Map ? e.get('attrs') : undefined;
      if (am instanceof Y.Map) (am as Y.Map<M>).forEach((_a, aid) => entOfAttr.set(aid, id));
    });
    const removedEnts = new Set([...remove].filter((id) => ents.has(id)));
    for (const id of remove) watch.set(id, ents.has(id) ? 'entity' : rels.has(id) ? 'relation' : 'attr');
    for (const id of removedEnts) {
      const am = ents.get(id)!.get('attrs');
      if (am instanceof Y.Map) (am as Y.Map<M>).forEach((_a, aid) => watch.set(aid, 'attr'));
    }
    rels.forEach((r, id) => { if (removedEnts.has(String(r.get('from'))) || removedEnts.has(String(r.get('to')))) watch.set(id, 'relation'); });
    // TP6302-02: 지울 보기도 동료 편집 보호 대상 — baseSeq 뒤 그 보기(이름 · 배치 · 위치)를 고쳤으면 공통 흐름이 409 plan_changed(review kind view)로 알리고 지우지 않는다
    const dropViews = viewsToDrop(doc, req.expect.importBatchId, new Set((prepared as RestorePrepared | undefined)?.madeKeys ?? []), removedEnts);
    for (const vid of dropViews) watch.set(vid, 'view');
    doc.transact(() => {
      for (const id of removedEnts) if (isLive(ents.get(id))) deleteEntity(doc, id, { by: mark.by, at: mark.at, grp: mark.grp });
      for (const id of remove) {
        if (removedEnts.has(id)) continue;
        const r = rels.get(id);
        if (r !== undefined) { if (isLive(r)) r.set('del', mark); continue; }
        const eid = entOfAttr.get(id);
        if (eid === undefined || removedEnts.has(eid)) continue;
        const a = (ents.get(eid)!.get('attrs') as Y.Map<M>).get(id);
        if (isLive(a)) a.set('del', mark);
      }
      // T-P6-302 F-1672: 그 가져오기 묶음이 만든 보기는 취소 뒤 살아 있는 엔터티 · 메모가 없으면 같은 grp로 지운다(viewsToDrop). 보기 id는 removeIds 밖(api 계산 그대로).
      const views = viewsMap(doc);
      for (const vid of dropViews) views.get(vid)!.set('del', mark);
    });
    return {
      createdIds: [], linkedRelIds: [], review: [], watch, fileHash: null, checkpointLabel: '엑셀 가져오기 취소 전',
      // 지울 엔터티에 이어진(가져오기가 만들지 않은) 관계가 그사이 바뀌거나 생김 = 새 관계
      whyOf: (id) => (watch.get(id) === 'relation' && !remove.has(id) ? 'new-relation' : 'changed'),
    };
  },

  /**
   * 관계가 baseSeq 뒤 처음 생겼을 때만 ‘새 관계’ — 이미 있던 관계를 고친 것은 ‘바뀜’(F-649). 앞 존재 = baseSeq까지의 항목 변경 기록,
   * 또는 처음 상태(순번 0 체크포인트 — 확정본에서 시작한 버전 등은 항목 변경 기록이 없다).
   */
  async refineReview(tx, req, ctx, review) {
    const ids = review.filter((r) => r.why === 'new-relation').map((r) => r.id);
    if (ids.length === 0) return review;
    const old = new Set(rowsOf<{ k: string }>(await tx.execute(sql`select distinct item_key as k from model.item_changes
      where area_id = ${ctx.areaId} and ver = ${ctx.ver} and seq <= ${req.baseSeq} and item_key = any(${sql.param(ids)}::text[])`)).map((r) => r.k));
    if (ids.some((id) => !old.has(id))) {
      const [cp] = rowsOf<{ state: Buffer }>(await tx.execute(sql`select state from model.ydoc_checkpoints where area_id = ${ctx.areaId} and ver = ${ctx.ver} and seq = 0 limit 1`));
      if (cp) {
        const d = new Y.Doc();
        Y.applyUpdate(d, new Uint8Array(cp.state));
        for (const id of ids) if (relationsMap(d).has(id)) old.add(id);
        d.destroy();
      }
    }
    return review.map((r) => (r.why === 'new-relation' && old.has(r.id) ? { ...r, why: 'changed' as const } : r));
  },

  async check(tx, req, ctx) {
    const p = payloadOf(req);
    const [b] = rowsOf<{ status: string; rev: string; change_batch_id: string | null }>(
      await tx.execute(sql`select status, rev, change_batch_id from intake.batches where id = ${req.expect.importBatchId}`));
    if (!b) throw new BatchError('not_found', {}, '가져오기 묶음이 없습니다');
    if (b.status !== 'applied' || Number(b.rev) !== req.expect.importBatchRev || b.change_batch_id !== p.changeBatchId) throw new BatchError('stale');
    const [cb] = rowsOf<{ area_id: string; ver: number; undone_by: string | null }>(
      await tx.execute(sql`select area_id, ver, undone_by from model.change_batches where id = ${p.changeBatchId} for update`));
    if (!cb || cb.area_id !== ctx.areaId || Number(cb.ver) !== ctx.ver || cb.undone_by !== null) throw new BatchError('stale');
  },

  async businessTx(tx, req, ctx) {
    const p = payloadOf(req);
    await tx.execute(sql`update model.change_batches set undone_by = ${ctx.changeBatchId} where id = ${p.changeBatchId} and undone_by is null`);
    await tx.execute(sql`update intake.batches set status = 'undone', rev = rev + 1, updated_at = now() where id = ${req.expect.importBatchId}`);
  },
};
