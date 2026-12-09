import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema, type DbTx } from '@neodb/db';
import type { Actor, ModelVersionState } from '@neodb/domain';
import { liveItems } from '@neodb/model-doc';
import type { Db } from '../common/db.provider.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { docsOfSnapshots } from './model-versions.sql.js';
import { snapshotDocAccess } from './visible-doc.js';
import { liveTables, reviewInfoOf, tablesBasisOf, type AreaWorkFields, type TablesBasis } from './work-state.js';

/**
 * 영역 읽기 칸(T-P2-G6F12b — 계약 조각 model-work WorkAreaFields → catalog Area): 테이블 수 · 담당 이름 · 결재 단계 · 신청 시각.
 * 영역 수와 상관없이 정해진 수의 질의로 묶어 읽는다 — 판정 맥락(사용자 · 정책) · 사본에 연결된 결재 문서 · 마지막 확정본 · 사본 엔터티 수 · 작업본(체크포인트 + 갱신).
 * tables만 호출자 열람 기준(설계 §13.2 — tablesBasisOf): 결재 중 제출 사본 수는 그 문서를 볼 수 있는 사람에게만.
 */
type Q = Db | DbTx;
const MV = schema.modelVersions, SNAP = schema.snapshots, CP = schema.ydocCheckpoints, UP = schema.ydocUpdates;

export interface AreaWorkIn { id: string; owner: string | null; version: { ver: number; state: ModelVersionState; snapshotId: string | null } }

/** 영역마다 마지막 확정본의 사본 id */
async function lastConfirmedSnaps(db: Q, areaIds: readonly string[]): Promise<Map<string, string>> {
  if (!areaIds.length) return new Map();
  const rows = await db.selectDistinctOn([MV.areaId], { areaId: MV.areaId, snapshotId: MV.snapshotId }).from(MV)
    .where(and(inArray(MV.areaId, [...areaIds]), eq(MV.state, 'confirmed'))).orderBy(MV.areaId, desc(MV.ver));
  return new Map(rows.filter((r) => r.snapshotId).map((r) => [r.areaId, r.snapshotId!]));
}

/** 사본마다 살아 있는 엔터티 수(참조 제외 — 사본에는 지운 항목이 없다) */
async function snapshotTables(db: Q, ids: readonly string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: SNAP.id, entities: sql<unknown>`${SNAP.body} -> 'entities'` }).from(SNAP).where(inArray(SNAP.id, [...ids]));
  return new Map(rows.map((r) => [r.id, liveTables(r.entities)]));
}

/** 작업본마다 살아 있는 엔터티 수 — 마지막 체크포인트 + 그 뒤 갱신(model-imports loadDoc과 같은 규칙)을 묶어 읽어 문서로 만든 뒤 센다 */
async function workTables(db: Q, pairs: readonly { areaId: string; ver: number }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(pairs.map((p) => [p.areaId, 0]));
  if (!pairs.length) return out;
  const cps = await db.selectDistinctOn([CP.areaId, CP.ver], { areaId: CP.areaId, ver: CP.ver, seq: CP.seq, state: CP.state }).from(CP)
    .where(or(...pairs.map((p) => and(eq(CP.areaId, p.areaId), eq(CP.ver, p.ver))))).orderBy(CP.areaId, CP.ver, desc(CP.seq), asc(CP.kind));
  const cpOf = new Map(cps.map((c) => [c.areaId, c]));
  const ups = await db.select({ areaId: UP.areaId, update: UP.update }).from(UP)
    .where(or(...pairs.map((p) => and(eq(UP.areaId, p.areaId), eq(UP.ver, p.ver), sql`${UP.seq} > ${Number(cpOf.get(p.areaId)?.seq ?? 0)}`)))).orderBy(UP.areaId, asc(UP.seq));
  const parts = new Map<string, Uint8Array[]>();
  for (const c of cps) parts.set(c.areaId, [new Uint8Array(c.state)]);
  for (const u of ups) parts.set(u.areaId, [...(parts.get(u.areaId) ?? []), new Uint8Array(u.update)]);
  for (const [areaId, ps] of parts) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, ps.length === 1 ? ps[0]! : Y.mergeUpdates(ps));
    out.set(areaId, liveTables(liveItems(doc).entities));
  }
  return out;
}

export async function areaWorkFields(db: Q, actor: Actor, areas: readonly AreaWorkIn[]): Promise<Map<string, AreaWorkFields>> {
  const out = new Map<string, AreaWorkFields>();
  if (!areas.length) return out;
  const { ctx, users } = await loadRulesCtx(db);
  const me = users.get(actor.id);
  const snapOf = (a: AreaWorkIn) => (a.version.state === 'edit' ? null : a.version.snapshotId);
  const docs = await docsOfSnapshots(db, areas.map(snapOf).filter((x): x is string => !!x));
  const seen = (a: AreaWorkIn) => {
    const id = snapOf(a);
    return !!id && snapshotDocAccess(ctx, me, { snapshotId: id, version: a.version, docs: docs.get(id) ?? [] }) !== null;
  };
  const hidden = areas.filter((a) => a.version.state === 'review' && !seen(a));
  const lastConf = await lastConfirmedSnaps(db, hidden.map((a) => a.id));
  const basis = new Map<string, TablesBasis>(areas.map((a) => [a.id, tablesBasisOf(a.version, a.version.state === 'review' && seen(a), lastConf.get(a.id) ?? null)]));
  const snapIds = [...basis.values()].filter((b): b is Extract<TablesBasis, { kind: 'snap' }> => b.kind === 'snap').map((b) => b.id);
  const [bySnap, byWork] = await Promise.all([
    snapshotTables(db, snapIds),
    workTables(db, areas.filter((a) => basis.get(a.id)!.kind === 'work').map((a) => ({ areaId: a.id, ver: a.version.ver }))),
  ]);
  for (const a of areas) {
    const b = basis.get(a.id)!;
    const info = reviewInfoOf(a.version.state, docs.get(snapOf(a) ?? '') ?? []);
    out.set(a.id, {
      tables: b.kind === 'work' ? byWork.get(a.id) ?? 0 : b.kind === 'snap' ? bySnap.get(b.id) ?? 0 : 0,
      ownerName: a.owner ? users.get(a.owner)?.name ?? null : null,
      reviewStep: info.reviewStep, submittedAt: info.submittedAt,
    });
  }
  return out;
}
