import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import * as Y from 'yjs';
import { schema, type DbTx } from '@neodb/db';
import type { Actor, ModelVersionState } from '@neodb/domain';
import { liveItems } from '@neodb/model-doc';
import { canUser } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { docsOfSnapshots } from './model-versions.sql.js';
import { REVIEW_STEPS, snapshotDocAccess, visibleDocOf } from './visible-doc.js';
import { HIDDEN_AREA_WORK, liveTables, reviewInfoOf, tablesBasisOf, type AreaWorkFields, type TablesBasis } from './work-state.js';

/**
 * 영역 읽기 칸(T-P2-G6F12b — 계약 조각 model-work WorkAreaFields → catalog Area): 테이블 수 · 담당 이름 · 결재 단계 · 신청 시각.
 * **모델에서 나온 칸은 이 함수 한 곳에서만 계산한다** — 영역 목록 · 한 건 · 만들기 · 정보 고치기 응답이 모두 여기를 지난다(TPG6F12B-01).
 * 먼저 호출자의 모델 열람 범위(model.view — 지금 DB의 계정)를 보고, 볼 수 없는 영역은 읽지 않고 ‘볼 수 없을 때’ 값(HIDDEN_AREA_WORK · visible false)을 낸다:
 * area.info · area.create는 Admin에게 시스템 범위 예외(adminAll)가 있어, 조회 범위가 담당 시스템으로 좁혀진 Admin이 범위 밖 영역을 고친 응답으로 수가 새면 안 된다(설계 §13.2).
 * 볼 수 있는 영역 안에서 tables는 다시 문서 열람 기준(tablesBasisOf): 결재 중 제출 사본 수는 그 문서를 볼 수 있는 사람에게만.
 * 영역 수와 상관없이 정해진 수의 질의로 묶어 읽는다 — 판정 맥락 · 사본에 연결된 결재 문서 · 마지막 확정본 · 작업본(체크포인트 + 갱신) · 기준 확정본 · 사본 엔터티 수.
 */
type Q = Db | DbTx;
const MV = schema.modelVersions, SNAP = schema.snapshots, CP = schema.ydocCheckpoints, UP = schema.ydocUpdates;

export interface AreaWorkIn { id: string; owner: string | null; version: { ver: number; state: ModelVersionState; snapshotId: string | null } }
/**
 * visible = 호출자가 이 영역의 모델을 볼 수 있는가(false면 버전 칸 work도 비운다 — 부르는 쪽).
 * reviewDocId = 진행 중 확정 신청 문서 id(BH-system-076 · catalog Area 선택 칸) — 버전이 review이고 호출자가 그 문서를 볼 수 있을 때만(canUserSeeDoc), 아니면 칸 없음
 */
export type AreaWorkOut = AreaWorkFields & { visible: boolean; reviewDocId?: string };

/** 영역마다 마지막 확정본의 사본 id */
async function lastConfirmedSnaps(db: Q, areaIds: readonly string[]): Promise<Map<string, string>> {
  if (!areaIds.length) return new Map();
  const rows = await db.selectDistinctOn([MV.areaId], { areaId: MV.areaId, snapshotId: MV.snapshotId }).from(MV)
    .where(and(inArray(MV.areaId, [...areaIds]), eq(MV.state, 'confirmed'))).orderBy(MV.areaId, desc(MV.ver));
  return new Map(rows.filter((r) => r.snapshotId).map((r) => [r.areaId, r.snapshotId!]));
}

/**
 * 작업 버전의 기준 확정본 사본 id(TPG6F12B-02) — 공동 편집이 저장된 것이 없는 새 작업 버전을 처음 열 때 쓰는 본문과 같은 규칙
 * (apps/collab store.baseSnapshot: base_ver, 없으면 그보다 앞선 마지막 확정 버전). 첫 버전 · 이전 판처럼 기준이 없으면 빠진다.
 */
async function baseSnaps(db: Q, pairs: readonly { areaId: string; ver: number }[]): Promise<Map<string, string>> {
  if (!pairs.length) return new Map();
  const r = await db.execute<{ area_id: string; snapshot_id: string | null }>(sql`
    select v.area_id, b.snapshot_id from model.model_versions v
      join model.model_versions b on b.area_id = v.area_id and b.state = 'confirmed'
       and b.ver = coalesce(v.base_ver, (select max(p.ver) from model.model_versions p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
     where v.state = 'edit' and (${sql.join(pairs.map((p) => sql`(v.area_id = ${p.areaId}::uuid and v.ver = ${p.ver})`), sql` or `)})`);
  return new Map(r.rows.filter((x) => x.snapshot_id).map((x) => [x.area_id, x.snapshot_id!]));
}

