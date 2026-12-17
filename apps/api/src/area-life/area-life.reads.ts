/**
 * 업무 영역 정리의 DB 읽기(T-P6-202) — 잠금 · 지금 버전 · 작업본 엔터티 · 이력(AreaUse, 목업 app.js areaUse 281줄).
 * 이력은 실행 직전 잠근 트랜잭션 안에서 다시 모은다(X-04): confirmed = 확정 버전 있음 · docs = 그 영역의 모델 확정 결재 문서 수(회수 · 반려 포함) ·
 * review = 결재 중(버전 review 또는 끝나지 않은 문서) · refBy = 이 영역을 참조하는 다른 영역(모든 시스템 · 사용 중지 · 삭제 포함 — X-05, 보관이면 ‘(보관)’) ·
 * ents = 실체 엔터티 수(참조 제외).
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { APPR_DONE_STEPS, type AreaUse } from '@neodb/domain';
import { liveItems } from '@neodb/model-doc';
import type { Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { loadDoc } from '../model-imports/plan-context.js';
import type { AreaNode, DocEnt } from './area-life-plan.js';

type Q = Db | DbTx;
const AREA = schema.areas, MV = schema.modelVersions, DOC = schema.documents, SNAP = schema.snapshots;

export interface LockedArea {
  id: string; systemCode: string; name: string; description: string; owner: string | null;
  off: boolean; offAt: Date | null; offBy: string | null; offWhy: string | null;
  deletedAt: Date | null; deletedBy: string | null; purgeAt: Date | null; rev: number; copiedFrom: string | null;
}
export const AREA_ROW = {
  id: AREA.id, systemCode: AREA.systemCode, name: AREA.name, description: AREA.description, owner: AREA.owner,
  off: AREA.off, offAt: AREA.offAt, offBy: AREA.offBy, offWhy: AREA.offWhy, deletedAt: AREA.deletedAt, deletedBy: AREA.deletedBy, purgeAt: AREA.purgeAt, rev: AREA.rev, copiedFrom: AREA.copiedFrom,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const areaIdOrNull = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : null);

/** 영역 행(삭제 보관 포함) — lock이면 FOR UPDATE. 없으면 null */
export async function areaRow(db: Q, id: string, lock = false): Promise<LockedArea | null> {
  const q = db.select(AREA_ROW).from(AREA).where(eq(AREA.id, id));
  const [r] = lock ? await q.for('update') : await q;
  return (r as LockedArea | undefined) ?? null;
}
export async function lockArea(tx: DbTx, id: string): Promise<LockedArea> {
  const r = await areaRow(tx, id, true);
  if (!r) throw fail('NOT_FOUND');
  return r;
}

export interface CurVer { ver: number; state: 'edit' | 'review' | 'confirmed'; snapshotId: string | null }
/** 영역마다 지금 버전(확정 안 된 버전 먼저, 없으면 마지막 확정) */
export async function curVersions(db: Q, ids?: readonly string[]): Promise<Map<string, CurVer>> {
  if (ids && !ids.length) return new Map();
  const rows = await db.execute<{ area_id: string; ver: number; state: 'edit' | 'review' | 'confirmed'; snapshot_id: string | null }>(sql`
    select distinct on (v.area_id) v.area_id, v.ver, v.state, v.snapshot_id from ${MV} v
     ${ids ? sql`where v.area_id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)})` : sql``}
     order by v.area_id, (v.state <> 'confirmed') desc, v.ver desc`);
  return new Map((rows.rows ?? []).map((r) => [r.area_id, { ver: Number(r.ver), state: r.state, snapshotId: r.snapshot_id ?? null }]));
}

type SnapEnt = { id?: unknown; name?: unknown; ref?: { area?: unknown; id?: unknown } | null; attrs?: unknown };
const s = (v: unknown) => (typeof v === 'string' ? v : '');
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/**
 * 사본 본문(model.snapshots.body — 살아 있는 항목만)의 엔터티. 모양이 조금 달라도 참조를 놓치지 않게 docFromBase 대신 그대로 읽는다(TP6202-01 —
 * 참조를 놓치면 참조 대상 영역이 영구 삭제된다). 본문에 entities 배열이 없으면 null
 */
