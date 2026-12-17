// 종류 import_excel — 기존 영역 ‘추가만’(T-P2-403b 할 일 4 · D-038 ③-㉡ · RV-R02). 지금 api가 409(collab_apply_pending)로 막던 경로를 실제로 반영한다.
// 처리: 공용 빌더(@neodb/model-doc buildImport)를 collab 현재 문서의 작업용 사본에 — target 관계는 기존 엔터티 안정 id에 잇고 linkedRelIds에 담는다.
// 시점 = before_import(‘엑셀 가져오기 전 — <파일명>’) · 업무 상태 = 가져오기 묶음 행 ready → applied · applied_at · change_batch_id · rev + 1.
// 이름 충돌 최종 검사(26 §2 ⑤ · ⑥ — TP2403b-03): 추가 · 되살릴 테이블의 논리명 · 물리명이 같은 시스템 전체 작업본(참조 엔터티 제외)의 살아 있는 엔터티와 같으면
//   재검토(same-name) → 409 plan_changed. 대상 문서는 build에서(작업용 사본), 다른 영역은 guard에서 시스템 잠금 아래 DB 최신 작업본으로 본다.
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { latestCheckpoint, schema, updatesAfter, type DbTx } from '@neodb/db';
import {
  buildImport, entitiesMap, importLowName, isLive, liveItems, relationsMap, type BatchRequest, type BatchReviewItem, type ImportExcelPayload,
} from '@neodb/model-doc';
import { BatchError, type BatchKindHandler, type ReviewKind } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: BatchRequest): ImportExcelPayload => req.payload as ImportExcelPayload;

/** 이름을 비교할 엔터티(살아 있는 · 참조 아닌) */
export interface NameEntity { id: string; phys: string; name: string }

/**
 * 추가 · 되살릴 테이블과 논리명 또는 물리명(정규형 — @neodb/rules lowName과 같음)이 같은 엔터티 id — 계획(planModelDef ‘이미 있음’)과 같은 비교.
 * 되살리는 엔터티 자신(revive.entityId)은 빼고 본다.
 */
export function importNameClashes(p: Pick<ImportExcelPayload, 'draft' | 'plan'>, entities: Iterable<NameEntity>): string[] {
  const acts = new Map(p.plan.tables.filter((t) => t.action === 'add' || t.action === 'revive').map((t) => [importLowName(t.phys), t]));
  const tables = p.draft.tables.filter((t) => acts.has(importLowName(t.phys)));
  if (tables.length === 0) return [];
  const phys = new Map<string, string | null>(), logical = new Map<string, string | null>();
  for (const t of tables) {
    const self = acts.get(importLowName(t.phys))!.revive?.entityId ?? null;
    phys.set(importLowName(t.phys), self);
    const lg = importLowName(t.logical || t.phys); // 빈 논리명은 물리명으로 저장(계획과 같음)
    if (lg) logical.set(lg, self);
  }
  const out = new Set<string>();
  for (const e of entities) {
    const pk = e.phys ? importLowName(e.phys) : '', nk = importLowName(e.name);
    const hitP = pk !== '' && phys.has(pk) && phys.get(pk) !== e.id;
    const hitN = nk !== '' && logical.has(nk) && logical.get(nk) !== e.id;
    if (hitP || hitN) out.add(e.id);
  }
  return [...out].sort();
}

/** 문서의 살아 있는 · 참조 아닌 엔터티 */
const nameEntitiesOf = (doc: Y.Doc): NameEntity[] => liveItems(doc).entities.filter((e) => !e.ref).map((e) => ({ id: e.id, phys: e.phys, name: e.name }));

