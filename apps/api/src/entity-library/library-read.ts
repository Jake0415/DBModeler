import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type * as Y from 'yjs';
import { schema, type DbTx } from '@neodb/db';
import { LIBRARY_STATE_TEXT, type LibraryEntry } from '@neodb/domain';
import { docFromBase, entitiesMap, liveItems } from '@neodb/model-doc';
import { entityLibrary, type LibraryAreaInput, type W2Attr, type W2Entity } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { loadDoc } from '../model-imports/plan-context.js';

/**
 * 공통 엔터티 라이브러리 읽기(T-P5-404 · RP-R03 · 33 §3-2) — 판별 기준 @neodb/domain LIBRARY_RULE(D-169 ②):
 * 원본 영역 **최신 확정본 스냅샷**의 lib = true · 참조 아님 · 지우지 않은 엔터티 = reg. 이름의 ‘공통’ 글자는 보지 않는다.
 * 작업본(확정 아닌 최신 판 — 작업 중 · 결재 중)은 확정 대기(pending) · 해제 대기(unreg) · 사용처(ref)를 읽는다. 행 계산은 @neodb/rules entityLibrary.
 * 작업본 lib 칸은 모델 문서 칸(T-P5-403 — 엔터티 Y.Map 'lib' = true)이고, 확정본 사본에는 엔터티 lib: true로 실린다.
 */
type Q = Db | DbTx;
const AREA = schema.areas, MV = schema.modelVersions, SNAP = schema.snapshots;
type O = Record<string, unknown>;

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const isObj = (v: unknown): v is O => !!v && typeof v === 'object' && !Array.isArray(v);
const live = (x: unknown): x is O => isObj(x) && (x.del === undefined || x.del === null);
const refOf = (v: unknown): W2Entity['ref'] => {
  if (!isObj(v) || !s(v.area) || !s(v.id)) return null;
  return Number.isSafeInteger(v.ver) && (v.ver as number) >= 0 ? { area: s(v.area), id: s(v.id), ver: v.ver as number } : { area: s(v.area), id: s(v.id) };
};
const attrOf = (a: O): W2Attr => ({ id: s(a.id), name: s(a.name), phys: s(a.phys), type: typeof a.type === 'string' ? a.type : null, pk: a.pk === true, nn: a.nn === true });

/** 확정본 사본 본문 → 살아 있는 엔터티(lib · ref 포함) */
export function w2EntitiesOfBody(body: O | null | undefined): W2Entity[] {
  const list = Array.isArray(body?.entities) ? (body!.entities as unknown[]) : [];
  return list.filter(live).map((e) => ({
    id: s(e.id), name: s(e.name), phys: s(e.phys), ref: refOf(e.ref), lib: e.lib === true,
    attrs: (Array.isArray(e.attrs) ? (e.attrs as unknown[]) : []).filter(live).map(attrOf),
  }));
}

/** 작업본 문서 → 살아 있는 엔터티. lib는 엔터티 Y.Map 칸에서 직접 읽는다(model-doc 읽기 칸에 아직 없어도 — T-P5-403이 더한다) */
export function w2EntitiesOfDoc(doc: Y.Doc): W2Entity[] {
  const raw = entitiesMap(doc);
  return liveItems(doc).entities.map((e) => ({
    id: e.id, name: e.name, phys: e.phys, ref: e.ref ? { area: e.ref.area, id: e.ref.id, ...(e.ref.ver !== undefined ? { ver: e.ref.ver } : {}) } : null,
    lib: raw.get(e.id)?.get('lib') === true,
    attrs: e.attrs.map((a) => ({ id: a.id, name: a.name, phys: a.phys, type: a.type, pk: a.pk, nn: a.nn })),
  }));
}

export interface LibAreaRow { id: string; name: string; systemCode: string }
/** 영역의 판 — 최신 확정본(ver · 사본 본문)과 작업 판(확정 아닌 최신 — 없으면 null) */
export interface LibAreaVers { base: { ver: number; body: O } | null; work: { ver: number; state: 'edit' | 'review' } | null }

export async function areaVers(db: Q, areaId: string): Promise<LibAreaVers> {
  const [b] = await db.select({ ver: MV.ver, body: SNAP.body }).from(MV).innerJoin(SNAP, eq(SNAP.id, MV.snapshotId))
    .where(and(eq(MV.areaId, areaId), eq(MV.state, 'confirmed'))).orderBy(desc(MV.ver)).limit(1);
  const [w] = await db.select({ ver: MV.ver, state: MV.state }).from(MV).where(and(eq(MV.areaId, areaId), ne(MV.state, 'confirmed'))).orderBy(desc(MV.ver)).limit(1);
  return { base: b ? { ver: b.ver, body: b.body } : null, work: w ? { ver: w.ver, state: w.state as 'edit' | 'review' } : null };
}