/** 사본마다 살아 있는 엔터티 수(참조 제외 — 사본에는 지운 항목이 없다) */
async function snapshotTables(db: Q, ids: readonly string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: SNAP.id, entities: sql<unknown>`${SNAP.body} -> 'entities'` }).from(SNAP).where(inArray(SNAP.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, liveTables(r.entities)]));
}

/**
 * 저장된 작업본마다 살아 있는 엔터티 수 — 마지막 체크포인트 + 그 뒤 갱신(model-imports loadDoc과 같은 규칙)을 묶어 읽어 문서로 만든 뒤 센다.
 * 체크포인트도 갱신도 없는 버전은 결과에 없다(부르는 쪽이 기준 확정본으로 센다).
 */
async function storedWorkTables(db: Q, pairs: readonly { areaId: string; ver: number }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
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

export async function areaWorkFields(db: Q, actor: Actor, all: readonly AreaWorkIn[]): Promise<Map<string, AreaWorkOut>> {
  const out = new Map<string, AreaWorkOut>(all.map((a) => [a.id, { ...HIDDEN_AREA_WORK, visible: false }]));
  if (!all.length) return out;
  const { ctx, users } = await loadRulesCtx(db);
  const me = users.get(actor.id);
  // 모델 열람 범위 — 볼 수 없는 영역은 아래에서 아무것도 읽지 않는다
  const areas = all.filter((a) => canUser(ctx, me, 'model.view', { area: a.id }));
  if (!areas.length) return out;
  const snapOf = (a: AreaWorkIn) => (a.version.state === 'edit' ? null : a.version.snapshotId);
  const docs = await docsOfSnapshots(db, areas.map(snapOf).filter((x): x is string => !!x));
  const seen = (a: AreaWorkIn) => {
    const id = snapOf(a);
    return !!id && snapshotDocAccess(ctx, me, { snapshotId: id, version: a.version, docs: docs.get(id) ?? [] }) !== null;
  };
  const hidden = areas.filter((a) => a.version.state === 'review' && !seen(a));
  const lastConf = await lastConfirmedSnaps(db, hidden.map((a) => a.id));
  const basis = new Map<string, TablesBasis>(areas.map((a) => [a.id, tablesBasisOf(a.version, a.version.state === 'review' && seen(a), lastConf.get(a.id) ?? null)]));
  const work = areas.filter((a) => basis.get(a.id)!.kind === 'work').map((a) => ({ areaId: a.id, ver: a.version.ver }));
  const stored = await storedWorkTables(db, work);
  // 저장된 것이 없는 작업 버전 = 공동 편집이 처음 열 때의 본문(기준 확정본) — 열기 전과 연 뒤의 수가 같다
  const base = await baseSnaps(db, work.filter((p) => !stored.has(p.areaId)));
  const snapIds = [...basis.values()].filter((b): b is Extract<TablesBasis, { kind: 'snap' }> => b.kind === 'snap').map((b) => b.id);
  const bySnap = await snapshotTables(db, [...snapIds, ...base.values()]);
  for (const a of areas) {
    const b = basis.get(a.id)!;
    const info = reviewInfoOf(a.version.state, docs.get(snapOf(a) ?? '') ?? []);
    const tables = b.kind === 'work' ? stored.get(a.id) ?? bySnap.get(base.get(a.id) ?? '') ?? 0 : b.kind === 'snap' ? bySnap.get(b.id) ?? 0 : 0;
    const open = a.version.state === 'review' ? visibleDocOf(ctx, me, (docs.get(snapOf(a) ?? '') ?? []).filter((d) => REVIEW_STEPS.includes(d.row.step))) : null;
    out.set(a.id, {
      tables, ownerName: a.owner ? users.get(a.owner)?.name ?? null : null, reviewStep: info.reviewStep, submittedAt: info.submittedAt, visible: true,
      ...(open ? { reviewDocId: open.id } : {}),
    });
  }
  return out;
}