export const importExcelKind: BatchKindHandler = {
  kind: 'import_excel',
  checkpointKind: 'before_import',
  batchKind: 'import_excel',

  async replay(q, req) {
    const [b] = rowsOf<{ status: string; rev: string; change_batch_id: string | null }>(
      await q.execute(sql`select status, rev, change_batch_id from intake.batches where id = ${req.expect.importBatchId}`));
    if (!b || b.status !== 'applied' || !b.change_batch_id || Number(b.rev) !== req.expect.importBatchRev! + 1) return null;
    return replyOf(q, b.change_batch_id);
  },

  build(doc, req) {
    const p = payloadOf(req);
    const watch = new Map<string, ReviewKind>();
    const ents = entitiesMap(doc);
    const attrsOf = (id: string): Map<string, { get(k: string): unknown }> | null => {
      const am = ents.get(id)?.get('attrs');
      return am instanceof Y.Map ? (am as unknown as Map<string, { get(k: string): unknown }>) : null;
    };
    // 동료 편집 보호 대상(안정 id) — target 부모 엔터티 · 그 FK 대상 속성, 되살릴 엔터티
    for (const r of p.plan.relations) {
      if (r.status !== 'new' || !r.take || r.parentKind !== 'target' || !r.parentEntityId) continue;
      watch.set(r.parentEntityId, 'entity');
      const want = new Set(r.columns.map((c) => importLowName(c.parentCol)));
      attrsOf(r.parentEntityId)?.forEach((a, aid) => { if (isLive(a) && want.has(importLowName(String(a.get('phys') ?? '')))) watch.set(aid, 'attr'); });
    }
    for (const t of p.plan.tables) {
      if (t.action !== 'revive' || !t.revive) continue;
      watch.set(t.revive.entityId, 'entity');
      // 되살리기는 그 엔터티의 기존 속성도 덮어쓰거나 지움 표시한다 — 속성 변경은 item_changes에 속성 id로 남으므로 속성 id도 지켜본다(TP2403b-06)
      attrsOf(t.revive.entityId)?.forEach((_a, aid) => watch.set(aid, 'attr'));
    }
    // 대상 문서의 이름 충돌(논리명 · 물리명 — TP2403b-03). 빌더의 물리명 판정과 합친다
    const clash: BatchReviewItem[] = importNameClashes(p, nameEntitiesOf(doc)).map((id) => ({ id, kind: 'entity', why: 'same-name' }));
    const relsBefore = new Set(relationsMap(doc).keys());
    const attrsBefore = new Set<string>();
    ents.forEach((_e, id) => attrsOf(id)?.forEach((_a, aid) => attrsBefore.add(aid)));
    // T-P5-G6F6(D-178): 분류 · 표준 상태(p.std — api 판정) · FK 깊이별 배치는 목업 import · import-excel build대로. DB 카탈로그(import_dbcat)는 가져온 테이블 보기 격자를 따로 쓰므로 배치하지 않는다
    // F-1730: DB 카탈로그 가져오기도 분류(cls)를 쓴다 — 목업 assets/dbcat.js 875줄 `c: clsOf(r.t)`(808줄 _M → M · _D → A · _R → R · 그 밖 K, import와 같은 규칙).
    // 배치만 다르다(가져온 테이블 보기 격자) — p5-214 시험이 격자 · 분류를 함께 본다
    const built = buildImport(doc, {
      batchId: p.batchId, draft: p.draft, plan: p.plan, otherEntities: p.otherEntities, reviveEntities: p.reviveEntities, by: req.actor.id,
      ...(p.std ? { std: p.std } : {}), place: req.kind !== 'import_dbcat',
    });
    // 기존 id를 다시 쓴 관계(지운 관계 되살림 · 칸 덮어쓰기 — F-501)도 동료 편집 보호 대상(§13.1 · TP2707f-02).
    // 함께 지운 관계와 같이 되살리는 기존 자식 FK 속성(keepBack — 되살린 엔터티 밖의 속성)도 지켜본다(TP2707f-R1-01)
    for (const id of built.createdIds) {
      if (relsBefore.has(id)) watch.set(id, 'relation');
      else if (attrsBefore.has(id) && !watch.has(id)) watch.set(id, 'attr');
    }
    const review = new Map<string, BatchReviewItem>();
    for (const r of [...built.review, ...clash]) if (!review.has(r.id)) review.set(r.id, r);
    return {
      createdIds: built.createdIds, linkedRelIds: built.linkedRelIds, review: [...review.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      watch, fileHash: p.fileHash, checkpointLabel: `엑셀 가져오기 전 — ${p.fileName}`,
    };
  },

  async check(tx, req, ctx) {
    const [b] = rowsOf<{ status: string; rev: string; area_id: string | null; target: string }>(
      await tx.execute(sql`select status, rev, area_id, target from intake.batches where id = ${req.expect.importBatchId}`));
    if (!b) throw new BatchError('not_found', {}, '가져오기 묶음이 없습니다');
    if (b.status !== 'ready' || Number(b.rev) !== req.expect.importBatchRev || b.target !== 'existing_area' || b.area_id !== ctx.areaId) throw new BatchError('stale');
    if (req.expect.planSeq !== undefined && req.expect.planSeq !== null) {
      const [d] = rowsOf<{ plan_seq: string }>(await tx.execute(sql`select plan_seq from intake.model_drafts where batch_id = ${req.expect.importBatchId}`));
      if (!d || Number(d.plan_seq) !== req.expect.planSeq) throw new BatchError('stale');
    }
  },

  /**
   * 같은 시스템 다른 영역의 최신 작업본(DB — 시스템 행 잠금 아래라 다른 가져오기 적용 · 영역 만들기와 직렬)과 이름 충돌(TP2403b-03).
   * api 재계획 뒤 collab이 잠금을 얻기 전에 다른 영역에 커밋된 같은 이름의 테이블을 잡는다. 확정본은 기존 영역 판정에서 보지 않는다(계획과 같음 — F-08).
   */
  async guard(tx, req, ctx) {
    const p = payloadOf(req);
    if (!p.plan.tables.some((t) => t.action === 'add' || t.action === 'revive')) return [];
    const A = schema.areas, MV = schema.modelVersions;
    const [me] = await tx.select({ sys: A.systemCode }).from(A).where(eq(A.id, ctx.areaId));
    if (!me) return [];
    const others = await tx.select({ id: A.id }).from(A).where(and(eq(A.systemCode, me.sys), isNull(A.deletedAt), ne(A.id, ctx.areaId)));
    const out: BatchReviewItem[] = [];
    for (const a of others) {
      const [open] = await tx.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, a.id), ne(MV.state, 'confirmed'))).limit(1);
      if (!open) continue;
      const doc = await loadWorking(tx, a.id, open.ver);
      if (!doc) continue;
      try {
        for (const id of importNameClashes(p, nameEntitiesOf(doc))) out.push({ id, kind: 'entity', why: 'same-name' });
      } finally {
        doc.destroy();
      }
    }
    return out;
  },

  async businessTx(tx, req, ctx) {
    await tx.execute(sql`update intake.batches set status = 'applied', applied_at = now(), change_batch_id = ${ctx.changeBatchId}, rev = rev + 1, updated_at = now()
      where id = ${req.expect.importBatchId}`);
  },
};

/** 작업본 — 마지막 체크포인트 + 그 뒤 갱신을 합쳐 한 번 적용(F-420). 아무것도 없으면 null */
async function loadWorking(tx: DbTx, areaId: string, ver: number): Promise<Y.Doc | null> {
  const cp = await latestCheckpoint(tx, areaId, ver);
  const ups = await updatesAfter(tx, areaId, ver, cp?.seq ?? 0);
  const parts = [...(cp ? [new Uint8Array(cp.state)] : []), ...ups.map((u) => new Uint8Array(u.update))];
  if (parts.length === 0) return null;
  const doc = new Y.Doc();
  Y.applyUpdate(doc, parts.length === 1 ? parts[0]! : Y.mergeUpdates(parts));
  return doc;
}