/**
 * 작업본 엔터티 — 작업 판 문서(체크포인트 + 갱신). 아직 아무도 열지 않은 판은 collab 첫 적재와 같은 직전 확정본(docFromBase — 그 판의 base_ver, 없으면 앞선 마지막 확정).
 * 작업 판이 없으면(최신이 확정본) 확정본 엔터티 그대로(대기 없음). 읽을 수 없으면 빈 목록.
 */
export async function workEntities(db: Q, areaId: string, v: LibAreaVers): Promise<W2Entity[]> {
  return (await workState(db, areaId, v)).entities;
}

/** 작업본 상태 — 살아 있는 엔터티 · 지운 엔터티 id · 문서 순번(아직 열지 않은 판 · 작업 판 없음은 0) */
export interface WorkState { entities: W2Entity[]; deleted: Set<string>; seq: number }
const deletedIds = (doc: Y.Doc): Set<string> => {
  const out = new Set<string>();
  entitiesMap(doc).forEach((e, id) => { if (e.get('del') !== undefined && e.get('del') !== null) out.add(id); });
  return out;
};
export async function workState(db: Q, areaId: string, v: LibAreaVers): Promise<WorkState> {
  if (!v.work) return { entities: w2EntitiesOfBody(v.base?.body), deleted: new Set(), seq: 0 };
  const d = await loadDoc(db, areaId, v.work.ver);
  if (d) {
    try { return { entities: w2EntitiesOfDoc(d.doc), deleted: deletedIds(d.doc), seq: d.seq }; } finally { d.doc.destroy(); }
  }
  return { entities: await unopenedEntities(db, areaId, v.work.ver), deleted: new Set(), seq: 0 };
}

/** 아직 아무도 열지 않은 작업 판 — collab store.baseSnapshot과 같은 고름(그 판의 base_ver, 없으면 앞선 마지막 확정 판의 사본)을 docFromBase로 */
async function unopenedEntities(db: Q, areaId: string, ver: number): Promise<W2Entity[]> {
  const r = await db.execute<{ body: O }>(sql`
    select s.body from ${MV} v
      join ${MV} b on b.area_id = v.area_id and b.state = 'confirmed'
       and b.ver = coalesce(v.base_ver, (select max(p.ver) from ${MV} p where p.area_id = v.area_id and p.ver < v.ver and p.state = 'confirmed'))
      join ${SNAP} s on s.id = b.snapshot_id
     where v.area_id = ${areaId} and v.ver = ${ver}`);
  const body = (r.rows ?? (r as unknown as Array<{ body: O }>))[0]?.body;
  if (!body) return [];
  let doc: Y.Doc;
  try { doc = docFromBase(body, { systemCode: '', area: areaId, ver }); } catch { return []; }
  try { return w2EntitiesOfDoc(doc); } finally { doc.destroy(); }
}

/** 시스템의 살아 있는 업무 영역(지우지 않음) — 이름 순 */
export async function systemAreas(db: Q, systemCode: string): Promise<LibAreaRow[]> {
  return db.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode }).from(AREA)
    .where(and(eq(AREA.systemCode, systemCode), isNull(AREA.deletedAt))).orderBy(asc(AREA.name), asc(AREA.id));
}

/** rules entityLibrary 입력 한 영역 */
export async function libraryAreaInput(db: Q, a: LibAreaRow): Promise<LibraryAreaInput> {
  const v = await areaVers(db, a.id);
  return { id: a.id, name: a.name, base: v.base?.ver ?? 0, baseEntities: v.base ? w2EntitiesOfBody(v.base.body) : null, workEntities: await workEntities(db, a.id, v) };
}

/**
 * 영역들의 라이브러리 행. 별도 공통 묶음 원천은 두지 않는다(D-173 · T-P5-407 F-1689): 여러 영역이 함께 쓰는 엔터티는 그 업무 영역(예: ‘공통’ 영역)의
 * 최신 확정본 lib 등록으로만 오른다(LIBRARY_RULE). 그래서 rules entityLibrary의 공통 묶음(COMMON_GROUP_AREA) 인자는 넘기지 않는다
 */
export async function libraryRows(db: Q, areas: readonly LibAreaRow[]): Promise<LibraryEntry[]> {
  const inputs: LibraryAreaInput[] = [];
  for (const a of areas) inputs.push(await libraryAreaInput(db, a));
  return entityLibrary(inputs);
}

export type LibraryState = 'registered' | 'pending' | 'unreg_pending' | 'unregistered';
/** 등록 · 해제 뒤 상태(계약 LibraryRegisterResult.state) — lib = 작업본 값, reg = 최신 확정본에 등록 */
export const libraryStateOf = (lib: boolean, reg: boolean): LibraryState => (lib ? (reg ? 'registered' : 'pending') : reg ? 'unreg_pending' : 'unregistered');

/** 상태 글(목업 배지) — 감사 why에 싣는다 */
export const libraryStateText = (st: LibraryState): string =>
  st === 'pending' ? LIBRARY_STATE_TEXT.pending : st === 'unreg_pending' ? LIBRARY_STATE_TEXT.unreg : st === 'registered' ? '등록' : LIBRARY_STATE_TEXT.deregistered;