export function snapshotEnts(body: unknown): DocEnt[] | null {
  const es = body && typeof body === 'object' ? (body as { entities?: unknown }).entities : undefined;
  if (!Array.isArray(es)) return null;
  return (es as SnapEnt[]).filter((e) => e && typeof e === 'object').map((e) => ({
    id: s(e.id), name: s(e.name),
    ref: e.ref && typeof e.ref === 'object' && typeof e.ref.area === 'string' && e.ref.area ? { area: e.ref.area.toLowerCase(), id: s(e.ref.id) } : null,
    attrs: Array.isArray(e.attrs)
      ? (e.attrs as Array<Record<string, unknown>>).filter((a) => a && typeof a === 'object').map((a) => ({ id: s(a.id), name: s(a.name), type: typeof a.type === 'string' ? a.type : null, len: n(a.len), scale: n(a.scale) }))
      : [],
  }));
}
async function snapshotBody(db: Q, id: string): Promise<unknown> {
  const [r] = await db.select({ body: SNAP.body }).from(SNAP).where(eq(SNAP.id, id));
  return r?.body;
}

/**
 * 그 영역 지금 버전의 살아 있는 엔터티 — 버전 상태에 맞춰 읽는다(TP6202-01):
 * 결재 중 · 확정(review · confirmed) = 그 버전의 사본(snapshot_id — 제출 · 확정 내용. 작업본 갱신이 정리됐어도 참조가 남는다), 사본 본문이 없으면 작업본.
 * 작업 중(edit) = 작업본, 아직 열지 않은 판은 직전 확정본(cross-area unopenedItems와 같은 고름).
 * 숫자만 주면(옛 호출) edit로 본다
 */
export async function docEnts(db: Q, areaId: string, cur: CurVer | number | undefined): Promise<DocEnt[]> {
  if (cur === undefined) return [];
  const v: CurVer = typeof cur === 'number' ? { ver: cur, state: 'edit', snapshotId: null } : cur;
  if (v.state !== 'edit' && v.snapshotId) {
    const es = snapshotEnts(await snapshotBody(db, v.snapshotId));
    if (es) return es;
  }
  const ver = v.ver;
  const d = await loadDoc(db, areaId, ver);
  if (d) {
    try {
      return liveItems(d.doc).entities.map((e) => ({
        id: e.id, name: e.name, ref: e.ref ? { area: e.ref.area, id: e.ref.id } : null,
        attrs: e.attrs.map((a) => ({ id: a.id, name: a.name, type: a.type, len: a.len, scale: a.scale })),
      }));
    } finally {
      d.doc.destroy();
    }
  }
  // 아직 열지 않은 판 = 직전 확정본 본문(cross-area unopenedItems와 같은 고름 — 본문을 그대로 읽어 참조를 놓치지 않는다).
  // 열지 않은 판의 타입 칸은 계산하지 않는다(변환 0) — 참조 · 엔터티 수만
  const r = await db.execute<{ body: unknown }>(sql`
    select s.body from ${MV} v
      join ${MV} b on b.area_id = v.area_id and b.state = 'confirmed'
       and b.ver = coalesce(v.base_ver, (select max(p.ver) from ${MV} p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
      join ${SNAP} s on s.id = b.snapshot_id
     where v.area_id = ${areaId} and v.ver = ${ver}`);
  return (snapshotEnts(r.rows?.[0]?.body) ?? []).map((e) => ({ ...e, attrs: [] }));
}

/** 모든 영역 요약 */
export async function areaNodes(db: Q): Promise<AreaNode[]> {
  const rows = await db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode, off: AREA.off, deletedAt: AREA.deletedAt, copiedFrom: AREA.copiedFrom }).from(AREA);
  return rows.map((r) => ({ id: r.id, name: r.name, systemCode: r.systemCode, off: r.off, deleted: !!r.deletedAt, copiedFrom: r.copiedFrom }));
}

/** 참조 지도 — 영역마다 지금 작업본 엔터티(한 번만 읽는다) */
export interface RefGraph { nodes: AreaNode[]; ents: Map<string, DocEnt[]>; vers: Map<string, { ver: number; state: 'edit' | 'review' | 'confirmed'; snapshotId?: string | null }> }
export async function refGraph(db: Q): Promise<RefGraph> {
  const nodes = await areaNodes(db);
  const vers = await curVersions(db);
  const ents = new Map<string, DocEnt[]>();
  for (const n of nodes) ents.set(n.id, await docEnts(db, n.id, vers.get(n.id)));
  return { nodes, ents, vers };
}
/** 이 영역을 참조하는 다른 영역 */
export const refByOf = (g: RefGraph, areaId: string): AreaNode[] =>
  g.nodes.filter((n) => n.id !== areaId && (g.ents.get(n.id) ?? []).some((e) => e.ref?.area === areaId));
/** 이 영역이 참조하는 다른 영역 id(목업 refsTo) */
export const refsToOf = (g: RefGraph, areaId: string): string[] =>
  [...new Set((g.ents.get(areaId) ?? []).filter((e) => e.ref && e.ref.area !== areaId).map((e) => e.ref!.area))];

/** 영역의 이력(AreaUse) — g가 있으면 참조 · 엔터티는 그 지도에서 */
export async function areaUseOf(db: Q, areaId: string, g: RefGraph): Promise<AreaUse> {
  const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.state, 'confirmed')));
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(MV).where(and(eq(MV.areaId, areaId), eq(MV.state, 'review')));
  const [d] = await db.select({ n: sql<number>`count(*)::int`, open: sql<number>`count(*) filter (where ${DOC.step} not in (${sql.join(APPR_DONE_STEPS.map((s) => sql`${s}`), sql`, `)}))::int` })
    .from(DOC).where(and(eq(DOC.type, 'model'), eq(DOC.area, areaId)));
  return {
    confirmed: (c?.n ?? 0) > 0,
    docs: d?.n ?? 0,
    review: (r?.n ?? 0) > 0 || (d?.open ?? 0) > 0,
    refBy: refByOf(g, areaId).map((n) => n.name + (n.off ? '(보관)' : '')),
    ents: (g.ents.get(areaId) ?? []).filter((e) => !e.ref).length,
  };
}

/** 영역의 버전 행을 지우기 전에 버전 → 판정 머리 순서로 잠근다(F-575 — 짓기 · 알림(worker judge)과 같은 순서) */
/**
 * 영역의 버전 행 잠금(TP6202-02) — 이력(결재 중)을 다시 모으기 전에. 확정 신청(model-versions commitSubmit)은 버전 행 FOR UPDATE → 영역 상태 다시 읽기,
 * 정리 · 옮기기 · 복제 · 영구 삭제는 (대상 시스템) → 영역 행 → 버전 행 → 이력 다시 모음이라 둘이 직렬화된다: 신청이 먼저 커밋하면 여기서 결재 중을 보고 막고,
 * 정리가 먼저 커밋하면 신청이 사용 중지 · 삭제를 보고 막는다. 확정 신청은 영역 행을 잠그지 않으므로 교착이 없다
 */
export async function lockVersions(tx: DbTx, areaId: string): Promise<void> {
  await tx.select({ v: MV.ver }).from(MV).where(eq(MV.areaId, areaId)).orderBy(desc(MV.ver)).for('update');
}
export async function lockVersionsThenHeads(tx: DbTx, areaId: string): Promise<void> {
  await tx.select({ v: MV.ver }).from(MV).where(eq(MV.areaId, areaId)).orderBy(desc(MV.ver)).for('update');
  await tx.execute(sql`select 1 from model.judge_heads where area_id = ${areaId} for update`);
}

/** 여러 영역 id → 이름 */
export async function areaNames(db: Q, ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: AREA.id, name: AREA.name }).from(AREA).where(inArray(AREA.id, [...ids]));
  return new Map(rows.map((r) => [r.id, r.name]));
}
